"""Hybrid (dense + BM25) fusion for knowledge retrieval.

The two branches score on unrelated scales - cosine similarity in [-1, 1] for the dense
encoder, unbounded BM25 sums for the sparse one - so they are fused by **rank** with
Reciprocal Rank Fusion, the same function the product-side image+text search uses:

    score(d) = w_dense / (k + rank_dense(d)) + w_sparse / (k + rank_sparse(d))

A chunk found by only one branch still competes; one found by both wins. Pure function,
no Qdrant: the service, the offline evaluation and the tests all call this.

Queries typed without Vietnamese diacritics ("doi tra hang giam gia") are common in chat,
and the e5 encoder reads them poorly while BM25 matches them through accent folding.
`dense_weight_for` therefore lowers the dense weight for such queries; it is not set to
zero so an ASCII query BM25 cannot match (e.g. English "return policy") still gets the
dense results. Measured on the 22 handbook questions typed without accents: MRR@5 0.66
(equal weights) -> 0.77 (dense 0.3); accented questions are unaffected.

The service uses k = 10 (KNOWLEDGE_RRF_K), not the textbook 60: over a few dozen chunks
k = 60 is so flat that two mediocre ranks outscore a clear #1 from one branch.
"""
from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Generic, TypeVar

from ai.multimodal.retrieval.multimodal_search import DEFAULT_RRF_K, reciprocal_rank_fusion
from ai.rag.retrieval.sparse_retriever import has_diacritics

T = TypeVar("T")

DENSE = "dense"
SPARSE = "sparse"
SEARCH_MODES = ("hybrid", "dense", "sparse")


@dataclass(frozen=True)
class HybridHit(Generic[T]):
    """One fused result plus where it ranked in each branch (None = not retrieved)."""

    item: T
    score: float
    dense_rank: int | None = None
    dense_score: float | None = None
    sparse_rank: int | None = None
    sparse_score: float | None = None


def dense_weight_for(query: str, settings) -> float:
    """Dense branch weight for this query (lower when typed without diacritics)."""
    if has_diacritics(query):
        return settings.knowledge_dense_weight
    return settings.knowledge_unaccented_dense_weight


def fuse_dense_sparse(
    dense: Sequence[T],
    sparse: Sequence[T],
    *,
    key: Callable[[T], str],
    score: Callable[[T], float],
    k: int = DEFAULT_RRF_K,
    dense_weight: float = 1.0,
    sparse_weight: float = 1.0,
    limit: int | None = None,
) -> list[HybridHit[T]]:
    """RRF over two ranked lists (best first). Keeps the dense item when both have it."""
    fused = reciprocal_rank_fusion(
        {DENSE: dense, SPARSE: sparse},
        key=key,
        score=score,
        weights={DENSE: dense_weight, SPARSE: sparse_weight},
        k=k,
        limit=limit,
    )
    hits: list[HybridHit[T]] = []
    for entry in fused:
        dense_hit = entry.contributions.get(DENSE)
        sparse_hit = entry.contributions.get(SPARSE)
        hits.append(
            HybridHit(
                item=entry.payload,
                score=entry.score,
                dense_rank=dense_hit[0] if dense_hit else None,
                dense_score=dense_hit[1] if dense_hit else None,
                sparse_rank=sparse_hit[0] if sparse_hit else None,
                sparse_score=sparse_hit[1] if sparse_hit else None,
            )
        )
    return hits
