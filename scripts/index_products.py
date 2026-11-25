"""Index catalog products into Qdrant (glue between AI-09/10 and AI-14/15).

Reads the catalog CSV, encodes each product's image + text with the configured
EmbeddingService (EMBEDDING_SERVICE_IMPL) and upserts the points through
ProductVectorRepository.

Usage (from the project root, Qdrant running):

    # 1. check the CSV and that every image file is where the CSV says (no model needed)
    python scripts/index_products.py --csv catalog_final.csv --images-root . --dry-run

    # 2. small smoke run
    python scripts/index_products.py --csv catalog_final.csv --images-root . --limit 20

    # 3. full index, starting from a clean collection
    python scripts/index_products.py --csv catalog_final.csv --images-root . --recreate

`--images-root` is the folder that CONTAINS `anh_san_pham/`, because the CSV stores paths
like `anh_san_pham/SP00001.jpg` relative to it.
"""
from __future__ import annotations

import argparse
import csv
import sys
import time
from collections.abc import Iterator
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.exceptions import ServiceUnavailableError  # noqa: E402
from backend.app.services.embedding_service import build_embedding_service  # noqa: E402
from database.vector.product_repository import ProductVectorRepository  # noqa: E402
from database.vector.qdrant_client import get_qdrant_client  # noqa: E402
from database.vector.schemas import ProductPayload, ProductVectorPoint  # noqa: E402


def product_text(payload: ProductPayload) -> str:
    """Text fed to the text encoder, with the discriminative attributes FIRST.

    FashionSigLIP truncates at 64 tokens without warning. A long H&M description alone eats
    that budget, so anything appended after it (colour, type, target group) would never
    reach the model. Ordering attributes first means the truncation, when it happens, only
    costs the tail of the prose.

    Run `python scripts/check_text_truncation.py --csv <catalog.csv>` to see how much of the
    catalog is affected.
    """
    attributes = [
        payload.prod_name,
        payload.product_type,
        payload.color_family,
        payload.material,
        payload.pattern,
        payload.target_group,
    ]
    head = ", ".join(a for a in attributes if a and a.lower() not in {"unknown", "none"})
    description = (payload.description or "").strip()
    return f"{head}. {description}".strip() if description else head


def iter_points(
    csv_path: Path, images_root: Path, embedder, limit: int | None, stats: dict[str, int]
) -> Iterator[ProductVectorPoint]:
    with csv_path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        for i, row in enumerate(reader):
            if limit is not None and i >= limit:
                break
            stats["rows"] += 1
            try:
                payload = ProductPayload.from_catalog_row(row)
            except Exception as exc:  # missing sku/article_id, bad types...
                stats["bad_rows"] += 1
                print(f"[skip] row {i + 2}: cannot parse ({exc})")
                continue

            image_file = images_root / payload.image_path
            if not payload.image_path or not image_file.exists():
                stats["missing_image"] += 1
                print(f"[skip] {payload.sku}: image not found at {image_file}")
                continue

            try:
                yield ProductVectorPoint(
                    point_id=payload.qdrant_point_id,
                    image_vector=list(embedder.encode_image(image_file.read_bytes())),
                    text_vector=list(embedder.encode_text(product_text(payload))),
                    payload=payload,
                )
            except Exception as exc:
                stats["encode_failed"] += 1
                print(f"[skip] {payload.sku}: encoding failed ({exc})")
                continue

            stats["indexed"] += 1
            if stats["indexed"] % 50 == 0:
                print(f"  ... {stats['indexed']} products encoded")


def dry_run(csv_path: Path, images_root: Path, limit: int | None) -> int:
    """Validate the CSV and the image files without loading any model."""
    stats = {"rows": 0, "bad_rows": 0, "missing_image": 0, "ok": 0}
    samples: list[str] = []
    missing: list[str] = []

    with csv_path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        print(f"columns: {', '.join(reader.fieldnames or [])}\n")
        for i, row in enumerate(reader):
            if limit is not None and i >= limit:
                break
            stats["rows"] += 1
            try:
                payload = ProductPayload.from_catalog_row(row)
            except Exception as exc:
                stats["bad_rows"] += 1
                print(f"[bad row] line {i + 2}: {exc}")
                continue
            if not payload.image_path or not (images_root / payload.image_path).exists():
                stats["missing_image"] += 1
                if len(missing) < 5:
                    missing.append(f"{payload.sku} -> {images_root / payload.image_path}")
                continue
            stats["ok"] += 1
            if len(samples) < 3:
                samples.append(f"{payload.sku}: {product_text(payload)}")

    print(f"rows read       : {stats['rows']}")
    print(f"unparsable rows : {stats['bad_rows']}")
    print(f"missing images  : {stats['missing_image']}")
    print(f"ready to index  : {stats['ok']}")
    if missing:
        print("\nfirst missing images:")
        for line in missing:
            print(f"  {line}")
        print("  -> --images-root must be the folder CONTAINING anh_san_pham/")
    if samples:
        print("\ntext that will be embedded (attributes first, then description):")
        for line in samples:
            print(f"  {line[:160]}")
    return 0 if stats["ok"] else 1


def main() -> None:
    parser = argparse.ArgumentParser(description="Embed and upsert catalog products into Qdrant.")
    parser.add_argument("--csv", type=Path, required=True, help="Path to the catalog CSV")
    parser.add_argument(
        "--images-root",
        type=Path,
        default=PROJECT_ROOT,
        help="Directory that CONTAINS the anh_san_pham/ folder (default: project root)",
    )
    parser.add_argument("--limit", type=int, default=None, help="Only index the first N rows")
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--recreate", action="store_true", help="Drop and recreate the collection first")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate the CSV and the image paths only: no model, no Qdrant.",
    )
    args = parser.parse_args()

    if not args.csv.is_file():
        sys.exit(f"CSV not found: {args.csv}")

    if args.dry_run:
        raise SystemExit(dry_run(args.csv, args.images_root, args.limit))

    embedder = build_embedding_service()
    try:
        embedder.encode_text("warm-up")
    except ServiceUnavailableError as exc:
        sys.exit(f"Embedding service unavailable: {exc.details.get('reason')}")

    repo = ProductVectorRepository(get_qdrant_client())
    repo.create_collection(recreate=args.recreate)

    stats = {"rows": 0, "bad_rows": 0, "missing_image": 0, "encode_failed": 0, "indexed": 0}
    started = time.perf_counter()
    written = repo.upsert_products(
        iter_points(args.csv, args.images_root, embedder, args.limit, stats),
        batch_size=args.batch_size,
    )
    elapsed = time.perf_counter() - started

    print(
        f"\nrows read       : {stats['rows']}\n"
        f"unparsable rows : {stats['bad_rows']}\n"
        f"missing images  : {stats['missing_image']}\n"
        f"encode failures : {stats['encode_failed']}\n"
        f"points written  : {written}\n"
        f"collection total: {repo.count()}\n"
        f"duration        : {elapsed:.1f}s"
    )
    if written == 0:
        sys.exit("Nothing was indexed - check --images-root and the CSV columns.")


if __name__ == "__main__":
    main()
