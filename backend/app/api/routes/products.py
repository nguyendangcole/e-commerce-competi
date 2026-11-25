"""Product ingestion & catalog management endpoints."""
from __future__ import annotations

import json
import logging
from typing import Any
from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from qdrant_client import models

from backend.app.core.config import get_settings
from backend.app.schemas.product import (
    BulkIngestionReport,
    ProductIngestResponse,
    ProductVectorResponse,
)
from backend.app.services.ingestion_service import IngestionService
from database.vector.collections import create_product_collection
from database.vector.qdrant_client import get_qdrant_client
from database.vector.schemas import ProductPayload

logger = logging.getLogger(__name__)


def get_embedding_service():
    """Import the FashionSigLIP encoder lazily."""
    from ai.multimodal.encoders import get_embedding_service as _factory

    return _factory()


router = APIRouter(prefix="/products", tags=["Products & Catalog Ingestion"])


DEFAULT_JSON_TEMPLATE = """{
  "sku": "SP02999",
  "article_id": "942506001",
  "product_name": "Honey PU dress",
  "product_type": "Dress",
  "category": "Full body",
  "gender": "Women",
  "color_family": "Black",
  "pattern": "Solid",
  "material": "Faux leather",
  "fit": null,
  "season": "All season",
  "description": "Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined.",
  "image_path": "anh_san_pham/SP02999.jpg"
}"""


@router.post(
    "/bulk-ingest",
    response_model=BulkIngestionReport,
    status_code=status.HTTP_200_OK,
    summary="Bulk ingest catalog products from CSV metadata and ZIP images",
    description=(
        "Upload a CSV file containing product metadata and a ZIP file containing product images.\n\n"
        "1. **`products_file` (CSV)**: Contains columns `sku`, `product_name`, `product_type`, `color_family`, `material`, `description`, etc.\n"
        "2. **`images_file` (ZIP)**: Contains product images named `<SKU>.jpg` or `<SKU>_<index>.jpg`.\n\n"
        "Pipeline will extract images, validate SKU matching, generate FashionSigLIP text & image embeddings, "
        "and batch-upsert points into Qdrant."
    ),
)
async def bulk_ingest_products(
    products_file: UploadFile = File(..., description="Select products CSV file"),
    images_file: UploadFile = File(..., description="Select images ZIP archive"),
) -> BulkIngestionReport:
    """Bulk ingest catalog products from CSV and ZIP archive."""
    csv_bytes = await products_file.read()
    if not csv_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded CSV file is empty.",
        )

    zip_bytes = await images_file.read()
    if not zip_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded ZIP archive is empty.",
        )

    try:
        service = IngestionService()
        report = await service.ingest_catalog(
            products_csv_bytes=csv_bytes,
            images_zip_bytes=zip_bytes,
        )
        return report
    except Exception as e:
        logger.exception("Bulk ingestion failed unexpectedly")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Bulk ingestion error: {e}",
        )


@router.post(
    "/ingest",
    response_model=ProductIngestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload single image, description, & product JSON metadata into Qdrant",
    description=(
        "Upload a single product image file, enter the fashion description, and paste the product JSON metadata.\n\n"
        "1. **`image` (File)**: Encoded with Marqo/marqo-fashionSigLIP into the `image` vector (768-d).\n"
        "2. **`description` (Form Text)**: Encoded with Marqo/marqo-fashionSigLIP into the `fashion_text` vector (768-d).\n"
        "3. **`payload` (JSON)**: Saved into Qdrant `product_embeddings` collection payload."
    ),
)
async def ingest_product(
    image: UploadFile = File(..., description="Select product image file (JPEG, PNG, WebP)"),
    description: str = Form(
        default="Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined.",
        description="Fashion description text to encode into 'fashion_text' vector (768-d)",
        examples=["Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined."],
    ),
    payload: str = Form(
        default=DEFAULT_JSON_TEMPLATE,
        description="Paste product JSON metadata (including description & product_name)",
        examples=[DEFAULT_JSON_TEMPLATE],
    ),
    id: int | None = Form(
        default=None,
        description="Optional custom Qdrant point ID (defaults to integer article_id if null)",
    ),
) -> ProductIngestResponse:
    # 1. Read & Validate uploaded image
    image_bytes = await image.read()
    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )

    # 2. Parse JSON metadata payload
    try:
        data = json.loads(payload) if isinstance(payload, str) else dict(payload)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON format for payload: {e}",
        )

    # 3. Validate description text for embedding
    actual_desc = description.strip() if description and description.strip() else str(data.get("description", "")).strip()
    if not actual_desc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Description text is required to generate 'fashion_text' embedding vector.",
        )

    # 4. Generate embeddings (Image + Text)
    try:
        service = get_embedding_service()
        img_vector = list(service.encode_image(image_bytes))
        txt_vector = list(service.encode_text(actual_desc))
    except Exception as e:
        logger.exception("Failed to encode image or text during product ingestion")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"AI Embedding generation failed: {e}",
        )

    # 5. Build Product Payload
    try:
        product_payload = ProductPayload(
            sku=str(data.get("sku", "")),
            article_id=str(data.get("article_id", "")),
            product_name=data.get("product_name") or data.get("name") or None,
            product_type=str(data.get("product_type", "")),
            category=str(data.get("category", "")),
            gender=data.get("gender") or None,
            color_family=data.get("color_family") or None,
            pattern=data.get("pattern") or None,
            material=data.get("material") or None,
            fit=data.get("fit") or None,
            season=data.get("season") or None,
            description=data.get("description") or actual_desc,
            image_path=data.get("image_path") or None,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Error parsing product payload fields: {e}",
        )

    # Determine Point ID
    if id is not None:
        point_id = id
    elif "id" in data and data["id"] is not None:
        try:
            point_id = int(data["id"])
        except ValueError:
            point_id = product_payload.qdrant_point_id
    else:
        point_id = product_payload.qdrant_point_id

    # 6. Upsert into Qdrant
    settings = get_settings()
    try:
        client = get_qdrant_client()
        create_product_collection(client, settings=settings)

        client.upsert(
            collection_name=settings.qdrant_collection_name,
            points=[
                models.PointStruct(
                    id=point_id,
                    vector={
                        settings.qdrant_image_vector_name: img_vector,
                        settings.qdrant_text_vector_name: txt_vector,
                    },
                    payload=product_payload.model_dump(),
                )
            ],
            wait=True,
        )
        status_msg = f"Successfully upserted point {point_id} into Qdrant collection '{settings.qdrant_collection_name}'."
    except Exception as e:
        logger.exception("Failed to upsert product point into Qdrant")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Qdrant vector database upsert failed: {e}",
        )

    return ProductIngestResponse(
        id=point_id,
        vector=ProductVectorResponse(
            image=img_vector,
            fashion_text=txt_vector,
        ),
        payload=product_payload,
        qdrant_status=status_msg,
    )
