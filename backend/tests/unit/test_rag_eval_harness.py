"""Unit tests for the knowledge-retrieval evaluation harness."""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

from backend.app.core.config import Settings
from database.vector.knowledge_schemas import KnowledgeChunkPayload

PROJECT_ROOT = Path(__file__).resolve().parents[3]


def _load_harness():
    path = PROJECT_ROOT / "evaluation" / "rag" / "run_eval.py"
    spec = importlib.util.spec_from_file_location("rag_eval_harness", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    # Register before execution so dataclasses can resolve annotations.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


harness = _load_harness()


class FakeEmbedder:
    def encode_passages(self, texts):
        return [[1.0, 0.0] if "dense-first" in text else [0.0, 1.0] for text in texts]

    def encode_query(self, query):  # noqa: ARG002
        return [1.0, 0.0]


class FakeReranker:
    def __init__(self) -> None:
        self.documents: list[str] = []

    def rerank(self, query, documents):  # noqa: ARG002
        self.documents = list(documents)
        return [10.0 if "cross-encoder winner" in document else 1.0 for document in documents]


def _chunk(chunk_id: str, section_id: str, content: str) -> KnowledgeChunkPayload:
    return KnowledgeChunkPayload(
        chunk_id=chunk_id,
        doc_id="policy",
        doc_title="Store policy",
        section_id=section_id,
        section_title=section_id,
        heading_path=["Store policy", section_id],
        content=content,
    )


def test_offline_hybrid_reranker_promotes_a_wider_rrf_candidate():
    """A/B evaluation mirrors the service's wider candidate pool before top-k truncation."""
    chunks = [
        _chunk("policy::1#0", "1", "dense-first irrelevant passage"),
        _chunk("policy::2#0", "2", "cross-encoder winner"),
    ]
    settings = Settings(knowledge_hybrid_prefetch=2, knowledge_reranker_prefetch=2)
    baseline = harness.OfflineRetriever(chunks, FakeEmbedder(), settings, mode="hybrid")
    reranker = FakeReranker()
    reranked = harness.OfflineRetriever(
        chunks,
        FakeEmbedder(),
        settings,
        mode="hybrid",
        reranker=reranker,
    )

    assert baseline.search("absent-token", top_k=1)[0].section_id == "1"
    assert reranked.search("absent-token", top_k=1)[0].section_id == "2"
    assert len(reranker.documents) == 2
    assert "Store policy" in reranker.documents[1]


def test_reranker_comparison_reports_quality_and_latency_deltas():
    baseline = {
        "hit_rate@5": 0.5,
        "recall@5": 0.5,
        "precision@5": 0.5,
        "mrr@5": 0.5,
        "latency_mean_s": 0.1,
        "latency_p50_s": 0.1,
        "latency_p95_s": 0.1,
    }
    reranked = {**baseline, "hit_rate@5": 1.0, "mrr@5": 1.0, "latency_mean_s": 0.3}

    table = harness.reranker_comparison_markdown(baseline, reranked, top_k=5)

    assert "Hybrid + reranker" in table
    assert "hit_rate@5" in table
    assert "+0.5000" in table
