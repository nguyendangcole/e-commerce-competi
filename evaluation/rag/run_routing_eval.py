"""Routing evaluation for /chat: keyword rules vs semantic (e5) vs LLM (Qwen) planner.

Dataset - every message has one gold route:

* ``data/evaluation/rag/knowledge_questions.json``   the 22 handbook questions -> policy
* ``data/evaluation/retrieval/product_queries.json`` its text queries          -> product
* ``data/evaluation/rag/routing_queries.json``       mixed, chitchat, Vietnamese product
  queries, and policy questions that name a product ("áo bị phai màu có bảo hành không")

Metrics

* accuracy, macro-F1, per-route precision / recall / F1, confusion matrix
* coverage - the predicted route searches every source the gold route needs. Policy
  predicted as mixed is covered (one extra search, nothing missing); mixed predicted as
  policy is not (the product half of the question goes unanswered).
* latency - mean / p50 / p95 seconds per message; semantic examples are embedded first.
* fallback - share of plans that came from the keyword rules instead of the router.

The script refuses to run when a message equals a semantic-routing example or an LLM
few-shot example (compared lowercased and accent-folded): that would score memorisation.

Examples
--------
    python evaluation/rag/run_routing_eval.py                       # rules + semantic
    python evaluation/rag/run_routing_eval.py --unaccented --report # + accent-free copies
    python evaluation/rag/run_routing_eval.py --routers llm --limit 10   # slow on CPU
    python evaluation/rag/run_routing_eval.py --mock                # hashing embedder
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from collections import Counter, defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.rag.core.query_router import (  # noqa: E402
    ROUTES,
    LLMQueryPlanner,
    RuleBasedRouter,
    route_branches,
)
from ai.rag.core.semantic_router import SemanticRouter, load_route_exemplars  # noqa: E402
from ai.rag.generation.prompts import planner_example_queries  # noqa: E402
from ai.rag.retrieval.sparse_retriever import fold_accents, has_diacritics  # noqa: E402
from backend.app.core.config import Settings, get_settings  # noqa: E402

DATA_DIR = PROJECT_ROOT / "data" / "evaluation"
DEFAULT_KNOWLEDGE = DATA_DIR / "rag" / "knowledge_questions.json"
DEFAULT_PRODUCTS = DATA_DIR / "retrieval" / "product_queries.json"
DEFAULT_ROUTING = DATA_DIR / "rag" / "routing_queries.json"
DEFAULT_REPORT_DIR = PROJECT_ROOT / "evaluation" / "reports"
ROUTERS = ("rules", "semantic", "llm")


@dataclass(frozen=True)
class LabelledQuery:
    id: str
    query: str
    route: str
    source: str


@dataclass
class Prediction:
    item: LabelledQuery
    predicted: str
    planner: str
    seconds: float
    detail: str = ""

    @property
    def correct(self) -> bool:
        return self.predicted == self.item.route

    @property
    def covered(self) -> bool:
        return route_branches(self.item.route) <= route_branches(self.predicted)


# ---------------------------------------------------------------------------
# Dataset
# ---------------------------------------------------------------------------


def _read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def load_dataset(
    knowledge: Path, products: Path, routing: Path, *, unaccented: bool = False
) -> list[LabelledQuery]:
    items = [
        LabelledQuery(q["id"], q["question"], "policy", "knowledge_questions")
        for q in _read(knowledge)["questions"]
    ]
    items += [
        LabelledQuery(q["id"], q["query"], "product", "product_queries")
        for q in _read(products)["queries"]
        if q.get("type") == "text"
    ]
    items += [
        LabelledQuery(q["id"], q["query"], q["route"], "routing_queries")
        for q in _read(routing)["queries"]
    ]
    bad = [item.id for item in items if item.route not in ROUTES]
    if bad:
        raise ValueError(f"Unknown gold route for {bad}; expected one of {ROUTES}")
    if unaccented:
        # The same questions typed without diacritics, as customers often do in chat.
        items += [
            LabelledQuery(f"{i.id}-nd", fold_accents(i.query), i.route, f"{i.source} (unaccented)")
            for i in items
            if has_diacritics(i.query)
        ]
    return items


def _key(text: str) -> str:
    return " ".join(fold_accents(text).casefold().split()).strip(" ?!.")


def find_leaks(dataset: Sequence[LabelledQuery], examples: Iterable[str]) -> list[LabelledQuery]:
    """Evaluation messages identical to a routing / few-shot example."""
    seen = {_key(example) for example in examples}
    return [item for item in dataset if _key(item.query) in seen]


# ---------------------------------------------------------------------------
# Running and scoring
# ---------------------------------------------------------------------------


def run_router(name: str, router, dataset: Sequence[LabelledQuery]) -> list[Prediction]:
    predictions = []
    for item in dataset:
        started = time.perf_counter()
        plan = router.plan(item.query)
        seconds = time.perf_counter() - started
        detail = ""
        if name == "semantic" and plan.route != item.route:
            decision = router.decide(item.query)
            detail = " ".join(f"{r}={s:.3f}" for r, s in decision.scores.items())
            for clause, vote, _ in decision.clauses:
                detail += f" | {clause!r}->{vote or '?'}"
        predictions.append(Prediction(item, plan.route, plan.planner, seconds, detail))
    return predictions


def _f1(precision: float, recall: float) -> float:
    return 2 * precision * recall / (precision + recall) if precision + recall else 0.0


def summarize(name: str, predictions: Sequence[Prediction]) -> dict:
    n = len(predictions)
    gold = Counter(p.item.route for p in predictions)
    predicted = Counter(p.predicted for p in predictions)
    hits = Counter(p.item.route for p in predictions if p.correct)

    per_route = {}
    for route in ROUTES:
        precision = hits[route] / predicted[route] if predicted[route] else 0.0
        recall = hits[route] / gold[route] if gold[route] else 0.0
        per_route[route] = {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(_f1(precision, recall), 4),
            "support": gold[route],
        }
    scored = [route for route in ROUTES if gold[route]]

    confusion: dict[str, dict[str, int]] = {r: {c: 0 for c in ROUTES} for r in ROUTES}
    by_source: dict[str, list[bool]] = defaultdict(list)
    for p in predictions:
        confusion[p.item.route][p.predicted] += 1
        by_source[p.item.source].append(p.correct)

    seconds = sorted(p.seconds for p in predictions)
    return {
        "router": name,
        "queries": n,
        "accuracy": round(sum(p.correct for p in predictions) / n, 4) if n else 0.0,
        "macro_f1": round(statistics.mean(per_route[r]["f1"] for r in scored), 4) if scored else 0.0,
        "coverage": round(sum(p.covered for p in predictions) / n, 4) if n else 0.0,
        "fallback_rate": round(sum(p.planner != name for p in predictions) / n, 4) if n else 0.0,
        "latency_mean_s": round(statistics.mean(seconds), 4) if seconds else 0.0,
        "latency_p50_s": round(seconds[len(seconds) // 2], 4) if seconds else 0.0,
        "latency_p95_s": round(seconds[min(n - 1, int(0.95 * n))], 4) if seconds else 0.0,
        "per_route": per_route,
        "accuracy_by_source": {
            source: round(sum(flags) / len(flags), 4) for source, flags in sorted(by_source.items())
        },
        "confusion": confusion,
    }


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------


def comparison_table(summaries: Sequence[dict]) -> list[str]:
    lines = [
        "| Router | Accuracy | Macro-F1 | Coverage | Mixed recall | Fallback | Latency p50 (s) | p95 (s) |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for s in summaries:
        lines.append(
            f"| {s['router']} | {s['accuracy']:.3f} | {s['macro_f1']:.3f} | {s['coverage']:.3f} "
            f"| {s['per_route']['mixed']['recall']:.3f} | {s['fallback_rate']:.3f} "
            f"| {s['latency_p50_s']:.3f} | {s['latency_p95_s']:.3f} |"
        )
    return lines


def to_markdown(summaries: Sequence[dict], predictions: dict[str, list[Prediction]], context: dict) -> str:
    lines = ["# Routing evaluation (/chat)", ""]
    lines += [f"- {key}: {value}" for key, value in context.items()]
    lines += ["", "## Comparison", "", *comparison_table(summaries)]
    for s in summaries:
        lines += ["", f"## {s['router']}", "", "| Route | Precision | Recall | F1 | Support |",
                  "| --- | --- | --- | --- | --- |"]
        for route, m in s["per_route"].items():
            lines.append(f"| {route} | {m['precision']:.3f} | {m['recall']:.3f} | {m['f1']:.3f} | {m['support']} |")
        lines += ["", "Accuracy by source: " + ", ".join(f"{k} {v:.3f}" for k, v in s["accuracy_by_source"].items())]
        lines += ["", "Confusion (rows = gold, columns = predicted):", "",
                  "| gold \\ pred | " + " | ".join(ROUTES) + " |", "| --- |" + " --- |" * len(ROUTES)]
        for gold_route, row in s["confusion"].items():
            lines.append(f"| {gold_route} | " + " | ".join(str(row[r]) for r in ROUTES) + " |")
        errors = [p for p in predictions[s["router"]] if not p.correct]
        if errors:
            lines += ["", "| ID | Message | Gold | Predicted | Detail |", "| --- | --- | --- | --- | --- |"]
            for p in errors:
                lines.append(
                    f"| {p.item.id} | {p.item.query} | {p.item.route} | {p.predicted} | {p.detail} |"
                )
    return "\n".join(lines) + "\n"


def build_router(name: str, settings: Settings, *, mock: bool):
    if name == "rules":
        return RuleBasedRouter()
    if name == "semantic":
        if mock:
            from ai.rag.embeddings.text_embedder import HashingTextEmbedder

            embedder = HashingTextEmbedder(settings=settings)
        else:
            from ai.rag.embeddings.text_embedder import build_text_embedder

            embedder = build_text_embedder(settings)
        path = Path(settings.rag_route_exemplars_path)
        router = SemanticRouter(
            embedder,
            load_route_exemplars(path if path.is_absolute() else PROJECT_ROOT / path),
            top_k=settings.rag_semantic_top_k,
            margin=settings.rag_semantic_margin,
        )
        router.warm_up()
        return router
    from backend.app.services.llm_service import build_llm_service

    return LLMQueryPlanner(
        build_llm_service(settings),
        num_queries=settings.rag_multi_query_count,
        max_new_tokens=settings.rag_planner_max_new_tokens,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare /chat routers on labelled messages.")
    parser.add_argument("--routers", default="rules,semantic", help=f"Comma list of {ROUTERS}.")
    parser.add_argument("--unaccented", action="store_true", help="Add accent-free copies.")
    parser.add_argument("--limit", type=int, default=None, help="First N messages only.")
    parser.add_argument("--mock", action="store_true", help="Semantic router on the hashing embedder.")
    parser.add_argument("--top-k", type=int, default=None, help="Override RAG_SEMANTIC_TOP_K.")
    parser.add_argument("--margin", type=float, default=None, help="Override RAG_SEMANTIC_MARGIN.")
    parser.add_argument("--errors", action="store_true", help="Print every misrouted message.")
    parser.add_argument("--report", action="store_true", help="Write JSON + Markdown to evaluation/reports/.")
    args = parser.parse_args()

    names = [n.strip() for n in args.routers.split(",") if n.strip()]
    unknown = set(names) - set(ROUTERS)
    if unknown:
        parser.error(f"unknown routers {sorted(unknown)}; choose from {ROUTERS}")

    settings = get_settings()
    overrides = {
        k: v
        for k, v in (("rag_semantic_top_k", args.top_k), ("rag_semantic_margin", args.margin))
        if v is not None
    }
    if overrides:
        settings = settings.model_copy(update=overrides)

    dataset = load_dataset(DEFAULT_KNOWLEDGE, DEFAULT_PRODUCTS, DEFAULT_ROUTING, unaccented=args.unaccented)
    if args.limit:
        dataset = dataset[: args.limit]

    exemplar_path = Path(settings.rag_route_exemplars_path)
    exemplars = load_route_exemplars(
        exemplar_path if exemplar_path.is_absolute() else PROJECT_ROOT / exemplar_path
    )
    leaks = find_leaks(dataset, [*planner_example_queries(), *(t for ts in exemplars.values() for t in ts)])
    if leaks:
        sys.exit("Evaluation messages equal to routing / few-shot examples: "
                 + ", ".join(f"{i.id} {i.query!r}" for i in leaks))

    counts = Counter(item.route for item in dataset)
    print(f"{len(dataset)} messages: " + ", ".join(f"{r}={counts[r]}" for r in ROUTES))

    summaries, predictions = [], {}
    for name in names:
        router = build_router(name, settings, mock=args.mock)
        predictions[name] = run_router(name, router, dataset)
        summaries.append(summarize(name, predictions[name]))

    print()
    print("\n".join(comparison_table(summaries)))
    for s in summaries:
        per_route = "  ".join(f"{r} F1={m['f1']:.2f} (n={m['support']})" for r, m in s["per_route"].items())
        print(f"\n{s['router']}: {per_route}")
        print("  by source: " + ", ".join(f"{k} {v:.2f}" for k, v in s["accuracy_by_source"].items()))
        errors = [p for p in predictions[s["router"]] if not p.correct]
        if args.errors:
            for p in errors:
                print(f"  {p.item.id:8s} {p.item.route:8s} -> {p.predicted:8s} {p.item.query}  {p.detail}")

    if args.report:
        context = {
            "run_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "messages": len(dataset),
            "unaccented_copies": args.unaccented,
            "embedding_model": "hashing (mock)" if args.mock else settings.knowledge_embedding_model,
            "semantic_top_k": settings.rag_semantic_top_k,
            "semantic_margin": settings.rag_semantic_margin,
            "llm_model": settings.llm_model_name if "llm" in names else "-",
        }
        DEFAULT_REPORT_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        json_path = DEFAULT_REPORT_DIR / f"routing_eval_{stamp}.json"
        md_path = DEFAULT_REPORT_DIR / f"routing_eval_{stamp}.md"
        json_path.write_text(
            json.dumps(
                {
                    "context": context,
                    "summaries": summaries,
                    "predictions": {
                        name: [
                            {
                                "id": p.item.id,
                                "query": p.item.query,
                                "gold": p.item.route,
                                "predicted": p.predicted,
                                "planner": p.planner,
                                "seconds": round(p.seconds, 4),
                            }
                            for p in preds
                        ]
                        for name, preds in predictions.items()
                    },
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        md_path.write_text(to_markdown(summaries, predictions, context), encoding="utf-8")
        print(f"\nreports written:\n  {json_path}\n  {md_path}")


if __name__ == "__main__":
    main()
