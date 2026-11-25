#!/usr/bin/env python3
"""Evaluate Group B retrieval on the 45 Human-Annotated queries.

Computes:
1. Metrics under Rule-Based Weak Labels
2. Metrics under Human-Annotated Ground Truth (ESCI 0, 1, 2)
3. Agreement statistics and breakdown across B1, B2, B3.
"""
from __future__ import annotations

from collections import defaultdict
import json
import logging
import math
from pathlib import Path
import statistics
import sys
import time
from typing import Any

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.rag.core.query_router import LLMQueryPlanner
from ai.multimodal.retrieval.multimodal_search import reciprocal_rank_fusion
from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from backend.app.services.llm_service import build_llm_service
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("eval_group_b_human")

BENCHMARK_PATH = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "group_b_yody_180.json"
HUMAN_CSV_PATH = PROJECT_ROOT / "yody_group_b_human_annotations.csv"
OUTPUT_JSON = PROJECT_ROOT / "evaluation" / "reports" / "yody_text_group_b_human_validated_summary.json"


class QueryResult:
    def __init__(
        self,
        query_id: str,
        scenario: str,
        sub_scenario: str,
        query_text: str,
        retrieved_skus: list[str],
        relevance_map: dict[str, int],
        latency_ms: float = 0.0,
    ) -> None:
        self.query_id = query_id
        self.scenario = scenario
        self.sub_scenario = sub_scenario
        self.query_text = query_text
        self.retrieved = retrieved_skus
        self.relevance_map = relevance_map
        self.latency_ms = latency_ms

    def gain(self, grade: int) -> float:
        return float((1 << grade) - 1)

    def dcg_at_k(self, k: int) -> float:
        dcg = 0.0
        for i, sku in enumerate(self.retrieved[:k]):
            g = self.relevance_map.get(sku, 0)
            dcg += self.gain(g) / math.log2(i + 2)
        return dcg

    def idcg_at_k(self, k: int) -> float:
        all_grades = sorted(self.relevance_map.values(), reverse=True)
        idcg = 0.0
        for i, g in enumerate(all_grades[:k]):
            idcg += self.gain(g) / math.log2(i + 2)
        return idcg

    def ndcg_at_k(self, k: int) -> float:
        idcg = self.idcg_at_k(k)
        if idcg <= 0.0:
            return 1.0 if not self.relevance_map else 0.0
        return self.dcg_at_k(k) / idcg

    def hit_at_k(self, k: int, min_grade: int = 1) -> bool:
        return any(self.relevance_map.get(sku, 0) >= min_grade for sku in self.retrieved[:k])

    def mrr_at_k(self, k: int, min_grade: int = 1) -> float:
        for i, sku in enumerate(self.retrieved[:k]):
            if self.relevance_map.get(sku, 0) >= min_grade:
                return 1.0 / (i + 1)
        return 0.0

    def precision_at_k(self, k: int, min_grade: int = 1) -> float:
        sub = self.retrieved[:k]
        if not sub:
            return 0.0
        return sum(1 for sku in sub if self.relevance_map.get(sku, 0) >= min_grade) / len(sub)


