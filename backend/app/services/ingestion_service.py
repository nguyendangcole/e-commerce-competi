"""Bulk ingestion service for retail products and catalog images."""
from __future__ import annotations

import logging
from pathlib import Path
import time
from typing import Any

from qdrant_client import QdrantClient

from backend.app.core.config import Settings, get_settings
from backend.app.schemas.product import BulkIngestionReport, IngestionTiming, IngestionWarning
from backend.app.services.embedding_service import EmbeddingService, build_embedding_service
from backend.app.utils.csv_parser import parse_products_csv
from backend.app.utils.file_extractor import extract_and_store_multiview_images
from backend.app.utils.text_builder import build_product_fashion_text
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client
from database.vector.schemas import ProductPayload, ProductVectorPoint

logger = logging.getLogger(__name__)


class IngestionService:
    """Orchestrates product extraction, CSV validation, multi-view embedding, and Qdrant upsertion."""

    def __init__(
        self,
        repository: ProductVectorRepository | None = None,
        embedding_service: EmbeddingService | None = None,
        settings: Settings | None = None,
        client: QdrantClient | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.client: QdrantClient = client or get_qdrant_client()
        self.repository = repository or ProductVectorRepository(self.client, settings=self.settings)
        self.embedding_service = embedding_service or build_embedding_service()

    async def ingest_catalog(
        self,
        products_csv_bytes: bytes,
        images_zip_bytes: bytes,
        batch_size: int = 32,
    ) -> BulkIngestionReport:
        """Run the end-to-end bulk ingestion pipeline with multi-view image support.

        1. Unzip multi-view images to local storage and index by SKU.
        2. Parse and validate CSV product rows.
        3. Match SKU <-> All Images and generate fashion texts.
        4. Batch compute text & multi-view image embeddings.
        5. Upsert points into Qdrant collection (each view is an indexed point under SKU).
        6. Return detailed diagnostics and timing report.
        """
        start_total = time.perf_counter()
        warnings: list[IngestionWarning] = []

        # --- Phase 1: Extract & Validate ---
        t0 = time.perf_counter()
        multiview_map, zip_warnings = extract_and_store_multiview_images(
            images_zip_bytes,
            target_dir=self.settings.product_image_dir if hasattr(self.settings, "product_image_dir") else "storage/products",
        )
        for w in zip_warnings:
            warnings.append(IngestionWarning(sku=w.get("sku"), reason=w["reason"]))

        raw_products, csv_errors = parse_products_csv(products_csv_bytes)
        for err in csv_errors:
            warnings.append(IngestionWarning(sku=err.get("sku"), reason=f"Row {err.get('row')}: {err.get('reason')}"))

        # Match products with all images
        valid_pairs: list[tuple[ProductPayload, list[str]]] = []
        csv_skus = set()

        for product in raw_products:
            csv_skus.add(product.sku)
            image_paths = multiview_map.get(product.sku, [])
            if not image_paths:
                warnings.append(
                    IngestionWarning(
                        sku=product.sku,
                        reason=f"No matching image found in ZIP for SKU '{product.sku}'",
                    )
                )
                continue

            # Default product primary image is the first view
            product.image_path = image_paths[0]
            valid_pairs.append((product, image_paths))

        # Check for extraneous images without CSV entry
        for img_sku in multiview_map:
            if img_sku not in csv_skus:
                warnings.append(
                    IngestionWarning(
                        sku=img_sku,
                        reason=f"Image for SKU '{img_sku}' present in ZIP but missing in CSV",
                    )
                )

        t1 = time.perf_counter()
        extract_and_validate_time = t1 - t0

        # --- Phase 2: Embedding Generation ---
        t2 = time.perf_counter()
        points: list[ProductVectorPoint] = []

        # Ensure collection exists
        try:
            self.repository.create_collection(recreate=False)
        except Exception as e:
            logger.info(f"Collection check notice: {e}")

        for product, img_paths in valid_pairs:
            try:
                # 1. Text embedding (shared across all views of this product)
                fashion_prompt = build_product_fashion_text(product.model_dump())
                text_vec = list(self.embedding_service.encode_text(fashion_prompt))

                # 2. Multi-view Image embeddings
                for idx, img_path in enumerate(img_paths):
                    try:
                        with open(img_path, "rb") as f:
                            img_bytes = f.read()
                        img_vec = list(self.embedding_service.encode_image(img_bytes))

                        # Determine view_id (e.g. s01, s02, or idx)
                        stem = Path(img_path).stem
                        view_id = stem.split("_")[-1] if "_" in stem else f"v{idx+1:02d}"

                        # Clone payload for this specific view
                        view_payload = product.model_copy(
                            update={
                                "image_path": img_path,
                                "view_id": view_id,
                                "is_primary": (idx == 0),
                            }
                        )

                        # Generate deterministic point_id for each view
                        if product.article_id.isdigit():
                            point_id = int(product.article_id) * 100 + (idx % 100)
                        else:
                            point_id = abs(hash(f"{product.sku}_{idx}_{view_id}")) % 2147483647

                        point = ProductVectorPoint(
                            point_id=point_id,
                            image_vector=img_vec,
                            text_vector=text_vec,
                            payload=view_payload,
                        )
                        points.append(point)
                    except Exception as img_exc:
                        logger.warning(f"Could not encode view {img_path} for SKU {product.sku}: {img_exc}")
                        warnings.append(
                            IngestionWarning(
                                sku=product.sku,
                                reason=f"View image error ({img_path}): {img_exc}",
                            )
                        )
            except Exception as exc:
                logger.error(f"Failed to generate embeddings for SKU {product.sku}: {exc}", exc_info=True)
                warnings.append(
                    IngestionWarning(
                        sku=product.sku,
                        reason=f"Embedding generation failed: {exc}",
                    )
                )

        t3 = time.perf_counter()
        embedding_time = t3 - t2

        # --- Phase 3: Qdrant Upsert ---
        t4 = time.perf_counter()
        upserted_count = 0
        if points:
            try:
                upserted_count = self.repository.upsert_products(points, batch_size=batch_size)
            except Exception as e:
                logger.error(f"Qdrant bulk upsert failed: {e}", exc_info=True)
                warnings.append(IngestionWarning(sku="QDRANT_BATCH", reason=f"Upsert failed: {e}"))

        t5 = time.perf_counter()
        upsert_time = t5 - t4
        total_time = t5 - start_total

        total_rows = len(raw_products)
        status_str = "completed" if (len(valid_pairs) == total_rows and not warnings) else "partial"

        return BulkIngestionReport(
            status=status_str,
            total_csv_rows=total_rows,
            valid_products=len(valid_pairs),
            upserted_points=upserted_count,
            skipped_or_failed=max(0, total_rows - len(valid_pairs)),
            timing_seconds=IngestionTiming(
                extract_and_validate=round(extract_and_validate_time, 3),
                embedding_generation=round(embedding_time, 3),
                qdrant_upsert=round(upsert_time, 3),
                total_time=round(total_time, 3),
            ),
            warnings=warnings,
        )
