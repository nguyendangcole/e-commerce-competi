#!/usr/bin/env python3
"""Run Product RAG Generation across 3 contestant models on the 60 representative queries.

Optimized with Model-Batching (runs all 60 queries per model to avoid swapping Ollama weights in RAM).

Models:
- qwen2.5:0.5b
- llama3.2:1B
- qwen3:1.7b

Outputs:
- evaluation/reports/generation_raw_results_60.json
"""
from __future__ import annotations

import json
import logging
from pathlib import Path
import re
import sys
import time
from typing import Any

import httpx
from PIL import Image
from qdrant_client.http import models

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.rag.generation.prompts import build_answer_messages, build_product_context
from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("eval_generation_benchmark")

BENCHMARK_PATH = PROJECT_ROOT / "data" / "evaluation" / "generation" / "generation_benchmark_60.json"
OUTPUT_DIR = PROJECT_ROOT / "evaluation" / "reports"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_FILE = OUTPUT_DIR / "generation_raw_results_60.json"

OLLAMA_BASE_URL = "http://localhost:11434"
CONTESTANT_MODELS = [
    "qwen2.5:0.5b",
    "llama3.2:1B",
    "qwen3:1.7b"
]

THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)


def call_ollama(client: httpx.Client, model: str, messages: list[dict[str, str]], max_tokens: int = 384) -> tuple[str, float]:
    """Call Ollama /api/chat and return (content, latency_sec)."""
    t0 = time.perf_counter()
    resp = client.post(
        "/api/chat",
        json={
            "model": model,
            "messages": messages,
            "stream": False,
            "options": {
                "num_predict": max_tokens,
                "temperature": 0.2,
                "top_p": 0.8,
            },
            "keep_alive": "10m"
        },
        timeout=120.0
    )
    latency = time.perf_counter() - t0
    resp.raise_for_status()
    raw = resp.json().get("message", {}).get("content", "")
    content = THINK_RE.sub("", raw).strip()
    return content, latency


def build_filter(c: dict[str, Any]) -> models.Filter | None:
    if not c:
        return None
    must = []
    must_not = []
    if c.get("gender"):
        must.append(models.FieldCondition(key="gender", match=models.MatchValue(value=c["gender"])))
    if c.get("product_type"):
        must.append(models.FieldCondition(key="product_type", match=models.MatchValue(value=c["product_type"])))
    price_min = c.get("price_min")
    price_max = c.get("price_max")
    if price_min is not None or price_max is not None:
        rng = {}
        if price_min is not None:
            rng["gte"] = float(price_min)
        if price_max is not None:
            rng["lte"] = float(price_max)
        must.append(models.FieldCondition(key="price_vnd", range=models.Range(**rng)))
    if c.get("size"):
        must.append(models.FieldCondition(key="sizes", match=models.MatchValue(value=str(c["size"]))))
    if c.get("color"):
        must.append(models.FieldCondition(key="color_family", match=models.MatchText(text=str(c["color"]))))
    if c.get("stock_status"):
        must.append(models.FieldCondition(key="stock_status", match=models.MatchValue(value=c["stock_status"])))
    if c.get("material"):
        must.append(models.FieldCondition(key="material", match=models.MatchText(text=c["material"])))
    if c.get("exclude_material"):
        must_not.append(models.FieldCondition(key="material", match=models.MatchText(text=c["exclude_material"])))
    if c.get("exclude_pattern"):
        must_not.append(models.FieldCondition(key="pattern", match=models.MatchText(text=c["exclude_pattern"])))
    if not must and not must_not:
        return None
    return models.Filter(must=must if must else None, must_not=must_not if must_not else None)


