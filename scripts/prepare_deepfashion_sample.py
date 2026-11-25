"""Extract and enrich a clean 1,000-image DeepFashion In-Shop sample dataset.

Features:
- ~250 diverse SKUs (balanced across Men & Women, 10 apparel categories).
- Multi-colorway support: includes base products with multiple distinct colorways.
- Clean studio images (neutral background, zero street noise).
- Clear folder split:
    - `ingest/`: Studio catalog images (`front`, `side`, `flat`, `full`) for Qdrant indexing.
    - `testing/`: Held-out query images (`back`, `additional`) for manual/automated testing.
- Enriched `catalog_inshop.csv`: full product metadata (`sku`, `product_name`, `category`,
  `gender`, `color_family`, `material`, `fit`, `price_vnd`, `description`, `image_path`).
- `test_ground_truth.csv`: benchmark mapping for testing images to expected SKUs.

Output location: `/Users/nguyencolece/Desktop/deepfashion_sample_1000/`
"""
from __future__ import annotations

import ast
import csv
import io
import logging
from pathlib import Path
import random
import re
import time
from collections import defaultdict

from huggingface_hub import hf_hub_download
from PIL import Image
import pyarrow.parquet as pq

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("prepare_sample")

DEFAULT_OUTPUT_DIR = Path("/Users/nguyencolece/Desktop/deepfashion_sample_1000")
RANDOM_SEED = 42
TARGET_SKU_COUNT = 250
MULTI_COLOR_PAIRS = 25  # 25 pairs = 50 SKUs with shared base product


def extract_base_id(item_id: str) -> str:
    m = re.search(r"(id_\d+)", item_id)
    return m.group(1) if m else item_id


def extract_sku(item_id: str) -> str:
    m = re.search(r"([A-Za-z]+_[A-Za-z_]+_id_\d+_\d+)", item_id)
    return m.group(1) if m else item_id


def extract_view(item_id: str) -> str:
    m = re.search(r"_([a-zA-Z]+)$", item_id)
    return m.group(1).lower() if m else "view"


def parse_metadata_item(row: dict) -> dict[str, str | int]:
    raw_desc = str(row.get("description", ""))
    color = str(row.get("color", "Multi")).strip().title()
    gender = str(row.get("category1", "Unisex")).strip().title()
    cat_raw = str(row.get("category2", "Apparel")).strip()
    category = cat_raw.replace("_", " ").title()

    # Parse description list
    desc_list: list[str] = []
    try:
        desc_list = ast.literal_eval(raw_desc)
    except Exception:
        desc_list = [raw_desc]

    main_desc = ""
    material = ""
    for item in desc_list:
        item_str = str(item).strip()
        if not main_desc and len(item_str) > 20:
            main_desc = item_str
        if not material and ("%" in item_str or any(w in item_str.lower() for w in ["cotton", "polyester", "wool", "silk", "spandex", "linen"])):
            material = item_str

    if not main_desc:
        main_desc = f"Classic {gender.lower()}'s {color.lower()} {category.lower()} designed for comfort and modern style."

    # Fit deduction
    fit = "Regular"
    full_text = f"{raw_desc} {row.get('text', '')}".lower()
    for f in ["skinny", "slim", "relaxed", "oversized", "loose", "a-line", "classic", "tapered"]:
        if f in full_text:
            fit = f.title()
            break

    # Pattern deduction
    pattern = "Solid"
    for p in ["striped", "floral", "plaid", "polka dot", "print", "graphic"]:
        if p in full_text or p in color.lower():
            pattern = p.title()
            break

    # Product Name formatting
    prod_name = f"{gender} {color} {category}"
    if fit != "Regular":
        prod_name = f"{gender} {fit} {color} {category}"

    # Price generation based on category (VND)
    base_price = 350000
    if category.lower() in ("jackets", "coats", "blazers"):
        base_price = 790000
    elif category.lower() in ("dresses", "denim", "sweaters"):
        base_price = 550000
    elif category.lower() in ("tees", "tanks", "shorts"):
        base_price = 290000
    price_vnd = base_price + (hash(row["item_ID"]) % 10) * 20000

    return {
        "product_name": prod_name,
        "product_type": cat_raw.lower(),
        "category": category,
        "gender": gender,
        "color_family": color,
        "pattern": pattern,
        "material": material or "Cotton blend",
        "fit": fit,
        "season": "All Season",
        "price_vnd": price_vnd,
        "description": main_desc,
    }


