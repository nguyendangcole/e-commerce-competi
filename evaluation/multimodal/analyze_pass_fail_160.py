#!/usr/bin/env python3
"""Detailed Error and Pass/Fail Analysis across 160 Queries.
Compares Late Fusion (E1/E2) vs Vector Blend (E4/E5) to discover inductive biases.
"""
import json
import logging
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.multimodal.encoders import get_embedding_service
from backend.app.core.config import get_settings
from backend.app.services.llm_service import build_llm_service
from backend.app.services.retrieval_service import SearchService
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

BENCHMARK_PATH = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "multimodal_benchmark_yody_160.json"

def main():
    settings = get_settings()
    settings.llm_service_impl = "ai.rag.generation.ollama_generator:OllamaResponseGenerator"
    settings.llm_model_name = "qwen3:1.7b"
    settings.multimodal_llm_alpha_enabled = True

    client = get_qdrant_client()
    repo = ProductVectorRepository(client)
    embedder = get_embedding_service()
    llm = build_llm_service(settings)
    search_service = SearchService(repo, embedder, settings=settings, fusion_llm=llm)

    with open(BENCHMARK_PATH, "r", encoding="utf-8") as f:
        benchmark = json.load(f)

    queries = benchmark["queries"]

    blend_wins = []
    late_fusion_wins = []
    both_pass = []
    both_fail = []

    print(f"Analyzing 160 queries across Late Fusion (E1/E2) vs Vector Blend (E4/E5)...")

    for idx, q in enumerate(queries, start=1):
        qid = q["query_id"]
        scenario = q["scenario"]
        text_query = q["text_query"]
        target_skus = set(q["target_skus"])
        ref_img_path = PROJECT_ROOT / q["reference_image_path"]

        with open(ref_img_path, "rb") as f_img:
            img_bytes = f_img.read()

        # 1. Run Weighted (E1)
        res_e1 = search_service.search_multimodal(
            query=text_query, image_bytes=img_bytes, content_type="image/jpeg", mode="weighted", top_k=5
        )
        e1_skus = [r.product_id for r in res_e1.results]
        e1_hit = any(s in target_skus for s in e1_skus)

        # 2. Run RRF (E2)
        res_e2 = search_service.search_multimodal(
            query=text_query, image_bytes=img_bytes, content_type="image/jpeg", mode="rrf", top_k=5
        )
        e2_skus = [r.product_id for r in res_e2.results]
        e2_hit = any(s in target_skus for s in e2_skus)

        late_fusion_hit = e1_hit or e2_hit

        # 3. Run Vector Blend (E4: alpha=0.7)
        res_blend = search_service.search_multimodal(
            query=text_query, image_bytes=img_bytes, content_type="image/jpeg", mode="blend", alpha=0.7, top_k=5
        )
        blend_skus = [r.product_id for r in res_blend.results]
        blend_hit = any(s in target_skus for s in blend_skus)

        case_info = {
            "query_id": qid,
            "scenario": scenario,
            "reference_sku": q["reference_sku"],
            "target_skus": list(target_skus),
            "text_query": text_query,
            "late_fusion_hit": late_fusion_hit,
            "blend_hit": blend_hit,
            "e1_top": e1_skus[:3],
            "blend_top": blend_skus[:3],
        }

        if blend_hit and not late_fusion_hit:
            blend_wins.append(case_info)
        elif late_fusion_hit and not blend_hit:
            late_fusion_wins.append(case_info)
        elif blend_hit and late_fusion_hit:
            both_pass.append(case_info)
        else:
            both_fail.append(case_info)

    out_summary = {
        "total_queries": len(queries),
        "counts": {
            "blend_wins": len(blend_wins),
            "late_fusion_wins": len(late_fusion_wins),
            "both_pass": len(both_pass),
            "both_fail": len(both_fail),
        },
        "blend_wins": blend_wins,
        "late_fusion_wins": late_fusion_wins,
        "both_pass": both_pass,
        "both_fail": both_fail,
    }

    out_file = PROJECT_ROOT / "evaluation" / "reports" / "pass_fail_analysis_160.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(out_summary, f, indent=2, ensure_ascii=False)

    print("\n================= ANALYSIS SUMMARY =================")
    print(f"Total Queries: {len(queries)}")
    print(f"1. Blend Wins (Blend PASS, Late Fusion FAIL): {len(blend_wins)} cases ({len(blend_wins)/len(queries)*100:.1f}%)")
    print(f"2. Late Fusion Wins (Late Fusion PASS, Blend FAIL): {len(late_fusion_wins)} cases ({len(late_fusion_wins)/len(queries)*100:.1f}%)")
    print(f"3. Both PASS: {len(both_pass)} cases ({len(both_pass)/len(queries)*100:.1f}%)")
    print(f"4. Both FAIL: {len(both_fail)} cases ({len(both_fail)/len(queries)*100:.1f}%)")

    # Scenario breakdown for Blend Wins vs Late Fusion Wins
    print("\n--- Breakdown by Scenario ---")
    for sc in ["M1_target_grounding", "M2_attribute_modification", "M3_attribute_preservation", "M4_multi_constraint_composition"]:
        bw = sum(1 for c in blend_wins if c["scenario"] == sc)
        lfw = sum(1 for c in late_fusion_wins if c["scenario"] == sc)
        bp = sum(1 for c in both_pass if c["scenario"] == sc)
        bf = sum(1 for c in both_fail if c["scenario"] == sc)
        print(f"[{sc}]: Blend Wins={bw} | Late Wins={lfw} | Both Pass={bp} | Both Fail={bf}")

if __name__ == "__main__":
    main()

