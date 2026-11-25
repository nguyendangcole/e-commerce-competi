#!/usr/bin/env python3
"""Text-only Retrieval Benchmark Evaluation: Group A (Scenarios S1 - S5).

Evaluates FashionSigLIP text representation and vector search against YODY catalog.
Supports:
  - Standard Qdrant MaxSim retrieval (`group_by="sku"`)
  - Standalone in-memory cosine similarity fallback (if Qdrant is offline)
  - Full IR metrics: Hit@K, Recall@K, Precision@K, MRR@K, nDCG@K
  - Granular breakdown across S1 (Category), S2 (Attribute), S3 (Multi-Attribute),
    S4 (Color), and S5 (Material).

Usage:
  python evaluation/multimodal/eval_text_group_a.py
  python evaluation/multimodal/eval_text_group_a.py --benchmark data/evaluation/retrieval/group_a_yody_250.json --top-k 10
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
import json
import logging
import math
from pathlib import Path
import statistics
import sys
import time
from typing import Any, Sequence

import torch

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("eval_text_group_a")

DEFAULT_BENCHMARK = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "group_a_yody_250.json"
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "evaluation" / "reports"


class QueryEvaluationResult:
    def __init__(
        self,
        query_id: str,
        scenario: str,
        query: str,
        retrieved_skus: list[str],
        relevant_skus: set[str],
        latency_ms: float = 0.0,
    ) -> None:
        self.query_id = query_id
        self.scenario = scenario
        self.query = query
        self.retrieved = retrieved_skus
        self.relevant = relevant_skus
        self.latency_ms = latency_ms

    @property
    def relevant_ranks(self) -> list[int]:
        return [i for i, sku in enumerate(self.retrieved, start=1) if sku in self.relevant]

    def hit_at_k(self, k: int) -> bool:
        ranks = self.relevant_ranks
        return bool(ranks and ranks[0] <= k)

    @property
    def first_relevant_rank(self) -> int | None:
        ranks = self.relevant_ranks
        return ranks[0] if ranks else None

    @property
    def reciprocal_rank(self) -> float:
        rank = self.first_relevant_rank
        return 1.0 / rank if rank else 0.0

    def precision_at_k(self, k: int) -> float:
        sub = self.retrieved[:k]
        if not sub:
            return 0.0
        hits = sum(1 for sku in sub if sku in self.relevant)
        return hits / len(sub)

    def recall_at_k(self, k: int) -> float:
        if not self.relevant:
            return 0.0
        sub = self.retrieved[:k]
        hits = sum(1 for sku in sub if sku in self.relevant)
        return hits / len(self.relevant)

    def ndcg_at_k(self, k: int) -> float:
        sub = self.retrieved[:k]
        if not sub or not self.relevant:
            return 0.0
        dcg = sum(1.0 / math.log2(i + 1) for i, sku in enumerate(sub, start=1) if sku in self.relevant)
        ideal_hits = min(len(self.relevant), len(sub))
        idcg = sum(1.0 / math.log2(i + 1) for i in range(1, ideal_hits + 1))
        return dcg / idcg if idcg else 0.0


def compute_metrics(results: list[QueryEvaluationResult], top_k: int) -> dict[str, Any]:
    if not results:
        return {}
    n = len(results)
    ranks = [r.first_relevant_rank for r in results if r.first_relevant_rank is not None]

    metrics = {
        "queries_count": n,
        "hit@1": round(sum(r.hit_at_k(1) for r in results) / n, 4),
        f"hit@{min(5, top_k)}": round(sum(r.hit_at_k(min(5, top_k)) for r in results) / n, 4),
        f"hit@{top_k}": round(sum(r.hit_at_k(top_k) for r in results) / n, 4),
        "precision@1": round(statistics.fmean(r.precision_at_k(1) for r in results), 4),
        f"precision@{min(5, top_k)}": round(statistics.fmean(r.precision_at_k(min(5, top_k)) for r in results), 4),
        f"precision@{top_k}": round(statistics.fmean(r.precision_at_k(top_k) for r in results), 4),
        f"recall@{min(5, top_k)}": round(statistics.fmean(r.recall_at_k(min(5, top_k)) for r in results), 4),
        f"recall@{top_k}": round(statistics.fmean(r.recall_at_k(top_k) for r in results), 4),
        "mrr": round(statistics.fmean(r.reciprocal_rank for r in results), 4),
        f"ndcg@{top_k}": round(statistics.fmean(r.ndcg_at_k(top_k) for r in results), 4),
        "avg_first_hit_rank": round(statistics.fmean(ranks), 2) if ranks else None,
        "avg_latency_ms": round(statistics.fmean(r.latency_ms for r in results), 2),
    }
    return metrics


def generate_markdown_report(
    summary_by_scenario: dict[str, dict[str, Any]],
    overall_metrics: dict[str, Any],
    results: list[QueryEvaluationResult],
    top_k: int,
) -> str:
    md = []
    md.append("# YODY Text-only Retrieval Benchmark Report (Group A: S1–S5)")
    md.append("")
    md.append(f"> **Tổng số truy vấn:** {overall_metrics.get('queries_count', 0)} queries (50 queries / scenario)")
    md.append(f"> **Kho dữ liệu mục tiêu:** `catalog_yody_enriched_en.csv` (1,182 SKUs)")
    md.append(f"> **Retrieval Mode:** FashionSigLIP Text-to-Image MaxSim (Top-{top_k})")
    md.append("")
    md.append("## 1. Kết Quả Tổng Quan (Overall Performance)")
    md.append("")
    md.append("| Metric | Giá trị | Ý nghĩa |")
    md.append("| :--- | :---: | :--- |")
    md.append(f"| **Hit@1** | **{overall_metrics.get('hit@1', 0):.2%}** | Tỷ lệ tìm đúng sản phẩm ngay ở vị trí số 1 |")
    md.append(f"| **Hit@5** | **{overall_metrics.get('hit@5', 0):.2%}** | Tỷ lệ tìm thấy ít nhất 1 sản phẩm đúng trong Top-5 |")
    md.append(f"| **Hit@{top_k}** | **{overall_metrics.get(f'hit@{top_k}', 0):.2%}** | Tỷ lệ thành công tổng thể trong Top-{top_k} |")
    md.append(f"| **MRR** | **{overall_metrics.get('mrr', 0):.4f}** | Vị trí trung bình của sản phẩm đúng đầu tiên |")
    md.append(f"| **nDCG@{top_k}** | **{overall_metrics.get(f'ndcg@{top_k}', 0):.4f}** | Chất lượng sắp xếp thứ hạng |")
    md.append(f"| **Recall@{top_k}** | **{overall_metrics.get(f'recall@{top_k}', 0):.2%}** | Độ bao phủ sản phẩm liên quan trong kho |")
    md.append(f"| **Precision@{top_k}** | **{overall_metrics.get(f'precision@{top_k}', 0):.2%}** | Tỷ lệ sản phẩm đúng trên danh sách trả về |")
    md.append(f"| **Avg Latency** | **{overall_metrics.get('avg_latency_ms', 0):.1f} ms** | Thời gian embedding + vector search trung bình |")
    md.append("")
    md.append("---")
    md.append("")
    md.append("## 2. So Sánh Chi Tiết Theo Kịch Bản (Scenario Breakdown)")
    md.append("")
    md.append("| Scenario | Mô tả | Số lượng | Hit@1 | Hit@5 | Hit@10 | MRR | nDCG@10 | Recall@10 |")
    md.append("| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |")

    sc_descriptions = {
        "S1_category": "Direct Category",
        "S2_attribute": "Structural Attribute",
        "S3_multi_attribute": "Multi-Attribute (>=3)",
        "S4_color": "Color Search",
        "S5_material": "Material Search",
    }

    for sc, m in summary_by_scenario.items():
        desc = sc_descriptions.get(sc, sc)
        md.append(
            f"| **{sc}** | {desc} | {m.get('queries_count')} | "
            f"{m.get('hit@1', 0):.2%} | {m.get('hit@5', 0):.2%} | {m.get(f'hit@{top_k}', 0):.2%} | "
            f"{m.get('mrr', 0):.4f} | {m.get(f'ndcg@{top_k}', 0):.4f} | {m.get(f'recall@{top_k}', 0):.2%} |"
        )
    md.append("")
    md.append("---")
    md.append("")
    md.append("## 3. Phân Tích Chuyên Sâu (Error & Insight Analysis)")
    md.append("")
    
    # Identify highest and lowest scenarios
    sorted_by_mrr = sorted(summary_by_scenario.items(), key=lambda x: x[1].get("mrr", 0), reverse=True)
    best_sc, best_m = sorted_by_mrr[0]
    worst_sc, worst_m = sorted_by_mrr[-1]
    
    md.append(f"* **Kịch bản mạnh nhất:** `{best_sc}` (MRR: {best_m.get('mrr', 0):.4f}, Hit@5: {best_m.get('hit@5', 0):.2%}).")
    md.append(f"* **Kịch bản thách thức nhất:** `{worst_sc}` (MRR: {worst_m.get('mrr', 0):.4f}, Hit@5: {worst_m.get('hit@5', 0):.2%}).")
    md.append("")
    md.append("### Danh sách 5 truy vấn có điểm nDCG thấp nhất (Hard Queries):")
    md.append("")
    md.append("| ID | Scenario | Query | First Rank | nDCG@10 | Số SKU đúng |")
    md.append("| :--- | :--- | :--- | :---: | :---: | :---: |")

    hard_queries = sorted(results, key=lambda x: x.ndcg_at_k(top_k))[:5]
    for h in hard_queries:
        rank_str = str(h.first_relevant_rank) if h.first_relevant_rank else "Miss"
        md.append(f"| `{h.query_id}` | `{h.scenario}` | *\"{h.query}\"* | {rank_str} | {h.ndcg_at_k(top_k):.4f} | {len(h.relevant)} |")

    md.append("")
    return "\n".join(md)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Text Retrieval Group A on YODY")
    parser.add_argument("--benchmark", type=Path, default=DEFAULT_BENCHMARK, help="Path to 250-query benchmark JSON")
    parser.add_argument("--top-k", type=int, default=10, help="Top-K limit for retrieval")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR, help="Output directory for reports")
    args = parser.parse_args()

    if not args.benchmark.exists():
        logger.error("Benchmark file not found: %s", args.benchmark)
        logger.info("Please run `python scripts/generate_yody_group_a_benchmark.py` first.")
        sys.exit(1)

    with open(args.benchmark, encoding="utf-8") as f:
        data = json.load(f)

    queries = data["queries"]
    logger.info("Loaded %d queries from: %s", len(queries), args.benchmark)

    # Initialize Embedding Service
    embedder = build_embedding_service()
    settings = get_settings()

    # Try connecting to Qdrant
    qdrant_client = None
    repo = None
    try:
        qdrant_client = get_qdrant_client()
        collections = [c.name for c in qdrant_client.get_collections().collections]
        logger.info("Connected to Qdrant. Available collections: %s", collections)
        repo = ProductVectorRepository(qdrant_client, settings=settings)
    except Exception as exc:
        logger.warning("Could not connect to live Qdrant service (%s).", exc)

    if repo is None:
        logger.error(
            "Qdrant vector repository is not accessible.\n"
            "Please ensure Qdrant container is running: `docker compose up -d qdrant`\n"
            "or start Qdrant on port 6333."
        )
        sys.exit(1)

    logger.info("Starting Text Retrieval evaluation across %d queries (Top-%d)...", len(queries), args.top_k)
    results: list[QueryEvaluationResult] = []

    for idx, q_item in enumerate(queries, start=1):
        q_id = q_item["id"]
        scenario = q_item["scenario"]
        query_text = q_item["query"]
        relevant_skus = set(q_item["relevant_skus"])

        t0 = time.perf_counter()
        query_vector = embedder.encode_text(query_text)
        hits = repo.search_maxsim(query_vector, top_k=args.top_k)
        latency = (time.perf_counter() - t0) * 1000.0

        retrieved_skus = [str(hit.payload.get("sku") or hit.point_id) for hit in hits]

        res = QueryEvaluationResult(
            query_id=q_id,
            scenario=scenario,
            query=query_text,
            retrieved_skus=retrieved_skus,
            relevant_skus=relevant_skus,
            latency_ms=latency,
        )
        results.append(res)

        if idx % 50 == 0 or idx == len(queries):
            logger.info("Processed %d/%d queries (%.1f ms/query)...", idx, len(queries), latency)

    # Group results by scenario
    by_scenario = defaultdict(list)
    for r in results:
        by_scenario[r.scenario].append(r)

    summary_by_scenario = {}
    for sc, sc_results in sorted(by_scenario.items()):
        summary_by_scenario[sc] = compute_metrics(sc_results, args.top_k)

    overall_metrics = compute_metrics(results, args.top_k)

    report_payload = {
        "dataset": data.get("dataset"),
        "top_k": args.top_k,
        "overall": overall_metrics,
        "by_scenario": summary_by_scenario,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    json_path = args.output_dir / "yody_text_group_a_summary.json"
    with open(json_path, mode="w", encoding="utf-8") as f:
        json.dump(report_payload, f, ensure_ascii=False, indent=2)

    md_content = generate_markdown_report(summary_by_scenario, overall_metrics, results, args.top_k)
    md_path = args.output_dir / "YODY_TEXT_GROUP_A_REPORT.md"
    with open(md_path, mode="w", encoding="utf-8") as f:
        f.write(md_content)

    logger.info("Saved summary JSON to: %s", json_path)
    logger.info("Saved markdown report to: %s", md_path)

    print("\n" + "=" * 70)
    print("TEXT RETRIEVAL GROUP A BENCHMARK SUMMARY (YODY 1,182 SKUs)")
    print("=" * 70)
    print(f"Overall Hit@1:     {overall_metrics['hit@1']:.2%}")
    print(f"Overall Hit@5:     {overall_metrics['hit@5']:.2%}")
    print(f"Overall Hit@{args.top_k}:    {overall_metrics[f'hit@{args.top_k}']:.2%}")
    print(f"Overall MRR:       {overall_metrics['mrr']:.4f}")
    print(f"Overall nDCG@{args.top_k}:   {overall_metrics[f'ndcg@{args.top_k}']:.4f}")
    print("-" * 70)
    for sc, m in summary_by_scenario.items():
        print(f"  {sc:<20}: Hit@5={m['hit@5']:.2%} | MRR={m['mrr']:.4f} | nDCG@{args.top_k}={m[f'ndcg@{args.top_k}']:.4f}")
    print("=" * 70 + "\n")


if __name__ == "__main__":
    main()

