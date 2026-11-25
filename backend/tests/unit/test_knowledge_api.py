"""Unit tests for the knowledge retrieval endpoint (AI-20).

Fakes stand in for the text encoder and Qdrant, so the suite runs without Docker and
without model weights.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.app.api import dependencies
from backend.app.core.config import Settings
from backend.app.main import app
from backend.app.services.knowledge_service import KnowledgeSearchService, UnavailableTextEmbedder
from database.vector.knowledge_repository import KnowledgeFilter, KnowledgeHit

DIM = 768
PATH = "/api/v1/search/knowledge"


def _payload(chunk_id: str, section_id: str, content_type: str = "text") -> dict:
    return {
        "chunk_id": chunk_id,
        "doc_id": "moda-policy-v1",
        "doc_title": "So tay chinh sach MODA Store",
        "source": "so_tay_chinh_sach_cua_hang.pdf",
        "section_id": section_id,
        "section_title": "Thoi han doi tra",
        "heading_path": ["So tay chinh sach", "2. Chinh sach doi tra", f"{section_id} Thoi han doi tra"],
        "content_type": content_type,
        "content": "Hang nguyen gia: 30 ngay.",
        "char_count": 25,
    }


class FakeEmbedder:
    def __init__(self) -> None:
        self.queries: list[str] = []

    @property
    def dimension(self) -> int:
        return DIM

    def encode_query(self, text: str):
        self.queries.append(text)
        return [0.1] * DIM

    def encode_passages(self, texts):
        return [[0.1] * DIM for _ in texts]


class FakeRepository:
    def __init__(
        self,
        hits: list[KnowledgeHit],
        sparse_hits: list[KnowledgeHit] | None = None,
        *,
        has_sparse: bool = True,
    ) -> None:
        self._hits = hits
        self._sparse_hits = list(hits) if sparse_hits is None else sparse_hits
        self._has_sparse = has_sparse
        self.last_filter: KnowledgeFilter | None = None
        self.last_top_k: int | None = None
        self.last_threshold: float | None = None
        self.sparse_calls: list[dict] = []
        self.dense_calls = 0

    def has_sparse_vector(self) -> bool:
        return self._has_sparse

    def search(self, vector, *, top_k=5, knowledge_filter=None, score_threshold=None):
        assert len(vector) == DIM
        self.dense_calls += 1
        self.last_filter = knowledge_filter
        self.last_top_k = top_k
        self.last_threshold = score_threshold
        return list(self._hits)[:top_k]

    def search_sparse(self, indices, values, *, top_k=5, knowledge_filter=None):
        assert len(indices) == len(values) > 0
        self.sparse_calls.append({"top_k": top_k, "filter": knowledge_filter})
        return list(self._sparse_hits)[:top_k]

    def create_collection(self, *, recreate: bool = False) -> bool:
        return True

    def collection_exists(self) -> bool:
        return True

    def upsert_chunks(self, points, *, batch_size: int = 64) -> int:
        return len(list(points))

    def delete_document(self, doc_id: str) -> None:
        pass

    def count(self) -> int:
        return len(self._hits)



class ExplodingRepository:
    def has_sparse_vector(self) -> bool:
        return True

    def search(self, *args, **kwargs):
        raise RuntimeError("Collection `knowledge_chunks` doesn't exist")

    search_sparse = search


@pytest.fixture
def hits() -> list[KnowledgeHit]:
    return [
        KnowledgeHit(point_id="p1", score=0.912345, payload=_payload("moda-policy-v1::2.1#0", "2.1", "table")),
        KnowledgeHit(point_id="p2", score=0.834567, payload=_payload("moda-policy-v1::10#2", "10", "faq")),
    ]


@pytest.fixture
def client(hits):
    repository = FakeRepository(hits)
    embedder = FakeEmbedder()
    app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: repository
    app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: embedder
    with TestClient(app) as test_client:
        test_client.repository = repository  # type: ignore[attr-defined]
        test_client.embedder = embedder  # type: ignore[attr-defined]
        yield test_client
    app.dependency_overrides.clear()


def test_returns_top_k_chunks_with_context(client):
    response = client.post(
        PATH,
        json={"query": "  Hang giam gia co duoc doi tra khong?  ", "top_k": 2, "mode": "dense"},
    )
    assert response.status_code == 200
    body = response.json()

    assert body["query"] == "Hang giam gia co duoc doi tra khong?"  # whitespace normalised
    assert body["total"] == 2
    assert body["collection"] == "knowledge_chunks"

    first = body["results"][0]
    assert first["chunk_id"] == "moda-policy-v1::2.1#0"
    assert first["section_id"] == "2.1"
    assert first["content_type"] == "table"
    assert first["score"] == 0.9123  # cosine in dense mode, rounded to 4 decimals
    assert body["mode"] == "dense"
    assert first["breadcrumb"].endswith("2.1 Thoi han doi tra")
    assert client.embedder.queries == ["Hang giam gia co duoc doi tra khong?"]


def test_filters_are_forwarded_to_qdrant(client):
    response = client.post(
        PATH,
        json={
            "query": "gia giat ao so mi",
            "top_k": 3,
            "doc_id": "moda-policy-v1",
            "section_id": "4.1",
            "content_types": ["table"],
            "score_threshold": 0.3,
            "mode": "dense",
        },
    )
    assert response.status_code == 200
    applied = client.repository.last_filter
    assert applied is not None
    assert applied.doc_id == "moda-policy-v1"
    assert applied.section_id == "4.1"
    assert tuple(applied.content_types) == ("table",)
    assert client.repository.last_top_k == 3
    assert client.repository.last_threshold == 0.3


def test_no_filter_is_sent_when_none_requested(client):
    client.post(PATH, json={"query": "chinh sach bao hanh", "mode": "dense"})
    assert client.repository.last_filter is None
    assert client.repository.last_top_k == 5  # KNOWLEDGE_SEARCH_DEFAULT_TOP_K


# --- hybrid (dense + BM25) ---------------------------------------------------------


def _hit(point: str, section: str, score: float) -> KnowledgeHit:
    return KnowledgeHit(
        point_id=point, score=score, payload=_payload(f"moda-policy-v1::{section}#0", section)
    )


@pytest.fixture
def override():
    """Install a repository / embedder pair for one test, always cleaned up."""

    def install(repository, embedder=None):
        app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: repository
        app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: embedder or FakeEmbedder()
        return TestClient(app)

    yield install
    app.dependency_overrides.clear()


def test_hybrid_mode_fuses_both_branches(override):
    dense = [_hit("a", "10", 0.88), _hit("b", "2.1", 0.85), _hit("c", "4.5", 0.80)]
    sparse = [_hit("d", "8.2", 21.0), _hit("b", "2.1", 12.0)]
    repository = FakeRepository(dense, sparse)
    body = override(repository).post(PATH, json={"query": "trả góp 0%", "top_k": 3, "mode": "hybrid"}).json()

    assert body["mode"] == "hybrid"
    sections = [r["section_id"] for r in body["results"]]
    # 2.1 is in both branches -> first; the BM25-only hit 8.2 makes the top 3.
    assert sections[0] == "2.1"
    assert "8.2" in sections
    first = body["results"][0]
    assert first["score"] == round(2 / 12, 4)  # RRF with KNOWLEDGE_RRF_K = 10
    # both branches get a wider candidate pool than top_k (KNOWLEDGE_HYBRID_PREFETCH)
    assert repository.last_top_k == 20
    assert repository.sparse_calls[0]["top_k"] == 20


def test_hybrid_forwards_filters_to_both_branches(override):
    repository = FakeRepository([_hit("a", "4.1", 0.9)], [_hit("a", "4.1", 9.0)])
    override(repository).post(PATH, json={"query": "giat ao so mi", "section_id": "4.1", "mode": "hybrid"})
    assert repository.last_filter.section_id == "4.1"
    assert repository.sparse_calls[0]["filter"].section_id == "4.1"


def test_hybrid_reranks_rrf_candidate_pool_before_returning_top_k():
    """The cross-encoder can promote a semantically better RRF candidate."""

    class FakeReranker:
        def __init__(self):
            self.query = ""
            self.documents: list[str] = []

        def rerank(self, query, documents):
            self.query = query
            self.documents = list(documents)
            # Section 4.5 is low in RRF (dense-only rank 3), but is the best
            # query/document pair according to the second-stage model.
            return [10.0 if "4.5 Thoi han doi tra" in document else 1.0 for document in documents]

    dense = [_hit("a", "10", 0.88), _hit("b", "2.1", 0.85), _hit("c", "4.5", 0.80)]
    sparse = [_hit("d", "8.2", 21.0), _hit("b", "2.1", 12.0)]
    reranker = FakeReranker()
    settings = Settings(knowledge_reranker_prefetch=4)
    service = KnowledgeSearchService(
        FakeRepository(dense, sparse),
        FakeEmbedder(),
        settings=settings,
        reranker=reranker,
    )

    response = service.search("chinh sach doi tra", top_k=2, mode="hybrid")

    assert reranker.query == "chinh sach doi tra"
    assert len(reranker.documents) == 4
    assert response.results[0].section_id == "4.5"
    assert response.results[0].score == 10.0
    assert response.results[0].rerank_score == 10.0
    assert response.results[0].retrieval_score is not None
    assert response.results[0].dense_rank == 3


def test_sparse_mode_does_not_need_the_embedding_model(override):
    repository = FakeRepository([], [_hit("d", "8.2", 21.0)])
    client = override(repository, UnavailableTextEmbedder("no torch"))
    response = client.post(PATH, json={"query": "tra gop 0%", "mode": "sparse"})

    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "sparse"
    assert body["results"][0]["score"] == 21.0
    assert repository.dense_calls == 0


def test_legacy_collection_without_bm25_falls_back_to_dense(override):
    repository = FakeRepository([_hit("a", "2.1", 0.9)], [], has_sparse=False)
    client = override(repository)
    hybrid = client.post(PATH, json={"query": "doi tra"})
    sparse = client.post(PATH, json={"query": "doi tra", "mode": "sparse"})

    assert hybrid.status_code == 200
    assert hybrid.json()["mode"] == "dense"
    assert repository.sparse_calls == []
    assert sparse.status_code == 503
    assert "--recreate" in sparse.json()["error"]["details"]["hint"]


def test_unknown_mode_is_rejected(client):
    assert client.post(PATH, json={"query": "doi tra", "mode": "bm25"}).status_code == 422


def test_ticket_alias_path_works(client):
    response = client.post("/api/v1/search_knowledge", json={"query": "bao hanh bao lau"})
    assert response.status_code == 200
    assert response.json()["total"] == 2


@pytest.mark.parametrize(
    "body",
    [
        {"query": ""},
        {"query": "   "},
        {"query": "hop le", "top_k": 0},
        {"query": "hop le", "top_k": 50},
        {"top_k": 3},
    ],
)
def test_invalid_requests_are_rejected(client, body):
    assert client.post(PATH, json=body).status_code == 422


def test_missing_collection_returns_503(hits):
    app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: ExplodingRepository()
    app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: FakeEmbedder()
    with TestClient(app) as test_client:
        response = test_client.post(PATH, json={"query": "doi tra"})
    app.dependency_overrides.clear()

    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "collection_not_ready"
    assert "index_knowledge" in error["details"]["hint"]


def test_missing_embedding_model_returns_503():
    app.dependency_overrides[dependencies.get_knowledge_repository] = lambda: FakeRepository([])
    app.dependency_overrides[dependencies.get_knowledge_embedder] = lambda: UnavailableTextEmbedder(
        "transformers not installed"
    )
    with TestClient(app) as test_client:
        response = test_client.post(PATH, json={"query": "doi tra"})
    app.dependency_overrides.clear()

    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "service_unavailable"
    assert error["details"]["setting"] == "KNOWLEDGE_EMBEDDING_IMPL"


def test_endpoint_is_documented_in_swagger():
    schema = app.openapi()
    assert PATH in schema["paths"]
    assert "/api/v1/knowledge/upload" in schema["paths"]
    assert "/api/v1/knowledge/ingest-text" in schema["paths"]
    assert "/api/v1/knowledge/stats" in schema["paths"]
    operation = schema["paths"][PATH]["post"]
    assert operation["tags"] == ["Knowledge Base (RAG)"]
    assert "503" in operation["responses"]
    request_schema = schema["components"]["schemas"]["KnowledgeSearchRequest"]
    assert request_schema["examples"]


def test_ingest_text_endpoint(override):
    repo = FakeRepository([])
    client = override(repo)
    payload = {
        "doc_id": "test-policy",
        "title": "Chính sách thử nghiệm",
        "content": "## 1. Điều khoản\nĐây là nội dung thử nghiệm để kiểm tra tính năng chunking và index tự động.",
        "doc_type": "policy",
    }
    response = client.post("/api/v1/knowledge/ingest-text", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["doc_id"] == "test-policy"
    assert data["chunks_created"] >= 1
    assert len(data["preview_chunks"]) >= 1


def test_upload_document_endpoint(override):
    repo = FakeRepository([])
    client = override(repo)
    sample_md = b"# So tay\n## 1. Huong dan\nNoi dung huong dan su dung he thong."
    files = {"file": ("test_handbook.md", sample_md, "text/markdown")}
    response = client.post(
        "/api/v1/knowledge/upload",
        files=files,
        data={"doc_id": "uploaded-doc", "title": "Uploaded Handbook"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["doc_id"] == "uploaded-doc"
    assert data["chunks_created"] >= 1


def test_knowledge_stats_endpoint(override):
    repo = FakeRepository([_hit("1", "1.1", 0.9)])
    client = override(repo)
    response = client.get("/api/v1/knowledge/stats")
    assert response.status_code == 200
    data = response.json()
    assert data["collection_name"] == "knowledge_chunks"
    assert data["embedding_dimension"] == 768

