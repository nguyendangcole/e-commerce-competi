"""Extract and organize all 1,011 LookBench RealStudioFlat products into per-product subfolders.

Output directory: `/Users/nguyencolece/Desktop/lookbench_realstudioflat/`
Structure:
  - `ingest/<Category_SKU>/<sku>_view{idx}.jpg`: All studio catalog photos for indexing.
  - `testing/<Category_SKU>/<sku>_query.jpg`: Test query photo for visual search evaluation.
  - `catalog_lookbench.csv`: 1,011 products with full e-commerce metadata.
  - `test_ground_truth.csv`: 1,011 query ground-truth records.
"""
from __future__ import annotations

import csv
import io
import logging
from pathlib import Path
import re
import shutil
import time

from huggingface_hub import hf_hub_download
from PIL import Image
import pyarrow.parquet as pq

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("export_lookbench_full")

DEFAULT_OUTPUT_DIR = Path("/Users/nguyencolece/Desktop/lookbench_realstudioflat")


def clean_category_name(cat: str) -> str:
    cleaned = cat.strip().replace("-", " ").replace("_", " ").title()
    # Normalize variants
    if "T Shirt" in cleaned:
        cleaned = "TShirt"
    elif "Tote Bag" in cleaned or "Handbag" in cleaned or "Drawstring Bag" in cleaned:
        cleaned = "Bag"
    elif "Denim Shorts" in cleaned:
        cleaned = "Shorts"
    elif "Leather Jacket" in cleaned:
        cleaned = "Jacket"
    elif "Shoe" in cleaned or "Boot" in cleaned or "Sneaker" in cleaned:
        cleaned = "Shoes"
    # Remove special characters
    return re.sub(r"[^A-Za-z0-9]", "", cleaned) or "Fashion"