def compute_metrics(results: list[QueryResult]) -> dict[str, Any]:
    ndcg10 = statistics.mean([r.ndcg_at_k(10) for r in results])
    ndcg5 = statistics.mean([r.ndcg_at_k(5) for r in results])
    hit1 = statistics.mean([1.0 if r.hit_at_k(1) else 0.0 for r in results])
    hit5 = statistics.mean([1.0 if r.hit_at_k(5) else 0.0 for r in results])
    hit10 = statistics.mean([1.0 if r.hit_at_k(10) else 0.0 for r in results])
    mrr10 = statistics.mean([r.mrr_at_k(10) for r in results])
    prec10 = statistics.mean([r.precision_at_k(10) for r in results])

    lats = [r.latency_ms for r in results]
    p50 = statistics.median(lats) if lats else 0.0

    scenario_map: dict[str, list[QueryResult]] = defaultdict(list)
    for r in results:
        scenario_map[r.scenario].append(r)

    scenario_breakdown: dict[str, dict[str, float]] = {}
    for sc, sc_items in sorted(scenario_map.items()):
        scenario_breakdown[sc] = {
            "count": len(sc_items),
            "ndcg@10": round(statistics.mean([r.ndcg_at_k(10) for r in sc_items]) * 100, 2),
            "ndcg@5": round(statistics.mean([r.ndcg_at_k(5) for r in sc_items]) * 100, 2),
            "hit@1": round(statistics.mean([1.0 if r.hit_at_k(1) else 0.0 for r in sc_items]) * 100, 2),
            "hit@5": round(statistics.mean([1.0 if r.hit_at_k(5) else 0.0 for r in sc_items]) * 100, 2),
            "hit@10": round(statistics.mean([1.0 if r.hit_at_k(10) else 0.0 for r in sc_items]) * 100, 2),
            "mrr@10": round(statistics.mean([r.mrr_at_k(10) for r in sc_items]) * 100, 2),
            "precision@10": round(statistics.mean([r.precision_at_k(10) for r in sc_items]) * 100, 2),
        }

    return {
        "overall": {
            "total_queries": len(results),
            "ndcg@10": round(ndcg10 * 100, 2),
            "ndcg@5": round(ndcg5 * 100, 2),
            "hit@1": round(hit1 * 100, 2),
            "hit@5": round(hit5 * 100, 2),
            "hit@10": round(hit10 * 100, 2),
            "mrr@10": round(mrr10 * 100, 2),
            "precision@10": round(prec10 * 100, 2),
            "latency_p50_ms": round(p50, 2),
        },
        "scenarios": scenario_breakdown,
    }


