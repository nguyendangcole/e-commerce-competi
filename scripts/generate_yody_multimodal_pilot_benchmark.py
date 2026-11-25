#!/usr/bin/env python3
"""Generates the Pilot Benchmark (40 Queries) for Multimodal Retrieval (Image + Text) on YODY catalog.

Scenarios:
  - M1: Target Grounding (10 queries) - Model image + Natural language specifying target item
  - M2: Attribute Modification (10 queries) - Studio image + Color modification
  - M3: Attribute Preservation (10 queries) - Studio image + Preserving fabric/style while changing fit/type
  - M4: Multi-Constraint Composition (10 queries) - Studio image + Multiple attribute modifications

Zero-Data-Leakage Guarantees:
  - Reference SKU != Target SKU in M2, M3, M4
  - No target SKU / article_id strings in text queries
  - Pure natural language queries
  - Reference images copied to local directory data/evaluation/retrieval/multimodal_pilot_images/
"""
from __future__ import annotations

import csv
import io
import json
import logging
import os
import shutil
import unicodedata
from pathlib import Path
from PIL import Image

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("generate_multimodal_pilot")

PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = PROJECT_ROOT / "data" / "evaluation" / "retrieval"
IMAGE_DEST_DIR = OUTPUT_DIR / "multimodal_pilot_images"
STUDIO_DIR = unicodedata.normalize("NFD", "/Users/nguyencolece/Downloads/ảnh tải/ảnh studio")
MODEL_DIR = PROJECT_ROOT / "evaluation" / "reports" / "dino_sanity_check_100_skus_model"

OUTPUT_JSON = OUTPUT_DIR / "multimodal_pilot_yody_40.json"
OUTPUT_CSV = OUTPUT_DIR / "multimodal_pilot_yody_40.csv"


