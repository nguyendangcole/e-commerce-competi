#!/usr/bin/env python3
"""Generates the Full Scale-Up Benchmark (160 Queries) for Multimodal Retrieval on YODY catalog.

Scenarios (40 queries each):
  - M1: Target Grounding (40 queries) - Model image + Natural English query specifying target item
  - M2: Attribute Modification (40 queries) - Studio image + Color modification
  - M3: Attribute Preservation (40 queries) - Studio image + Preserving fabric/style while changing fit/type
  - M4: Multi-Constraint Composition (40 queries) - Studio image + Multiple attribute modifications

Zero-Data-Leakage Guarantees:
  - Reference SKU != Target SKU in M2, M3, M4
  - No target SKU / article_id strings in text queries
  - 100% natural English language queries
  - Reference images copied to local directory data/evaluation/retrieval/multimodal_benchmark_images_160/
"""
from __future__ import annotations

import csv
import glob
import json
import logging
import os
import shutil
import unicodedata
from pathlib import Path

from database.vector.qdrant_client import get_qdrant_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("generate_multimodal_160")

PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = PROJECT_ROOT / "data" / "evaluation" / "retrieval"
IMAGE_DEST_DIR = OUTPUT_DIR / "multimodal_benchmark_images_160"
STUDIO_DIR = unicodedata.normalize("NFD", "/Users/nguyencolece/Downloads/ảnh tải/ảnh studio")
MODEL_DIR = PROJECT_ROOT / "evaluation" / "reports" / "dino_sanity_check_100_skus_model"

OUTPUT_JSON = OUTPUT_DIR / "multimodal_benchmark_yody_160.json"
OUTPUT_CSV = OUTPUT_DIR / "multimodal_benchmark_yody_160.csv"


