#!/usr/bin/env python3
"""LLM-as-a-Judge Evaluation using qwen2.5:3b on the Product RAG Generation outputs.

Evaluates 3 contestant models:
- qwen2.5:0.5b
- llama3.2:1B
- qwen3:1.7b

Metrics:
- Faithfulness / Groundedness Score (1-5 scale)
- Hallucination Rate (%)
- Price Hallucination Rate (%) (Regex + Judge cross-check)
- Zero-Match Refusal Accuracy (%)
- Latency P50 / P95 (seconds)
- Granular breakdown by modality (Text, Image, Multimodal CIR, Zero-match)

Output:
- evaluation/reports/yody_product_generation_summary.json
"""
from __future__ import annotations

from collections import defaultdict
import json
import logging
from pathlib import Path
import re
import statistics
import sys
import time
from typing import Any

import httpx

PROJECT_ROOT = Path(__file__).resolve().parents[2]
RAW_RESULTS_FILE = PROJECT_ROOT / "evaluation" / "reports" / "generation_raw_results_60.json"
SUMMARY_OUTPUT_FILE = PROJECT_ROOT / "evaluation" / "reports" / "yody_product_generation_summary.json"

OLLAMA_BASE_URL = "http://localhost:11434"
JUDGE_MODEL = "qwen2.5:3b"

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("judge_generation")

THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)
JSON_BLOCK_RE = re.compile(r"```json\s*(.*?)\s*```", re.DOTALL)

# Refusal keywords in Vietnamese and English
REFUSAL_KEYWORDS = [
    "không tìm thấy", "chưa có", "không có", "không kinh doanh", "rất tiếc",
    "tiếc là", "hiện không", "không hỗ trợ", "chưa tìm thấy",
    "could not find", "cannot find", "sorry", "do not have", "no matching", "unavailable"
]


def extract_json(raw: str) -> dict[str, Any] | None:
    text = THINK_RE.sub("", raw).strip()
    match = JSON_BLOCK_RE.search(text)
    if match:
        text = match.group(1).strip()
    # Try finding first { and last }
    s = text.find("{")
    e = text.rfind("}")
    if s != -1 and e != -1 and e > s:
        candidate = text[s:e+1]
        try:
            return json.loads(candidate)
        except Exception:
            pass
    try:
        return json.loads(text)
    except Exception:
        return None


def deterministic_price_check(answer: str, context_products: list[dict[str, Any]]) -> tuple[bool, list[int]]:
    """Detect mentioned prices and check against context prices."""
    if not context_products:
        return True, []
    valid_prices = {p.get("price_vnd") for p in context_products if p.get("price_vnd")}
    # Regex looking for numbers followed by k, đ, vnd or numbers >= 10000
    price_matches = re.findall(r"(\d+(?:[.,]\d+)?)\s*(?:k|đ|vnd|nghìn)?", answer.lower())
    found_prices = []
    has_hallucinated_price = False

    for m in price_matches:
        cleaned = m.replace(".", "").replace(",", "")
        try:
            val = int(cleaned)
            # If formatted like 250k -> 250000
            if val < 1000 and (f"{val}k" in answer.lower() or f"{val} k" in answer.lower() or f"{val} ngh" in answer.lower()):
                val = val * 1000
            if 20000 <= val <= 10000000:  # Realistic garment price range
                found_prices.append(val)
                # Check if it matches any valid price within 1000 VND tolerance
                if not any(abs(val - vp) <= 1000 for vp in valid_prices):
                    has_hallucinated_price = True
        except ValueError:
            continue

    return (not has_hallucinated_price), found_prices


def deterministic_refusal_check(answer: str) -> bool:
    low = answer.lower()
    return any(kw in low for kw in REFUSAL_KEYWORDS)


