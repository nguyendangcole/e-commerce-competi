#!/usr/bin/env python3
"""Generate a balanced 250-query Text-only Retrieval Benchmark for Group A (S1-S5)

Reads `catalog_yody_enriched_en.csv` (1,182 SKUs) and automatically constructs
50 queries per scenario with deterministic Multi-SKU Ground Truth:
  - S1: Category Search (50 queries) -> gender + product_type
  - S2: Attribute Search (50 queries) -> product_type + sleeve / neckline / fit
  - S3: Multi-Attribute Search (50 queries) -> combination of >= 3 attributes
  - S4: Color Search (50 queries) -> color / color_family + product_type
  - S5: Material Search (50 queries) -> material / fabric_desc + product_type

Outputs: `data/evaluation/retrieval/group_a_yody_250.json`
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
import json
import logging
from pathlib import Path
import random
from typing import Any

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("generate_group_a")

DEFAULT_CSV = Path("/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv")
OUTPUT_PATH = Path("data/evaluation/retrieval/group_a_yody_250.json")


def load_catalog(csv_path: Path) -> list[dict[str, str]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Catalog CSV not found at: {csv_path}")
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def match_color(row: dict[str, str], target_color: str) -> bool:
    target = target_color.strip().lower()
    col_str = (row.get("color") or "").lower()
    fam_str = (row.get("color_family") or "").lower()
    desc_str = (row.get("description") or "").lower()
    # Check split tokens
    colors = [c.strip() for c in col_str.split("|") if c.strip()]
    fams = [f.strip() for f in fam_str.split("|") if f.strip()]
    if target in colors or target in fams:
        return True
    if any(target in c for c in colors) or any(target in f for f in fams):
        return True
    return target in desc_str


def match_material(row: dict[str, str], target_mat: str) -> bool:
    target = target_mat.strip().lower()
    mat_str = (row.get("material") or "").lower()
    fabric_str = (row.get("fabric_desc") or "").lower()
    desc_str = (row.get("description") or "").lower()
    return target in mat_str or target in fabric_str or target in desc_str


def match_attribute(row: dict[str, str], attr_type: str, attr_val: str) -> bool:
    val = (row.get(attr_type) or "").strip().lower()
    target = attr_val.strip().lower()
    return target == val or target in val


def build_s1_category_queries(rows: list[dict[str, str]], target_count: int = 50) -> list[dict[str, Any]]:
    """S1: Category Search (gender + product_type)."""
    groups = defaultdict(list)
    for r in rows:
        g = (r.get("gender") or "").strip()
        pt = (r.get("product_type") or "").strip()
        if g and pt and g != "Unisex":
            groups[(g, pt)].append(r["sku"])

    # Sort by frequency to prioritize rich categories, but ensure diversity
    sorted_combos = sorted(groups.items(), key=lambda x: len(x[1]), reverse=True)
    queries = []
    
    # We take top diverse combos
    for (g, pt), skus in sorted_combos:
        if len(skus) < 2:
            continue
        g_phrase = "Men's" if g == "Men" else ("Women's" if g == "Women" else "Kids'")
        q_text = f"{g_phrase} {pt.lower()}"
        queries.append({
            "scenario": "S1_category",
            "query": q_text,
            "constraints": {"gender": g, "product_type": pt},
            "relevant_skus": sorted(list(set(skus))),
            "note": f"Category query matching {len(skus)} SKUs in {g} {pt}",
        })
        if len(queries) >= target_count:
            break
            
    # If not enough, add product_type without gender
    if len(queries) < target_count:
        pt_groups = defaultdict(list)
        for r in rows:
            pt = (r.get("product_type") or "").strip()
            if pt:
                pt_groups[pt].append(r["sku"])
        for pt, skus in sorted(pt_groups.items(), key=lambda x: len(x[1]), reverse=True):
            if len(skus) >= 3 and not any(q["query"] == pt.lower() for q in queries):
                queries.append({
                    "scenario": "S1_category",
                    "query": pt.lower(),
                    "constraints": {"product_type": pt},
                    "relevant_skus": sorted(list(set(skus))),
                    "note": f"General category search for {pt}",
                })
                if len(queries) >= target_count:
                    break

    return queries[:target_count]


def build_s2_attribute_queries(rows: list[dict[str, str]], target_count: int = 50) -> list[dict[str, Any]]:
    """S2: Attribute Search (product_type + sleeve / neckline / fit / length)."""
    combos = defaultdict(list)
    for r in rows:
        pt = (r.get("product_type") or "").strip()
        if not pt:
            continue
        sleeve = (r.get("sleeve") or "").strip()
        neck = (r.get("neckline") or "").strip()
        fit = (r.get("fit") or "").strip()
        
        if sleeve and sleeve not in ("Straps", "3/4 sleeves"):
            combos[("sleeve", sleeve, pt)].append(r["sku"])
        if neck and neck not in ("Wide neck", "Boat neck"):
            combos[("neckline", neck, pt)].append(r["sku"])
        if fit and fit != "Unknown":
            combos[("fit", fit, pt)].append(r["sku"])

    sorted_combos = sorted(combos.items(), key=lambda x: len(x[1]), reverse=True)
    queries = []
    seen_queries = set()

    for (attr_type, attr_val, pt), skus in sorted_combos:
        if len(skus) < 2:
            continue
        q_text = f"{attr_val.lower()} {pt.lower()}"
        if q_text in seen_queries:
            continue
        seen_queries.add(q_text)
        queries.append({
            "scenario": "S2_attribute",
            "query": q_text,
            "constraints": {attr_type: attr_val, "product_type": pt},
            "relevant_skus": sorted(list(set(skus))),
            "note": f"Single structural attribute ({attr_type}={attr_val}) with {pt}",
        })
        if len(queries) >= target_count:
            break

    return queries[:target_count]


def build_s3_multi_attribute_queries(rows: list[dict[str, str]], target_count: int = 50) -> list[dict[str, Any]]:
    """S3: Multi-Attribute Search (combination of >= 3 attributes)."""
    combos = defaultdict(list)
    for r in rows:
        g = (r.get("gender") or "").strip()
        pt = (r.get("product_type") or "").strip()
        c_fam = [c.strip() for c in (r.get("color_family") or "").split("|") if c.strip() and c.strip() != "Unknown"]
        mat = (r.get("material") or "").strip()
        sleeve = (r.get("sleeve") or "").strip()
        fit = (r.get("fit") or "").strip()

        if not (g and pt and g != "Unisex"):
            continue

        for col in c_fam[:2]:
            # Combo 1: Gender + Color + Material + ProductType (4 attributes)
            if mat and mat != "Unknown":
                combos[("g_col_mat", g, col, mat, pt)].append(r["sku"])
            # Combo 2: Gender + Color + Sleeve + ProductType (4 attributes)
            if sleeve and sleeve in ("Short sleeves", "Long sleeves", "Sleeveless"):
                combos[("g_col_sleeve", g, col, sleeve, pt)].append(r["sku"])
            # Combo 3: Gender + Color + Fit + ProductType (4 attributes)
            if fit and fit in ("Slim fit", "Regular fit", "Loose", "Fitted"):
                combos[("g_col_fit", g, col, fit, pt)].append(r["sku"])

    sorted_combos = sorted(combos.items(), key=lambda x: len(x[1]), reverse=True)
    queries = []
    seen = set()

    for key, skus in sorted_combos:
        if len(skus) < 2:
            continue
        kind = key[0]
        g, col = key[1], key[2]
        pt = key[-1]
        g_phrase = "men's" if g == "Men" else ("women's" if g == "Women" else "kids'")

        if kind == "g_col_mat":
            mat = key[3]
            q_text = f"{g_phrase} {col.lower()} {mat.lower()} {pt.lower()}"
            constraints = {"gender": g, "color": col, "material": mat, "product_type": pt}
        elif kind == "g_col_sleeve":
            sleeve = key[3]
            q_text = f"{g_phrase} {col.lower()} {sleeve.lower()} {pt.lower()}"
            constraints = {"gender": g, "color": col, "sleeve": sleeve, "product_type": pt}
        elif kind == "g_col_fit":
            fit = key[3]
            q_text = f"{g_phrase} {col.lower()} {fit.lower()} {pt.lower()}"
            constraints = {"gender": g, "color": col, "fit": fit, "product_type": pt}
        else:
            continue

        if q_text in seen:
            continue
        seen.add(q_text)

        queries.append({
            "scenario": "S3_multi_attribute",
            "query": q_text,
            "constraints": constraints,
            "relevant_skus": sorted(list(set(skus))),
            "note": f"Complex compositional query with {len(constraints)} attributes",
        })
        if len(queries) >= target_count:
            break

    return queries[:target_count]


def build_s4_color_queries(rows: list[dict[str, str]], target_count: int = 50) -> list[dict[str, Any]]:
    """S4: Color Search (color / color_family + product_type)."""
    target_colors = [
        "Black", "White", "Blue", "Navy", "Dark Blue", "Light Blue",
        "Grey", "Dark Grey", "Light Grey", "Beige", "Brown", "Pink",
        "Light Pink", "Green", "Red", "Yellow", "Orange", "Purple"
    ]
    
    # Map colors to matching products
    color_matches = defaultdict(lambda: defaultdict(list))
    for r in rows:
        pt = (r.get("product_type") or "").strip()
        if not pt:
            continue
        for col in target_colors:
            if match_color(r, col):
                color_matches[col][pt].append(r["sku"])

    # Collect pairs with >= 2 SKUs
    candidates = []
    for col, pt_dict in color_matches.items():
        for pt, skus in pt_dict.items():
            if len(skus) >= 2:
                candidates.append((col, pt, skus))

    # Sort by frequency to have strong representation, but mix colors
    candidates.sort(key=lambda x: len(x[2]), reverse=True)
    
    queries = []
    seen = set()
    for col, pt, skus in candidates:
        q_text = f"{col.lower()} {pt.lower()}"
        if q_text in seen:
            continue
        seen.add(q_text)
        queries.append({
            "scenario": "S4_color",
            "query": q_text,
            "constraints": {"color": col, "product_type": pt},
            "relevant_skus": sorted(list(set(skus))),
            "note": f"Color-specific search for {col} {pt}",
        })
        if len(queries) >= target_count:
            break

    return queries[:target_count]


def build_s5_material_queries(rows: list[dict[str, str]], target_count: int = 50) -> list[dict[str, Any]]:
    """S5: Material Search (material / fabric_desc + product_type)."""
    target_mats = [
        "Cotton", "Polyester", "Nylon", "Viscose", "Leather",
        "Coffee yarn", "Modal", "Lyocell", "Spandex", "Faux leather"
    ]

    mat_matches = defaultdict(lambda: defaultdict(list))
    for r in rows:
        pt = (r.get("product_type") or "").strip()
        if not pt:
            continue
        for m in target_mats:
            if match_material(r, m):
                mat_matches[m][pt].append(r["sku"])

    candidates = []
    for m, pt_dict in mat_matches.items():
        for pt, skus in pt_dict.items():
            if len(skus) >= 2:
                candidates.append((m, pt, skus))

    candidates.sort(key=lambda x: len(x[2]), reverse=True)

    queries = []
    seen = set()
    for m, pt, skus in candidates:
        q_text = f"{m.lower()} {pt.lower()}"
        if q_text in seen:
            continue
        seen.add(q_text)
        queries.append({
            "scenario": "S5_material",
            "query": q_text,
            "constraints": {"material": m, "product_type": pt},
            "relevant_skus": sorted(list(set(skus))),
            "note": f"Material-specific search for {m} {pt}",
        })
        if len(queries) >= target_count:
            break

    return queries[:target_count]


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate 250 queries for Text Retrieval Group A")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV, help="Path to catalog CSV")
    parser.add_argument("--output", type=Path, default=OUTPUT_PATH, help="Output JSON path")
    args = parser.parse_args()

    logger.info("Loading YODY catalog from: %s", args.csv)
    rows = load_catalog(args.csv)
    logger.info("Loaded %d SKUs from catalog.", len(rows))

    s1 = build_s1_category_queries(rows, target_count=50)
    s2 = build_s2_attribute_queries(rows, target_count=50)
    s3 = build_s3_multi_attribute_queries(rows, target_count=50)
    s4 = build_s4_color_queries(rows, target_count=50)
    s5 = build_s5_material_queries(rows, target_count=50)

    logger.info("Generated S1 (Category): %d queries", len(s1))
    logger.info("Generated S2 (Attribute): %d queries", len(s2))
    logger.info("Generated S3 (Multi-Attribute): %d queries", len(s3))
    logger.info("Generated S4 (Color): %d queries", len(s4))
    logger.info("Generated S5 (Material): %d queries", len(s5))

    all_queries = []
    for idx, q in enumerate(s1, start=1):
        q["id"] = f"A_S1_{idx:03d}"
        q["num_relevant"] = len(q["relevant_skus"])
        all_queries.append(q)

    for idx, q in enumerate(s2, start=1):
        q["id"] = f"A_S2_{idx:03d}"
        q["num_relevant"] = len(q["relevant_skus"])
        all_queries.append(q)

    for idx, q in enumerate(s3, start=1):
        q["id"] = f"A_S3_{idx:03d}"
        q["num_relevant"] = len(q["relevant_skus"])
        all_queries.append(q)

    for idx, q in enumerate(s4, start=1):
        q["id"] = f"A_S4_{idx:03d}"
        q["num_relevant"] = len(q["relevant_skus"])
        all_queries.append(q)

    for idx, q in enumerate(s5, start=1):
        q["id"] = f"A_S5_{idx:03d}"
        q["num_relevant"] = len(q["relevant_skus"])
        all_queries.append(q)

    payload = {
        "dataset": "yody-text-retrieval-group-a-v1",
        "catalog_source": str(args.csv),
        "total_catalog_skus": len(rows),
        "total_queries": len(all_queries),
        "distribution": {
            "S1_category": len(s1),
            "S2_attribute": len(s2),
            "S3_multi_attribute": len(s3),
            "S4_color": len(s4),
            "S5_material": len(s5),
        },
        "queries": all_queries,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with open(args.output, mode="w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    logger.info("Successfully exported %d queries to: %s", len(all_queries), args.output)

    # Print summary table
    print("\n" + "=" * 60)
    print(f"BENCHMARK DATASET GENERATION SUMMARY: {len(all_queries)} QUERIES")
    print("=" * 60)
    for sc, count in payload["distribution"].items():
        sample_q = next(q["query"] for q in all_queries if q["scenario"] == sc)
        avg_rel = sum(q["num_relevant"] for q in all_queries if q["scenario"] == sc) / count
        print(f"  {sc:<20}: {count} queries | Avg GT size: {avg_rel:.1f} SKUs | e.g. '{sample_q}'")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    main()

