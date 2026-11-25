"""Fusion algorithms for hybrid (image + text) product retrieval.

Pure functions only: no Qdrant, no torch, no FastAPI. Everything here is unit-testable and
reusable by the service layer, the evaluation harness and notebooks.

Why fusion is needed at all
---------------------------
FashionSigLIP is a dual encoder: text and image are projected into one space, but the two
modalities still occupy **separate cones** of that space (the well-known *modality gap*).
Practical consequence measured on any CLIP-family model:

    cosine(text_query, product_image)  typically 0.10 - 0.35
    cosine(query_image, product_image) typically 0.60 - 0.90

So a naive `score_img + score_txt` lets the image branch decide everything and the text
branch becomes decoration. Three ways out, all implemented below:

1. `reciprocal_rank_fusion` - uses **ranks only**, so it is invariant to the scale of each
   branch. This is the safe default for combining branches of different modalities.
2. `weighted_score_fusion` - normalises each branch first (min-max or z-score), then takes
   a weighted sum. Keeps "how far ahead" information, but needs tuning.
3. `blend_query_vectors` - fuses on the *query* side instead: one vector, one search.
   This is the classic zero-shot composed-image-retrieval trick ("this photo, but black").
"""
from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable, TypeVar

T = TypeVar("T")

DEFAULT_RRF_K = 60


@dataclass
class FusedItem:
    """One item after fusion, with the evidence that produced its position.

    `contributions` maps branch name -> (rank, raw_score), which is what makes a hybrid
    result explainable: "this product was #2 in the image branch and #4 in the text
    branch", instead of an opaque fused number.
    """

    key: str
    score: float
    contributions: dict[str, tuple[int, float]] = field(default_factory=dict)
    payload: Any = None

    @property
    def branches(self) -> list[str]:
        return sorted(self.contributions)

    def rank_in(self, branch: str) -> int | None:
        hit = self.contributions.get(branch)
        return hit[0] if hit else None


def reciprocal_rank_fusion(
    branches: Mapping[str, Sequence[T]],
    *,
    key: Callable[[T], str],
    score: Callable[[T], float] = lambda item: 0.0,
    weights: Mapping[str, float] | None = None,
    k: int = DEFAULT_RRF_K,
    limit: int | None = None,
) -> list[FusedItem]:
    """Reciprocal Rank Fusion: ``score(d) = Σ_branch w_b / (k + rank_b(d))``.

    `branches` maps a branch name to its ranked result list (best first). Only the *rank*
    of an item matters, which is exactly why RRF is immune to the modality gap - a text
    branch scoring 0.22 and an image branch scoring 0.81 contribute on equal footing.

    `k` (default 60, the value from the original Cormack et al. paper) damps the influence
    of the very top ranks; a smaller k makes the fusion more winner-takes-all.
    """
    weights = weights or {}
    fused: dict[str, FusedItem] = {}

    for branch_name, results in branches.items():
        weight = float(weights.get(branch_name, 1.0))
        if weight == 0.0:
            continue
        for rank, item in enumerate(results, start=1):
            item_key = key(item)
            entry = fused.get(item_key)
            if entry is None:
                entry = FusedItem(key=item_key, score=0.0, payload=item)
                fused[item_key] = entry
            entry.score += weight / (k + rank)
            entry.contributions[branch_name] = (rank, float(score(item)))

    ordered = sorted(fused.values(), key=lambda e: (-e.score, e.key))
    return ordered[:limit] if limit else ordered


