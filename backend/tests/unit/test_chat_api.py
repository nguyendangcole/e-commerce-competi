"""Unit tests for the Chat & LLM Answer Generation endpoints."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ai.rag.core.query_router import QueryPlan
from ai.rag.generation.prompts import build_knowledge_context, build_product_context
from backend.app.api.dependencies import (
    get_knowledge_service,
    get_llm_service,
    get_query_planner,
    get_search_service,
)
from backend.app.main import app
from backend.app.schemas.knowledge import KnowledgeChunkResult, KnowledgeSearchResponse
from backend.app.schemas.search import ProductResult, TextSearchResponse


class DummySearchService:
    """Returns `items`, or per-query rankings from `by_query`; records every query."""

    def __init__(
        self,
        items: list[ProductResult] | None = None,
        by_query: dict[str, list[ProductResult]] | None = None,
    ) -> None:
        self.items = items or []
        self.by_query = by_query or {}
        self.queries: list[str] = []

    def search_text(self, query: str, *, top_k: int = 10) -> TextSearchResponse:
        self.queries.append(query)
        results = self.by_query.get(query, self.items)[:top_k]
        return TextSearchResponse(query=query, results=results, total=len(results))


class DummyKnowledgeService:
    def __init__(
        self,
        by_query: dict[str, list[KnowledgeChunkResult]] | None = None,
        *,
        rerank_scores: dict[str, float] | None = None,
    ) -> None:
        self.by_query = by_query or {}
        self.queries: list[str] = []
        self.search_rerank_flags: list[bool] = []
        self.rerank_calls: list[tuple[str, list[str]]] = []
        self._rerank_scores = rerank_scores or {}

    @property
    def reranking_enabled(self) -> bool:
        return bool(self._rerank_scores)

    def search(
        self, query: str, *, top_k: int | None = None, rerank: bool = True
    ) -> KnowledgeSearchResponse:
        self.queries.append(query)
        self.search_rerank_flags.append(rerank)
        results = self.by_query.get(query, [])[:top_k]
        return KnowledgeSearchResponse(query=query, results=results, total=len(results))

    def rerank_results(self, query, candidates, *, top_k=None):
        self.rerank_calls.append((query, [candidate.section_id for candidate in candidates]))
        ranked = sorted(
            candidates,
            key=lambda candidate: self._rerank_scores.get(candidate.section_id, 0.0),
            reverse=True,
        )
        return ranked[:top_k]


class DummyLLMService:
    def __init__(self, smalltalk: str = "") -> None:
        self.smalltalk = smalltalk
        self.knowledge: list[dict] = []

    def complete(self, messages, *, max_new_tokens=None, temperature=None) -> str:
        return self.smalltalk

    def generate_answer(
        self,
        query: str,
        products: list[dict] | None = None,
        knowledge_chunks: list[dict] | None = None,
    ) -> str:
        products = products or []
        self.knowledge = knowledge_chunks or []
        if not products and not knowledge_chunks:
            return "I couldn't find a matching product in the current catalog."
        return f"Grounded recommendation for '{query}' with {len(products)} products and {len(self.knowledge)} knowledge chunks."


class StaticPlanner:
    def __init__(self, plan: QueryPlan) -> None:
        self._plan = plan

    def plan(self, query: str) -> QueryPlan:
        return self._plan


def _product(sku: str, name: str = "Dress", score: float = 0.3) -> ProductResult:
    return ProductResult(
        product_id=sku,
        article_id="1",
        name=name,
        product_type="Dress",
        color="Black",
        target_group="Women",
        image_path=f"anh_san_pham/{sku}.jpg",
        score=score,
        description="A great dress.",
    )


def _chunk(section: str, content: str = "Policy content", score: float = 0.8) -> KnowledgeChunkResult:
    return KnowledgeChunkResult(
        chunk_id=f"moda::{section}#0",
        doc_id="moda",
        section_id=section,
        breadcrumb=f"Sổ tay > {section}",
        content=content,
        score=score,
    )


def _plan(route: str, product: tuple[str, ...] = (), policy: tuple[str, ...] = ()) -> StaticPlanner:
    return StaticPlanner(
        QueryPlan(
            query="q",
            route=route,
            product_queries=tuple(product),
            policy_queries=tuple(policy),
            planner="llm",
        )
    )


@pytest.fixture(autouse=True)
def override_llm_service() -> None:
    app.dependency_overrides[get_llm_service] = lambda: DummyLLMService()
    app.dependency_overrides[get_knowledge_service] = lambda: DummyKnowledgeService()
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def sample_products() -> list[ProductResult]:
    return [
        ProductResult(
            product_id="SP02999",
            article_id="942506001",
            name="Honey PU dress",
            product_type="Dress",
            color="Black",
            target_group="Women",
            image_path="anh_san_pham/SP02999.jpg",
            score=0.63,
            description="Short faux leather dress with a tie belt.",
        ),
        ProductResult(
            product_id="SP00001",
            article_id="189616001",
            name="Tina leggings",
            product_type="Leggings/Tights",
            color="Black",
            target_group="Women",
            image_path="anh_san_pham/SP00001.jpg",
            score=0.52,
            description="Soft jersey leggings.",
        ),
    ]


def test_chat_endpoint_success(sample_products: list[ProductResult]) -> None:
    app.dependency_overrides[get_search_service] = lambda: DummySearchService(sample_products)

    client = TestClient(app)
    response = client.post(
        "/api/v1/chat",
        json={"query": "short black leather dress", "top_k": 2},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "short black leather dress"
    assert "Grounded recommendation" in data["answer"]
    assert len(data["products"]) == 2
    assert data["products"][0]["product_id"] == "SP02999"
    assert data["products"][0]["color"] == "Black"
    assert data["plan"]["route"] == "product"
    assert data["sources"] == []


def test_chat_endpoint_empty_results() -> None:
    app.dependency_overrides[get_search_service] = lambda: DummySearchService([])

    client = TestClient(app)
    response = client.post(
        "/api/v1/chat",
        json={"query": "non-existent exotic item", "top_k": 5},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "non-existent exotic item"
    assert "couldn't find a matching product" in data["answer"].lower()
    assert data["products"] == []


def test_underspecified_product_request_returns_clarification_without_retrieval() -> None:
    class ClarificationLLM(DummyLLMService):
        def complete(self, messages, *, max_new_tokens=None, temperature=None) -> str:
            return (
                '{"needs_clarification":true,'
                '"known_slots":{"occasion":"mặc đẹp"},'
                '"missing_slots":["loại trang phục","phong cách"],'
                '"question":"Bạn muốn tìm áo, quần hay váy; và thích phong cách nào?"}'
            )

    search = DummySearchService([_product("SP_SHOULD_NOT_BE_USED")])
    app.dependency_overrides[get_llm_service] = lambda: ClarificationLLM()
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "product", product=("how to look better",)
    )

    data = TestClient(app).post(
        "/api/v1/chat", json={"query": "Tôi muốn mặc đẹp hơn nhưng không biết chọn gì."}
    ).json()

    assert data["products"] == []
    assert search.queries == []
    assert data["clarification"]["reason"] == "missing_product_constraints"
    assert data["clarification"]["known_slots"] == {"occasion": "mặc đẹp"}
    assert data["clarification"]["missing_constraints"] == ["loại trang phục", "phong cách"]
    assert "áo, quần hay váy" in data["answer"]
    assert data["plan"]["planner"].endswith("+clarification_gate")


def test_clarification_gate_uses_llm_decision_not_product_word_rules() -> None:
    class SpecificRequestLLM(DummyLLMService):
        def complete(self, messages, *, max_new_tokens=None, temperature=None) -> str:
            return (
                '{"needs_clarification":false,'
                '"known_slots":{"occasion":"wedding","style":"formal"},'
                '"missing_slots":[],"question":""}'
            )

    search = DummySearchService([_product("SP_FORMAL")])
    app.dependency_overrides[get_llm_service] = lambda: SpecificRequestLLM()
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "product", product=("formal wedding outfit",)
    )

    data = TestClient(app).post(
        "/api/v1/chat", json={"query": "I need something elegant for a wedding."}
    ).json()

    assert data["clarification"] is None
    assert search.queries == ["formal wedding outfit"]


def test_chat_endpoint_validation_errors() -> None:
    client = TestClient(app)

    # Empty query
    res = client.post("/api/v1/chat", json={"query": "   ", "top_k": 5})
    assert res.status_code == 422

    # Invalid top_k (< 1)
    res = client.post("/api/v1/chat", json={"query": "dress", "top_k": 0})
    assert res.status_code == 422

    # Invalid top_k (> 50)
    res = client.post("/api/v1/chat", json={"query": "dress", "top_k": 100})
    assert res.status_code == 422


def test_standalone_llm_generate_endpoint() -> None:
    client = TestClient(app)
    response = client.post(
        "/api/v1/chat/generate",
        json={
            "query": "winter coat",
            "products": [
                {
                    "sku": "SP00100",
                    "name": "Puffer Jacket",
                    "product_type": "Jacket",
                    "color": "Navy",
                }
            ],
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "winter coat"
    assert "Grounded recommendation" in data["answer"]


def test_build_product_context_filters_empty_fields() -> None:
    products = [
        {
            "sku": "SP001",
            "name": "Test Item",
            "color": None,  # Should be ignored
            "material": "",  # Should be ignored
            "pattern": "Solid",
            "vector": [0.1, 0.2],  # Not in whitelist, ignored
            "score": 0.99,  # Should be ignored
        }
    ]

    context = build_product_context(products)
    assert "SKU: SP001" in context
    assert "Name: Test Item" in context
    assert "Pattern: Solid" in context
    assert "Color:" not in context
    assert "Material:" not in context
    assert "vector" not in context
    assert "score" not in context


def test_build_knowledge_context_numbers_excerpts() -> None:
    context = build_knowledge_context(
        [
            {"breadcrumb": "Sổ tay > 2.3", "content": "Không đổi hàng giảm trên 50%."},
            {"section_id": "8.2", "content": "Trả góp 0%."},
        ]
    )
    assert context.startswith("[1] Sổ tay > 2.3\nKhông đổi hàng giảm trên 50%.")
    assert "[2] 8.2\nTrả góp 0%." in context


# --- Routing + RAG-Fusion -------------------------------------------------------------


def test_product_rag_fusion_rewards_agreement_between_queries() -> None:
    a, b, c = _product("SP_A"), _product("SP_B"), _product("SP_C")
    search = DummySearchService(
        by_query={
            "black mini dress": [a, b],
            "short black dress": [c, b],
            "little black dress": [b, a],
        }
    )
    knowledge = DummyKnowledgeService()
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_knowledge_service] = lambda: knowledge
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "product", product=("black mini dress", "short black dress", "little black dress")
    )

    data = TestClient(app).post("/api/v1/chat", json={"query": "váy đen ngắn", "top_k": 2}).json()

    # B is in all three lists, A in two, C in one: fusion ranks by agreement.
    assert [p["product_id"] for p in data["products"]] == ["SP_B", "SP_A"]
    assert search.queries == ["black mini dress", "short black dress", "little black dress"]
    assert knowledge.queries == []  # a product route never searches the handbook
    assert data["products"][0]["score"] < 0.1  # RRF score, not the 0.3 cosine
    assert data["plan"]["planner"] == "llm"


def test_gate_2_adds_one_step_back_query_when_top_3_rankings_disagree() -> None:
    class StepBackLLM(DummyLLMService):
        def complete(self, messages, *, max_new_tokens=None, temperature=None) -> str:
            return '{"product_query":"women black shorts for casual outings","policy_query":""}'

    a, b, c, d, e, f, g = (_product(f"SP_{i}") for i in "ABCDEFG")
    search = DummySearchService(
        by_query={
            "black women shorts for outings": [a, b, c],
            "casual black shorts for women": [d, e, f],
            "women black short pants casual": [g, a, d],
            "women black shorts for casual outings": [a, d, b],
        }
    )
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_knowledge_service] = lambda: DummyKnowledgeService()
    app.dependency_overrides[get_llm_service] = lambda: StepBackLLM()
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "product",
        product=(
            "black women shorts for outings",
            "casual black shorts for women",
            "women black short pants casual",
        ),
    )

    data = TestClient(app).post(
        "/api/v1/chat", json={"query": "quần short nữ màu đen đi chơi", "top_k": 3}
    ).json()

    # No SKU was present in all three initial top-3 lists, so Gate 2 invokes the
    # LLM once and retrieves only the one new Step-back query.
    assert search.queries == [
        "black women shorts for outings",
        "casual black shorts for women",
        "women black short pants casual",
        "women black shorts for casual outings",
    ]
    assert data["plan"]["planner"] == "llm+step_back_gate2"
    assert data["plan"]["step_back_product_queries"] == [
        "women black shorts for casual outings"
    ]


def test_policy_route_searches_handbook_only_and_returns_sources() -> None:
    search = DummySearchService([_product("SP_A")])
    knowledge = DummyKnowledgeService(
        by_query={
            "hàng sale có đổi được không": [_chunk("2.3"), _chunk("2.1")],
            "Chính sách đổi trả hàng giảm giá": [_chunk("2.3"), _chunk("2.2")],
        }
    )
    llm = DummyLLMService()
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_knowledge_service] = lambda: knowledge
    app.dependency_overrides[get_llm_service] = lambda: llm
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "policy", policy=("hàng sale có đổi được không", "Chính sách đổi trả hàng giảm giá")
    )

    data = TestClient(app).post("/api/v1/chat", json={"query": "hàng sale có đổi được không"}).json()

    assert search.queries == []
    assert data["products"] == []
    assert data["sources"][0]["section_id"] == "2.3"  # found by both queries
    assert {s["section_id"] for s in data["sources"]} == {"2.1", "2.2", "2.3"}
    # The LLM saw the excerpts in the same order as `sources`, so [n] == sources[n-1].
    assert [k["section_id"] for k in llm.knowledge] == [s["section_id"] for s in data["sources"]]


def test_policy_rag_fusion_is_reranked_once_against_the_original_question() -> None:
    knowledge = DummyKnowledgeService(
        by_query={
            "rewrite one": [_chunk("2.1"), _chunk("2.2")],
            "rewrite two": [_chunk("2.2"), _chunk("2.3")],
        },
        rerank_scores={"2.3": 10.0, "2.1": 1.0, "2.2": 1.0},
    )
    app.dependency_overrides[get_search_service] = lambda: DummySearchService()
    app.dependency_overrides[get_knowledge_service] = lambda: knowledge
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "policy", policy=("rewrite one", "rewrite two")
    )

    data = TestClient(app).post("/api/v1/chat", json={"query": "original question"}).json()

    assert knowledge.search_rerank_flags == [False, False]
    assert knowledge.rerank_calls == [("original question", ["2.2", "2.1", "2.3"])]
    assert data["sources"][0]["section_id"] == "2.3"


def test_mixed_route_searches_both_sources() -> None:
    search = DummySearchService([_product("SP_A")])
    knowledge = DummyKnowledgeService(by_query={"trả góp": [_chunk("8.2")]})
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_knowledge_service] = lambda: knowledge
    app.dependency_overrides[get_query_planner] = lambda: _plan(
        "mixed", product=("blue jeans",), policy=("trả góp",)
    )

    data = TestClient(app).post(
        "/api/v1/chat", json={"query": "quần jean, trả góp được không"}
    ).json()

    assert search.queries == ["blue jeans"]
    assert knowledge.queries == ["trả góp"]
    assert [p["product_id"] for p in data["products"]] == ["SP_A"]
    assert [s["section_id"] for s in data["sources"]] == ["8.2"]


@pytest.mark.parametrize(
    ("smalltalk", "expected"),
    [("Chào bạn! Mình giúp gì được cho bạn?", "Chào bạn!"), ("", "MODA Store")],
)
def test_chitchat_skips_retrieval(smalltalk: str, expected: str) -> None:
    search = DummySearchService([_product("SP_A")])
    knowledge = DummyKnowledgeService()
    app.dependency_overrides[get_search_service] = lambda: search
    app.dependency_overrides[get_knowledge_service] = lambda: knowledge
    app.dependency_overrides[get_llm_service] = lambda: DummyLLMService(smalltalk=smalltalk)
    app.dependency_overrides[get_query_planner] = lambda: _plan("chitchat")

    data = TestClient(app).post("/api/v1/chat", json={"query": "chào shop"}).json()

    assert expected in data["answer"]
    assert search.queries == [] and knowledge.queries == []
    assert data["products"] == [] and data["sources"] == []