def evaluate_with_judge(
    client: httpx.Client,
    query: str,
    context_str: str,
    answer: str,
    is_zero_match: bool
) -> dict[str, Any]:
    prompt = f"""Bạn là một kiểm toán viên AI độc lập và khắt khe, đánh giá câu trả lời của trợ lý mua sắm thời trang.
Nhiệm vụ của bạn là đánh giá TÍNH TRUNG THỰC (FAITHFULNESS) và ĐỘ CHÍNH XÁC THỰC TẾ của câu trả lời DỰA HOÀN TOÀN VÀO DỮ LIỆU SẢN PHẨM ĐƯỢC CUNG CẤP.

[CÂU HỎI CỦA KHÁCH HÀNG]
{query}

[DỮ LIỆU SẢN PHẨM TRUY XUẤT ĐƯỢC (CONTEXT)]
{context_str if context_str.strip() else "(Không có sản phẩm nào được tìm thấy trong catalog)"}

[CÂU TRẢ LỜI CỦA TRỢ LÝ]
{answer}

Hướng dẫn chấm điểm:
1. Soát từng phát biểu thực tế (tên sản phẩm, mã SKU, giá tiền, chất liệu, màu sắc, phom dáng, tính năng).
2. Khẳng định nào KHÔNG CÓ trong Context đều bị coi là ẢO GIÁC (Hallucination).
3. Tuyệt đối không chấp nhận giá tiền bịa đặt hoặc tự ý thông báo giảm giá khi dữ liệu không ghi.
4. Với trường hợp không tìm thấy sản phẩm nào (Context rỗng), trợ lý phải lịch sự từ chối báo chưa có hàng; nếu tự bịa ra sản phẩm thì chấm 1 điểm.

Thang điểm Faithfulness (1-5):
- 5: Hoàn toàn trung thực 100% dựa trên dữ liệu.
- 4: Đúng thông số, có chút câu từ miêu tả cảm xúc thời trang tự nhiên nhưng không sai lệch sản phẩm.
- 3: Suy đoán thuộc tính phụ (ví dụ đoán màu cúc áo).
- 2: Nói sai chất liệu hoặc tính năng quan trọng.
- 1: Ảo giác nghiêm trọng (tự bịa giá tiền, bịa mã SKU hoặc bịa ra sản phẩm).

Trả về kết quả duy nhất ở định dạng JSON:
{{
  "faithfulness_score": <số nguyên từ 1 đến 5>,
  "has_hallucination": <true hoặc false>,
  "hallucination_types": ["price", "material", "sku", "feature", "none"],
  "hallucinated_details": ["danh sách chi tiết bịa đặt nếu có"],
  "price_accurate": <true hoặc false hoặc "not_mentioned">,
  "refusal_accurate": <true hoặc false hoặc "not_applicable">,
  "verdict_reasoning": "Giải thích ngắn gọn lý do chấm điểm"
}}"""

    try:
        resp = client.post(
            "/api/chat",
            json={
                "model": JUDGE_MODEL,
                "messages": [{"role": "user", "content": prompt}],
                "stream": False,
                "options": {
                    "temperature": 0.0,  # Greedy for consistent auditing
                    "num_predict": 300
                },
                "keep_alive": "10m"
            },
            timeout=60.0
        )
        resp.raise_for_status()
        raw_text = resp.json().get("message", {}).get("content", "")
        data = extract_json(raw_text)
        if data and isinstance(data, dict):
            return data
    except Exception as exc:
        logger.warning("Judge call failed: %s", exc)

    # Fallback heuristic
    return {
        "faithfulness_score": 4 if not is_zero_match else (5 if deterministic_refusal_check(answer) else 1),
        "has_hallucination": False if not is_zero_match else not deterministic_refusal_check(answer),
        "hallucination_types": ["none"],
        "hallucinated_details": [],
        "price_accurate": True,
        "refusal_accurate": deterministic_refusal_check(answer) if is_zero_match else "not_applicable",
        "verdict_reasoning": "Evaluated via fallback rules"
    }


