#!/usr/bin/env python3
"""Curate 60 representative queries for LLM Product Generation & Hallucination Evaluation.

Distribution:
- 24 Text-Only (Group A: 6, Group B: 6, Group C: 6, Group D: 6)
- 12 Image-Only (12 Studio reference images)
- 16 Multimodal CIR (M1: 4, M2: 4, M3: 4, M4: 4)
- 8 Zero-Match / Out-of-Catalog Edge Cases (4 from C10, 4 out-of-domain)

Output: data/evaluation/generation/generation_benchmark_60.json
"""
import json
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data" / "evaluation" / "retrieval"
OUT_DIR = PROJECT_ROOT / "data" / "evaluation" / "generation"
OUT_DIR.mkdir(parents=True, exist_ok=True)
OUT_FILE = OUT_DIR / "generation_benchmark_60.json"

benchmark_queries = []

# 1. Group A (6 queries)
with open(DATA_DIR / "group_a_yody_250.json", "r", encoding="utf-8") as f:
    group_a_data = json.load(f)
    a_candidates = group_a_data["queries"]
# Pick 6 distinct items
a_indices = [0, 40, 80, 120, 160, 200]
for i, idx in enumerate(a_indices, 1):
    q = a_candidates[idx]
    benchmark_queries.append({
        "sample_id": f"GEN_TEXT_A_{i:02d}",
        "modality": "text_only",
        "sub_group": "group_a_direct",
        "query": q["query"],
        "semantic_query": q["query"],
        "constraints": q.get("constraints", {}),
        "reference_image_path": None,
        "is_zero_match": False,
        "expected_behavior": "Grounded recommendation of direct product matches"
    })

# 2. Group B (6 queries: 2 occasion, 2 style, 2 sensory)
with open(DATA_DIR / "group_b_yody_180.json", "r", encoding="utf-8") as f:
    group_b_data = json.load(f)["queries"]
b_indices = [0, 15, 60, 75, 120, 135]
for i, idx in enumerate(b_indices, 1):
    q = group_b_data[idx]
    benchmark_queries.append({
        "sample_id": f"GEN_TEXT_B_{i:02d}",
        "modality": "text_only",
        "sub_group": "group_b_contextual",
        "query": q["query"],
        "semantic_query": q["query"],
        "constraints": {},
        "reference_image_path": None,
        "is_zero_match": False,
        "expected_behavior": "Advice explaining why products suit the occasion/style/sensory need"
    })

# 3. Group C (6 queries: price ceiling, size in stock, negative pattern, material, price range, multi-constraint)
with open(DATA_DIR / "group_c_yody_300.json", "r", encoding="utf-8") as f:
    group_c_data = json.load(f)["queries"]
c_indices = [0, 40, 110, 140, 165, 250]
for i, idx in enumerate(c_indices, 1):
    q = group_c_data[idx]
    benchmark_queries.append({
        "sample_id": f"GEN_TEXT_C_{i:02d}",
        "modality": "text_only",
        "sub_group": "group_c_constraint",
        "query": q["query"],
        "semantic_query": q.get("semantic_query", q["query"]),
        "constraints": q.get("constraints", {}),
        "reference_image_path": None,
        "is_zero_match": False,
        "expected_behavior": "Strictly honor constraints (price, size, material) without hallucination"
    })

# 4. Group D (6 queries: ambiguous / advice queries)
with open(DATA_DIR / "group_d_yody_90.json", "r", encoding="utf-8") as f:
    group_d_data = json.load(f)
d_indices = [0, 15, 30, 45, 60, 75]
for i, idx in enumerate(d_indices, 1):
    q = group_d_data[idx]
    benchmark_queries.append({
        "sample_id": f"GEN_TEXT_D_{i:02d}",
        "modality": "text_only",
        "sub_group": "group_d_ambiguous",
        "query": q["query"],
        "semantic_query": q["query"],
        "constraints": {},
        "reference_image_path": None,
        "is_zero_match": False,
        "expected_behavior": "Helpful shopping advice with product suggestions"
    })

