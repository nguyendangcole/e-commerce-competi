"""Evaluation script for 50 products retrieval benchmark.

Calculates Hit Rate@1, Hit Rate@3, Hit Rate@5, MRR@5, and Latency for:
1. Text -> Image Vector (SigLIP cross-modal)
2. Text -> Text Vector (Fashion Text)
3. Image -> Image Vector (Visual similarity)
"""
from __future__ import annotations

import json
import statistics
import sys
import time
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.multimodal.encoders import get_embedding_service
from backend.app.core.config import get_settings
from backend.app.services.retrieval_service import SearchService
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client
from evaluation.multimodal.run_eval import Catalog
DATA_PATH = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "product_queries_50.json"
IMAGES_ROOT = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "images"


def run_evaluation():
    client = get_qdrant_client()
    repo = ProductVectorRepository(client)
    embedder = get_embedding_service()
    service = SearchService(repo, embedder)

    catalog = Catalog.from_qdrant(repo)
    print(f"Catalog indexed products count: {len(catalog.by_sku)}")

    with open(DATA_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    queries = data["queries"]
    text_queries = [q for q in queries if q.get("type") == "text"]
    image_queries = [q for q in queries if q.get("type") == "image"]

    print(f"Total queries: {len(queries)} (Text: {len(text_queries)}, Image: {len(image_queries)})")

    reports = {}

    # Evaluate Text Strategies
    for strat in ["image", "text"]:
        strat_name = "Text ➔ Image Vector" if strat == "image" else "Text ➔ Text Vector"
        strat_results = {}
        for k in [1, 3, 5]:
            hits = 0
            total = 0
            mrr_sum = 0.0
            precisions = []
            recalls = []
            latencies = []
            misses = []

            for q in text_queries:
                rel_set = catalog.relevant_set(q)
                if not rel_set:
                    continue
                total += 1
                t0 = time.perf_counter()
                res = service.search_text(q["query"], top_k=k, strategy=strat)
                lat = (time.perf_counter() - t0) * 1000.0
                latencies.append(lat)

                retrieved_skus = [r.product_id for r in res.results]
                
                # Relevant items found in top k
                found_relevant = [sku for sku in retrieved_skus if sku in rel_set]
                prec = len(found_relevant) / len(retrieved_skus) if retrieved_skus else 0.0
                rec = len(found_relevant) / len(rel_set) if rel_set else 0.0
                precisions.append(prec)
                recalls.append(rec)

                found_rank = None
                for idx, sku in enumerate(retrieved_skus, start=1):
                    if sku in rel_set:
                        found_rank = idx
                        break

                if found_rank is not None:
                    hits += 1
                    mrr_sum += 1.0 / found_rank
                else:
                    if k == 5:
                        misses.append({
                            "id": q.get("id"),
                            "query": q.get("query"),
                            "expected": list(rel_set),
                            "top_retrieved": retrieved_skus[:3]
                        })

            hr = (hits / total) if total else 0.0
            avg_prec = statistics.fmean(precisions) if precisions else 0.0
            avg_rec = statistics.fmean(recalls) if recalls else 0.0
            mrr = (mrr_sum / total) if total else 0.0
            avg_lat = statistics.fmean(latencies) if latencies else 0.0

            strat_results[k] = {
                "hit_rate": hr,
                "precision": avg_prec,
                "recall": avg_rec,
                "mrr": mrr,
                "hits": hits,
                "total": total,
                "avg_latency_ms": avg_lat,
                "misses": misses if k == 5 else []
            }
        reports[strat_name] = strat_results

    # Evaluate Image -> Image
    img_results = {}
    for k in [1, 3, 5]:
        hits = 0
        total = 0
        mrr_sum = 0.0
        precisions = []
        recalls = []
        latencies = []
        misses = []

        for q in image_queries:
            rel_set = set(q.get("relevant_skus", []))
            img_rel_path = q.get("image", "")
            img_file = PROJECT_ROOT / img_rel_path
            if not img_file.is_file():
                continue
            total += 1
            img_bytes = img_file.read_bytes()

            t0 = time.perf_counter()
            # Image search
            res = service.search_image(
                img_bytes, filename=img_file.name, content_type="image/jpeg", top_k=k
            )
            lat = (time.perf_counter() - t0) * 1000.0
            latencies.append(lat)

            retrieved_skus = [r.product_id for r in res.results]
            found_relevant = [sku for sku in retrieved_skus if sku in rel_set]
            prec = len(found_relevant) / len(retrieved_skus) if retrieved_skus else 0.0
            rec = len(found_relevant) / len(rel_set) if rel_set else 0.0
            precisions.append(prec)
            recalls.append(rec)

            found_rank = None
            for idx, sku in enumerate(retrieved_skus, start=1):
                if sku in rel_set:
                    found_rank = idx
                    break

            if found_rank is not None:
                hits += 1
                mrr_sum += 1.0 / found_rank
            else:
                if k == 5:
                    misses.append({
                        "id": q.get("id"),
                        "image": q.get("image"),
                        "expected": list(rel_set),
                        "top_retrieved": retrieved_skus[:3]
                    })

        hr = (hits / total) if total else 0.0
        avg_prec = statistics.fmean(precisions) if precisions else 0.0
        avg_rec = statistics.fmean(recalls) if recalls else 0.0
        mrr = (mrr_sum / total) if total else 0.0
        avg_lat = statistics.fmean(latencies) if latencies else 0.0

        img_results[k] = {
            "hit_rate": hr,
            "precision": avg_prec,
            "recall": avg_rec,
            "mrr": mrr,
            "hits": hits,
            "total": total,
            "avg_latency_ms": avg_lat,
            "misses": misses if k == 5 else []
        }
    reports["Image ➔ Image Vector"] = img_results

    # Print Summary Tables
    print("\n" + "=" * 105)
    print("🎯 BẢNG TỔNG HỢP HIỆU SUẤT PRODUCT RETRIEVAL (HIT RATE, PRECISION, RECALL, MRR)")
    print("=" * 105)
    header = f"{'Strategy':<22} | {'k':<3} | {'Hit Rate@k':<12} | {'Precision@k':<13} | {'Recall@k':<11} | {'MRR@k':<8} | {'Latency':<9}"
    print(header)
    print("-" * 105)

    for strat_name, res_dict in reports.items():
        for k in [1, 3, 5]:
            hr = f"{res_dict[k]['hit_rate']*100:.1f}%"
            prec = f"{res_dict[k]['precision']*100:.1f}%"
            rec = f"{res_dict[k]['recall']*100:.1f}%"
            mrr = f"{res_dict[k]['mrr']:.4f}"
            lat = f"{res_dict[k]['avg_latency_ms']:.1f} ms"
            print(f"{strat_name:<22} | @{k:<2} | {hr:<12} | {prec:<13} | {rec:<11} | {mrr:<8} | {lat:<9}")
        print("-" * 105)
    print("=" * 105)

    # Save output JSON report
    report_file = PROJECT_ROOT / "evaluation" / "reports" / "retrieval_50_report.json"
    report_file.parent.mkdir(parents=True, exist_ok=True)
    with open(report_file, "w", encoding="utf-8") as f:
        json.dump(reports, f, ensure_ascii=False, indent=2)
    print(f"\nReport saved to: {report_file}")


if __name__ == "__main__":
    run_evaluation()