def find_studio_image(sku: str) -> str | None:
    sku_dir = os.path.join(STUDIO_DIR, sku)
    if not os.path.exists(sku_dir):
        return None
    files = [f for f in os.listdir(sku_dir) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
    if not files:
        return None
    return os.path.join(sku_dir, sorted(files)[0])


# =============================================================================
# CURATED PILOT SPECIFICATIONS (40 QUERIES - 10 PER SCENARIO)
# =============================================================================

PILOT_SPEC = [
    # -------------------------------------------------------------------------
    # M1: TARGET GROUNDING (10 queries)
    # Model photo showing multiple items; text specifies which item to ground.
    # -------------------------------------------------------------------------
    {
        "query_id": "M1_001",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "002_AKM7011_Tops_AKM7011_DEN_01.jpg",
        "target_sku": "AKM7011",
        "text_query": "Find the black hooded windbreaker jacket the model is wearing.",
        "target_product_name": "Men's hooded windbreaker jacket",
        "target_gender": "Men",
        "target_category": "Tops",
        "target_product_type": "Windbreaker",
        "target_color": "Black",
    },
    {
        "query_id": "M1_002",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "001_ACN6002_Tops_ACN6002_GHI_01.jpg",
        "target_sku": "ACN6002",
        "text_query": "Find the lightweight sun protection jacket in this photo.",
        "target_product_name": "Women's sun protection jacket",
        "target_gender": "Women",
        "target_category": "Tops",
        "target_product_type": "Windbreaker",
        "target_color": "Grey",
    },
    {
        "query_id": "M1_003",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "005_APM7440_Tops_APM7440_DEN_01.jpg",
        "target_sku": "APM7440",
        "text_query": "Find the black short-sleeve polo shirt.",
        "target_product_name": "Men's pique polo shirt",
        "target_gender": "Men",
        "target_category": "Tops",
        "target_product_type": "Polo shirt",
        "target_color": "Black",
    },
    {
        "query_id": "M1_004",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "007_ATM7004_Tops_ATM7004_NAU_01.jpg",
        "target_sku": "ATM7004",
        "text_query": "Find the brown casual cotton t-shirt.",
        "target_product_name": "Men's basic crewneck t-shirt",
        "target_gender": "Men",
        "target_category": "Tops",
        "target_product_type": "T-shirt",
        "target_color": "Brown",
    },
    {
        "query_id": "M1_005",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "008_ATN7020_Tops_ATN7020_DDO_01.jpg",
        "target_sku": "ATN7020",
        "text_query": "Find the red casual t-shirt worn in the picture.",
        "target_product_name": "Women's cotton crewneck t-shirt",
        "target_gender": "Women",
        "target_category": "Tops",
        "target_product_type": "T-shirt",
        "target_color": "Red",
    },
    {
        "query_id": "M1_006",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "009_BCJE25S029_Bottoms_BCJE25S029_SN066_01.jpg",
        "target_sku": "BCJE25S029",
        "text_query": "Find the blue denim jeans trousers.",
        "target_product_name": "Women's straight denim jeans",
        "target_gender": "Women",
        "target_category": "Bottoms",
        "target_product_type": "Jeans",
        "target_color": "Blue",
    },
    {
        "query_id": "M1_007",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "010_BCSP25F020_Bottoms_BCSP25F020_SV012_01.jpg",
        "target_sku": "BCSP25F020",
        "text_query": "Find the casual shorts bottoms in this image.",
        "target_product_name": "Women's casual summer shorts",
        "target_gender": "Women",
        "target_category": "Bottoms",
        "target_product_type": "Shorts",
        "target_color": "Yellow",
    },
    {
        "query_id": "M1_008",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "011_BKCS25S049_Bottoms_BKCS25S049_SE127_01.jpg",
        "target_sku": "BKCS25S049",
        "text_query": "Find the black dress trousers pants the person is wearing.",
        "target_product_name": "Women's wide leg dress trousers",
        "target_gender": "Women",
        "target_category": "Bottoms",
        "target_product_type": "Trousers",
        "target_color": "Black",
    },
    {
        "query_id": "M1_009",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "012_BKTS25S091_Tops_BKTS25S091_SW001_01.jpg",
        "target_sku": "BKTS25S091",
        "text_query": "Find the white short-sleeve top.",
        "target_product_name": "Women's basic short sleeve t-shirt",
        "target_gender": "Women",
        "target_category": "Tops",
        "target_product_type": "T-shirt",
        "target_color": "White",
    },
    {
        "query_id": "M1_010",
        "scenario": "M1_target_grounding",
        "reference_source": "model",
        "reference_file": "004_APK7060_Tops_APK7060_XLA_01.jpg",
        "target_sku": "APK7060",
        "text_query": "Find the green polo shirt worn in the photo.",
        "target_product_name": "Kids' short sleeve pique polo shirt",
        "target_gender": "Kids",
        "target_category": "Tops",
        "target_product_type": "Polo shirt",
        "target_color": "Green",
    },

    # -------------------------------------------------------------------------
    # M2: ATTRIBUTE MODIFICATION (10 queries - Color Modifications)
    # Studio image as ref; text requests a different color; target is real catalog item.
    # -------------------------------------------------------------------------
    {
        "query_id": "M2_001",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "APM7440",  # Black Men's Polo
        "target_sku": "APM7441",     # Blue Men's Polo
        "text_query": "Find a similar men's polo shirt but in blue color.",
        "modification_type": "color",
        "required_changes": {"color_family": "Blue"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_002",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "ATM7004",  # Brown Men's T-shirt
        "target_sku": "ATM7001",     # White Men's T-shirt
        "text_query": "Same style crewneck t-shirt but in white.",
        "modification_type": "color",
        "required_changes": {"color_family": "White"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_003",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "AKM7011",  # Black Men's Windbreaker
        "target_sku": "AKM7012",     # Blue/Navy Men's Windbreaker
        "text_query": "A similar hooded windbreaker jacket but in navy blue.",
        "modification_type": "color",
        "required_changes": {"color_family": "Blue"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_004",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "ATN7020",  # Red Women's T-shirt
        "target_sku": "ATN7021",     # Black Women's T-shirt
        "text_query": "Find this women's cotton t-shirt but in black color.",
        "modification_type": "color",
        "required_changes": {"color_family": "Black"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_005",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "BCJE25S029", # Blue Women's Jeans
        "target_sku": "BCJE25S030",   # Black/Dark Women's Jeans
        "text_query": "Same straight-leg denim jeans but in black.",
        "modification_type": "color",
        "required_changes": {"color_family": "Black"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_006",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "BKCS25S049", # Black Women's Trousers
        "target_sku": "BKCS25S050",   # Beige/Brown Women's Trousers
        "text_query": "Same elegant trousers but in beige brown color.",
        "modification_type": "color",
        "required_changes": {"color_family": "Brown"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_007",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "ACN6002",  # Grey Women's Sun Jacket
        "target_sku": "ACN6001",     # Pink/Light Women's Sun Jacket
        "text_query": "Same sun protection jacket but in light pink color.",
        "modification_type": "color",
        "required_changes": {"color_family": "Pink"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_008",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "APK7060",  # Green Kids Polo
        "target_sku": "APK7061",     # White/Blue Kids Polo
        "text_query": "Same kids polo shirt but in white color.",
        "modification_type": "color",
        "required_changes": {"color_family": "White"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_009",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "BKTS25S091", # White Women's T-shirt
        "target_sku": "BKTS25S092",   # Blue/Navy Women's T-shirt
        "text_query": "A similar basic t-shirt but in dark navy blue.",
        "modification_type": "color",
        "required_changes": {"color_family": "Blue"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M2_010",
        "scenario": "M2_attribute_modification",
        "reference_source": "studio",
        "reference_sku": "BCSP25F020", # Yellow Women's Shorts
        "target_sku": "BCSP25F021",   # Black Women's Shorts
        "text_query": "Find these casual summer shorts in black color.",
        "modification_type": "color",
        "required_changes": {"color_family": "Black"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },

    # -------------------------------------------------------------------------
    # M3: ATTRIBUTE PRESERVATION (10 queries)
    # Explicitly preserves key traits (fabric, style, gender) while shifting another trait.
    # -------------------------------------------------------------------------
    {
        "query_id": "M3_001",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "APM7440",  # Men's Polo
        "target_sku": "ATM7001",     # Men's T-shirt (same casual pique/cotton feel, but crewneck)
        "text_query": "Keep the comfortable cotton fabric and casual style, but show me a crewneck t-shirt instead of a collar polo.",
        "modification_type": "collar_to_crewneck",
        "required_changes": {"product_type": "T-shirt"},
        "preserved_attributes": ["category", "gender", "material"],
    },
    {
        "query_id": "M3_002",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "BKCS25S049", # Women's Long Trousers
        "target_sku": "BCSP25F020",   # Women's Casual Shorts
        "text_query": "Keep the clean minimal look and comfortable waist, but looking for summer shorts instead of long trousers.",
        "modification_type": "length_reduction",
        "required_changes": {"product_type": "Shorts"},
        "preserved_attributes": ["category", "gender", "color_family"],
    },
    {
        "query_id": "M3_003",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "AKM7011",  # Men's Windbreaker Jacket
        "target_sku": "APM7440",     # Men's Casual Tops
        "text_query": "Keep the all-black sporty aesthetic for men, but looking for everyday casual polo top rather than a heavy jacket.",
        "modification_type": "garment_weight",
        "required_changes": {"product_type": "Polo shirt"},
        "preserved_attributes": ["category", "gender", "color_family"],
    },
    {
        "query_id": "M3_004",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "ATM7004",  # Men's Basic T-shirt
        "target_sku": "APM7440",     # Men's Polo
        "text_query": "Keep the masculine everyday styling, but with a collar polo shirt for smart casual office wear.",
        "modification_type": "formality_upgrade",
        "required_changes": {"product_type": "Polo shirt"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M3_005",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "BCJE25S029", # Women's Denim Jeans
        "target_sku": "BKCS25S049",   # Women's Formal Trousers
        "text_query": "Keep the flattering long straight leg cut, but in refined dress trousers fabric instead of casual denim.",
        "modification_type": "fabric_upgrade",
        "required_changes": {"material": "Trousers fabric"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M3_006",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "ACN6002",  # Women's Sun Jacket
        "target_sku": "AKM7011",     # Men's Jacket / unisex windbreaker
        "text_query": "Keep the lightweight windproof outdoor jacket design, but for men in dark black tone.",
        "modification_type": "gender_cross",
        "required_changes": {"gender": "Men", "color_family": "Black"},
        "preserved_attributes": ["category", "product_type"],
    },
    {
        "query_id": "M3_007",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "ATN7020",  # Women's Red T-shirt
        "target_sku": "BKTS25S091",  # Women's White T-shirt
        "text_query": "Keep the comfortable cotton crewneck fit for women, but in clean crisp white color.",
        "modification_type": "color_preservation_fit",
        "required_changes": {"color_family": "White"},
        "preserved_attributes": ["category", "gender", "product_type", "material"],
    },
    {
        "query_id": "M3_008",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "APK7060",  # Kids Polo
        "target_sku": "APM7440",     # Adult Men's Polo
        "text_query": "Keep this classic pique collar polo design, but for adult men.",
        "modification_type": "target_group_shift",
        "required_changes": {"gender": "Men"},
        "preserved_attributes": ["category", "product_type"],
    },
    {
        "query_id": "M3_009",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "BKTS25S091", # Women's White Basic T-shirt
        "target_sku": "ATN7020",      # Women's Red T-shirt
        "text_query": "Keep the same relaxed summer cotton t-shirt silhouette, but in vibrant red color.",
        "modification_type": "vibrant_color_shift",
        "required_changes": {"color_family": "Red"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M3_010",
        "scenario": "M3_attribute_preservation",
        "reference_source": "studio",
        "reference_sku": "BCSP25F020", # Women's Summer Shorts
        "target_sku": "BCJE25S029",   # Women's Denim Jeans
        "text_query": "Keep the casual weekend bottoms vibe, but in long denim jeans pants for cooler weather.",
        "modification_type": "seasonality_shift",
        "required_changes": {"product_type": "Jeans"},
        "preserved_attributes": ["category", "gender"],
    },

    # -------------------------------------------------------------------------
    # M4: MULTI-CONSTRAINT COMPOSITION (10 queries)
    # Combines 2 to 3 distinct modifications simultaneously.
    # -------------------------------------------------------------------------
    {
        "query_id": "M4_001",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "APM7440",  # Men's Black Polo
        "target_sku": "ATM7001",     # Men's White T-shirt
        "text_query": "Make it in white color, collarless crewneck, and lightweight summer cotton.",
        "required_changes": {"color_family": "White", "product_type": "T-shirt"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M4_002",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "AKM7011",  # Men's Black Windbreaker
        "target_sku": "APM7441",     # Men's Blue Polo
        "text_query": "Make it navy blue, short sleeve breathable top, without outer zipper or hood.",
        "required_changes": {"color_family": "Blue", "product_type": "Polo shirt"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M4_003",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "BCJE25S029", # Women's Blue Jeans
        "target_sku": "BKCS25S049",   # Women's Black Dress Trousers
        "text_query": "Make it solid black color, elegant dressy fabric, and suitable for office wear.",
        "required_changes": {"color_family": "Black", "product_type": "Trousers"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M4_004",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "ATM7004",  # Men's Brown T-shirt
        "target_sku": "APM7440",     # Men's Black Polo
        "text_query": "Make it deep black color with a button-down collar for smart casual styling.",
        "required_changes": {"color_family": "Black", "product_type": "Polo shirt"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M4_005",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "ATN7020",  # Women's Red T-shirt
        "target_sku": "BKTS25S091",  # Women's White T-shirt
        "text_query": "Make it solid white color, minimal neutral tone, and loose comfortable fit.",
        "required_changes": {"color_family": "White"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M4_006",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "BKCS25S049", # Women's Black Trousers
        "target_sku": "BCSP25F020",   # Women's Yellow/Light Shorts
        "text_query": "Make it light summer color, above-the-knee length, and relaxed casual holiday wear.",
        "required_changes": {"product_type": "Shorts"},
        "preserved_attributes": ["category", "gender"],
    },
    {
        "query_id": "M4_007",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "ACN6002",  # Women's Grey Sun Jacket
        "target_sku": "AKM7011",     # Men's Black Jacket
        "text_query": "Make it dark black color, masculine fit for men, with a sporty all-weather hood.",
        "required_changes": {"color_family": "Black", "gender": "Men"},
        "preserved_attributes": ["category", "product_type"],
    },
    {
        "query_id": "M4_008",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "APK7060",  # Kids Green Polo
        "target_sku": "APM7440",     # Men's Black Polo
        "text_query": "Make it solid black color, adult men sizing, suitable for business casual office.",
        "required_changes": {"color_family": "Black", "gender": "Men"},
        "preserved_attributes": ["category", "product_type"],
    },
    {
        "query_id": "M4_009",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "BKTS25S091", # Women's White T-shirt
        "target_sku": "ATN7020",      # Women's Red T-shirt
        "text_query": "Make it bold red color, warm vibrant shade, without any chest pocket.",
        "required_changes": {"color_family": "Red"},
        "preserved_attributes": ["category", "gender", "product_type"],
    },
    {
        "query_id": "M4_010",
        "scenario": "M4_multi_constraint_composition",
        "reference_source": "studio",
        "reference_sku": "BCSP25F020", # Women's Yellow Shorts
        "target_sku": "BCJE25S029",   # Women's Blue Jeans
        "text_query": "Make it classic blue denim fabric, full length long pants, with front and back pockets.",
        "required_changes": {"color_family": "Blue", "product_type": "Jeans"},
        "preserved_attributes": ["category", "gender"],
    },
]


def main():
    IMAGE_DEST_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("Destination directory for benchmark images: %s", IMAGE_DEST_DIR)

    processed_queries = []

    for item in PILOT_SPEC:
        qid = item["query_id"]
        scenario = item["scenario"]
        source = item.get("reference_source")

        # Resolve image path
        local_img_name = f"{qid}_ref.jpg"
        local_img_path = IMAGE_DEST_DIR / local_img_name

        if source == "model":
            src_file = MODEL_DIR / item["reference_file"]
            if not src_file.exists():
                raise FileNotFoundError(f"Model image not found: {src_file}")
            shutil.copyfile(src_file, local_img_path)
            ref_sku = item["target_sku"]  # In M1 grounding, the image contains target_sku
        else:
            ref_sku = item["reference_sku"]
            src_path = find_studio_image(ref_sku)
            if not src_path or not os.path.exists(src_path):
                raise FileNotFoundError(f"Studio image not found for SKU: {ref_sku} (path={src_path})")
            shutil.copyfile(src_path, local_img_path)

        # Zero-leakage verification
        target_sku = item["target_sku"]
        text_query = item["text_query"]

        # Ensure no SKU string in text
        if target_sku.lower() in text_query.lower():
            raise ValueError(f"DATA LEAKAGE DETECTED in {qid}: Target SKU {target_sku} appears in text_query!")
        if source == "studio" and ref_sku == target_sku:
            raise ValueError(f"DATA LEAKAGE DETECTED in {qid}: Reference SKU equals Target SKU in CIR scenario!")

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
                "benchmark": "YODY Multimodal Retrieval Pilot Benchmark (40 Queries)",
                "total_queries": len(processed_queries),
                "scenarios": {
                    "M1_target_grounding": 10,
                    "M2_attribute_modification": 10,
                    "M3_attribute_preservation": 10,
                    "M4_multi_constraint_composition": 10,
                },
                "leakage_guarantees": "Zero lexical leakage; disjoint reference and target SKUs; isolated evaluator",
                "queries": processed_queries,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )
    logger.info("Generated benchmark JSON: %s (%d queries)", OUTPUT_JSON, len(processed_queries))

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
    logger.info("Generated benchmark CSV: %s", OUTPUT_CSV)


if __name__ == "__main__":
    main()

