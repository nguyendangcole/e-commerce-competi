"""Unit tests for hybrid (image + text) retrieval.

Covers the pure fusion algorithms, the strategy switch of /search/text, and the
/search/multimodal endpoint. Fakes stand in for the encoder and Qdrant, so nothing here
needs torch or Docker.
"""
from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from ai.multimodal.retrieval.multimodal_search import (
    blend_query_vectors,
    normalize_scores,
    reciprocal_rank_fusion,
    weighted_score_fusion,
)
from backend.app.api import dependencies
from backend.app.core.config import Settings
from backend.app.main import app
from backend.app.services.retrieval_service import SearchService
from database.vector.product_repository import ProductFilter, ProductHit

DIM = 768


def _hit(sku: str, score: float, *, color: str = "Black", ptype: str = "Dress", gender: str = "Women") -> ProductHit:
    return ProductHit(
        point_id=abs(hash(sku)) % 100000,
        score=score,
        payload={
            "sku": sku,
            "article_id": "0000000001",
            "product_name": f"Product {sku}",
            "product_type": ptype,
            "color_family": color,
            "gender": gender,
            "image_path": f"anh_san_pham/{sku}.jpg",
            "description": "desc",
        },
    )


def _png_bytes(size: tuple[int, int] = (64, 64)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (20, 20, 20)).save(buffer, format="PNG")
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# Fusion algorithms (pure)
# ---------------------------------------------------------------------------


def test_rrf_rewards_items_found_by_both_branches():
    branches = {
        "image": [_hit("A", 0.90), _hit("B", 0.88), _hit("C", 0.80)],
        "text": [_hit("C", 0.25), _hit("A", 0.22), _hit("D", 0.20)],
    }
    fused = reciprocal_rank_fusion(
        branches, key=lambda h: h.payload["sku"], score=lambda h: h.score
    )
    keys = [item.key for item in fused]

    # A: ranks 1 and 2 in the two branches -> must come first.
    assert keys[0] == "A"
    # C (1st in text, 3rd in image) beats B (2nd in image only).
    assert keys.index("C") < keys.index("B")
    assert fused[0].contributions == {"image": (1, 0.90), "text": (2, 0.22)}


def test_rrf_is_immune_to_the_modality_gap():
    """The image branch has a much wider score spread; a naive sum lets it decide alone.

    Realistic magnitudes: image-to-image cosines spread over ~0.3, text-to-image cosines
    over ~0.08. Here C is the clear winner of the text branch but only third on images.
    """
    image = {"A": 0.90, "B": 0.62, "C": 0.60}
    text = {"C": 0.26, "B": 0.25, "A": 0.18}

    naive_order = [k for k, _ in sorted(
        ((k, image[k] + text[k]) for k in image), key=lambda kv: -kv[1]
    )]
    # Naive sum: the image spread dominates, and the winner of the text branch ends up last.
    assert naive_order == ["A", "B", "C"]

    branches = {
        "image": [_hit(k, v) for k, v in sorted(image.items(), key=lambda kv: -kv[1])],
        "text": [_hit(k, v) for k, v in sorted(text.items(), key=lambda kv: -kv[1])],
    }
    fused = reciprocal_rank_fusion(branches, key=lambda h: h.payload["sku"], score=lambda h: h.score)
    keys = [item.key for item in fused]

    # RRF promotes C from last to joint-first: rank 1 in text offsets rank 3 in images.
    assert keys[:2] == ["A", "C"]
    scores = {item.key: item.score for item in fused}
    assert pytest.approx(scores["C"], abs=1e-9) == scores["A"]
    assert scores["C"] > scores["B"]


def test_rrf_weights_can_mute_a_branch():
    branches = {"image": [_hit("A", 0.9)], "text": [_hit("B", 0.2)]}
    fused = reciprocal_rank_fusion(
        branches, key=lambda h: h.payload["sku"], score=lambda h: h.score,
        weights={"image": 1.0, "text": 0.0},
    )
    assert [item.key for item in fused] == ["A"]


def test_normalize_scores_handles_flat_and_empty_input():
    assert normalize_scores([]) == []
    assert normalize_scores([0.5, 0.5, 0.5]) == [1.0, 1.0, 1.0]
    assert normalize_scores([0.0, 0.5, 1.0]) == [0.0, 0.5, 1.0]
    z = normalize_scores([1.0, 2.0, 3.0], method="zscore")
    assert abs(sum(z)) < 1e-9


