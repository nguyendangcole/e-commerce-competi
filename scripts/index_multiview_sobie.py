"""Fast batch ingestion script for Sobie Multi-View Studio Catalog.

Reads the Sobie CSV metadata and all studio angle images (s01, s02, s03, s04, etc.)
directly from the local dataset folder, encodes them with FashionSigLIP (768-d),
and indexes them as multi-view sub-points into Qdrant for MaxSim retrieval.

Usage:
    # 1. Dry run: verify CSV and studio images without loading models
    python scripts/index_multiview_sobie.py --dry-run

    # 2. Smoke test: index 10 products
    python scripts/index_multiview_sobie.py --limit 10 --recreate

    # 3. Full index: index all ~475 products with clean collection
    python scripts/index_multiview_sobie.py --recreate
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
logger = logging.getLogger("index_multiview_sobie")

DEFAULT_SOBIE_DIR = Path("/Users/nguyencolece/Desktop/sobie")
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Multi-view Catalog Ingestion into Qdrant")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=DEFAULT_SOBIE_DIR,
        help="Root folder of the Sobie dataset (containing metadata/ and studio/).",
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="Path to catalog CSV (defaults to <data-dir>/metadata/catalog_sobie_enriched_en.csv).",
    )
    parser.add_argument(
        "--studio-dir",
        type=Path,
        default=None,
        help="Path to studio images (defaults to <data-dir>/studio).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limit number of products to process (useful for smoke testing).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=32,
        help="Batch size for embedding and Qdrant upserting.",
    )
    parser.add_argument(
        "--recreate",
        action="store_true",
        help="Recreate Qdrant collection cleanly before indexing.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect CSV and image files without loading models or modifying Qdrant.",
    )
    return parser.parse_args()


def load_sobie_csv(csv_path: Path) -> list[dict[str, str]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Sobie catalog CSV not found at: {csv_path}")

    # Handle potential UTF-8 BOM
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        return list(reader)


def find_studio_images_for_sku(studio_dir: Path, sku: str) -> list[Path]:
    """Find all image angles for a given SKU in studio/ directory."""
    sku_folder = studio_dir / sku
    if sku_folder.exists() and sku_folder.is_dir():
        imgs = [
            p for p in sorted(sku_folder.iterdir())
            if p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
        ]
        if imgs:
            return imgs

    # Fallback: check flat files matching <SKU>_*
    flat_matches = [
        p for p in sorted(studio_dir.glob(f"{sku}_*"))
        if p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
    ]
    return flat_matches


def main() -> None:
    args = parse_args()

    data_dir = args.data_dir
    csv_path = args.csv or (data_dir / "metadata" / "catalog_sobie_enriched_en.csv")
    studio_dir = args.studio_dir or (data_dir / "studio")

    logger.info(f"Loading metadata from: {csv_path}")
    logger.info(f"Scanning studio images from: {studio_dir}")

    rows = load_sobie_csv(csv_path)
    logger.info(f"Total CSV rows: {len(rows)}")

    if args.limit:
        rows = rows[: args.limit]
        logger.info(f"Limiting to first {len(rows)} products")

    # Match each SKU with its multi-view angles
    matched_products: list[tuple[ProductPayload, list[Path]]] = []
    missing_images: list[str] = []
    total_images_found = 0

    for row in rows:
        sku = str(row.get("sku", "")).strip()
        if not sku:
            continue

        images = find_studio_images_for_sku(studio_dir, sku)
        if not images:
            missing_images.append(sku)
            continue

        payload = ProductPayload.from_catalog_row(row)
        matched_products.append((payload, images))
        total_images_found += len(images)

    logger.info(
        f"Matched {len(matched_products)}/{len(rows)} products with {total_images_found} total studio view images."
    )
    if missing_images:
        logger.warning(f"Products with missing images ({len(missing_images)}): {missing_images[:10]}...")

    if args.dry_run:
        logger.info("=== DRY RUN SUMMARY ===")
        logger.info(f"Products ready: {len(matched_products)}")
        logger.info(f"Total image views: {total_images_found}")
        avg_views = round(total_images_found / len(matched_products), 2) if matched_products else 0
        logger.info(f"Average views per product: {avg_views}")
        for p, imgs in matched_products[:3]:
            logger.info(f"Sample SKU {p.sku}: {len(imgs)} angles: {[i.name for i in imgs]}")
        logger.info("Dry run complete. No models loaded or data written.")
        return

    # Real indexing run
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

        # 2. Multi-view angles
        for view_idx, img_path in enumerate(img_paths):
            try:
                with open(img_path, "rb") as f:
                    img_bytes = f.read()
                img_vec = list(embedder.encode_image(img_bytes))

                stem = img_path.stem
                view_id = stem.split("_")[-1] if "_" in stem else f"s{view_idx+1:02d}"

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

        # Batch upsert when buffer reaches threshold
        if len(points) >= args.batch_size:
            written = repo.upsert_products(points, batch_size=args.batch_size)
            total_upserted += written
            points.clear()
            logger.info(
                f"[{idx_prod}/{len(matched_products)} SKUs] Indexed {total_upserted}/{total_images_found} view vectors..."
            )

    # Flush remainder
    if points:
        written = repo.upsert_products(points, batch_size=args.batch_size)
        total_upserted += written
        points.clear()

    elapsed = time.perf_counter() - start_time
    logger.info("=== MULTI-VIEW INGESTION FINISHED ===")
    logger.info(f"Total Products: {len(matched_products)}")
    logger.info(f"Total View Points Indexed in Qdrant: {total_upserted}")
    logger.info(f"Total Time: {round(elapsed, 2)}s ({round(elapsed / max(1, total_upserted) * 1000, 1)}ms per view)")


if __name__ == "__main__":
    main()