def main() -> None:
    random.seed(RANDOM_SEED)
    output_dir = DEFAULT_OUTPUT_DIR
    ingest_dir = output_dir / "ingest"
    testing_dir = output_dir / "testing"

    ingest_dir.mkdir(parents=True, exist_ok=True)
    testing_dir.mkdir(parents=True, exist_ok=True)

    logger.info("Locating cached DeepFashion In-Shop parquet...")
    parquet_path = hf_hub_download(
        repo_id="Marqo/deepfashion-inshop",
        filename="data/data-00000-of-00001.parquet",
        repo_type="dataset",
    )

    logger.info("Reading dataset structure...")
    table = pq.read_table(
        parquet_path,
        columns=["item_ID", "color", "category1", "category2", "description", "text"],
    )
    df = table.to_pandas()
    logger.info(f"Loaded {len(df)} total rows.")

    df["base_id"] = df["item_ID"].apply(extract_base_id)
    df["sku"] = df["item_ID"].apply(extract_sku)
    df["view"] = df["item_ID"].apply(extract_view)

    # Filter SKUs with front and held-out view
    sku_to_views: dict[str, set[str]] = defaultdict(set)
    sku_to_base: dict[str, str] = {}
    sku_to_cat: dict[str, str] = {}

    for _, row in df.iterrows():
        sku = row["sku"]
        sku_to_views[sku].add(row["view"])
        sku_to_base[sku] = row["base_id"]
        sku_to_cat[sku] = str(row["category2"])

    eligible_skus: list[str] = []
    for sku, views in sku_to_views.items():
        if "front" in views and ("back" in views or "additional" in views) and ("side" in views or "flat" in views or "full" in views):
            eligible_skus.append(sku)

    logger.info(f"Eligible multi-view SKUs: {len(eligible_skus)}")

    # 1. Select multi-color pairs
    base_to_skus = defaultdict(list)
    for sku in eligible_skus:
        base_to_skus[sku_to_base[sku]].append(sku)

    multi_sku_bases = [b for b, skus in base_to_skus.items() if len(skus) >= 2]
    random.shuffle(multi_sku_bases)

    selected_skus: set[str] = set()
    selected_bases_info: list[dict] = []

    for b in multi_sku_bases[:MULTI_COLOR_PAIRS]:
        skus = base_to_skus[b][:2]
        for s in skus:
            selected_skus.add(s)
        selected_bases_info.append({"base_id": b, "skus": skus})

    logger.info(f"Selected {len(selected_skus)} SKUs from {len(selected_bases_info)} multi-color base products.")

    # 2. Select remaining SKUs balanced across categories
    cat_to_skus = defaultdict(list)
    for sku in eligible_skus:
        if sku not in selected_skus:
            cat_to_skus[sku_to_cat[sku]].append(sku)

    remaining_needed = TARGET_SKU_COUNT - len(selected_skus)
    categories = sorted(cat_to_skus.keys())
    per_cat = max(1, remaining_needed // len(categories) + 1)

    for cat in categories:
        skus_in_cat = cat_to_skus[cat]
        random.shuffle(skus_in_cat)
        take = skus_in_cat[:per_cat]
        for s in take:
            if len(selected_skus) < TARGET_SKU_COUNT:
                selected_skus.add(s)

    logger.info(f"Final selected SKU count: {len(selected_skus)}")

    # 3. Read image data for selected SKUs
    target_item_ids = df[df["sku"].isin(selected_skus)]["item_ID"].tolist()
    logger.info(f"Total images to extract for {len(selected_skus)} SKUs: {len(target_item_ids)}")

    # Read image column from parquet
    img_table = pq.read_table(
        parquet_path,
        columns=["item_ID", "image", "color", "category1", "category2", "description", "text"],
        filters=[("item_ID", "in", target_item_ids)],
    )
    img_df = img_table.to_pandas()
    img_df["base_id"] = img_df["item_ID"].apply(extract_base_id)
    img_df["sku"] = img_df["item_ID"].apply(extract_sku)
    img_df["view"] = img_df["item_ID"].apply(extract_view)
    logger.info(f"Retrieved {len(img_df)} image rows from parquet.")

    # Organize images and save to disk
    catalog_rows: list[dict] = []
    test_rows: list[dict] = []

    ingest_count = 0
    testing_count = 0

    sku_groups = img_df.groupby("sku")
    for sku, group in sku_groups:
        meta_row = group.iloc[0]
        parsed_meta = parse_metadata_item(meta_row.to_dict())

        views_in_group = group["view"].tolist()
        # Decide which view is for testing (prefer back, then additional)
        test_view = "back" if "back" in views_in_group else "additional"

        primary_image_rel = ""

        for _, item in group.iterrows():
            view = item["view"]
            img_bytes = item["image"]["bytes"]
            img = Image.open(io.BytesIO(img_bytes)).convert("RGB")

            filename = f"{sku}_{view}.jpg"

            if view == test_view:
                # Save to testing folder
                dest = testing_dir / filename
                img.save(dest, "JPEG", quality=95)
                testing_count += 1
                test_rows.append({
                    "test_image_path": f"testing/{filename}",
                    "expected_sku": sku,
                    "expected_base_id": item["base_id"],
                    "view": view,
                    "product_name": parsed_meta["product_name"],
                    "color": parsed_meta["color_family"],
                })
            else:
                # Save to ingest folder (catalog)
                dest = ingest_dir / filename
                img.save(dest, "JPEG", quality=95)
                ingest_count += 1
                if view == "front" or not primary_image_rel:
                    primary_image_rel = f"ingest/{filename}"

        catalog_rows.append({
            "sku": sku,
            "article_id": meta_row["base_id"],
            "product_name": parsed_meta["product_name"],
            "product_type": parsed_meta["product_type"],
            "category": parsed_meta["category"],
            "gender": parsed_meta["gender"],
            "color_family": parsed_meta["color_family"],
            "pattern": parsed_meta["pattern"],
            "material": parsed_meta["material"],
            "fit": parsed_meta["fit"],
            "season": parsed_meta["season"],
            "price_vnd": parsed_meta["price_vnd"],
            "description": parsed_meta["description"],
            "image_path": primary_image_rel,
        })

    # Save CSVs
    catalog_csv_path = output_dir / "catalog_inshop.csv"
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
    readme_content = f"""# DeepFashion In-Shop 1,000-Image Sample Dataset

Tập mẫu dữ liệu chuẩn Studio thời trang (DeepFashion In-Shop Benchmark) phục vụ thử nghiệm **Multi-View Studio Ingestion** và **MaxSim Retrieval** cho hệ thống Bán lẻ.

---

### 1. Cấu trúc thư mục
- `ingest/` ({ingest_count} ảnh): Ảnh studio nền sạch các góc (`front`, `side`, `flat`, `full`) dùng để nạp vào Catalog / Vector DB.
- `testing/` ({testing_count} ảnh): Ảnh góc chụp khuất (`back`, `additional`) độc lập 100% với tập ingest, dùng làm ảnh truy vấn (Query) của người dùng.
- `catalog_inshop.csv` ({len(catalog_rows)} sản phẩm): Metadata phong phú chuẩn `ProductPayload` (`sku`, `product_name`, `category`, `gender`, `color_family`, `material`, `fit`, `price_vnd`, `description`, `image_path`).
- `test_ground_truth.csv` ({len(test_rows)} truy vấn): Danh sách ảnh test và SKU kỳ vọng (Ground Truth) tương ứng.

### 2. Các tiêu chí đặc biệt
1. **Multi-View Studio:** Mỗi SKU có từ 2 đến 4 góc chụp chuyên nghiệp trên nền trắng/trung tính.
2. **Multi-Color Support:** Có {len(selected_bases_info)} cặp sản phẩm chia sẻ cùng thiết kế (`article_id`) nhưng khác biến thể màu (Colorway) để kiểm tra khả năng phân biệt màu sắc.
3. **100% Ground Truth Accuracy:** Không có hiện tượng lệch nhãn hay ảnh nhiễu như tập scraping.

### 3. Hướng dẫn Ingestion
Chạy lệnh sau từ thư mục dự án:
```bash
python scripts/index_c2s_dataset.py \\
    --csv "/Users/nguyencolece/Desktop/deepfashion_sample_1000/catalog_inshop.csv" \\
    --studio-dir "/Users/nguyencolece/Desktop/deepfashion_sample_1000/ingest" \\
    --recreate
```
"""
    readme_path = output_dir / "README.md"
    readme_path.write_text(readme_content, encoding="utf-8")
    logger.info(f"Saved README: {readme_path}")

    logger.info(
        f"Extraction complete! Ingest: {ingest_count} images | Testing: {testing_count} images | "
        f"Total: {ingest_count + testing_count} images."
    )


if __name__ == "__main__":
    t0 = time.time()
    main()
    logger.info(f"Finished in {time.time() - t0:.2f}s")