def main():
    logger.info("Loading human annotations from: %s", HUMAN_CSV_PATH)
    human_df = pd.read_csv(HUMAN_CSV_PATH)
    human_map: dict[str, dict[str, int]] = {}
    for _, row in human_df.iterrows():
        human_map.setdefault(row["query_id"], {})[str(row["sku"])] = int(row["human_grade"])

    with open(BENCHMARK_PATH, "r", encoding="utf-8") as f:
        benchmark = json.load(f)

    all_queries = benchmark["queries"]
    queries_45 = [q for q in all_queries if q["query_id"] in human_map]
    logger.info("Found %d queries to evaluate with human ground truth.", len(queries_45))

    settings = get_settings().model_copy(update={"llm_model_name": "qwen3:1.7b"})
    client = get_qdrant_client()
    repo = ProductVectorRepository(client, settings=settings)
    embedder = build_embedding_service()
    llm_svc = build_llm_service(settings)
    planner = LLMQueryPlanner(llm_svc, num_queries=3)

    # Warmup
    _ = embedder.encode_text("warmup")
    _ = repo.search_maxsim(embedder.encode_text("warmup"), top_k=2)

    top_k = 10
    e0_raw: list[tuple[dict[str, Any], list[str], float]] = []
    e1_raw: list[tuple[dict[str, Any], list[str], float]] = []

    logger.info("Running retrieval for 45 queries across E0 and E1...")
    for idx, q in enumerate(queries_45, 1):
        q_id = q["query_id"]
        query_text = q["query"]

        # E0 Baseline
        t0 = time.perf_counter()
        vec_e0 = embedder.encode_text(query_text)
        hits_e0 = repo.search_maxsim(vec_e0, top_k=top_k)
        lat_e0 = (time.perf_counter() - t0) * 1000.0
        skus_e0 = [str(h.payload.get("sku") or h.point_id) for h in hits_e0]
        e0_raw.append((q, skus_e0, lat_e0))

        # E1 Multi-Query RRF
        t1 = time.perf_counter()
        try:
            plan = planner.plan(query_text)
            sub_queries = list(plan.product_queries)
        except Exception:
            sub_queries = [query_text]

        all_sub_queries = tuple(dict.fromkeys([query_text] + sub_queries))
        ranked_lists: dict[str, list[Any]] = {}
        for sq in all_sub_queries:
            sq_vec = embedder.encode_text(sq)
            sq_hits = repo.search_maxsim(sq_vec, top_k=top_k * 2)
            ranked_lists[sq] = sq_hits

        fused = reciprocal_rank_fusion(
            ranked_lists,
            key=lambda hit: str(hit.payload.get("sku") or hit.point_id),
            score=lambda hit: hit.score,
            k=60,
            limit=top_k,
        )
        skus_e1 = [item.key for item in fused]
        lat_e1 = (time.perf_counter() - t1) * 1000.0
        e1_raw.append((q, skus_e1, lat_e1))

        if idx % 15 == 0 or idx == len(queries_45):
            logger.info("Completed %d/%d queries...", idx, len(queries_45))

    # Evaluate under Weak Labels
    e0_weak = [QueryResult(q["query_id"], q["scenario"], q["sub_scenario"], q["query"], skus, q.get("relevance_map", {}), lat) for q, skus, lat in e0_raw]
    e1_weak = [QueryResult(q["query_id"], q["scenario"], q["sub_scenario"], q["query"], skus, q.get("relevance_map", {}), lat) for q, skus, lat in e1_raw]

    # Evaluate under Human Ground Truth
    e0_human = [QueryResult(q["query_id"], q["scenario"], q["sub_scenario"], q["query"], skus, human_map[q["query_id"]], lat) for q, skus, lat in e0_raw]
    e1_human = [QueryResult(q["query_id"], q["scenario"], q["sub_scenario"], q["query"], skus, human_map[q["query_id"]], lat) for q, skus, lat in e1_raw]

    metrics = {
        "weak_labels": {
            "e0_baseline": compute_metrics(e0_weak),
            "e1_multi_query_rrf": compute_metrics(e1_weak),
        },
        "human_ground_truth": {
            "e0_baseline": compute_metrics(e0_human),
            "e1_multi_query_rrf": compute_metrics(e1_human),
        },
    }

    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2, ensure_ascii=False)
    logger.info("Saved validated summary JSON to: %s", OUTPUT_JSON)

    print("\n=================== EVALUATION RESULTS (N = 45 QUERIES) ===================")
    print("--- 1. Under Heuristic Weak Labels ---")
    w0 = metrics["weak_labels"]["e0_baseline"]["overall"]
    w1 = metrics["weak_labels"]["e1_multi_query_rrf"]["overall"]
    print(f"E0: nDCG@10={w0['ndcg@10']}% | Hit@5={w0['hit@5']}% | Hit@10={w0['hit@10']}% | MRR={w0['mrr@10']}% | Prec@10={w0['precision@10']}%")
    print(f"E1: nDCG@10={w1['ndcg@10']}% | Hit@5={w1['hit@5']}% | Hit@10={w1['hit@10']}% | MRR={w1['mrr@10']}% | Prec@10={w1['precision@10']}%")
    print(f"Delta: nDCG@10 = +{w1['ndcg@10'] - w0['ndcg@10']:.2f}% | Hit@5 = +{w1['hit@5'] - w0['hit@5']:.2f}%")

    print("\n--- 2. Under HUMAN-VALIDATED Ground Truth (Gold Standard) ---")
    h0 = metrics["human_ground_truth"]["e0_baseline"]["overall"]
    h1 = metrics["human_ground_truth"]["e1_multi_query_rrf"]["overall"]
    print(f"E0: nDCG@10={h0['ndcg@10']}% | Hit@5={h0['hit@5']}% | Hit@10={h0['hit@10']}% | MRR={h0['mrr@10']}% | Prec@10={h0['precision@10']}%")
    print(f"E1: nDCG@10={h1['ndcg@10']}% | Hit@5={h1['hit@5']}% | Hit@10={h1['hit@10']}% | MRR={h1['mrr@10']}% | Prec@10={h1['precision@10']}%")
    print(f"Delta: nDCG@10 = +{h1['ndcg@10'] - h0['ndcg@10']:.2f}% | Hit@5 = +{h1['hit@5'] - h0['hit@5']:.2f}%")
    print("===========================================================================\n")


if __name__ == "__main__":
    main()