def test_weighted_fusion_normalises_each_branch_separately():
    branches = {
        "image": [_hit("A", 0.90), _hit("B", 0.60)],   # spread 0.30
        "text": [_hit("B", 0.25), _hit("A", 0.20)],    # spread 0.05
    }
    fused = weighted_score_fusion(
        branches, key=lambda h: h.payload["sku"], score=lambda h: h.score
    )
    # After per-branch min-max both branches contribute 1.0 to their own winner,
    # so A (1.0 + 0.0) and B (0.0 + 1.0) tie instead of A winning on raw magnitude.
    assert {item.key: round(item.score, 3) for item in fused} == {"A": 1.0, "B": 1.0}


def test_blend_query_vectors_is_normalised_and_weighted():
    image = [1.0, 0.0]
    text = [0.0, 1.0]
    blended = blend_query_vectors(image, text, alpha=0.5)
    assert pytest.approx(blended[0], abs=1e-6) == blended[1]
    assert pytest.approx(sum(v * v for v in blended), abs=1e-6) == 1.0

    mostly_image = blend_query_vectors(image, text, alpha=0.9)
    assert mostly_image[0] > mostly_image[1]


def test_blend_query_vectors_validates_input():
    with pytest.raises(ValueError):
        blend_query_vectors(None, None)
    with pytest.raises(ValueError):
        blend_query_vectors([1.0], [1.0], alpha=1.5)
    with pytest.raises(ValueError):
        blend_query_vectors([1.0, 0.0], [1.0])
    assert blend_query_vectors([3.0, 4.0], None) == [0.6, 0.8]


# ---------------------------------------------------------------------------
# Filter mapping (the bug that silently returned zero hits)
# ---------------------------------------------------------------------------


def test_product_filter_uses_the_payload_keys_actually_stored():
    qfilter = ProductFilter(
        product_type="Dress", color="Black", target_groups=("Women", "Ladieswear")
    ).to_qdrant()
    keys = {condition.key for condition in qfilter.must}
    assert keys == {"product_type", "color_family", "gender"}
    # The legacy aliases are read-only properties, never stored in Qdrant.
    assert "color_master" not in keys and "target_group" not in keys


# ---------------------------------------------------------------------------
# Service: strategy switch on /search/text
# ---------------------------------------------------------------------------


class FakeEmbedder:
    def __init__(self) -> None:
        self.text_calls: list[str] = []
        self.image_calls: list[int] = []

    def encode_text(self, text: str):
        self.text_calls.append(text)
        return [0.1] * DIM

    def encode_image(self, image_bytes: bytes):
        self.image_calls.append(len(image_bytes))
        return [0.2] * DIM


class FakeRepository:
    """Returns a different ordering per named vector so fusion is observable."""

    def __init__(self) -> None:
        self.image_hits = [_hit("A", 0.90), _hit("B", 0.85), _hit("C", 0.80)]
        self.text_hits = [_hit("C", 0.30), _hit("D", 0.28), _hit("A", 0.25)]
        self.calls: list[str] = []
        self.filters: list[ProductFilter | None] = []
        self.empty_for_filtered = False

    def search_image_vector(self, vector, *, top_k=10, product_filter=None):
        assert len(vector) == DIM
        self.calls.append("image")
        self.filters.append(product_filter)
        if self.empty_for_filtered and product_filter is not None:
            return []
        return list(self.image_hits)[:top_k]

    def search_text_vector(self, vector, *, top_k=10, product_filter=None):
        assert len(vector) == DIM
        self.calls.append("text")
        self.filters.append(product_filter)
        if self.empty_for_filtered and product_filter is not None:
            return []
        return list(self.text_hits)[:top_k]


class FakeProductReranker:
    def __init__(self) -> None:
        self.query = ""
        self.documents: list[str] = []

    def rerank(self, query: str, documents: list[str]) -> list[float]:
        self.query = query
        self.documents = list(documents)
        return [10.0 if "Product B" in document else 1.0 for document in documents]


class FakeAlphaLLM:
    def __init__(self, response: str) -> None:
        self.response = response
        self.messages: list[dict[str, str]] = []
        self.max_new_tokens: int | None = None

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        self.messages = messages
        self.max_new_tokens = max_new_tokens
        assert temperature == 0.0
        return self.response


@pytest.mark.parametrize(
    "strategy,expected_branch,expected_first",
    [("image", "image", "A"), ("text", "text", "C")],
)
def test_text_search_strategy_picks_the_right_vector(strategy, expected_branch, expected_first):
    repository = FakeRepository()
    service = SearchService(repository, FakeEmbedder())
    response = service.search_text("black dress", top_k=3, strategy=strategy)
    assert repository.calls == [expected_branch]
    assert response.results[0].product_id == expected_first