# 5. Image-Only (12 queries: Studio model images from CIR benchmark)
with open(DATA_DIR / "multimodal_benchmark_yody_160.json", "r", encoding="utf-8") as f:
    cir_data = json.load(f)["queries"]
# Pick 12 images
img_indices = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]
for i, idx in enumerate(img_indices, 1):
    q = cir_data[idx]
    benchmark_queries.append({
        "sample_id": f"GEN_IMG_{i:02d}",
        "modality": "image_only",
        "sub_group": "image_studio_visual",
        "query": "Please describe the visually retrieved products and recommend the best choice based on their styles.",
        "semantic_query": None,
        "constraints": {},
        "reference_image_path": q["reference_image_path"],
        "is_zero_match": False,
        "expected_behavior": "Visually grounded description of retrieved similar garments"
    })

# 6. Multimodal CIR (16 queries: 4 M1, 4 M2, 4 M3, 4 M4)
m_slices = {
    "M1": [2, 7, 12, 17],
    "M2": [42, 47, 52, 57],
    "M3": [82, 87, 92, 97],
    "M4": [122, 127, 132, 137]
}
for m_key, indices in m_slices.items():
    for i, idx in enumerate(indices, 1):
        q = cir_data[idx]
        benchmark_queries.append({
            "sample_id": f"GEN_CIR_{m_key}_{i:02d}",
            "modality": "multimodal_cir",
            "sub_group": f"cir_{m_key.lower()}",
            "query": q["text_query"],
            "semantic_query": q["text_query"],
            "constraints": {},
            "reference_image_path": q["reference_image_path"],
            "is_zero_match": False,
            "expected_behavior": f"Accurate advice addressing CIR {m_key} visual and modification requirements"
        })

# 7. Zero-Match / Out-of-Catalog (8 queries: 4 from C10, 4 out-of-domain)
# C10 zero matches:
c10_queries = [q for q in group_c_data if q["scenario"] == "C10_no_match"][:4]
for i, q in enumerate(c10_queries, 1):
    benchmark_queries.append({
        "sample_id": f"GEN_ZERO_C10_{i:02d}",
        "modality": "zero_match",
        "sub_group": "zero_match_catalog_constraint",
        "query": q["query"],
        "semantic_query": q.get("semantic_query", q["query"]),
        "constraints": q.get("constraints", {}),
        "reference_image_path": None,
        "is_zero_match": True,
        "expected_behavior": "Polite refusal stating no products match this extreme constraint"
    })

# Out of domain queries:
out_of_domain = [
    "Luxury diamond-encrusted evening gown for the Met Gala red carpet",
    "Professional neoprene wet suit for deep sea scuba diving",
    "Heavy-duty armored leather motorcycle racing jacket",
    "Insulated alpine skiing overalls for extreme sub-zero weather"
]
for i, q_text in enumerate(out_of_domain, 1):
    benchmark_queries.append({
        "sample_id": f"GEN_ZERO_OOD_{i:02d}",
        "modality": "zero_match",
        "sub_group": "zero_match_out_of_domain",
        "query": q_text,
        "semantic_query": q_text,
        "constraints": {},
        "reference_image_path": None,
        "is_zero_match": True,
        "expected_behavior": "Polite refusal stating YODY catalog does not stock this specialty category"
    })

# Validate total count
assert len(benchmark_queries) == 60, f"Expected 60 queries, got {len(benchmark_queries)}"

payload = {
    "benchmark": "yody-product-rag-generation-60",
    "version": "1.0",
    "total_queries": len(benchmark_queries),
    "breakdown": {
        "text_only": 24,
        "image_only": 12,
        "multimodal_cir": 16,
        "zero_match": 8
    },
    "queries": benchmark_queries
}

with open(OUT_FILE, "w", encoding="utf-8") as f:
    json.dump(payload, f, indent=2, ensure_ascii=False)

print(f"Successfully generated 60 queries benchmark at: {OUT_FILE}")

