#!/usr/bin/env python3
"""Hydrate existing Qdrant points with enriched catalog attributes:
  - price_vnd (float)
  - sizes (keyword)
  - stock_status (keyword)
  - stock_qty (integer)
  - features (keyword)

Ensures Qdrant payload filters (e.g. Range, Match) execute natively in milliseconds.
"""
from __future__ import annotations

import csv
import logging
from pathlib import Path
from qdrant_client import QdrantClient
from qdrant_client.http import models

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("hydrate_qdrant")

CSV_PATH = Path("/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv")


def main():
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"Catalog CSV not found: {CSV_PATH}")

    client = QdrantClient(host="localhost", port=6333)
    collection_name = "product_embeddings"

    # 1. Build SKU lookup table
    sku_metadata: dict[str, dict] = {}
    with open(CSV_PATH, mode="r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for r in reader:
            sku = (r.get("sku") or "").strip()
            if not sku:
                continue

            try:
                price_vnd = float(r.get("price_vnd") or 0)
            except ValueError:
                price_vnd = 0.0

            try:
                stock_qty = int(float(r.get("stock_qty") or 0))
            except ValueError:
                stock_qty = 0

            sizes_raw = r.get("sizes") or ""
            sizes_list = [s.strip() for s in sizes_raw.split("|") if s.strip()]

            sku_metadata[sku] = {
                "price_vnd": price_vnd,
                "sizes": sizes_list,
                "stock_status": (r.get("stock_status") or "").strip(),
                "stock_qty": stock_qty,
                "features": (r.get("features") or "").strip().lower(),
                "pattern": (r.get("pattern") or "").strip(),
                "material": (r.get("material") or "").strip(),
            }

    logger.info("Loaded metadata for %d SKUs", len(sku_metadata))

    # 2. Iterate through all points in Qdrant and update payload in batches
    offset = None
    batch_size = 200
    total_updated = 0

    while True:
        records, next_offset = client.scroll(
            collection_name=collection_name,
            offset=offset,
            limit=batch_size,
            with_payload=True,
            with_vectors=False,
        )
        if not records:
            break

        for rec in records:
            sku = rec.payload.get("sku")
            if sku and sku in sku_metadata:
                client.set_payload(
                    collection_name=collection_name,
                    payload=sku_metadata[sku],
                    points=[rec.id],
                )
                total_updated += 1

        logger.info("Updated %d points so far...", total_updated)
        if next_offset is None:
            break
        offset = next_offset

    logger.info("Successfully updated payloads for %d points in '%s'", total_updated, collection_name)

    # 3. Create Payload Indexes in Qdrant for blazing-fast filtering
    try:
        client.create_payload_index(
            collection_name=collection_name,
            field_name="price_vnd",
            field_schema=models.PayloadSchemaType.FLOAT,
        )
        logger.info("Created float payload index on 'price_vnd'")
    except Exception as exc:
        logger.info("Payload index on 'price_vnd' exists or error: %s", exc)

    try:
        client.create_payload_index(
            collection_name=collection_name,
            field_name="sizes",
            field_schema=models.PayloadSchemaType.KEYWORD,
        )
        logger.info("Created keyword payload index on 'sizes'")
    except Exception as exc:
        logger.info("Payload index on 'sizes' exists or error: %s", exc)


if __name__ == "__main__":
    main()

