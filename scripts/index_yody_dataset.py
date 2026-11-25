"""Batch ingestion script for the YODY Multi-View Studio Catalog (Week 9).

Reads `catalog_yody_enriched_en.csv` (1,182 SKUs) and all studio images (3,473 images)
from `/Users/nguyencolece/Downloads/ảnh tải`, encodes product descriptions and multi-view
studio images with FashionSigLIP (768-d) using GPU/MPS batching, and indexes them into
Qdrant `product_embeddings` with MaxSim (`group_by="sku"`) support.

Usage:
    # 1. Dry run (verify CSV & studio images without touching Qdrant)
    python scripts/index_yody_dataset.py --dry-run

    # 2. Recreate Qdrant collection cleanly and index all 1,182 SKUs (3,473 studio views)
    python scripts/index_yody_dataset.py --recreate
"""
from __future__ import annotations

import argparse
import csv
import logging
from pathlib import Path
import sys
import time
import unicodedata

from PIL import Image
import torch

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from backend.app.utils.text_builder import build_product_fashion_text
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client
from database.vector.schemas import ProductPayload, ProductVectorPoint

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("index_yody")

DEFAULT_YODY_DIR = Path("/Users/nguyencolece/Downloads/ảnh tải")
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def resolve_unicode_subdir(parent: Path, target_name: str) -> Path:
    """Resolve subdirectory regardless of macOS APFS NFC/NFD Unicode normalization."""
    target_nfc = unicodedata.normalize("NFC", target_name)
    for child in parent.iterdir():
        if unicodedata.normalize("NFC", child.name) == target_nfc:
            return child
    return parent / target_name


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Ingest YODY Studio Catalog into Qdrant")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=DEFAULT_YODY_DIR,
        help="Root folder of YODY dataset (containing catalog_yody_enriched_en.csv and 'ảnh studio/').",
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="Path to catalog CSV (defaults to <data-dir>/catalog_yody_enriched_en.csv).",
    )
    parser.add_argument(
        "--studio-dir",
        type=Path,
        default=None,
        help="Path to studio images directory (defaults to <data-dir>/ảnh studio).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limit number of products to process (for smoke testing).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=64,
        help="Batch size for embedding and Qdrant upserting.",
    )
    parser.add_argument(
        "--recreate",
        action="store_true",
        help="Delete existing Qdrant collection and recreate cleanly before indexing.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect files without loading models or modifying Qdrant.",
    )
    return parser.parse_args()


def load_yody_csv(csv_path: Path) -> list[dict[str, str]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"YODY CSV not found at: {csv_path}")
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def find_studio_images_for_sku(studio_dir: Path, sku: str) -> list[Path]:
    """Find all studio view/color images for a SKU."""
    sku_folder = studio_dir / sku
    if sku_folder.exists() and sku_folder.is_dir():
        imgs = [
            p
            for p in sorted(sku_folder.iterdir())
            if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
        ]
        if imgs:
            return imgs

    return [
        p
        for p in sorted(studio_dir.glob(f"{sku}_*"))
        if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
    ]


def encode_texts_batched(embedder, texts: list[str], batch_size: int = 64) -> list[list[float]]:
    """Use batched tensor forward pass for text descriptions when available."""
    if hasattr(embedder, "model") and hasattr(embedder, "tokenizer") and hasattr(embedder, "device"):
        all_vecs: list[list[float]] = []
        for i in range(0, len(texts), batch_size):
            chunk = [t.strip() for t in texts[i : i + batch_size]]
            tokens = embedder.tokenizer(chunk).to(embedder.device)
            with torch.inference_mode():
                feats = embedder.model.encode_text(tokens)
                norm = feats.norm(dim=-1, keepdim=True)
                norm_feats = feats / torch.clamp(norm, min=1e-12)
            arr = norm_feats.detach().cpu().numpy()
            all_vecs.extend([[float(x) for x in row] for row in arr])
        return all_vecs

    return [list(embedder.encode_text(t)) for t in texts]


def encode_images_batched(embedder, img_paths: list[Path]) -> list[list[float]]:
    """Use batched tensor forward pass when MultimodalEmbeddingService is available."""
    if hasattr(embedder, "model") and hasattr(embedder, "preprocess_val") and hasattr(embedder, "device"):
        tensors = []
        for p in img_paths:
            with Image.open(p) as im:
                tensors.append(embedder.preprocess_val(im.convert("RGB")))
        batch_tensor = torch.stack(tensors, dim=0).to(embedder.device)
        with torch.inference_mode():
            feats = embedder.model.encode_image(batch_tensor)
            norm = feats.norm(dim=-1, keepdim=True)
            norm_feats = feats / torch.clamp(norm, min=1e-12)
        arr = norm_feats.detach().cpu().numpy()
        return [[float(x) for x in row] for row in arr]

    # Fallback to sequential encoding
    results = []
    for p in img_paths:
        with open(p, "rb") as f:
            results.append(list(embedder.encode_image(f.read())))
    return results