def normalize_scores(scores: Sequence[float], *, method: str = "minmax") -> list[float]:
    """Map raw similarity scores onto a comparable 0..1 (or z) scale.

    `minmax` is bounded and intuitive but collapses when a branch returns near-identical
    scores; `zscore` keeps the spread but is unbounded. Both are computed **per branch**,
    which is the whole point: it removes the modality-dependent offset.
    """
    values = [float(s) for s in scores]
    if not values:
        return []

    if method == "zscore":
        mean = sum(values) / len(values)
        variance = sum((v - mean) ** 2 for v in values) / len(values)
        std = math.sqrt(variance)
        if std < 1e-12:
            return [0.0] * len(values)
        return [(v - mean) / std for v in values]

    if method != "minmax":
        raise ValueError(f"Unknown normalisation method {method!r}; use 'minmax' or 'zscore'")

    low, high = min(values), max(values)
    if high - low < 1e-12:
        return [1.0] * len(values)
    return [(v - low) / (high - low) for v in values]


def weighted_score_fusion(
    branches: Mapping[str, Sequence[T]],
    *,
    key: Callable[[T], str],
    score: Callable[[T], float],
    weights: Mapping[str, float] | None = None,
    method: str = "minmax",
    limit: int | None = None,
) -> list[FusedItem]:
    """Normalise each branch, then take a weighted sum of the normalised scores.

    An item missing from a branch contributes 0 from that branch (not a penalty), so an
    item found by both branches naturally outranks one found by a single branch.
    """
    weights = weights or {}
    fused: dict[str, FusedItem] = {}

    for branch_name, results in branches.items():
        weight = float(weights.get(branch_name, 1.0))
        if weight == 0.0 or not results:
            continue
        raw = [score(item) for item in results]
        normalised = normalize_scores(raw, method=method)
        for rank, (item, raw_score, norm_score) in enumerate(zip(results, raw, normalised), start=1):
            item_key = key(item)
            entry = fused.get(item_key)
            if entry is None:
                entry = FusedItem(key=item_key, score=0.0, payload=item)
                fused[item_key] = entry
            entry.score += weight * norm_score
            entry.contributions[branch_name] = (rank, float(raw_score))

    ordered = sorted(fused.values(), key=lambda e: (-e.score, e.key))
    return ordered[:limit] if limit else ordered


def blend_query_vectors(
    image_vector: Sequence[float] | None,
    text_vector: Sequence[float] | None,
    *,
    alpha: float = 0.6,
) -> list[float]:
    """Query-side fusion: ``normalize(alpha * v_image + (1 - alpha) * v_text)``.

    Used for "this photo, but <modification>" queries. Both inputs are assumed L2-normalised
    (the encoders guarantee it), and the result is re-normalised so cosine stays meaningful.

    `alpha` is the weight of the image: 0.7-0.8 when the photo defines the silhouette and
    the text only nudges (colour, material), 0.3-0.5 when the text is the real intent. It
    is a *soft* constraint - if a requirement must be respected exactly (colour, gender),
    use a payload filter instead, not a smaller alpha.
    """
    if image_vector is None and text_vector is None:
        raise ValueError("blend_query_vectors needs at least one of image_vector/text_vector")
    if not 0.0 <= alpha <= 1.0:
        raise ValueError(f"alpha must be in [0, 1], got {alpha}")

    if text_vector is None:
        return _l2_normalize(list(image_vector or []))
    if image_vector is None:
        return _l2_normalize(list(text_vector))

    if len(image_vector) != len(text_vector):
        raise ValueError(
            f"Vector dimensions differ: image={len(image_vector)}, text={len(text_vector)}"
        )

    blended = [alpha * a + (1.0 - alpha) * b for a, b in zip(image_vector, text_vector)]
    return _l2_normalize(blended)


def _l2_normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector))
    if norm < 1e-12:
        return vector
    return [v / norm for v in vector]


def dedupe_keep_best(items: Iterable[FusedItem]) -> list[FusedItem]:
    """Keep the highest-scoring occurrence of each key, preserving order."""
    best: dict[str, FusedItem] = {}
    for item in items:
        current = best.get(item.key)
        if current is None or item.score > current.score:
            best[item.key] = item
    return sorted(best.values(), key=lambda e: (-e.score, e.key))
