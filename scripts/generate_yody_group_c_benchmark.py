#!/usr/bin/env python3
"""Generate a balanced 300-query Benchmark for Group C: Constraint-Based Retrieval.

Scenarios (10 scenarios, 300 queries total):
  - C1: Price Ceiling (40 queries) -> price <= max_price
  - C2: Size In-Stock (40 queries) -> stock_by_size[size] > 0
  - C3: Availability (30 queries) -> stock_status == 'In stock' & qty > 0
  - C4: Color + Size Combined Stock (40 queries) -> stock_by_color[color][size] > 0
  - C5: Negative Pattern (30 queries) -> exclude_pattern not in pattern
  - C6: Material Composition / Exclusion (25 queries) -> include_mat & exclude_mat
  - C7: Numeric Price Range (25 queries) -> min_price <= price <= max_price
  - C8: Feature Tags (20 queries) -> features contain required tags
  - C9: Multi-Constraint Search (30 queries) -> category + gender + color + size + price
  - C10: No-Match Edge Case (20 queries) -> ground truth is empty []

Outputs:
  - data/evaluation/retrieval/group_c_yody_300.json
  - data/evaluation/retrieval/group_c_yody_300.csv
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
logger = logging.getLogger("generate_group_c")

DEFAULT_CSV = Path("/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv")
OUTPUT_JSON = Path("data/evaluation/retrieval/group_c_yody_300.json")
OUTPUT_CSV = Path("data/evaluation/retrieval/group_c_yody_300.csv")


def load_catalog(csv_path: Path) -> list[dict[str, Any]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Catalog CSV not found at: {csv_path}")
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    # Pre-parse numeric and JSON fields
    for r in rows:
        try:
            r["price_num"] = float(r.get("price_vnd") or 0)
        except ValueError:
            r["price_num"] = 0.0

        try:
            r["stock_qty_num"] = int(float(r.get("stock_qty") or 0))
        except ValueError:
            r["stock_qty_num"] = 0

        try:
            r["stock_by_size_dict"] = json.loads(r.get("stock_by_size") or "{}")
        except Exception:
            r["stock_by_size_dict"] = {}

        try:
            r["stock_by_color_dict"] = json.loads(r.get("stock_by_color") or "{}")
        except Exception:
            r["stock_by_color_dict"] = {}

    logger.info("Loaded %d SKUs from %s", len(rows), csv_path)
    return rows


def parse_in_stock_size(row: dict[str, Any], target_size: str) -> bool:
    d = row.get("stock_by_size_dict", {})
    if not isinstance(d, dict):
        return False
    return d.get(target_size, 0) > 0


def parse_in_stock_color_size(row: dict[str, Any], target_color: str, target_size: str) -> bool:
    d = row.get("stock_by_color_dict", {})
    if not isinstance(d, dict):
        return False
    tc = target_color.lower()
    ts = target_size.upper()

    for col_key, sizes in d.items():
        if tc in col_key.lower():
            if isinstance(sizes, dict) and sizes.get(ts, 0) > 0:
                return True
    return False


# --- C1: Price Ceiling (40 queries) ---
def build_c1_queries(rows: list[dict[str, Any]], target_count: int = 40) -> list[dict[str, Any]]:
    queries = []
    # Configurations: (gender, product_type, price_ceiling, display_price)
    configs = [
        ("Men", "Polo shirt", 250000, "250,000 VND"),
        ("Men", "Polo shirt", 300000, "300,000 VND"),
        ("Men", "Polo shirt", 350000, "350,000 VND"),
        ("Men", "T-shirt", 150000, "150,000 VND"),
        ("Men", "T-shirt", 200000, "200,000 VND"),
        ("Men", "T-shirt", 250000, "250,000 VND"),
        ("Men", "Shirt", 350000, "350,000 VND"),
        ("Men", "Shirt", 450000, "450,000 VND"),
        ("Men", "Jeans", 400000, "400,000 VND"),
        ("Men", "Jeans", 500000, "500,000 VND"),
        ("Men", "Trousers", 350000, "350,000 VND"),
        ("Men", "Shorts", 200000, "200,000 VND"),
        ("Men", "Shorts", 300000, "300,000 VND"),
        ("Men", "Windbreaker", 400000, "400,000 VND"),
        ("Men", "Windbreaker", 500000, "500,000 VND"),
        ("Men", "Sweatshirt", 350000, "350,000 VND"),
        ("Women", "Polo shirt", 200000, "200,000 VND"),
        ("Women", "Polo shirt", 300000, "300,000 VND"),
        ("Women", "T-shirt", 150000, "150,000 VND"),
        ("Women", "T-shirt", 200000, "200,000 VND"),
        ("Women", "Dress", 350000, "350,000 VND"),
        ("Women", "Dress", 450000, "450,000 VND"),
        ("Women", "Dress", 550000, "550,000 VND"),
        ("Women", "Shirt", 300000, "300,000 VND"),
        ("Women", "Shirt", 400000, "400,000 VND"),
        ("Women", "Lounge set", 300000, "300,000 VND"),
        ("Women", "Lounge set", 400000, "400,000 VND"),
        ("Women", "Skirt", 250000, "250,000 VND"),
        ("Women", "Skirt", 350000, "350,000 VND"),
        ("Women", "Jeans", 400000, "400,000 VND"),
        ("Women", "Trousers", 350000, "350,000 VND"),
        ("Women", "Shorts", 200000, "200,000 VND"),
        ("Kids", "T-shirt", 100000, "100,000 VND"),
        ("Kids", "T-shirt", 150000, "150,000 VND"),
        ("Kids", "Polo shirt", 150000, "150,000 VND"),
        ("Kids", "Polo shirt", 200000, "200,000 VND"),
        ("Kids", "Shorts", 150000, "150,000 VND"),
        ("Kids", "Sweatshirt", 200000, "200,000 VND"),
        ("Kids", "Dress", 200000, "200,000 VND"),
        ("Men", "Puffer jacket", 600000, "600,000 VND"),
    ]

    for g, pt, p_max, p_str in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g and r["product_type"] == pt and r["price_num"] <= p_max
        ]
        semantic_query = f"{g}'s {pt.lower()}"
        query_text = f"{g}'s {pt.lower()} under {p_str}"
        queries.append(
            {
                "scenario": "C1_price_ceiling",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "price_max": p_max,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C2: Size In-Stock (40 queries) ---
def build_c2_queries(rows: list[dict[str, Any]], target_count: int = 40) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", "M"),
        ("Men", "Polo shirt", "L"),
        ("Men", "Polo shirt", "XL"),
        ("Men", "Polo shirt", "2XL"),
        ("Men", "Polo shirt", "3XL"),
        ("Men", "T-shirt", "M"),
        ("Men", "T-shirt", "L"),
        ("Men", "T-shirt", "XL"),
        ("Men", "T-shirt", "2XL"),
        ("Men", "Shirt", "M"),
        ("Men", "Shirt", "L"),
        ("Men", "Shirt", "XL"),
        ("Men", "Shirt", "2XL"),
        ("Men", "Jeans", "29"),
        ("Men", "Jeans", "30"),
        ("Men", "Jeans", "31"),
        ("Men", "Jeans", "32"),
        ("Men", "Trousers", "30"),
        ("Men", "Trousers", "31"),
        ("Men", "Trousers", "32"),
        ("Men", "Shorts", "L"),
        ("Men", "Shorts", "XL"),
        ("Women", "Polo shirt", "S"),
        ("Women", "Polo shirt", "M"),
        ("Women", "Polo shirt", "L"),
        ("Women", "Polo shirt", "XL"),
        ("Women", "T-shirt", "S"),
        ("Women", "T-shirt", "M"),
        ("Women", "T-shirt", "L"),
        ("Women", "T-shirt", "XL"),
        ("Women", "Dress", "S"),
        ("Women", "Dress", "M"),
        ("Women", "Dress", "L"),
        ("Women", "Dress", "XL"),
        ("Women", "Shirt", "M"),
        ("Women", "Shirt", "L"),
        ("Women", "Shirt", "XL"),
        ("Women", "Lounge set", "M"),
        ("Women", "Lounge set", "L"),
        ("Women", "Skirt", "M"),
    ]

    for g, pt, sz in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g and r["product_type"] == pt and parse_in_stock_size(r, sz)
        ]
        semantic_query = f"{g}'s {pt.lower()}"
        query_text = f"{g}'s {pt.lower()} available in size {sz}"
        queries.append(
            {
                "scenario": "C2_size_in_stock",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "size": sz,
                    "in_stock": True,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C3: General Availability (30 queries) ---
def build_c3_queries(rows: list[dict[str, Any]], target_count: int = 30) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt"),
        ("Men", "T-shirt"),
        ("Men", "Shirt"),
        ("Men", "Jeans"),
        ("Men", "Trousers"),
        ("Men", "Shorts"),
        ("Men", "Windbreaker"),
        ("Men", "Sweatshirt"),
        ("Men", "Puffer jacket"),
        ("Men", "Belt"),
        ("Women", "Polo shirt"),
        ("Women", "T-shirt"),
        ("Women", "Dress"),
        ("Women", "Shirt"),
        ("Women", "Lounge set"),
        ("Women", "Skirt"),
        ("Women", "Jeans"),
        ("Women", "Trousers"),
        ("Women", "Shorts"),
        ("Women", "Windbreaker"),
        ("Women", "Sweatshirt"),
        ("Women", "Thermal top"),
        ("Kids", "T-shirt"),
        ("Kids", "Polo shirt"),
        ("Kids", "Shorts"),
        ("Kids", "Dress"),
        ("Kids", "Sweatshirt"),
        ("Kids", "Lounge set"),
        ("Kids", "Jeans"),
        ("Men", "Briefs"),
    ]

    for g, pt in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and r.get("stock_status") == "In stock"
            and r["stock_qty_num"] > 0
        ]
        semantic_query = f"{g}'s {pt.lower()}"
        query_text = f"{g}'s {pt.lower()} currently in stock"
        queries.append(
            {
                "scenario": "C3_availability",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "stock_status": "In stock",
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C4: Color + Size Combined Availability (40 queries) ---
def build_c4_queries(rows: list[dict[str, Any]], target_count: int = 40) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", "Black", "L"),
        ("Men", "Polo shirt", "Black", "XL"),
        ("Men", "Polo shirt", "White", "M"),
        ("Men", "Polo shirt", "White", "L"),
        ("Men", "Polo shirt", "Blue", "L"),
        ("Men", "Polo shirt", "Blue", "XL"),
        ("Men", "T-shirt", "Black", "M"),
        ("Men", "T-shirt", "Black", "L"),
        ("Men", "T-shirt", "Black", "XL"),
        ("Men", "T-shirt", "White", "M"),
        ("Men", "T-shirt", "White", "L"),
        ("Men", "T-shirt", "White", "XL"),
        ("Men", "Shirt", "White", "M"),
        ("Men", "Shirt", "White", "L"),
        ("Men", "Shirt", "White", "XL"),
        ("Men", "Shirt", "Blue", "L"),
        ("Men", "Shirt", "Blue", "XL"),
        ("Men", "Shorts", "Black", "L"),
        ("Men", "Shorts", "Black", "XL"),
        ("Men", "Trousers", "Black", "30"),
        ("Men", "Trousers", "Black", "31"),
        ("Men", "Trousers", "Black", "32"),
        ("Women", "Polo shirt", "Black", "M"),
        ("Women", "Polo shirt", "Black", "L"),
        ("Women", "Polo shirt", "White", "S"),
        ("Women", "Polo shirt", "White", "M"),
        ("Women", "Polo shirt", "Pink", "M"),
        ("Women", "Polo shirt", "Pink", "L"),
        ("Women", "T-shirt", "Black", "M"),
        ("Women", "T-shirt", "Black", "L"),
        ("Women", "T-shirt", "White", "S"),
        ("Women", "T-shirt", "White", "M"),
        ("Women", "T-shirt", "Pink", "M"),
        ("Women", "Dress", "Black", "M"),
        ("Women", "Dress", "Beige", "M"),
        ("Women", "Skirt", "Black", "M"),
        ("Women", "Shirt", "White", "M"),
        ("Women", "Shirt", "White", "L"),
        ("Women", "Lounge set", "Black", "M"),
        ("Women", "Lounge set", "Black", "L"),
    ]

    for g, pt, col, sz in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and parse_in_stock_color_size(r, col, sz)
        ]
        semantic_query = f"{col} {g}'s {pt.lower()}"
        query_text = f"{col} {g}'s {pt.lower()} in size {sz}"
        queries.append(
            {
                "scenario": "C4_color_size_stock",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "color": col,
                    "size": sz,
                    "in_stock": True,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C5: Negative Pattern Constraint (30 queries) ---
def build_c5_queries(rows: list[dict[str, Any]], target_count: int = 30) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", "stripes", "stripe"),
        ("Men", "Polo shirt", "print", "print"),
        ("Men", "Polo shirt", "colour blocking", "colour blocking"),
        ("Men", "T-shirt", "stripes", "stripe"),
        ("Men", "T-shirt", "print", "print"),
        ("Men", "T-shirt", "graphics", "print"),
        ("Men", "Shirt", "stripes", "stripe"),
        ("Men", "Shirt", "check pattern", "check"),
        ("Men", "Shorts", "stripes", "stripe"),
        ("Men", "Sweatshirt", "print", "print"),
        ("Women", "Polo shirt", "stripes", "stripe"),
        ("Women", "Polo shirt", "colour blocking", "colour blocking"),
        ("Women", "T-shirt", "stripes", "stripe"),
        ("Women", "T-shirt", "print", "print"),
        ("Women", "T-shirt", "graphics", "print"),
        ("Women", "Dress", "stripes", "stripe"),
        ("Women", "Dress", "floral pattern", "floral"),
        ("Women", "Dress", "print", "print"),
        ("Women", "Shirt", "stripes", "stripe"),
        ("Women", "Shirt", "check pattern", "check"),
        ("Women", "Lounge set", "stripes", "stripe"),
        ("Women", "Lounge set", "print", "print"),
        ("Women", "Skirt", "stripes", "stripe"),
        ("Women", "Skirt", "print", "print"),
        ("Kids", "T-shirt", "stripes", "stripe"),
        ("Kids", "T-shirt", "colour blocking", "colour blocking"),
        ("Kids", "Polo shirt", "stripes", "stripe"),
        ("Kids", "Dress", "stripes", "stripe"),
        ("Men", "Trousers", "stripes", "stripe"),
        ("Women", "Trousers", "stripes", "stripe"),
    ]

    for g, pt, phrase, pattern_key in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and pattern_key not in (r.get("pattern") or "").lower()
        ]
        semantic_query = f"{g}'s {pt.lower()}"
        query_text = f"{g}'s {pt.lower()} without {phrase}"
        queries.append(
            {
                "scenario": "C5_negative_pattern",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "exclude_pattern": pattern_key,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C6: Material Composition / Exclusion (25 queries) ---
def build_c6_queries(rows: list[dict[str, Any]], target_count: int = 25) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", "Cotton", "Polyester"),
        ("Men", "Polo shirt", "Cotton", "Nylon"),
        ("Men", "T-shirt", "Cotton", "Polyester"),
        ("Men", "T-shirt", "Cotton", "Nylon"),
        ("Men", "Shirt", "Cotton", "Polyester"),
        ("Men", "Shirt", "Cotton", "Nylon"),
        ("Men", "Jeans", "Cotton", "Polyester"),
        ("Men", "Shorts", "Cotton", "Polyester"),
        ("Men", "Sweatshirt", "Cotton", "Polyester"),
        ("Women", "Polo shirt", "Cotton", "Polyester"),
        ("Women", "T-shirt", "Cotton", "Polyester"),
        ("Women", "Lounge set", "Cotton", "Polyester"),
        ("Women", "Shirt", "Cotton", "Polyester"),
        ("Women", "Skirt", "Cotton", "Polyester"),
        ("Women", "Shorts", "Cotton", "Polyester"),
        ("Women", "Jeans", "Cotton", "Polyester"),
        ("Kids", "T-shirt", "Cotton", "Polyester"),
        ("Kids", "Polo shirt", "Cotton", "Polyester"),
        ("Kids", "Dress", "Cotton", "Polyester"),
        ("Kids", "Shorts", "Cotton", "Polyester"),
        ("Kids", "Lounge set", "Cotton", "Polyester"),
        ("Men", "Windbreaker", "Polyester", "Cotton"),
        ("Women", "Windbreaker", "Polyester", "Cotton"),
        ("Men", "Polo shirt", "Polyester", "Cotton"),
        ("Women", "Polo shirt", "Polyester", "Cotton"),
    ]

    for g, pt, inc, exc in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and inc.lower() in (r.get("material") or "").lower()
            and exc.lower() not in (r.get("material") or "").lower()
        ]
        semantic_query = f"{inc} {g}'s {pt.lower()}"
        query_text = f"{inc} {g}'s {pt.lower()} without {exc.lower()}"
        queries.append(
            {
                "scenario": "C6_material_exclusion",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "include_material": inc,
                    "exclude_material": exc,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C7: Numeric Price Range (25 queries) ---
def build_c7_queries(rows: list[dict[str, Any]], target_count: int = 25) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", 200000, 350000),
        ("Men", "Polo shirt", 250000, 400000),
        ("Men", "T-shirt", 100000, 200000),
        ("Men", "T-shirt", 150000, 250000),
        ("Men", "Shirt", 300000, 450000),
        ("Men", "Shirt", 350000, 500000),
        ("Men", "Jeans", 350000, 550000),
        ("Men", "Trousers", 250000, 450000),
        ("Men", "Shorts", 150000, 300000),
        ("Men", "Windbreaker", 350000, 600000),
        ("Men", "Sweatshirt", 250000, 400000),
        ("Men", "Puffer jacket", 400000, 800000),
        ("Women", "Polo shirt", 150000, 300000),
        ("Women", "Polo shirt", 200000, 350000),
        ("Women", "T-shirt", 100000, 200000),
        ("Women", "T-shirt", 150000, 250000),
        ("Women", "Lounge set", 250000, 400000),
        ("Women", "Shirt", 250000, 450000),
        ("Women", "Polo shirt", 180000, 320000),
        ("Women", "Shirt", 200000, 350000),
        ("Women", "Lounge set", 200000, 350000),
        ("Women", "Skirt", 200000, 350000),
        ("Women", "Jeans", 300000, 500000),
        ("Kids", "T-shirt", 80000, 150000),
        ("Kids", "Polo shirt", 100000, 200000),
        ("Kids", "Dress", 150000, 300000),
    ]

    for g, pt, p_min, p_max in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and p_min <= r["price_num"] <= p_max
        ]
        semantic_query = f"{g}'s {pt.lower()}"
        query_text = f"{g}'s {pt.lower()} between {p_min:,} and {p_max:,} VND"
        queries.append(
            {
                "scenario": "C7_price_range",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "price_min": p_min,
                    "price_max": p_max,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C8: Functional Features (20 queries) ---
def build_c8_queries(rows: list[dict[str, Any]], target_count: int = 20) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", "breathable"),
        ("Men", "Polo shirt", "stretch"),
        ("Men", "Polo shirt", "soft"),
        ("Men", "Polo shirt", "quick-dry"),
        ("Men", "T-shirt", "breathable"),
        ("Men", "T-shirt", "stretch"),
        ("Men", "T-shirt", "soft"),
        ("Men", "Shirt", "wrinkle-resistant"),
        ("Men", "Shirt", "breathable"),
        ("Men", "Shorts", "stretch"),
        ("Men", "Jeans", "stretch"),
        ("Men", "Windbreaker", "water-repellent"),
        ("Women", "Polo shirt", "breathable"),
        ("Women", "Polo shirt", "soft"),
        ("Women", "T-shirt", "breathable"),
        ("Women", "T-shirt", "soft"),
        ("Women", "Lounge set", "breathable"),
        ("Women", "Shirt", "wrinkle-resistant"),
        ("Women", "Lounge set", "soft"),
        ("Kids", "T-shirt", "breathable"),
    ]

    for g, pt, feat in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and feat in (r.get("features") or "").lower()
        ]
        semantic_query = f"{g}'s {pt.lower()}"
        query_text = f"{g}'s {pt.lower()} with {feat} fabric"
        queries.append(
            {
                "scenario": "C8_features",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "feature": feat,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C9: Multi-Constraint Search (30 queries) ---
def build_c9_queries(rows: list[dict[str, Any]], target_count: int = 30) -> list[dict[str, Any]]:
    queries = []
    configs = [
        ("Men", "Polo shirt", "Black", "L", 350000),
        ("Men", "Polo shirt", "Black", "XL", 400000),
        ("Men", "Polo shirt", "White", "M", 350000),
        ("Men", "Polo shirt", "Blue", "L", 350000),
        ("Men", "T-shirt", "Black", "L", 250000),
        ("Men", "T-shirt", "White", "M", 200000),
        ("Men", "T-shirt", "White", "XL", 250000),
        ("Men", "Shirt", "White", "L", 450000),
        ("Men", "Shirt", "White", "XL", 500000),
        ("Men", "Shirt", "Blue", "L", 450000),
        ("Men", "Shorts", "Black", "L", 300000),
        ("Men", "Shorts", "Black", "XL", 350000),
        ("Men", "Trousers", "Black", "31", 450000),
        ("Men", "Trousers", "Black", "32", 450000),
        ("Women", "Polo shirt", "Black", "M", 300000),
        ("Women", "Polo shirt", "Black", "L", 350000),
        ("Women", "Polo shirt", "White", "M", 300000),
        ("Women", "Polo shirt", "Pink", "M", 350000),
        ("Women", "T-shirt", "Black", "M", 200000),
        ("Women", "T-shirt", "White", "S", 200000),
        ("Women", "T-shirt", "White", "M", 200000),
        ("Women", "Dress", "Black", "M", 500000),
        ("Women", "Dress", "Beige", "M", 300000),
        ("Women", "Lounge set", "Black", "L", 350000),
        ("Women", "Shirt", "White", "M", 400000),
        ("Women", "Shirt", "White", "L", 450000),
        ("Women", "Lounge set", "Black", "M", 350000),
        ("Women", "Lounge set", "Black", "L", 400000),
        ("Women", "Skirt", "Black", "M", 350000),
        ("Women", "Jeans", "Blue", "28", 500000),
    ]

    for g, pt, col, sz, p_max in configs[:target_count]:
        gt = [
            r["sku"]
            for r in rows
            if r["gender"] == g
            and r["product_type"] == pt
            and parse_in_stock_color_size(r, col, sz)
            and r["price_num"] <= p_max
        ]
        semantic_query = f"{col} {g}'s {pt.lower()}"
        query_text = f"{col} {g}'s {pt.lower()} in size {sz} under {p_max:,} VND"
        queries.append(
            {
                "scenario": "C9_multi_constraint",
                "query": query_text,
                "semantic_query": semantic_query,
                "constraints": {
                    "gender": g,
                    "product_type": pt,
                    "color": col,
                    "size": sz,
                    "price_max": p_max,
                    "in_stock": True,
                },
                "num_relevant": len(gt),
                "relevant_skus": gt,
            }
        )
    return queries


# --- C10: No-Match Edge Cases (20 queries) ---
def build_c10_queries(rows: list[dict[str, Any]], target_count: int = 20) -> list[dict[str, Any]]:
    # Guaranteed impossible queries in this catalog:
    # Extremely low prices, non-existent sizes, or non-existent garment combinations
    no_match_specs = [
        ("Men's winter puffer jacket under 15,000 VND", "Men's winter puffer jacket", {"gender": "Men", "product_type": "Puffer jacket", "price_max": 15000}),
        ("Women's trench coat under 10,000 VND", "Women's trench coat", {"gender": "Women", "product_type": "Coat", "price_max": 10000}),
        ("Men's leather jacket under 20,000 VND", "Men's leather jacket", {"gender": "Men", "product_type": "Jacket", "material": "Leather", "price_max": 20000}),
        ("Women's party evening dress under 15,000 VND", "Women's party evening dress", {"gender": "Women", "product_type": "Dress", "price_max": 15000}),
        ("Men's jeans under 10,000 VND", "Men's jeans", {"gender": "Men", "product_type": "Jeans", "price_max": 10000}),
        ("Men's polo shirts in size 6XL", "Men's polo shirts", {"gender": "Men", "product_type": "Polo shirt", "size": "6XL"}),
        ("Women's dresses in size 5XL", "Women's dresses", {"gender": "Women", "product_type": "Dress", "size": "5XL"}),
        ("Men's trousers in size 46", "Men's trousers", {"gender": "Men", "product_type": "Trousers", "size": "46"}),
        ("Women's jackets in size 6XL", "Women's jackets", {"gender": "Women", "product_type": "Jacket", "size": "6XL"}),
        ("Kids' t-shirts in size 4XL", "Kids' t-shirts", {"gender": "Kids", "product_type": "T-shirt", "size": "4XL"}),
        ("Yellow men's jeans in size 34", "Yellow men's jeans", {"gender": "Men", "product_type": "Jeans", "color": "Yellow", "size": "34"}),
        ("Purple women's leather jacket size XL", "Purple women's leather jacket", {"gender": "Women", "product_type": "Jacket", "material": "Leather", "color": "Purple", "size": "XL"}),
        ("Neon green men's formal suit", "Neon green men's formal suit", {"gender": "Men", "product_type": "Suit", "color": "Neon Green"}),
        ("Pure silk men's denim jacket", "Pure silk men's denim jacket", {"gender": "Men", "product_type": "Jacket", "material": "Silk"}),
        ("Men's wool trench coat between 5,000 and 15,000 VND", "Men's wool trench coat", {"gender": "Men", "product_type": "Coat", "price_min": 5000, "price_max": 15000}),
        ("Women's cashmere sweater under 20,000 VND", "Women's cashmere sweater", {"gender": "Women", "product_type": "Sweater", "price_max": 20000}),
        ("Kids' leather motorcycle jacket", "Kids' leather motorcycle jacket", {"gender": "Kids", "product_type": "Jacket", "material": "Leather"}),
        ("Men's velvet trousers under 30,000 VND", "Men's velvet trousers", {"gender": "Men", "product_type": "Trousers", "price_max": 30000}),
        ("Women's gold sequin ball gown", "Women's gold sequin ball gown", {"gender": "Women", "product_type": "Dress", "color": "Gold"}),
        ("Men's swimwear trunks under 10,000 VND", "Men's swimwear trunks", {"gender": "Men", "product_type": "Swimwear", "price_max": 10000}),
    ]

    queries = []
    for q_text, sem_text, constraints in no_match_specs[:target_count]:
        queries.append(
            {
                "scenario": "C10_no_match",
                "query": q_text,
                "semantic_query": sem_text,
                "constraints": constraints,
                "num_relevant": 0,
                "relevant_skus": [],
            }
        )
    return queries


def main():
    parser = argparse.ArgumentParser(description="Generate 300-query Group C benchmark for YODY catalog")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV, help="Path to catalog CSV")
    parser.add_argument("--output-json", type=Path, default=OUTPUT_JSON, help="Output JSON path")
    parser.add_argument("--output-csv", type=Path, default=OUTPUT_CSV, help="Output CSV path")
    args = parser.parse_args()

    rows = load_catalog(args.csv)

    all_queries: list[dict[str, Any]] = []

    logger.info("Generating C1: Price Ceiling (40)...")
    c1 = build_c1_queries(rows, 40)
    all_queries.extend(c1)

    logger.info("Generating C2: Size In-Stock (40)...")
    c2 = build_c2_queries(rows, 40)
    all_queries.extend(c2)

    logger.info("Generating C3: Availability (30)...")
    c3 = build_c3_queries(rows, 30)
    all_queries.extend(c3)

    logger.info("Generating C4: Color + Size Combined Stock (40)...")
    c4 = build_c4_queries(rows, 40)
    all_queries.extend(c4)

    logger.info("Generating C5: Negative Pattern (30)...")
    c5 = build_c5_queries(rows, 30)
    all_queries.extend(c5)

    logger.info("Generating C6: Material Composition / Exclusion (25)...")
    c6 = build_c6_queries(rows, 25)
    all_queries.extend(c6)

    logger.info("Generating C7: Numeric Price Range (25)...")
    c7 = build_c7_queries(rows, 25)
    all_queries.extend(c7)

    logger.info("Generating C8: Feature Tags (20)...")
    c8 = build_c8_queries(rows, 20)
    all_queries.extend(c8)

    logger.info("Generating C9: Multi-Constraint (30)...")
    c9 = build_c9_queries(rows, 30)
    all_queries.extend(c9)

    logger.info("Generating C10: No-Match Edge Cases (20)...")
    c10 = build_c10_queries(rows, 20)
    all_queries.extend(c10)

    # Assign query IDs
    scenario_counts: dict[str, int] = defaultdict(int)
    for q in all_queries:
        sc = q["scenario"]
        scenario_counts[sc] += 1
        q["query_id"] = f"{sc.split('_')[0]}_{scenario_counts[sc]:03d}"

    # Log summary
    logger.info("Total queries generated: %d", len(all_queries))
    for sc, count in sorted(scenario_counts.items()):
        non_zero = sum(1 for q in all_queries if q["scenario"] == sc and q["num_relevant"] > 0)
        logger.info("  %s: %d queries (non-zero GT: %d)", sc, count, non_zero)

    # Export JSON
    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "dataset": "yody-text-retrieval-group-c-v1",
        "catalog_source": str(args.csv),
        "total_catalog_skus": len(rows),
        "total_queries": len(all_queries),
        "distribution": {sc: count for sc, count in sorted(scenario_counts.items())},
        "queries": all_queries,
    }
    with open(args.output_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    logger.info("Saved JSON benchmark to: %s", args.output_json)

    # Export CSV
    args.output_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = ["query_id", "scenario", "query", "semantic_query", "num_relevant", "constraints", "relevant_skus"]
    with open(args.output_csv, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for q in all_queries:
            constraints_str = "; ".join(f"{k}={v}" for k, v in q.get("constraints", {}).items())
            skus_str = ";".join(q.get("relevant_skus", []))
            writer.writerow({
                "query_id": q["query_id"],
                "scenario": q["scenario"],
                "query": q["query"],
                "semantic_query": q.get("semantic_query", ""),
                "num_relevant": q["num_relevant"],
                "constraints": constraints_str,
                "relevant_skus": skus_str,
            })
    logger.info("Saved CSV benchmark to: %s", args.output_csv)


if __name__ == "__main__":
    main()