def test_text_search_rrf_strategy_uses_both_vectors():
    repository = FakeRepository()
    service = SearchService(repository, FakeEmbedder())
    response = service.search_text("black dress", top_k=3, strategy="rrf")
    assert sorted(repository.calls) == ["image", "text"]
    # A is 1st in image and 3rd in text; C is 3rd in image and 1st in text.
    assert response.results[0].product_id in {"A", "C"}
    assert {r.product_id for r in response.results} <= {"A", "B", "C", "D"}


def test_unknown_strategy_is_rejected():
    service = SearchService(FakeRepository(), FakeEmbedder())
    with pytest.raises(ValueError):
        service.search_text("x", top_k=3, strategy="nope")


# ---------------------------------------------------------------------------
# Service: hybrid search
# ---------------------------------------------------------------------------


def test_multimodal_requires_at_least_one_signal():
    service = SearchService(FakeRepository(), FakeEmbedder())
    with pytest.raises(Exception) as exc:
        service.search_multimodal(query=None, image_bytes=None)
    assert getattr(exc.value, "code", "") == "empty_query"


def test_multimodal_image_and_text_runs_two_branches_and_explains():
    repository = FakeRepository()
    embedder = FakeEmbedder()
    service = SearchService(repository, embedder)

    response = service.search_multimodal(
        query="but in black",
        image_bytes=_png_bytes(),
        content_type="image/png",
        top_k=3,
        mode="rrf",
    )

    assert response.mode == "rrf"
    assert response.has_image is True
    assert len(embedder.text_calls) == 1 and len(embedder.image_calls) == 1
    # Both branches search the IMAGE vector: image->image and text->image.
    assert repository.calls == ["image", "image"]
    assert response.evidence
    assert set(response.evidence[0].ranks) <= {"image", "text"}


def test_multimodal_blend_mode_does_one_search():
    repository = FakeRepository()
    service = SearchService(repository, FakeEmbedder())
    response = service.search_multimodal(
        query="in black",
        image_bytes=_png_bytes(),
        content_type="image/png",
        top_k=3,
        mode="blend",
        alpha=0.8,
    )
    assert response.mode == "blend"
    assert response.alpha == 0.8
    assert response.alpha_source == "request"
    assert repository.calls == ["image"]  # single fused query vector


def test_multimodal_explicit_blend_uses_llm_alpha_when_omitted():
    repository = FakeRepository()
    llm = FakeAlphaLLM('{"alpha": 0.72}')
    settings = Settings(multimodal_llm_alpha_enabled=True)
    service = SearchService(repository, FakeEmbedder(), settings=settings, fusion_llm=llm)

    response = service.search_multimodal(
        query="same dress but grey",
        image_bytes=_png_bytes(),
        content_type="image/png",
        top_k=3,
        mode="blend",
    )

    assert response.mode == "blend"
    assert response.alpha == 0.72
    assert response.alpha_source == "llm"
    assert repository.calls == ["image"]


def test_multimodal_reranker_promotes_a_wider_blend_candidate():
    repository = FakeRepository()
    reranker = FakeProductReranker()
    settings = Settings(product_reranker_enabled=True, product_reranker_prefetch=3)
    service = SearchService(repository, FakeEmbedder(), settings=settings, reranker=reranker)

    response = service.search_multimodal(
        query="same dress but grey",
        image_bytes=_png_bytes(),
        content_type="image/png",
        top_k=2,
        mode="blend",
    )

    assert repository.calls == ["image"]
    assert reranker.query == "same dress but grey"
    assert len(reranker.documents) == 3
    assert response.reranked is True
    assert response.results[0].product_id == "B"
    assert response.evidence[0].reranker_score == 10.0


def test_multimodal_auto_mode_uses_blend_for_an_image_edit():
    repository = FakeRepository()
    service = SearchService(repository, FakeEmbedder())

    response = service.search_multimodal(
        query="same dress but grey", image_bytes=_png_bytes(), content_type="image/png", top_k=3
    )

    assert response.mode == "blend"
    assert repository.calls == ["image"]