def main() -> None:
    output_dir = DEFAULT_OUTPUT_DIR
    ingest_dir = output_dir / "ingest"
    testing_dir = output_dir / "testing"

    # Clean previous output directory cleanly
    if output_dir.exists():
        logger.info(f"Clearing previous directory: {output_dir}")
        shutil.rmtree(output_dir)

    ingest_dir.mkdir(parents=True, exist_ok=True)
    testing_dir.mkdir(parents=True, exist_ok=True)

    logger.info("Loading LookBench RealStudioFlat parquets from local HF cache...")
    f_gal = hf_hub_download(
        repo_id="srpone/look-bench",
        filename="v20251201/real_studio_flat/gallery.parquet",
        repo_type="dataset",
    )
    f_qry = hf_hub_download(
        repo_id="srpone/look-bench",
        filename="v20251201/real_studio_flat/query.parquet",
        repo_type="dataset",
    )

    table_gal = pq.read_table(f_gal)
    table_qry = pq.read_table(f_qry)

    df_gal = table_gal.to_pandas()
    df_qry = table_qry.to_pandas()

    logger.info(f"Loaded {len(df_gal)} gallery images and {len(df_qry)} query images.")

    # Match item_IDs present in both sets
    common_ids = sorted(
        list(set(df_gal["item_ID"]).intersection(set(df_qry["item_ID"]))),
        key=lambda x: int(x) if x.isdigit() else x,
    )
    logger.info(f"Total matched products to export: {len(common_ids)}")

    catalog_rows: list[dict] = []
    test_rows: list[dict] = []

    total_ingest_images = 0
    total_test_images = 0

    t0 = time.time()

    for item_id in common_ids:
        q_row = df_qry[df_qry["item_ID"] == item_id].iloc[0]
        g_rows = df_gal[df_gal["item_ID"] == item_id]

        cat_raw = str(q_row["category"]).strip()
        cat_clean = clean_category_name(cat_raw)
        main_attr = str(q_row.get("main_attribute", "")).strip().replace("_", " ").title()
        other_attr = str(q_row.get("other_attributes", "")).strip()

        # SKU formatting with Category prefix: e.g. Dress_LB0242, Blouse_LB0097, Jacket_LB0214
        num_part = f"{int(item_id):04d}" if item_id.isdigit() else str(item_id)
        sku = f"{cat_clean}_LB{num_part}"

        # Gender & Name deduction
        gender = "Unisex"
        cat_lower = cat_clean.lower()
        if cat_lower in ("dress", "skirt", "blouse", "handbag"):
            gender = "Women"
        elif cat_lower in ("tie", "suit", "bow tie"):
            gender = "Men"

        prod_name = f"{gender} {main_attr} {cat_clean}" if main_attr else f"{gender} {cat_clean}"

        # Color & Material deduction
        color = "Black"
        color_candidates = ["black", "white", "beige", "blue", "grey", "brown", "navy", "red", "green", "pink", "cream"]
        full_text = f"{main_attr} {other_attr} {cat_raw}".lower()
        for c in color_candidates:
            if c in full_text:
                color = c.title()
                break

        material = "Cotton blend"
        for mat in ["cashmere", "wool", "leather", "cotton", "silk", "denim", "linen", "polyester"]:
            if mat in full_text:
                material = mat.title()
                break

        # Price generation
        base_price = 390000
        if cat_lower in ("jacket", "coat", "bag"):
            base_price = 850000
        elif cat_lower in ("dress", "sweater", "cardigan"):
            base_price = 590000
        elif cat_lower in ("pants", "shorts", "skirt"):
            base_price = 450000
        price_vnd = base_price + (hash(sku) % 10) * 20000

        desc = (
            f"Studio flat-lay {gender.lower()}'s {cat_clean.lower()} crafted with {material.lower()}. "
            f"Features a clean {main_attr.lower()} silhouette in {color.lower()} colorway, ideal for modern retail."
        )

        # 1. Create product subfolders
        prod_ingest_dir = ingest_dir / sku
        prod_testing_dir = testing_dir / sku
        prod_ingest_dir.mkdir(parents=True, exist_ok=True)
        prod_testing_dir.mkdir(parents=True, exist_ok=True)

        # 2. Save query image in testing/<sku>/
        q_bytes = q_row["image"]["bytes"]
        q_img = Image.open(io.BytesIO(q_bytes)).convert("RGB")
        q_filename = f"{sku}_query.jpg"
        q_img.save(prod_testing_dir / q_filename, "JPEG", quality=95)
        total_test_images += 1

        test_rows.append({
            "test_image_path": f"testing/{sku}/{q_filename}",
            "expected_sku": sku,
            "product_name": prod_name,
            "category": cat_clean,
            "color": color,
            "resolution": f"{q_img.size[0]}x{q_img.size[1]}",
        })

        # 3. Save gallery images in ingest/<sku>/
        primary_image_rel = ""
        for v_idx, (_, g_r) in enumerate(g_rows.iterrows()):
            g_bytes = g_r["image"]["bytes"]
            g_img = Image.open(io.BytesIO(g_bytes)).convert("RGB")

            # Lanczos resize for sharp retina display if crop is small
            w, h = g_img.size
            if max(w, h) < 400:
                scale = 400.0 / max(w, h)
                g_img = g_img.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)

            g_filename = f"{sku}_view{v_idx+1}.jpg"
            g_img.save(prod_ingest_dir / g_filename, "JPEG", quality=95)
            total_ingest_images += 1

            if not primary_image_rel:
                primary_image_rel = f"ingest/{sku}/{g_filename}"

        catalog_rows.append({
            "sku": sku,
            "article_id": item_id,
            "product_name": prod_name,
            "product_type": cat_clean.lower(),
            "category": cat_clean,
            "gender": gender,
            "color_family": color,
            "pattern": "Solid",
            "material": material,
            "fit": "Regular",
            "season": "All Season",
            "price_vnd": price_vnd,
            "description": desc,
            "image_path": primary_image_rel,
        })

    # Save CSVs
    catalog_csv_path = output_dir / "catalog_lookbench.csv"
    with open(catalog_csv_path, mode="w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(catalog_rows[0].keys()))
        writer.writeheader()
        writer.writerows(catalog_rows)
    logger.info(f"Saved catalog CSV: {catalog_csv_path} ({len(catalog_rows)} products)")

    test_csv_path = output_dir / "test_ground_truth.csv"
    with open(test_csv_path, mode="w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(test_rows[0].keys()))
        writer.writeheader()
        writer.writerows(test_rows)
    logger.info(f"Saved test ground truth CSV: {test_csv_path} ({len(test_rows)} test queries)")

    # Write README
    readme_content = f"""# LookBench RealStudioFlat Full Dataset (1,011 Products)

Tập dữ liệu chuẩn studio flat-lay từ benchmark thời trang **LookBench (arXiv:2601.14706)**.

### Cấu trúc thư mục:
- `ingest/<Category_SKU>/`: Thư mục ảnh catalog studio của từng sản phẩm ({total_ingest_images} ảnh tổng cộng).
- `testing/<Category_SKU>/`: Thư mục ảnh query test độc lập của từng sản phẩm ({total_test_images} ảnh tổng cộng).
- `catalog_lookbench.csv`: {len(catalog_rows)} sản phẩm đầy đủ metadata.
- `test_ground_truth.csv`: {len(test_rows)} truy vấn test và mã SKU tương ứng.

### Lệnh Ingestion vào Qdrant:
```bash
python scripts/index_c2s_dataset.py \\
    --csv "/Users/nguyencolece/Desktop/lookbench_realstudioflat/catalog_lookbench.csv" \\
    --studio-dir "/Users/nguyencolece/Desktop/lookbench_realstudioflat/ingest" \\
    --recreate
```
"""
    (output_dir / "README.md").write_text(readme_content, encoding="utf-8")
    logger.info(f"Saved README: {output_dir / 'README.md'}")

    logger.info(
        f"Export finished in {time.time() - t0:.2f}s! Products: {len(catalog_rows)} | "
        f"Ingest images: {total_ingest_images} | Testing images: {total_test_images}."
    )


if __name__ == "__main__":
    main()
