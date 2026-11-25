"""Unit tests for semantic routing and the routing evaluation harness (no model needed)."""
from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path

import pytest

from ai.rag.core.query_router import CHITCHAT, MIXED, POLICY, PRODUCT
from ai.rag.core.semantic_router import SemanticRouter, load_route_exemplars, split_clauses
from ai.rag.retrieval.sparse_retriever import fold_accents

PROJECT_ROOT = Path(__file__).resolve().parents[3]

_TOPICS = {
    PRODUCT: ("vay", "ao", "quan", "dress"),
    POLICY: ("doi tra", "bao hanh", "giao hang", "phi"),
    CHITCHAT: ("chao", "cam on", "hello"),
}


class KeywordEmbedder:
    """One dimension per topic, counting its words (accent-insensitive); counts calls."""

    def __init__(self) -> None:
        self.calls = 0

    def encode_query(self, text: str) -> list[float]:
        self.calls += 1
        folded = fold_accents(text.lower())
        counts = [
            float(sum(bool(re.search(rf"\b{word}\b", folded)) for word in words))
            for words in _TOPICS.values()
        ]
        return [*counts, 0.1]


class BrokenEmbedder:
    def encode_query(self, text: str) -> list[float]:
        raise RuntimeError("model not loaded")


EXEMPLARS = {
    PRODUCT: ["váy đen ngắn", "áo khoác"],
    POLICY: ["đổi trả thế nào", "phí giao hàng"],
    CHITCHAT: ["xin chào", "hello"],
}


@pytest.mark.parametrize(
    ("query", "route"),
    [
        ("Tìm váy dự tiệc", PRODUCT),
        ("bảo hành bao lâu", POLICY),
        ("doi tra nhu the nao", POLICY),
        ("chào shop nhé", CHITCHAT),
    ],
)
def test_nearest_route(query: str, route: str) -> None:
    assert SemanticRouter(KeywordEmbedder(), EXEMPLARS).decide(query).route == route


def test_clauses_with_different_intents_make_mixed() -> None:
    # No "mixed" examples at all: only the clause votes can produce it.
    decision = SemanticRouter(KeywordEmbedder(), EXEMPLARS).decide(
        "Tìm váy màu đỏ, phí giao hàng bao nhiêu?"
    )
    assert decision.route == MIXED
    assert [vote for _, vote, _ in decision.clauses] == [PRODUCT, POLICY]


def test_clauses_are_never_scored_as_mixed() -> None:
    exemplars = {**EXEMPLARS, MIXED: ["váy đen, phí giao hàng"]}
    decision = SemanticRouter(KeywordEmbedder(), exemplars).decide(
        "Tìm váy màu đỏ, phí giao hàng bao nhiêu?"
    )
    assert all(MIXED not in scores for _, _, scores in decision.clauses)
    assert decision.route == MIXED


def test_short_fragments_do_not_vote() -> None:
    clauses = split_clauses("Váy đen, size M, giao hàng mấy ngày?", min_words=3)
    assert clauses == ["giao hàng mấy ngày"]


def test_examples_are_embedded_once_with_accent_free_copies() -> None:
    embedder = KeywordEmbedder()
    router = SemanticRouter(embedder, {PRODUCT: ["váy đen"], CHITCHAT: ["hello"]})
    router.warm_up()
    assert embedder.calls == 3  # "váy đen", "vay den", "hello" (already accent-free)
    router.plan("hello")
    router.plan("váy xanh")
    assert embedder.calls == 5  # one per message, examples not re-embedded


def test_plan_searches_the_message_as_typed() -> None:
    plan = SemanticRouter(KeywordEmbedder(), EXEMPLARS).plan("Tìm váy màu đỏ, phí giao hàng bao nhiêu?")
    assert plan.planner == "semantic"
    assert plan.product_queries == plan.policy_queries == ("Tìm váy màu đỏ, phí giao hàng bao nhiêu?",)


def test_embedder_failure_falls_back_to_rules() -> None:
    plan = SemanticRouter(BrokenEmbedder(), EXEMPLARS).plan("hàng giảm giá có đổi trả không")
    assert plan.planner == "rules"
    assert plan.route == POLICY