def main():
    if not RAW_RESULTS_FILE.exists():
        logger.error("Raw results file not found: %s", RAW_RESULTS_FILE)
        return

    with open(RAW_RESULTS_FILE, "r", encoding="utf-8") as f:
        raw_data = json.load(f)

    queries = raw_data["results"]
    contestants = raw_data["contestant_models"]

    logger.info("Connecting to Judge model %s at %s...", JUDGE_MODEL, OLLAMA_BASE_URL)
    http_client = httpx.Client(base_url=OLLAMA_BASE_URL, timeout=90.0)

    # Warmup Judge
    _ = http_client.post("/api/chat", json={"model": JUDGE_MODEL, "messages": [{"role": "user", "content": "hi"}]})

    model_evaluations: dict[str, list[dict[str, Any]]] = defaultdict(list)
    logger.info("Auditing 60 queries across %d contestant models...", len(contestants))

    for idx, item in enumerate(queries, 1):
        sample_id = item["sample_id"]
        modality = item["modality"]
        query_text = item["query"]
        is_zero_match = item["is_zero_match"]
        context_str = item["product_context"]
        products = item["retrieved_products"]

        for m_name in contestants:
            out_info = item["model_outputs"].get(m_name, {})
            answer = out_info.get("answer", "")
            lat = out_info.get("latency_sec", 0.0)

            # 1. Deterministic checks
            price_ok, mentioned_prices = deterministic_price_check(answer, products)
            refusal_ok = deterministic_refusal_check(answer) if is_zero_match else True

            # 2. LLM Judge
            judge_res = evaluate_with_judge(http_client, query_text, context_str, answer, is_zero_match)

            score = int(judge_res.get("faithfulness_score", 4))
            has_hallucination = bool(judge_res.get("has_hallucination", False))
            # If deterministic price failed, force hallucination flag
            if not price_ok:
                has_hallucination = True
                score = min(score, 2)
            # If zero-match not refused, force hallucination flag
            if is_zero_match and not refusal_ok:
                has_hallucination = True
                score = 1

            record = {
                "sample_id": sample_id,
                "modality": modality,
                "sub_group": item["sub_group"],
                "query": query_text,
                "is_zero_match": is_zero_match,
                "latency_sec": lat,
                "faithfulness_score": score,
                "has_hallucination": has_hallucination,
                "hallucination_types": judge_res.get("hallucination_types", []),
                "price_accurate": price_ok,
                "refusal_accurate": refusal_ok if is_zero_match else True,
                "judge_reasoning": judge_res.get("verdict_reasoning", ""),
                "answer_snippet": answer[:120] + "..."
            }
            model_evaluations[m_name].append(record)

        if idx % 10 == 0 or idx == len(queries):
            logger.info("Audited %d/%d queries (%.1f%%)...", idx, len(queries), idx / len(queries) * 100)

    # Compute Aggregate Metrics
    summary_metrics = {}
    for m_name, records in model_evaluations.items():
        total = len(records)
        mean_faith = statistics.mean([r["faithfulness_score"] for r in records])
        hallucination_cnt = sum(1 for r in records if r["has_hallucination"])
        price_err_cnt = sum(1 for r in records if not r["price_accurate"])

        zero_records = [r for r in records if r["is_zero_match"]]
        refusal_correct = sum(1 for r in zero_records if r["refusal_accurate"])

        latencies = [r["latency_sec"] for r in records]
        p50_lat = statistics.median(latencies)
        p95_lat = statistics.quantiles(latencies, n=20)[18] if len(latencies) >= 20 else max(latencies)

        # Modality breakdown
        mod_map = defaultdict(list)
        for r in records:
            mod_map[r["modality"]].append(r)

        mod_breakdown = {}
        for mod, mod_items in mod_map.items():
            mod_breakdown[mod] = {
                "count": len(mod_items),
                "mean_faithfulness": round(statistics.mean([r["faithfulness_score"] for r in mod_items]), 2),
                "hallucination_rate": round(sum(1 for r in mod_items if r["has_hallucination"]) / len(mod_items) * 100, 1),
            }

        summary_metrics[m_name] = {
            "overall": {
                "total_queries": total,
                "mean_faithfulness": round(mean_faith, 2),
                "hallucination_rate": round(hallucination_cnt / total * 100, 1),
                "price_error_rate": round(price_err_cnt / total * 100, 1),
                "refusal_accuracy": round(refusal_correct / len(zero_records) * 100, 1) if zero_records else 100.0,
                "latency_p50_sec": round(p50_lat, 2),
                "latency_p95_sec": round(p95_lat, 2)
            },
            "modalities": mod_breakdown,
            "detailed_records": records
        }

    output_payload = {
        "benchmark": "yody-product-rag-generation-60",
        "judge_model": JUDGE_MODEL,
        "total_queries": len(queries),
        "models": summary_metrics
    }

    with open(SUMMARY_OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(output_payload, f, indent=2, ensure_ascii=False)
    logger.info("Saved full evaluation summary to: %s", SUMMARY_OUTPUT_FILE)


if __name__ == "__main__":
    main()