def main():
    logger.info("Loading 60 representative queries from: %s", BENCHMARK_PATH)
    with open(BENCHMARK_PATH, "r", encoding="utf-8") as f:
        bench_data = json.load(f)
    queries = bench_data["queries"]

    settings = get_settings()
    client = get_qdrant_client()
    repo = ProductVectorRepository(client, settings=settings)
    embedder = build_embedding_service()

    http_client = httpx.Client(base_url=OLLAMA_BASE_URL, timeout=120.0)

    # Warmup
    _ = embedder.encode_text("warmup")
    _ = repo.search_maxsim(embedder.encode_text("warmup"), top_k=2)

    # 1. Retrieval Phase: Pre-compute contexts and messages for all 60 queries
    logger.info("Phase 1: Retrieving products & building prompts for all 60 queries...")
    prepared_items = []

    for idx, q in enumerate(queries, 1):
        sample_id = q["sample_id"]
        modality = q["modality"]
        query_text = q["query"]
        is_zero_match = q["is_zero_match"]

        retrieved_products: list[dict[str, Any]] = []

        if is_zero_match:
            retrieved_products = []
        else:
            if modality == "text_only":
                q_filter = build_filter(q.get("constraints", {}))
                vec = embedder.encode_text(q.get("semantic_query") or query_text)
                hits = repo.search_maxsim(vec, top_k=3, product_filter=q_filter)
            elif modality == "image_only":
                img_path = PROJECT_ROOT / q["reference_image_path"]
                img = Image.open(img_path).convert("RGB")
                img_vec = embedder.encode_image(img)
                hits = repo.search_maxsim(img_vec, top_k=3)
            elif modality == "multimodal_cir":
                import numpy as np
                img_path = PROJECT_ROOT / q["reference_image_path"]
                img = Image.open(img_path).convert("RGB")
                img_vec = embedder.encode_image(img)
                txt_vec = embedder.encode_text(query_text)
                iv = np.array(img_vec, dtype=np.float32)
                tv = np.array(txt_vec, dtype=np.float32)
                blended = 0.7 * iv + 0.3 * tv
                norm = np.linalg.norm(blended)
                if norm > 1e-12:
                    blended = blended / norm
                hits = repo.search_maxsim(blended.tolist(), top_k=3)
            else:
                hits = []

            for h in hits:
                p = h.payload or {}
                retrieved_products.append({
                    "sku": str(p.get("sku") or h.point_id),
                    "name": str(p.get("product_name") or ""),
                    "product_type": str(p.get("product_type") or ""),
                    "color": str(p.get("color_family") or ""),
                    "material": str(p.get("material") or ""),
                    "price": f"{int(p.get('price_vnd', 0)):,} VND" if p.get("price_vnd") else "N/A",
                    "price_vnd": int(p.get("price_vnd", 0)),
                    "features": str(p.get("features") or ""),
                    "description": str(p.get("description") or "")[:150]
                })

        product_context_str = build_product_context(retrieved_products)
        messages = build_answer_messages(query_text, retrieved_products)

        prepared_items.append({
            "sample_id": sample_id,
            "modality": modality,
            "sub_group": q["sub_group"],
            "query": query_text,
            "is_zero_match": is_zero_match,
            "expected_behavior": q["expected_behavior"],
            "retrieved_products": retrieved_products,
            "product_context": product_context_str,
            "messages": messages,
            "model_outputs": {}
        })

    logger.info("Phase 1 complete: 60 queries retrieved and prepared.")

    # 2. Generation Phase: Run model-by-model to keep weights resident in RAM
    for m_idx, m_name in enumerate(CONTESTANT_MODELS, 1):
        logger.info("Phase 2 [%d/%d]: Running generation for model %s across 60 queries...", m_idx, len(CONTESTANT_MODELS), m_name)
        # Warmup model once
        try:
            _ = http_client.post("/api/chat", json={"model": m_name, "messages": [{"role": "user", "content": "hi"}], "keep_alive": "10m"})
        except Exception:
            pass

        t_m_start = time.perf_counter()
        for q_idx, item in enumerate(prepared_items, 1):
            try:
                answer, lat = call_ollama(http_client, m_name, item["messages"])
            except Exception as exc:
                logger.warning("Error running %s on %s: %s", m_name, item["sample_id"], exc)
                answer, lat = f"[ERROR: {exc}]", 0.0

            item["model_outputs"][m_name] = {
                "answer": answer,
                "latency_sec": round(lat, 2)
            }

            if q_idx % 20 == 0 or q_idx == len(prepared_items):
                logger.info("  [%s] Completed %d/%d queries (%.1fs elapsed)...", m_name, q_idx, len(prepared_items), time.perf_counter() - t_m_start)

    # 3. Clean up messages field before serialization
    for item in prepared_items:
        del item["messages"]

    out_payload = {
        "benchmark": "yody-product-rag-generation-60",
        "total_queries": len(prepared_items),
        "contestant_models": CONTESTANT_MODELS,
        "results": prepared_items
    }
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(out_payload, f, indent=2, ensure_ascii=False)
    logger.info("Saved raw generation results to: %s", OUTPUT_FILE)


if __name__ == "__main__":
    main()
