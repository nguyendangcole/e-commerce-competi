"""Semantic routing: send a message to the route whose example messages it resembles most.

    route score   = mean of the top-k cosine similarities between the message and that
                    route's examples (multilingual-e5, "query: " prefix on both sides)
    whole message -> best route
    each clause   -> best of product / policy / chitchat, kept only when it beats the
                     runner-up by `margin`
    union of the sources those routes search -> product | policy | mixed | chitchat

Scoring clauses separately is what finds *mixed* messages. "Quần jean xanh nam, thanh toán
trả góp được không?" may be closest to product as a whole, but its second clause is plainly
a policy question. A message without punctuation can still reach "mixed" through the mixed
examples.

e5 reads Vietnamese typed without diacritics poorly (knowledge dense hit@5 0.591), so every
example is also stored accent-free: an unaccented message meets examples in its own form.

Unlike `LLMQueryPlanner` this writes no query variants: each branch searches the message
as typed. It costs one embedding per clause (tens of milliseconds) instead of an LLM call.
"""
from __future__ import annotations

import json
import logging
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

from ai.rag.core.query_router import (
    MIXED,
    POLICY,
    PRODUCT,
    ROUTES,
    QueryPlan,
    RuleBasedRouter,
    route_branches,
    route_from_branches,
)
from ai.rag.retrieval.sparse_retriever import fold_accents

logger = logging.getLogger("retail_system.ai.rag.router")

_CLAUSE_RE = re.compile(r"[,;.!?\n]+")


def load_route_exemplars(path: str | Path) -> dict[str, list[str]]:
    """Read {"routes": {route: [example, ...]}} and check the route names."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    routes = data.get("routes", data)
    unknown = set(routes) - set(ROUTES)
    if unknown:
        raise ValueError(f"Unknown routes {sorted(unknown)} in {path}; expected {ROUTES}")
    return {route: [str(text) for text in texts] for route, texts in routes.items()}


def split_clauses(text: str, *, min_words: int) -> list[str]:
    """Split on punctuation; fragments shorter than `min_words` carry too little to route."""
    return [c.strip() for c in _CLAUSE_RE.split(text) if len(c.split()) >= min_words]


@dataclass
class RoutingDecision:
    route: str
    scores: dict[str, float]
    # (clause, route it voted for or None when not confident, its scores)
    clauses: list[tuple[str, str | None, dict[str, float]]] = field(default_factory=list)


def _unit(vector: Sequence[float]) -> np.ndarray:
    array = np.asarray(vector, dtype=np.float32)
    norm = float(np.linalg.norm(array))
    return array / norm if norm > 0 else array


def _best(scores: Mapping[str, float]) -> str:
    # Ties go to the earlier route in ROUTES, so the result never depends on dict order.
    return max(scores, key=lambda route: (scores[route], -ROUTES.index(route)))


class SemanticRouter:
    """Embedding-similarity routing over example messages; falls back to keyword rules."""

    def __init__(
        self,
        embedder: Any,
        exemplars: Mapping[str, Sequence[str]],
        *,
        top_k: int = 3,
        margin: float = 0.02,
        min_clause_words: int = 3,
        fallback: RuleBasedRouter | None = None,
    ) -> None:
        self._embedder = embedder
        self._top_k = top_k
        self._margin = margin
        self._min_clause_words = min_clause_words
        self._rules = fallback or RuleBasedRouter()
        self._texts: dict[str, list[str]] = {}
        for route, texts in exemplars.items():
            variants = [v for text in texts for v in (text, fold_accents(text))]
            if variants:
                self._texts[route] = list(dict.fromkeys(variants))  # dedupe, keep order
        self._matrices: dict[str, np.ndarray] | None = None

    def warm_up(self) -> None:
        """Embed the examples now instead of on the first message."""
        self._route_matrices()

    def _route_matrices(self) -> dict[str, np.ndarray]:
        if self._matrices is None:
            self._matrices = {
                route: np.vstack([_unit(self._embedder.encode_query(t)) for t in texts])
                for route, texts in self._texts.items()
            }
        return self._matrices

    def scores(self, text: str, *, exclude: Sequence[str] = ()) -> dict[str, float]:
        query = _unit(self._embedder.encode_query(text))
        result = {}
        for route, matrix in self._route_matrices().items():
            if route in exclude:
                continue
            similarities = matrix @ query
            k = min(self._top_k, len(similarities))
            result[route] = float(np.mean(np.partition(similarities, -k)[-k:]))
        return result

    def decide(self, query: str) -> RoutingDecision:
        scores = self.scores(query)
        branches = set(route_branches(_best(scores)))
        decision = RoutingDecision(route="", scores=scores)

        clauses = split_clauses(query, min_words=self._min_clause_words)
        if len(clauses) > 1:
            for clause in clauses:
                # One clause carries one intent, so "mixed" is not a candidate. Its
                # examples contain product and policy halves and would tie with either,
                # leaving a plain product clause without a confident vote.
                clause_scores = self.scores(clause, exclude=(MIXED,))
                ranked = sorted(clause_scores.values(), reverse=True)
                confident = len(ranked) < 2 or ranked[0] - ranked[1] >= self._margin
                vote = _best(clause_scores) if confident else None
                if vote is not None:
                    branches |= route_branches(vote)
                decision.clauses.append((clause, vote, clause_scores))

        decision.route = route_from_branches(branches)
        return decision

    def plan(self, query: str) -> QueryPlan:
        try:
            route = self.decide(query).route
        except Exception as exc:  # embedder missing (503), model error...
            logger.warning("Semantic routing failed, routing by rules: %s", exc)
            return self._rules.plan(query)
        return QueryPlan(
            query=query,
            route=route,
            product_queries=(query,) if route in (PRODUCT, MIXED) else (),
            policy_queries=(query,) if route in (POLICY, MIXED) else (),
            planner="semantic",
        )