def test_load_route_exemplars_rejects_unknown_routes(tmp_path: Path) -> None:
    path = tmp_path / "examples.json"
    path.write_text(json.dumps({"routes": {"shopping": ["x"]}}), encoding="utf-8")
    with pytest.raises(ValueError):
        load_route_exemplars(path)


def test_chat_uses_semantic_router_when_configured(monkeypatch) -> None:
    from backend.app.api import dependencies
    from backend.app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "rag_query_planner", "semantic")
    monkeypatch.setattr(dependencies, "get_knowledge_embedder", KeywordEmbedder)
    dependencies.get_semantic_router.cache_clear()
    try:
        planner = dependencies.get_query_planner(llm=None)
        assert isinstance(planner, SemanticRouter)
        assert planner is dependencies.get_query_planner(llm=None)  # built once, cached
        assert planner.plan("chào shop nhé").route == CHITCHAT
    finally:
        dependencies.get_semantic_router.cache_clear()


def test_chat_uses_hybrid_planner_when_configured(monkeypatch) -> None:
    from ai.rag.core.query_router import HybridQueryPlanner
    from backend.app.api import dependencies
    from backend.app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "rag_query_planner", "hybrid")
    monkeypatch.setattr(dependencies, "get_knowledge_embedder", KeywordEmbedder)
    dependencies.get_semantic_router.cache_clear()
    try:
        planner = dependencies.get_query_planner(llm=None)
        assert isinstance(planner, HybridQueryPlanner)
        # A chitchat message is answered by routing alone: the (missing) LLM is not called.
        assert planner.plan("chào shop nhé").route == CHITCHAT
    finally:
        dependencies.get_semantic_router.cache_clear()


def test_shipped_examples_cover_every_route() -> None:
    exemplars = load_route_exemplars(PROJECT_ROOT / "data" / "routing" / "route_exemplars.json")
    assert set(exemplars) == {PRODUCT, POLICY, MIXED, CHITCHAT}
    assert all(len(texts) >= 10 for texts in exemplars.values())


# --- evaluation harness ---------------------------------------------------------------


def _load_harness():
    path = PROJECT_ROOT / "evaluation" / "rag" / "run_routing_eval.py"
    spec = importlib.util.spec_from_file_location("routing_eval_harness", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    # Register before exec: @dataclass resolves annotations through sys.modules.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


harness = _load_harness()


def _prediction(gold: str, predicted: str, planner: str = "semantic", seconds: float = 0.1):
    item = harness.LabelledQuery(id=f"{gold}-{predicted}", query="q", route=gold, source="s")
    return harness.Prediction(item, predicted, planner, seconds)


def test_summary_metrics() -> None:
    predictions = [
        _prediction(POLICY, POLICY),
        _prediction(POLICY, MIXED),  # wrong, but covered: nothing is left unsearched
        _prediction(MIXED, POLICY),  # wrong and not covered: the product half is lost
        _prediction(PRODUCT, PRODUCT, planner="rules"),
    ]
    summary = harness.summarize("semantic", predictions)
    assert summary["accuracy"] == 0.5
    assert summary["coverage"] == 0.75
    assert summary["fallback_rate"] == 0.25
    assert summary["per_route"][POLICY] == {"precision": 0.5, "recall": 0.5, "f1": 0.5, "support": 2}
    assert summary["per_route"][MIXED]["recall"] == 0.0
    assert summary["confusion"][MIXED][POLICY] == 1


def test_leak_check_ignores_case_accents_and_punctuation() -> None:
    dataset = [harness.LabelledQuery("A", "Chính sách đổi trả thế nào?", POLICY, "s")]
    assert harness.find_leaks(dataset, ["chinh sach doi tra the nao"]) == dataset
    assert harness.find_leaks(dataset, ["đổi trả"]) == []


def test_shipped_dataset_has_no_leaks_and_valid_labels() -> None:
    dataset = harness.load_dataset(
        harness.DEFAULT_KNOWLEDGE, harness.DEFAULT_PRODUCTS, harness.DEFAULT_ROUTING, unaccented=True
    )
    exemplars = load_route_exemplars(PROJECT_ROOT / "data" / "routing" / "route_exemplars.json")
    examples = [*harness.planner_example_queries(), *(t for ts in exemplars.values() for t in ts)]
    assert harness.find_leaks(dataset, examples) == []
    assert {item.route for item in dataset} == {PRODUCT, POLICY, MIXED, CHITCHAT}