def main() -> None:
    args = parse_args()
    data_dir = args.data_dir
    csv_path = args.csv or resolve_unicode_subdir(data_dir, "catalog_yody_enriched_en.csv")
    studio_dir = args.studio_dir or resolve_unicode_subdir(data_dir, "ảnh studio")

    logger.info(f"Loading YODY metadata from: {csv_path}")
    logger.info(f"Scanning studio images from: {studio_dir}")

    rows = load_yody_csv(csv_path)
    logger.info(f"Total CSV rows: {len(rows)}")

    if args.limit:
        rows = rows[: args.limit]
        logger.info(f"Limiting to first {len(rows)} products")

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
        f"Matched {len(matched_products)}/{len(rows)} products with {total_images_found} studio images."
    )
    if missing_images:
        logger.warning(f"Missing studio images for {len(missing_images)} SKUs: {missing_images[:10]}")

    if args.dry_run:
        logger.info("=== DRY RUN SUMMARY ===")
        logger.info(f"Products ready: {len(matched_products)}")
        logger.info(f"Total studio views: {total_images_found}")
        avg_views = round(total_images_found / max(1, len(matched_products)), 2)
        logger.info(f"Average views per SKU: {avg_views}")
        for p, imgs in matched_products[:3]:
            logger.info(f"Sample SKU {p.sku} ({p.product_type}): {[i.name for i in imgs]}")
        return

    settings = get_settings()
    client = get_qdrant_client()
    repo = ProductVectorRepository(client, settings=settings)

    if args.recreate:
        logger.info(f"Deleting old collection and recreating '{repo.collection_name}'...")
        repo.create_collection(recreate=True)
    else:
        repo.create_collection(recreate=False)

    logger.info("Loading FashionSigLIP embedding service...")
    embedder = build_embedding_service()

    start_time = time.perf_counter()
    points: list[ProductVectorPoint] = []
    total_upserted = 0

    # Pending view items for batched image encoding: (product, text_vec, view_idx, img_path)
    pending_views: list[tuple[ProductPayload, list[float], int, Path]] = []

    def flush_pending_views() -> None:
        nonlocal total_upserted
        if not pending_views:
            return
        paths = [item[3] for item in pending_views]
        try:
            img_vecs = encode_images_batched(embedder, paths)
        except Exception as e:
            logger.warning(f"Batch image encode failed ({e}), falling back to per-image encoding")
            img_vecs = []
            for p in paths:
                try:
                    with open(p, "rb") as f:
                        img_vecs.append(list(embedder.encode_image(f.read())))
                except Exception as inner_e:
                    logger.error(f"Skipping corrupted image {p}: {inner_e}")
                    img_vecs.append([])

        for (product, text_vec, view_idx, img_path), img_vec in zip(pending_views, img_vecs):
            if not img_vec:
                continue
            stem = img_path.stem
            parts = stem.split("_")
            view_id = "_".join(parts[1:]) if len(parts) > 1 else f"s{view_idx+1:02d}"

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

            points.append(
                ProductVectorPoint(
                    point_id=point_id,
                    image_vector=img_vec,
                    text_vector=text_vec,
                    payload=view_payload,
                )
            )

        pending_views.clear()
        if points:
            written = repo.upsert_products(points, batch_size=args.batch_size)
            total_upserted += written
            points.clear()

    for idx_prod, (product, img_paths) in enumerate(matched_products, start=1):
        fashion_prompt = build_product_fashion_text(product.model_dump())
        text_vec = list(embedder.encode_text(fashion_prompt))

        for view_idx, img_path in enumerate(img_paths):
            try:
                with open(img_path, "rb") as f:
                    img_bytes = f.read()
                img_vec = list(embedder.encode_image(img_bytes))

                stem = img_path.stem
                parts = stem.split("_")
                view_id = "_".join(parts[1:]) if len(parts) > 1 else f"s{view_idx+1:02d}"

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

                points.append(
                    ProductVectorPoint(
                        point_id=point_id,
                        image_vector=img_vec,
                        text_vector=text_vec,
                        payload=view_payload,
                    )
                )
            except Exception as e:
                logger.error(f"Error encoding {img_path} for {product.sku}: {e}")

        if len(points) >= args.batch_size:
            written = repo.upsert_products(points, batch_size=args.batch_size)
            total_upserted += written
            points.clear()
            if idx_prod % 50 == 0 or total_upserted % 250 < args.batch_size:
                logger.info(
                    f"[{idx_prod}/{len(matched_products)} SKUs] Upserted {total_upserted}/{total_images_found} studio views..."
                )

    if points:
        written = repo.upsert_products(points, batch_size=args.batch_size)
        total_upserted += written
        points.clear()

    elapsed = time.perf_counter() - start_time
    final_count = repo.count()
    logger.info("=== YODY STUDIO INGESTION COMPLETE ===")
    logger.info(f"Total SKUs Indexed: {len(matched_products)}")
    logger.info(f"Total Studio View Points Upserted: {total_upserted} (Qdrant exact count: {final_count})")
    logger.info(
        f"Total Time: {round(elapsed, 2)}s ({round(elapsed / max(1, total_upserted) * 1000, 1)}ms per view)"
    )


if __name__ == "__main__":
    main()