def test_multimodal_auto_blend_uses_a_bounded_llm_alpha():
    repository = FakeRepository()
    llm = FakeAlphaLLM('{"alpha": 0.95}')
    settings = Settings(
        multimodal_llm_alpha_enabled=True,
        multimodal_llm_alpha_min=0.25,
        multimodal_llm_alpha_max=0.85,
        multimodal_llm_alpha_max_new_tokens=24,
    )
    service = SearchService(repository, FakeEmbedder(), settings=settings, fusion_llm=llm)

    response = service.search_multimodal(
        query="same dress but grey", image_bytes=_png_bytes(), content_type="image/png", top_k=3
    )

    assert response.mode == "blend"
    assert response.alpha == 0.85
    assert response.alpha_source == "llm"
    assert llm.max_new_tokens == 24
    assert repository.calls == ["image"]


def test_multimodal_auto_blend_falls_back_when_llm_output_is_invalid():
    settings = Settings(multimodal_llm_alpha_enabled=True, search_blend_alpha=0.6)
    service = SearchService(
        FakeRepository(), FakeEmbedder(), settings=settings, fusion_llm=FakeAlphaLLM("not json")
    )

    response = service.search_multimodal(
        query="same dress but grey", image_bytes=_png_bytes(), content_type="image/png", top_k=3
    )

    assert response.alpha == 0.6
    assert response.alpha_source == "default"


def test_multimodal_auto_blend_reads_alpha_from_a_truncated_json_response():
    settings = Settings(multimodal_llm_alpha_enabled=True)
    service = SearchService(
        FakeRepository(),
        FakeEmbedder(),
        settings=settings,
        fusion_llm=FakeAlphaLLM('{"alpha": 0.42, "reason":'),
    )

    response = service.search_multimodal(
        query="replace this dress with a black jacket",
        image_bytes=_png_bytes(),
        content_type="image/png",
        top_k=3,
    )

    assert response.alpha == 0.42
    assert response.alpha_source == "llm"


def test_multimodal_auto_mode_uses_rrf_for_an_independent_text_query():
    repository = FakeRepository()
    service = SearchService(repository, FakeEmbedder())

    response = service.search_multimodal(
        query="show related fashion items",
        image_bytes=_png_bytes(),
        content_type="image/png",
        top_k=3,
        mode="auto",
    )

    assert response.mode == "rrf"
    assert repository.calls == ["image", "image"]
def test_multimodal_image_only_keeps_native_scores():
    repository = FakeRepository()
    service = SearchService(repository, FakeEmbedder())
    response = service.search_multimodal(
        image_bytes=_png_bytes(), content_type="image/png", top_k=2
    )
    assert response.mode == "image_only"
    assert response.results[0].score == 0.9  # raw cosine, not an RRF score


def test_multimodal_relaxes_a_filter_that_matches_nothing():
    repository = FakeRepository()
    repository.empty_for_filtered = True
    service = SearchService(repository, FakeEmbedder())

    response = service.search_multimodal(
        query="dress",
        top_k=3,
        product_filter=ProductFilter(color="Turquoise"),
    )
    assert response.filter_relaxed is True
    assert response.total > 0
    assert repository.filters[0] is not None and repository.filters[-1] is None


def test_multimodal_rejects_an_unknown_mode():
    service = SearchService(FakeRepository(), FakeEmbedder())
    with pytest.raises(ValueError):
        service.search_multimodal(query="x", mode="magic")


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------


@pytest.fixture
def client():
    repository = FakeRepository()
    embedder = FakeEmbedder()
    app.dependency_overrides[dependencies.get_product_repository] = lambda: repository
    app.dependency_overrides[dependencies.get_embedding_service] = lambda: embedder
    with TestClient(app) as test_client:
        test_client.repository = repository  # type: ignore[attr-defined]
        yield test_client
    app.dependency_overrides.clear()


def test_endpoint_accepts_image_plus_text(client):
    response = client.post(
        "/api/v1/search/multimodal",
        files={"file": ("q.png", _png_bytes(), "image/png")},
        data={"query": "but in black", "top_k": "3", "mode": "rrf"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["has_image"] is True
    assert body["mode"] == "rrf"
    assert body["evidence"][0]["ranks"]


def test_endpoint_accepts_text_only(client):
    response = client.post("/api/v1/search/multimodal", data={"query": "black dress", "top_k": "2"})
    assert response.status_code == 200
    assert response.json()["has_image"] is False


def test_endpoint_rejects_an_empty_request(client):
    response = client.post("/api/v1/search/multimodal", data={"top_k": "5"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "empty_query"


def test_endpoint_is_documented(client):
    operation = app.openapi()["paths"]["/api/v1/search/multimodal"]["post"]
    assert operation["tags"] == ["Search"]
    assert "400" in operation["responses"]