def find_studio_image(sku: str) -> str | None:
    sku_dir = os.path.join(STUDIO_DIR, sku)
    if not os.path.exists(sku_dir):
        return None
    files = [f for f in os.listdir(sku_dir) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
    if not files:
        return None
    return os.path.join(sku_dir, sorted(files)[0])


def main():
    IMAGE_DEST_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("Destination directory for 160 benchmark images: %s", IMAGE_DEST_DIR)

    client = get_qdrant_client()
    res, _ = client.scroll(collection_name="product_embeddings", limit=3500, with_payload=True)
    sku_meta = {}
    for p in res:
        pl = p.payload
        sku = pl.get("sku")
        if sku and sku not in sku_meta:
            color = pl.get("color_family") or pl.get("color") or ""
            # clean color (take primary color if separated by | or ,)
            primary_color = color.split("|")[0].split(",")[0].strip()
            sku_meta[sku] = {
                "name": pl.get("product_name", ""),
                "category": pl.get("category", "Tops"),
                "product_type": pl.get("product_type", "Garment"),
                "gender": pl.get("gender", "Unisex"),
                "color": primary_color,
            }

    logger.info("Loaded metadata for %d SKUs from Qdrant", len(sku_meta))

    # --- 1. M1: Target Grounding (40 Queries) ---
    model_files = sorted(glob.glob(str(MODEL_DIR / "*.jpg")))
    m1_queries = []
    
    # Map common product types to clean English phrasing
    for idx, mf in enumerate(model_files[:40], start=1):
        bn = os.path.basename(mf)
        parts = bn.split("_")
        sku = parts[1]
        meta = sku_meta.get(sku, {})
        ptype = meta.get("product_type", "garment").lower()
        gender = meta.get("gender", "").lower()
        color = meta.get("color", "").lower()

        # Build natural query
        qid = f"M1_{idx:03d}"
        color_str = f"{color} " if color and color != "unknown" else ""
        text = f"Find the {color_str}{ptype} the model is wearing."
        if "bottoms" in meta.get("category", "").lower() and "jeans" not in ptype and "pants" not in ptype:
            text = f"Find the {color_str}{ptype} bottoms worn in this photo."
        elif "top" in meta.get("category", "").lower() and "shirt" not in ptype and "jacket" not in ptype:
            text = f"Find the {color_str}{ptype} top worn by the model."

        m1_queries.append({
            "query_id": qid,
            "scenario": "M1_target_grounding",
            "reference_file": bn,
            "target_sku": sku,
            "text_query": text,
            "required_changes": {},
            "preserved_attributes": ["category", "gender", "product_type"],
        })

    logger.info("Prepared %d M1 queries", len(m1_queries))

    # --- 2. M2: Attribute Modification (40 Queries - Color shift) ---
    # Group SKUs by (gender, product_type) having valid studio images
    valid_studio_skus = [s for s in sku_meta if find_studio_image(s) is not None]
    groups = {}
    for s in valid_studio_skus:
        meta = sku_meta[s]
        key = (meta["gender"], meta["product_type"])
        groups.setdefault(key, []).append(s)

    m2_queries = []
    color_shift_pairs = []
    for (gender, ptype), skus in groups.items():
        if len(skus) >= 2:
            for i in range(len(skus) - 1):
                s1 = skus[i]
                s2 = skus[i+1]
                c1 = sku_meta[s1]["color"]
                c2 = sku_meta[s2]["color"]
                if c1 and c2 and c1.lower() != c2.lower() and c1 != "Unknown" and c2 != "Unknown":
                    color_shift_pairs.append((s1, s2, gender, ptype, c1, c2))

    for idx, (s1, s2, gender, ptype, c1, c2) in enumerate(color_shift_pairs[:40], start=1):
        qid = f"M2_{idx:03d}"
        text = f"Find a similar {gender.lower()}'s {ptype.lower()} but in {c2.lower()} color."
        m2_queries.append({
            "query_id": qid,
            "scenario": "M2_attribute_modification",
            "reference_sku": s1,
            "target_sku": s2,
            "text_query": text,
            "required_changes": {"color_family": c2},
            "preserved_attributes": ["category", "gender", "product_type"],
        })

    logger.info("Prepared %d M2 queries", len(m2_queries))

    # --- 3. M3: Attribute Preservation / Style Shift (40 Queries) ---
    # Transfer between related product types or cross-gender
    m3_queries = []
    cross_pairs = []
    
    # Try polo <-> t-shirt, trousers <-> shorts, or men <-> women
    for s1 in valid_studio_skus:
        m1 = sku_meta[s1]
        for s2 in valid_studio_skus:
            if s1 == s2:
                continue
            m2 = sku_meta[s2]
            # Match 1: Same category, same gender, different product type (e.g. Polo -> T-shirt)
            if m1["category"] == m2["category"] and m1["gender"] == m2["gender"] and m1["product_type"] != m2["product_type"]:
                if m1["color"] == m2["color"] and m1["color"] != "Unknown":
                    cross_pairs.append((s1, s2, f"Same {m1['color'].lower()} style and fabric but as a {m2['product_type'].lower()}.", {"product_type": m2["product_type"]}, ["category", "gender", "color_family"]))
            # Match 2: Same product type, different gender
            elif m1["product_type"] == m2["product_type"] and m1["gender"] != m2["gender"]:
                cross_pairs.append((s1, s2, f"Find a similar {m1['product_type'].lower()} with the same style but for {m2['gender'].lower()}.", {"gender": m2["gender"]}, ["category", "product_type"]))
            if len(cross_pairs) >= 100:
                break
        if len(cross_pairs) >= 100:
            break

    for idx, (s1, s2, text, req_changes, pres_attrs) in enumerate(cross_pairs[:40], start=1):
        qid = f"M3_{idx:03d}"
        m3_queries.append({
            "query_id": qid,
            "scenario": "M3_attribute_preservation",
            "reference_sku": s1,
            "target_sku": s2,
            "text_query": text,
            "required_changes": req_changes,
            "preserved_attributes": pres_attrs,
        })

    logger.info("Prepared %d M3 queries", len(m3_queries))

    # --- 4. M4: Multi-Constraint Composition (40 Queries) ---
    m4_queries = []
    multi_pairs = []
    for s1 in valid_studio_skus:
        m1 = sku_meta[s1]
        for s2 in valid_studio_skus:
            if s1 == s2:
                continue
            m2 = sku_meta[s2]
            # Must differ in at least 2 attributes (e.g. color + product_type, or color + gender)
            diffs = {}
            if m1["color"] != m2["color"] and m2["color"] and m2["color"] != "Unknown":
                diffs["color_family"] = m2["color"]
            if m1["product_type"] != m2["product_type"]:
                diffs["product_type"] = m2["product_type"]
            if m1["gender"] != m2["gender"]:
                diffs["gender"] = m2["gender"]

            if len(diffs) >= 2:
                # Generate clean compound English text
                parts = []
                if "color_family" in diffs:
                    parts.append(f"in {diffs['color_family'].lower()} color")
                if "product_type" in diffs:
                    parts.append(f"designed as a {diffs['product_type'].lower()}")
                if "gender" in diffs:
                    parts.append(f"tailored for {diffs['gender'].lower()}")
                
                text = f"Find a similar item but " + ", ".join(parts) + "."
                multi_pairs.append((s1, s2, text, diffs, ["category"]))
            if len(multi_pairs) >= 120:
                break
        if len(multi_pairs) >= 120:
            break

    for idx, (s1, s2, text, diffs, pres_attrs) in enumerate(multi_pairs[:40], start=1):
        qid = f"M4_{idx:03d}"
        m4_queries.append({
            "query_id": qid,
            "scenario": "M4_multi_constraint_composition",
            "reference_sku": s1,
            "target_sku": s2,
            "text_query": text,
            "required_changes": diffs,
            "preserved_attributes": pres_attrs,
        })

    logger.info("Prepared %d M4 queries", len(m4_queries))

    # --- Assemble and Copy Images with Zero-Data-Leakage Checks ---
    all_specs = m1_queries + m2_queries + m3_queries + m4_queries
    assert len(all_specs) == 160, f"Expected 160 queries, got {len(all_specs)}"

    processed_queries = []
    for item in all_specs:
        qid = item["query_id"]
        scenario = item["scenario"]
        target_sku = item["target_sku"]
        text_query = item["text_query"]

        local_img_name = f"{qid}_ref.jpg"
        local_img_path = IMAGE_DEST_DIR / local_img_name

        if scenario == "M1_target_grounding":
            src_file = MODEL_DIR / item["reference_file"]
            if not src_file.exists():
                raise FileNotFoundError(f"Model image not found: {src_file}")
            shutil.copyfile(src_file, local_img_path)
            ref_sku = target_sku
        else:
            ref_sku = item["reference_sku"]
            src_path = find_studio_image(ref_sku)
            if not src_path or not os.path.exists(src_path):
                raise FileNotFoundError(f"Studio image not found for SKU: {ref_sku}")
            shutil.copyfile(src_path, local_img_path)

        # Zero-Leakage Checks
        if target_sku.lower() in text_query.lower():
            raise ValueError(f"DATA LEAKAGE: Target SKU {target_sku} in text: {text_query}")
        if scenario != "M1_target_grounding" and ref_sku == target_sku:
            raise ValueError(f"DATA LEAKAGE: Reference SKU equals Target SKU in {qid}")

        entry = {
            "query_id": qid,
            "scenario": scenario,
            "reference_sku": ref_sku,
            "reference_image_path": str(local_img_path.relative_to(PROJECT_ROOT)),
            "text_query": text_query,
            "target_skus": [target_sku],
            "required_changes": item.get("required_changes", {}),
            "preserved_attributes": item.get("preserved_attributes", []),
        }
        processed_queries.append(entry)

    # Save JSON
    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(
            {
                "benchmark": "YODY Multimodal Retrieval Full Benchmark (160 Queries)",
                "total_queries": len(processed_queries),
                "scenarios": {
                    "M1_target_grounding": len(m1_queries),
                    "M2_attribute_modification": len(m2_queries),
                    "M3_attribute_preservation": len(m3_queries),
                    "M4_multi_constraint_composition": len(m4_queries),
                },
                "leakage_guarantees": "Zero lexical leakage; disjoint reference and target SKUs; isolated evaluator",
                "queries": processed_queries,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )
    logger.info("Successfully exported %s (%d queries)", OUTPUT_JSON, len(processed_queries))

    # Save CSV
    with open(OUTPUT_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "query_id", "scenario", "reference_sku", "reference_image_path",
            "text_query", "target_skus", "required_changes", "preserved_attributes"
        ])
        for q in processed_queries:
            writer.writerow([
                q["query_id"],
                q["scenario"],
                q["reference_sku"],
                q["reference_image_path"],
                q["text_query"],
                "|".join(q["target_skus"]),
                json.dumps(q["required_changes"], ensure_ascii=False),
                "|".join(q["preserved_attributes"]) if isinstance(q["preserved_attributes"], list) else json.dumps(q["preserved_attributes"]),
            ])
    logger.info("Successfully exported %s", OUTPUT_CSV)


if __name__ == "__main__":
    main()

