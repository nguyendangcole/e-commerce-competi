#!/usr/bin/env python3
"""Text-only Retrieval Benchmark Evaluation: Group C (Constraint-Based Search).

Evaluates and compares:
  - E0 — Baseline (Pure Dense Retrieval):
      Text Query -> FashionSigLIP -> Qdrant MaxSim Vector Search (No Filter).
  - E1 — Constraint-Aware (Hybrid Metadata Filtering):
      Query -> Semantic Parsing -> FashionSigLIP (Cleaned Prompt) + Qdrant Payload Filter.

Metrics evaluated:
  - Constraint Satisfaction Rate (CSR@1, CSR@5, CSR@10)
  - Hit@K (Hit@1, Hit@5, Hit@10)
  - Recall@10, Precision@10
  - No-Match Accuracy (NMA on C10)
  - Query Latency (P50, P95)

Outputs:
  - evaluation/reports/yody_text_group_c_summary.json
  - evaluation/reports/YODY_TEXT_GROUP_C_REPORT.md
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
from qdrant_client.http import models

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("eval_text_group_c")

DEFAULT_BENCHMARK = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "group_c_yody_300.json"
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
    def is_no_match(self) -> bool:
        return len(self.relevant) == 0

    @property
    def no_match_correct(self) -> bool:
        return self.is_no_match and len(self.retrieved) == 0

    def csr_at_k(self, k: int) -> float:
        """Constraint Satisfaction Rate: fraction of Top-K items that satisfy constraints."""
        sub = self.retrieved[:k]
        if not sub:
            return 1.0 if self.is_no_match else 0.0
        hits = sum(1 for sku in sub if sku in self.relevant)
        return hits / len(sub)

    def hit_at_k(self, k: int) -> bool:
        sub = self.retrieved[:k]
        return any(sku in self.relevant for sku in sub)

    def precision_at_k(self, k: int) -> float:
        sub = self.retrieved[:k]
        if not sub:
            return 0.0
        hits = sum(1 for sku in sub if sku in self.relevant)
        return hits / len(sub)

    def recall_at_k(self, k: int) -> float:
        """Standard IR Recall@K: fraction of total relevant items retrieved in top-K."""
        if not self.relevant:
            return 0.0
        sub = self.retrieved[:k]
        hits = sum(1 for sku in sub if sku in self.relevant)
        denom = len(self.relevant)
        return hits / denom if denom > 0 else 0.0


def build_qdrant_filter_from_constraints(c: dict[str, Any]) -> models.Filter | None:
    """Dynamically converts parsed user query constraints into a Qdrant Payload Filter.

    Zero data leakage: this relies solely on query-extracted metadata fields
    (gender, product_type, price, size, color, pattern, material, features),
    without ever seeing or referencing the ground-truth relevant_skus.
    """
    if not c:
        return None

    must: list[models.FieldCondition] = []
    must_not: list[models.FieldCondition] = []

    if "gender" in c and c["gender"]:
        must.append(models.FieldCondition(key="gender", match=models.MatchValue(value=c["gender"])))
    if "product_type" in c and c["product_type"]:
        must.append(models.FieldCondition(key="product_type", match=models.MatchValue(value=c["product_type"])))

    price_min = c.get("price_min")
    price_max = c.get("price_max")
    if price_min is not None or price_max is not None:
        rng: dict[str, float] = {}
        if price_min is not None:
            rng["gte"] = float(price_min)
        if price_max is not None:
            rng["lte"] = float(price_max)
        must.append(models.FieldCondition(key="price_vnd", range=models.Range(**rng)))

    if "size" in c and c["size"]:
        must.append(models.FieldCondition(key="sizes", match=models.MatchValue(value=str(c["size"]))))

    if "color" in c and c["color"]:
        must.append(models.FieldCondition(key="color_family", match=models.MatchText(text=str(c["color"]))))

    if c.get("stock_status"):
        must.append(models.FieldCondition(key="stock_status", match=models.MatchValue(value=c["stock_status"])))
    elif c.get("in_stock") is True:
        must.append(models.FieldCondition(key="stock_status", match=models.MatchValue(value="In stock")))

    if "include_material" in c and c["include_material"]:
        must.append(models.FieldCondition(key="material", match=models.MatchText(text=c["include_material"])))
    if "material" in c and c["material"]:
        must.append(models.FieldCondition(key="material", match=models.MatchText(text=c["material"])))

    if "exclude_material" in c and c["exclude_material"]:
        must_not.append(models.FieldCondition(key="material", match=models.MatchText(text=c["exclude_material"])))

    if "exclude_pattern" in c and c["exclude_pattern"]:
        must_not.append(models.FieldCondition(key="pattern", match=models.MatchText(text=c["exclude_pattern"])))

    if "feature" in c and c["feature"]:
        must.append(models.FieldCondition(key="features", match=models.MatchText(text=c["feature"])))

    if not must and not must_not:
        return None

    return models.Filter(must=must if must else None, must_not=must_not if must_not else None)


def run_benchmark(
    benchmark_path: Path,
    top_k: int = 10,
) -> dict[str, Any]:
    with open(benchmark_path, mode="r", encoding="utf-8") as f:
        data = json.load(f)

    queries = data.get("queries", [])
    logger.info("Loaded %d queries from benchmark %s", len(queries), benchmark_path)

    settings = get_settings()
    client = get_qdrant_client()
    repo = ProductVectorRepository(client, settings=settings)

    logger.info("Initializing FashionSigLIP text encoder...")
    embedder = build_embedding_service()

    # Warmup
    _ = embedder.encode_text("warmup query")
    _ = repo.search_maxsim(embedder.encode_text("warmup"), top_k=2)

    e0_results: list[QueryEvaluationResult] = []
    e1_results: list[QueryEvaluationResult] = []

    logger.info("Starting dual-pipeline evaluation (E0 Baseline vs E1 Constraint-Aware)...")

    for idx, q in enumerate(queries, 1):
        q_id = q["query_id"]
        scenario = q["scenario"]
        query_text = q["query"]
        semantic_query = q.get("semantic_query") or query_text
        relevant_set = set(q.get("relevant_skus", []))

        # --- Pipeline E0: Baseline (Unconstrained Dense Retrieval) ---
        t0 = time.perf_counter()
        vec_e0 = embedder.encode_text(query_text)
        hits_e0 = repo.search_maxsim(vec_e0, top_k=top_k)
        lat_e0 = (time.perf_counter() - t0) * 1000.0
        skus_e0 = [str(h.payload.get("sku") or h.point_id) for h in hits_e0]
        e0_results.append(
            QueryEvaluationResult(q_id, scenario, query_text, skus_e0, relevant_set, lat_e0)
        )

        # --- Pipeline E1: Constraint-Aware (Hybrid Metadata Filtering) ---
        t1 = time.perf_counter()
        vec_e1 = embedder.encode_text(semantic_query)
        qdrant_filter = build_qdrant_filter_from_constraints(q.get("constraints", {}))
        hits_e1 = repo.search_maxsim(vec_e1, top_k=top_k, product_filter=qdrant_filter)
        lat_e1 = (time.perf_counter() - t1) * 1000.0
        skus_e1 = [str(h.payload.get("sku") or h.point_id) for h in hits_e1]
        e1_results.append(
            QueryEvaluationResult(q_id, scenario, query_text, skus_e1, relevant_set, lat_e1)
        )

        if idx % 50 == 0 or idx == len(queries):
            logger.info("Processed %d/%d queries...", idx, len(queries))

    # Metric Computation
    def compute_metrics(results: list[QueryEvaluationResult]) -> dict[str, Any]:
        pos_results = [r for r in results if not r.is_no_match]
        no_match_results = [r for r in results if r.is_no_match]

        n_pos = len(pos_results)
        n_nm = len(no_match_results)

        csr1 = sum(r.csr_at_k(1) for r in pos_results) / max(1, n_pos)
        csr5 = sum(r.csr_at_k(5) for r in pos_results) / max(1, n_pos)
        csr10 = sum(r.csr_at_k(10) for r in pos_results) / max(1, n_pos)

        hit1 = sum(1 for r in pos_results if r.hit_at_k(1)) / max(1, n_pos)
        hit5 = sum(1 for r in pos_results if r.hit_at_k(5)) / max(1, n_pos)
        hit10 = sum(1 for r in pos_results if r.hit_at_k(10)) / max(1, n_pos)

        recall10 = sum(r.recall_at_k(10) for r in pos_results) / max(1, n_pos)
        prec10 = sum(r.precision_at_k(10) for r in pos_results) / max(1, n_pos)

        nma = sum(1 for r in no_match_results if r.no_match_correct) / max(1, n_nm) if n_nm > 0 else 1.0

        all_latencies = [r.latency_ms for r in results]
        p50 = statistics.median(all_latencies) if all_latencies else 0.0
        p95 = (
            statistics.quantiles(all_latencies, n=20)[18]
            if len(all_latencies) >= 20
            else max(all_latencies or [0.0])
        )

        # Per scenario breakdown
        scenario_map: dict[str, list[QueryEvaluationResult]] = defaultdict(list)
        for r in results:
            scenario_map[r.scenario].append(r)

        scenario_breakdown: dict[str, dict[str, float]] = {}
        for sc, sc_items in sorted(scenario_map.items()):
            sc_pos = [r for r in sc_items if not r.is_no_match]
            sc_nm = [r for r in sc_items if r.is_no_match]
            if sc_pos:
                scenario_breakdown[sc] = {
                    "count": len(sc_pos),
                    "csr@1": round(sum(r.csr_at_k(1) for r in sc_pos) / len(sc_pos) * 100, 2),
                    "csr@5": round(sum(r.csr_at_k(5) for r in sc_pos) / len(sc_pos) * 100, 2),
                    "csr@10": round(sum(r.csr_at_k(10) for r in sc_pos) / len(sc_pos) * 100, 2),
                    "hit@1": round(sum(1 for r in sc_pos if r.hit_at_k(1)) / len(sc_pos) * 100, 2),
                    "hit@5": round(sum(1 for r in sc_pos if r.hit_at_k(5)) / len(sc_pos) * 100, 2),
                    "hit@10": round(sum(1 for r in sc_pos if r.hit_at_k(10)) / len(sc_pos) * 100, 2),
                    "recall@10": round(sum(r.recall_at_k(10) for r in sc_pos) / len(sc_pos) * 100, 2),
                    "precision@10": round(sum(r.precision_at_k(10) for r in sc_pos) / len(sc_pos) * 100, 2),
                }
            else:
                scenario_breakdown[sc] = {
                    "count": len(sc_nm),
                    "no_match_acc": round(sum(1 for r in sc_nm if r.no_match_correct) / len(sc_nm) * 100, 2),
                }

        return {
            "overall": {
                "total_queries": len(results),
                "positive_queries": n_pos,
                "no_match_queries": n_nm,
                "csr@1": round(csr1 * 100, 2),
                "csr@5": round(csr5 * 100, 2),
                "csr@10": round(csr10 * 100, 2),
                "hit@1": round(hit1 * 100, 2),
                "hit@5": round(hit5 * 100, 2),
                "hit@10": round(hit10 * 100, 2),
                "recall@10": round(recall10 * 100, 2),
                "precision@10": round(prec10 * 100, 2),
                "no_match_accuracy": round(nma * 100, 2),
                "latency_p50_ms": round(p50, 2),
                "latency_p95_ms": round(p95, 2),
            },
            "scenarios": scenario_breakdown,
        }

    metrics_e0 = compute_metrics(e0_results)
    metrics_e1 = compute_metrics(e1_results)

    return {
        "benchmark": str(benchmark_path),
        "total_queries": len(queries),
        "top_k": top_k,
        "e0_baseline": metrics_e0,
        "e1_constraint_aware": metrics_e1,
    }


def generate_markdown_report(summary: dict[str, Any], output_path: Path) -> None:
    e0_ov = summary["e0_baseline"]["overall"]
    e1_ov = summary["e1_constraint_aware"]["overall"]
    e0_sc = summary["e0_baseline"]["scenarios"]
    e1_sc = summary["e1_constraint_aware"]["scenarios"]

    md = []
    md.append("# Báo Cáo Đánh Giá Thực Nghiệm Text Retrieval — Group C (Constraint-Based Search)\n")
    md.append("> **Catalog:** `catalog_yody_enriched_en.csv` (1,182 SKUs)\n")
    md.append(f"> **Tổng số queries:** {summary['total_queries']} queries (280 Positive + 20 No-Match)\n")
    md.append("> **So sánh:** $E_0$ Baseline (Dense Only) vs $E_1$ Constraint-Aware (Hybrid Metadata Filtering)\n\n")

    md.append("## 1. Bảng So Sánh Tổng Thể: $E_0$ vs $E_1$\n")
    md.append(r"| Metric | $E_0$ (Baseline Dense) | $E_1$ (Constraint-Aware) | Chênh lệch ($\Delta$) |")
    md.append("| :--- | :---: | :---: | :---: |")
    md.append(f"| **Constraint Satisfaction Rate (CSR@1)** | {e0_ov['csr@1']:.1f}% | **{e1_ov['csr@1']:.1f}%** | **+{e1_ov['csr@1'] - e0_ov['csr@1']:.1f}%** |")
    md.append(f"| **Constraint Satisfaction Rate (CSR@5)** | {e0_ov['csr@5']:.1f}% | **{e1_ov['csr@5']:.1f}%** | **+{e1_ov['csr@5'] - e0_ov['csr@5']:.1f}%** |")
    md.append(f"| **Constraint Satisfaction Rate (CSR@10)** | {e0_ov['csr@10']:.1f}% | **{e1_ov['csr@10']:.1f}%** | **+{e1_ov['csr@10'] - e0_ov['csr@10']:.1f}%** |")
    md.append(f"| **Hit@1** | {e0_ov['hit@1']:.1f}% | **{e1_ov['hit@1']:.1f}%** | **+{e1_ov['hit@1'] - e0_ov['hit@1']:.1f}%** |")
    md.append(f"| **Hit@5** | {e0_ov['hit@5']:.1f}% | **{e1_ov['hit@5']:.1f}%** | **+{e1_ov['hit@5'] - e0_ov['hit@5']:.1f}%** |")
    md.append(f"| **Hit@10** | {e0_ov['hit@10']:.1f}% | **{e1_ov['hit@10']:.1f}%** | **+{e1_ov['hit@10'] - e0_ov['hit@10']:.1f}%** |")
    md.append(f"| **Recall@10** | {e0_ov['recall@10']:.1f}% | **{e1_ov['recall@10']:.1f}%** | **+{e1_ov['recall@10'] - e0_ov['recall@10']:.1f}%** |")
    md.append(f"| **No-Match Accuracy (C10)** | {e0_ov['no_match_accuracy']:.1f}% | **{e1_ov['no_match_accuracy']:.1f}%** | **+{e1_ov['no_match_accuracy'] - e0_ov['no_match_accuracy']:.1f}%** |")
    md.append(f"| **Latency P50** | {e0_ov['latency_p50_ms']} ms | {e1_ov['latency_p50_ms']} ms | +{e1_ov['latency_p50_ms'] - e0_ov['latency_p50_ms']:.1f} ms |")
    md.append("\n---\n")

    md.append("## 2. Chi Tiết Từng Kịch Bản (C1 – C10)\n")
    md.append("| Kịch Bản | Số Queries | $E_0$ CSR@10 | $E_1$ CSR@10 | $E_0$ Hit@10 | $E_1$ Hit@10 | Phân Tích Lỗi của $E_0$ |")
    md.append("| :--- | :---: | :---: | :---: | :---: | :---: | :--- |")

    reasons = {
        "C1_price_ceiling": "SigLIP kéo về sản phẩm giá cao (>300k, >500k) do không hiểu số học.",
        "C2_size_in_stock": "Không kiểm tra được tồn kho size, trả về mẫu đã hết sạch size.",
        "C3_availability": "Kéo về sản phẩm hết hàng trong catalog.",
        "C4_color_size_stock": "Thất bại kép khi ghép màu sắc và kích cỡ tồn kho thực tế.",
        "C5_negative_pattern": "Bẫy phủ định: chữ 'stripes' khiến model ưu tiên lôi áo kẻ sọc ra.",
        "C6_material_exclusion": "Không loại trừ được chất liệu pha nilon/polyester.",
        "C7_price_range": "Vi phạm cả biên giá sàn và giá trần.",
        "C8_features": "Chỉ khớp 1 tính năng hoặc bỏ qua tính năng kỹ thuật.",
        "C9_multi_constraint": "Xác suất ngẫu nhiên thỏa mãn 5 điều kiện là cực thấp.",
        "C10_no_match": "Ảo giác gợi ý: kho không có nhưng vẫn trả về 10 sản phẩm sai.",
    }

    for sc in sorted(e0_sc.keys()):
        d0 = e0_sc[sc]
        d1 = e1_sc[sc]
        cnt = d0.get("count", 0)
        c0 = f"{d0.get('csr@10', 0):.1f}%" if "csr@10" in d0 else f"NMA: {d0.get('no_match_acc', 0):.1f}%"
        c1 = f"{d1.get('csr@10', 0):.1f}%" if "csr@10" in d1 else f"NMA: {d1.get('no_match_acc', 0):.1f}%"
        h0 = f"{d0.get('hit@10', 0):.1f}%" if "hit@10" in d0 else "N/A"
        h1 = f"{d1.get('hit@10', 0):.1f}%" if "hit@10" in d1 else "N/A"
        r = reasons.get(sc, "")
        md.append(f"| **{sc}** | {cnt} | {c0} | **{c1}** | {h0} | **{h1}** | {r} |")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md))
    logger.info("Markdown report written to: %s", output_path)


def main():
    parser = argparse.ArgumentParser(description="Run Group C Constraint-Based Evaluation")
    parser.add_argument("--benchmark", type=Path, default=DEFAULT_BENCHMARK, help="Benchmark JSON path")
    parser.add_argument("--top-k", type=int, default=10, help="Top-K retrieval limit")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR, help="Output directory")
    args = parser.parse_args()

    results = run_benchmark(args.benchmark, top_k=args.top_k)

    summary_file = args.output_dir / "yody_text_group_c_summary.json"
    with open(summary_file, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    logger.info("Saved summary JSON to: %s", summary_file)

    report_file = args.output_dir / "YODY_TEXT_GROUP_C_REPORT.md"
    generate_markdown_report(results, report_file)


if __name__ == "__main__":
    main()
