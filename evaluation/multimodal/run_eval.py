"""Product retrieval evaluation: text, image and hybrid queries.

Answers one question with numbers instead of opinions: *does a change to the retrieval
strategy actually help?* Run it before and after a change, or use ``--compare`` to run
several strategies in one go and print them side by side.

Relevance
---------
A retrieved product counts as relevant when its SKU is in the query's ``relevant_skus``
**or** when its payload matches every key of ``relevant_attributes`` (weak labels derived
from the catalog, so the set scales to the full catalog without hand labelling).
The size of the relevant set is computed by scanning the collection once, which makes
Recall@k meaningful rather than a guess.

Metrics: hit_rate@k, recall@k, precision@k, MRR@k, nDCG@k.

Examples
--------
    # before/after on the same strategy
    python evaluation/multimodal/run_eval.py --strategy image --top-k 10

    # the comparison that matters: legacy text-to-text vs text-to-image vs RRF
    python evaluation/multimodal/run_eval.py --compare --report

    # hybrid fusion modes on the image+text queries
    python evaluation/multimodal/run_eval.py --compare-hybrid --images-root .

Requires a running Qdrant with an indexed `product_embeddings`, and the embedding model
(torch/open_clip). Image and hybrid queries are skipped with a warning when the referenced
image file is missing; the report states how many queries were skipped.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import Settings, get_settings  # noqa: E402
from database.vector.product_repository import ProductFilter, ProductVectorRepository  # noqa: E402
from database.vector.qdrant_client import get_qdrant_client  # noqa: E402

DEFAULT_QUERIES = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "product_queries.json"
DEFAULT_REPORT_DIR = PROJECT_ROOT / "evaluation" / "reports"

TEXT_STRATEGIES = ("text", "image", "rrf")
HYBRID_MODES = ("rrf", "weighted", "blend")


# ---------------------------------------------------------------------------
# Catalog view (to resolve relevance and count the relevant set)
# ---------------------------------------------------------------------------


@dataclass
class Catalog:
    """Every payload currently indexed, keyed by SKU."""

    by_sku: dict[str, dict[str, Any]] = field(default_factory=dict)

    @classmethod
    def from_qdrant(cls, repository: ProductVectorRepository, *, batch: int = 256) -> "Catalog":
        client = repository._client  # noqa: SLF001 - evaluation tooling, not production code
        catalog = cls()
        offset = None
        while True:
            points, offset = client.scroll(
                collection_name=repository.collection_name,
                limit=batch,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for point in points:
                payload = point.payload or {}
                sku = str(payload.get("sku") or point.id)
                catalog.by_sku[sku] = payload
            if offset is None:
                break
        return catalog

    def matching(self, attributes: dict[str, str]) -> set[str]:
        """SKUs whose payload matches every attribute (case-insensitive)."""
        if not attributes:
            return set()
        found = set()
        for sku, payload in self.by_sku.items():
            if all(
                str(payload.get(key, "")).strip().lower() == str(value).strip().lower()
                for key, value in attributes.items()
            ):
                found.add(sku)
        return found

    def relevant_set(self, query: dict) -> set[str]:
        explicit = {str(s) for s in query.get("relevant_skus", [])}
        derived = self.matching(query.get("relevant_attributes", {}))
        relevant = explicit | derived
        if query.get("exclude_self") and query.get("image"):
            relevant.discard(_sku_from_image(query["image"]))
        return relevant


def _sku_from_image(image_path: str) -> str:
    return Path(image_path).stem


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------


@dataclass
class QueryResult:
    query_id: str
    query_type: str
    label: str
    retrieved: list[str]
    relevant: set[str]
    scores: list[float] = field(default_factory=list)
    skipped: str | None = None

    @property
    def relevant_ranks(self) -> list[int]:
        return [i for i, sku in enumerate(self.retrieved, start=1) if sku in self.relevant]

    @property
    def hit(self) -> bool:
        return bool(self.relevant_ranks)

    @property
    def first_relevant_rank(self) -> int | None:
        ranks = self.relevant_ranks
        return ranks[0] if ranks else None

    @property
    def reciprocal_rank(self) -> float:
        rank = self.first_relevant_rank
        return 1.0 / rank if rank else 0.0

    @property
    def precision(self) -> float:
        return len(self.relevant_ranks) / len(self.retrieved) if self.retrieved else 0.0

    @property
    def recall(self) -> float:
        if not self.relevant:
            return 0.0
        return len(self.relevant_ranks) / min(len(self.relevant), max(len(self.retrieved), 1))

    @property
    def ndcg(self) -> float:
        """Binary-gain nDCG: rewards putting relevant items near the top."""
        if not self.relevant or not self.retrieved:
            return 0.0
        dcg = sum(1.0 / math.log2(rank + 1) for rank in self.relevant_ranks)
        ideal_hits = min(len(self.relevant), len(self.retrieved))
        idcg = sum(1.0 / math.log2(rank + 1) for rank in range(1, ideal_hits + 1))
        return dcg / idcg if idcg else 0.0


def summarize(results: list[QueryResult], top_k: int) -> dict[str, float | int | None]:
    scored = [r for r in results if not r.skipped]
    if not scored:
        return {"queries": 0, "skipped": len(results)}
    ranks = [r.first_relevant_rank for r in scored if r.first_relevant_rank]
    return {
        "queries": len(scored),
        "skipped": len(results) - len(scored),
        "top_k": top_k,
        f"hit_rate@{top_k}": round(sum(r.hit for r in scored) / len(scored), 4),
        f"recall@{top_k}": round(statistics.fmean(r.recall for r in scored), 4),
        f"precision@{top_k}": round(statistics.fmean(r.precision for r in scored), 4),
        f"mrr@{top_k}": round(statistics.fmean(r.reciprocal_rank for r in scored), 4),
        f"ndcg@{top_k}": round(statistics.fmean(r.ndcg for r in scored), 4),
        "mean_rank_first_hit": round(statistics.fmean(ranks), 2) if ranks else None,
        "misses": sum(1 for r in scored if not r.hit),
    }


# ---------------------------------------------------------------------------
# Running one configuration
# ---------------------------------------------------------------------------


def build_filter(spec: dict | None) -> ProductFilter | None:
    if not spec:
        return None
    from backend.app.services.query_understanding_service import GENDER_TO_TARGET_GROUPS

    product_filter = ProductFilter(
        product_type=spec.get("product_type"),
        color=spec.get("color"),
        target_groups=GENDER_TO_TARGET_GROUPS.get(str(spec.get("gender", "")).lower(), ()),
        pattern=spec.get("pattern"),
    )
    return None if product_filter.is_empty() else product_filter


def run_configuration(
    queries: list[dict],
    catalog: Catalog,
    service,
    *,
    label: str,
    top_k: int,
    strategy: str,
    hybrid_mode: str,
    alpha: float | None,
    images_root: Path,
    use_filters: bool,
) -> list[QueryResult]:
    results: list[QueryResult] = []

    for query in queries:
        query_id = query.get("id", "")
        query_type = query.get("type", "text")
        relevant = catalog.relevant_set(query)
        result = QueryResult(
            query_id=query_id, query_type=query_type, label=label, retrieved=[], relevant=relevant
        )

        image_bytes = None
        if query.get("image"):
            image_path = images_root / query["image"]
            if not image_path.is_file():
                result.skipped = f"missing image {image_path}"
                results.append(result)
                continue
            image_bytes = image_path.read_bytes()

        if not relevant:
            result.skipped = "no relevant product in the indexed catalog"
            results.append(result)
            continue

        product_filter = build_filter(query.get("filter")) if use_filters else None
        fetch_k = top_k + (1 if query.get("exclude_self") else 0)

        try:
            if query_type == "text" and not product_filter:
                response = service.search_text(query["query"], top_k=fetch_k, strategy=strategy)
                hits = [(r.product_id, r.score) for r in response.results]
            else:
                response = service.search_multimodal(
                    query=query.get("query"),
                    image_bytes=image_bytes,
                    content_type="image/jpeg",
                    top_k=fetch_k,
                    mode=hybrid_mode,
                    alpha=alpha,
                    product_filter=product_filter,
                    relax_filter_if_empty=False,
                    text_strategy=strategy,
                )
                hits = [(r.product_id, r.score) for r in response.results]
        except Exception as exc:  # noqa: BLE001 - one bad query must not kill the run
            result.skipped = f"error: {exc}"
            results.append(result)
            continue

        if query.get("exclude_self") and query.get("image"):
            own = _sku_from_image(query["image"])
            hits = [h for h in hits if h[0] != own]

        hits = hits[:top_k]
        result.retrieved = [sku for sku, _ in hits]
        result.scores = [score for _, score in hits]
        results.append(result)

    return results


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------


def print_summary(label: str, summary: dict) -> None:
    print(f"\n=== {label} ===")
    print(json.dumps(summary, ensure_ascii=False))


def print_per_query(results: list[QueryResult], show: int = 0) -> None:
    for r in results:
        if r.skipped:
            print(f"SKIP {r.query_id:5s} {r.skipped}")
            continue
        flag = "OK  " if r.hit else "MISS"
        print(
            f"{flag} {r.query_id:5s} [{r.query_type:6s}] rank={r.first_relevant_rank or '-':>3} "
            f"recall={r.recall:.2f} ndcg={r.ndcg:.2f} relevant={len(r.relevant)} "
            f"top={r.retrieved[:show] if show else ''}"
        )


def comparison_table(summaries: dict[str, dict], top_k: int) -> str:
    metrics = [
        f"hit_rate@{top_k}",
        f"recall@{top_k}",
        f"precision@{top_k}",
        f"mrr@{top_k}",
        f"ndcg@{top_k}",
        "misses",
    ]
    header = "| Metric | " + " | ".join(summaries) + " |"
    sep = "| --- |" + " --- |" * len(summaries)
    lines = [header, sep]
    for metric in metrics:
        row = [str(summaries[label].get(metric, "-")) for label in summaries]
        lines.append(f"| {metric} | " + " | ".join(row) + " |")
    return "\n".join(lines)


def write_report(
    summaries: dict[str, dict],
    per_config: dict[str, list[QueryResult]],
    context: dict,
    top_k: int,
) -> tuple[Path, Path]:
    DEFAULT_REPORT_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    json_path = DEFAULT_REPORT_DIR / f"product_retrieval_{stamp}.json"
    md_path = DEFAULT_REPORT_DIR / f"product_retrieval_{stamp}.md"

    json_path.write_text(
        json.dumps(
            {
                "context": context,
                "summaries": summaries,
                "results": {
                    label: [
                        {
                            "id": r.query_id,
                            "type": r.query_type,
                            "skipped": r.skipped,
                            "relevant_count": len(r.relevant),
                            "retrieved": r.retrieved,
                            "scores": r.scores,
                            "first_relevant_rank": r.first_relevant_rank,
                            "recall": round(r.recall, 4),
                            "ndcg": round(r.ndcg, 4),
                        }
                        for r in results
                    ]
                    for label, results in per_config.items()
                },
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    lines = [
        "# Product retrieval evaluation",
        "",
        f"- Run at: {context['run_at']}",
        f"- Collection: {context['collection']} ({context['indexed_products']} products)",
        f"- Embedding model: {context['model']}",
        f"- top_k: {top_k}",
        "",
        "## Comparison",
        "",
        comparison_table(summaries, top_k),
        "",
        "## Per query (first configuration)",
        "",
        "| ID | Type | Rank of first hit | Recall | nDCG | Retrieved |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    first_label = next(iter(per_config))
    for r in per_config[first_label]:
        if r.skipped:
            lines.append(f"| {r.query_id} | {r.query_type} | SKIP | - | - | {r.skipped} |")
            continue
        lines.append(
            f"| {r.query_id} | {r.query_type} | {r.first_relevant_rank or 'MISS'} | "
            f"{r.recall:.2f} | {r.ndcg:.2f} | {', '.join(r.retrieved[:5])} |"
        )
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path, md_path


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def build_service(settings: Settings):
    from backend.app.services.embedding_service import build_embedding_service
    from backend.app.services.retrieval_service import SearchService

    repository = ProductVectorRepository(get_qdrant_client(), settings)
    return SearchService(repository, build_embedding_service(), settings), repository


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate product retrieval quality.")
    parser.add_argument("--queries", default=str(DEFAULT_QUERIES))
    parser.add_argument("--images-root", default=".", help="Folder that contains anh_san_pham/.")
    parser.add_argument("--top-k", type=int, default=10)
    parser.add_argument("--strategy", default=None, choices=list(TEXT_STRATEGIES),
                        help="Text strategy (default: SEARCH_TEXT_STRATEGY).")
    parser.add_argument("--hybrid-mode", default="rrf", choices=list(HYBRID_MODES))
    parser.add_argument("--alpha", type=float, default=None, help="Image weight for mode=blend.")
    parser.add_argument("--no-filters", action="store_true", help="Ignore the queries' filter field.")
    parser.add_argument("--types", default="", help="Comma-separated subset: text,image,hybrid.")
    parser.add_argument("--compare", action="store_true",
                        help="Run text/image/rrf text strategies side by side.")
    parser.add_argument("--compare-hybrid", action="store_true",
                        help="Run rrf/weighted/blend on the hybrid queries side by side.")
    parser.add_argument("--show", type=int, default=3, help="Show the first N retrieved SKUs.")
    parser.add_argument("--report", action="store_true", help="Write JSON + Markdown reports.")
    args = parser.parse_args()

    settings = get_settings()
    payload = json.loads(Path(args.queries).read_text(encoding="utf-8"))
    queries = payload["queries"]
    if args.types:
        wanted = {t.strip() for t in args.types.split(",") if t.strip()}
        queries = [q for q in queries if q.get("type", "text") in wanted]

    service, repository = build_service(settings)
    catalog = Catalog.from_qdrant(repository)
    if not catalog.by_sku:
        print(
            f"Collection '{repository.collection_name}' is empty. Index the catalog first:\n"
            "  python scripts/index_products.py --csv <catalog.csv> --images-root <folder>"
        )
        return

    images_root = Path(args.images_root)
    configurations: list[tuple[str, str, str, float | None]] = []
    if args.compare:
        configurations = [(f"text_strategy={s}", s, args.hybrid_mode, args.alpha) for s in TEXT_STRATEGIES]
    elif args.compare_hybrid:
        configurations = [
            (f"hybrid={m}" + (f"@{args.alpha or settings.search_blend_alpha}" if m == "blend" else ""),
             args.strategy or settings.search_text_strategy, m, args.alpha)
            for m in HYBRID_MODES
        ]
    else:
        strategy = args.strategy or settings.search_text_strategy
        configurations = [
            (f"text={strategy}, hybrid={args.hybrid_mode}", strategy, args.hybrid_mode, args.alpha)
        ]

    summaries: dict[str, dict] = {}
    per_config: dict[str, list[QueryResult]] = {}
    for label, strategy, hybrid_mode, alpha in configurations:
        results = run_configuration(
            queries,
            catalog,
            service,
            label=label,
            top_k=args.top_k,
            strategy=strategy,
            hybrid_mode=hybrid_mode,
            alpha=alpha,
            images_root=images_root,
            use_filters=not args.no_filters,
        )
        summaries[label] = summarize(results, args.top_k)
        per_config[label] = results
        print_summary(label, summaries[label])
        print_per_query(results, show=args.show)

    if len(summaries) > 1:
        print("\n" + comparison_table(summaries, args.top_k))

    context = {
        "run_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "collection": repository.collection_name,
        "indexed_products": len(catalog.by_sku),
        "model": settings.embedding_model_name,
        "queries_file": str(args.queries),
    }
    if args.report:
        json_path, md_path = write_report(summaries, per_config, context, args.top_k)
        print(f"\nreports written:\n  {json_path}\n  {md_path}")


if __name__ == "__main__":
    main()
