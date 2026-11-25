"""Batch ingestion script for the C2S Street2Shop Fashion Dataset.

Reads `catalog_c2s_en.csv` and `anh_studio/` directly from `/Users/nguyencolece/Desktop/C2S`,
encodes product images and fashion descriptions with FashionSigLIP (768-d),
and indexes them into Qdrant `product_embeddings`.

Usage:
    # 1. Dry run
    python scripts/index_c2s_dataset.py --dry-run

    # 2. Recreate & index all products
    python scripts/index_c2s_dataset.py --recreate
"""
from __future__ import annotations

import argparse
import csv
import logging
from pathlib import Path
import sys
import time

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from backend.app.utils.text_builder import build_product_fashion_text
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client
from database.vector.schemas import ProductPayload, ProductVectorPoint

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("index_c2s")

DEFAULT_C2S_DIR = Path("/Users/nguyencolece/Desktop/C2S")
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Ingest C2S dataset into Qdrant")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=DEFAULT_C2S_DIR,
        help="Root folder of C2S dataset (containing catalog_c2s_en.csv and anh_studio/).",
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="Path to catalog CSV.",
    )
    parser.add_argument(
        "--studio-dir",
        type=Path,
        default=None,
        help="Path to studio images directory.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limit number of products to process.",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=32,
        help="Batch size for embedding and upserting.",
    )
    parser.add_argument(
        "--recreate",
        action="store_true",
        help="Recreate Qdrant collection cleanly before indexing.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect files without loading models or writing to Qdrant.",
    )
    return parser.parse_args()


def load_c2s_csv(csv_path: Path) -> list[dict[str, str]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"C2S CSV not found at: {csv_path}")
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        return list(reader)


def find_studio_images(studio_dir: Path, sku: str) -> list[Path]:
    sku_folder = studio_dir / sku
    if sku_folder.exists() and sku_folder.is_dir():
        imgs = [
            p for p in sorted(sku_folder.iterdir())
            if p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
        ]
        if imgs:
            return imgs
    # Fallback to flat files
    return [
        p for p in sorted(studio_dir.glob(f"{sku}*"))
        if p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
    ]


def main() -> None:
    args = parse_args()
    data_dir = args.data_dir
    csv_path = args.csv or (data_dir / "catalog_c2s_en.csv")
    studio_dir = args.studio_dir or (data_dir / "anh_studio")

    logger.info(f"Loading metadata from: {csv_path}")
    logger.info(f"Scanning studio images from: {studio_dir}")

    rows = load_c2s_csv(csv_path)
    logger.info(f"Total CSV rows: {len(rows)}")

    if args.limit:
        rows = rows[: args.limit]
        logger.info(f"Limiting to first {len(rows)} products")

    matched_products: list[tuple[ProductPayload, list[Path]]] = []
    total_images_found = 0

    for row in rows:
        sku = str(row.get("sku", "")).strip()
        if not sku:
            continue
        images = find_studio_images(studio_dir, sku)
        if not images:
            continue
        payload = ProductPayload.from_catalog_row(row)
        matched_products.append((payload, images))
        total_images_found += len(images)

    logger.info(
        f"Matched {len(matched_products)} products with {total_images_found} studio images."
    )

    if args.dry_run:
        logger.info("=== DRY RUN COMPLETE ===")
        logger.info(f"Products ready: {len(matched_products)}")
        for p, imgs in matched_products[:3]:
            logger.info(f"Sample SKU {p.sku}: {[i.name for i in imgs]}")
        return

    settings = get_settings()
    client = get_qdrant_client()
    repo = ProductVectorRepository(client, settings=settings)

    if args.recreate:
        logger.info(f"Recreating collection '{repo.collection_name}'...")
        repo.create_collection(recreate=True)
    else:
        repo.create_collection(recreate=False)

    logger.info("Loading FashionSigLIP embedding service...")
    embedder = build_embedding_service()

    start_time = time.perf_counter()
    points: list[ProductVectorPoint] = []
    total_upserted = 0

    for idx_prod, (product, img_paths) in enumerate(matched_products, start=1):
        # 1. Text embedding
        fashion_prompt = build_product_fashion_text(product.model_dump())
        text_vec = list(embedder.encode_text(fashion_prompt))

        # 2. Image embeddings
        for view_idx, img_path in enumerate(img_paths):
            try:
                with open(img_path, "rb") as f:
                    img_bytes = f.read()
                img_vec = list(embedder.encode_image(img_bytes))

                stem = img_path.stem
                view_id = stem.split("_")[-1] if "_" in stem else f"v{view_idx+1:02d}"

                view_payload = product.model_copy(
                    update={
                        "image_path": str(img_path),
                        "view_id": view_id,
                        "is_primary": (view_idx == 0),
                    }
                )

                if product.article_id.isdigit():
                    point_id = int(product.article_id) * 100 + (view_idx % 100)
                else:
                    point_id = abs(hash(f"{product.sku}_{view_idx}_{view_id}")) % 2147483647

                point = ProductVectorPoint(
                    point_id=point_id,
                    image_vector=img_vec,
                    text_vector=text_vec,
                    payload=view_payload,
                )
                points.append(point)
            except Exception as e:
                logger.error(f"Error encoding {img_path} for {product.sku}: {e}")

        if len(points) >= args.batch_size:
            written = repo.upsert_products(points, batch_size=args.batch_size)
            total_upserted += written
            points.clear()
            logger.info(
                f"[{idx_prod}/{len(matched_products)} SKUs] Indexed {total_upserted}/{total_images_found} points..."
            )

    if points:
        written = repo.upsert_products(points, batch_size=args.batch_size)
        total_upserted += written
        points.clear()

    elapsed = time.perf_counter() - start_time
    logger.info("=== C2S INGESTION FINISHED ===")
    logger.info(f"Total Products: {len(matched_products)}")
    logger.info(f"Total View Points Indexed in Qdrant: {total_upserted}")
    logger.info(f"Total Time: {round(elapsed, 2)}s ({round(elapsed / max(1, total_upserted) * 1000, 1)}ms per image)")


if __name__ == "__main__":
    main()
