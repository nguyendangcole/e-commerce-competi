"""Debug endpoints for development, AI model diagnostics, and live Qdrant sync."""
from __future__ import annotations

import math
import time
from typing import Any
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from qdrant_client import models

from backend.app.core.config import get_settings
from database.vector.collections import create_product_collection
from database.vector.qdrant_client import get_qdrant_client

router = APIRouter(prefix="/debug", tags=["Debug / AI Diagnostics"])


def get_embedding_service():
    """Import the FashionSigLIP encoder lazily.

    Keeping torch/open_clip out of import time lets the API (and the test-suite) start
    on a machine without the ML stack; the endpoint then fails with a clear 500/503
    instead of the whole app failing to import.
    """
    from ai.multimodal.encoders import get_embedding_service as _factory

    return _factory()


class TextEmbeddingDebugRequest(BaseModel):
    text: str = Field(
        ...,
        min_length=1,
        description="Text description to encode (e.g. 'black oversized t-shirt')",
        examples=["black oversized cotton t-shirt with crew neck"],
    )
    upsert_to_qdrant: bool = Field(
        default=True,
        description="Whether to automatically store/sync this vector point into Qdrant collection",
    )
    point_id: int | None = Field(
        default=None,
        description="Optional custom integer ID for Qdrant point (generated automatically from timestamp if null)",
    )


class QdrantMatchInfo(BaseModel):
    id: int | str
    score: float
    payload: dict[str, Any] = Field(default_factory=dict)


class QdrantSyncInfo(BaseModel):
    connected: bool
    collection_name: str
    total_points_in_collection: int
    upserted_point_id: int | None = None
    status_message: str
    nearest_matches: list[QdrantMatchInfo] = Field(default_factory=list)


class EmbeddingDebugResponse(BaseModel):
    model: str
    dimension: int
    device: str
    l2_norm: float
    vector_length: int
    sample_vector_head: list[float] = Field(description="First 5 values of the embedding for verification")
    qdrant: QdrantSyncInfo


def _sync_with_qdrant(
    vector: list[float],
    vector_name: str,
    upsert: bool,
    custom_point_id: int | None,
    item_label: str,
) -> QdrantSyncInfo:
    """Helper to check, upsert, and query vector against local Qdrant collection."""
    settings = get_settings()
    collection_name = settings.qdrant_collection_name

    try:
        client = get_qdrant_client()
        # Ensure collection exists
        create_product_collection(client, settings=settings)

        # Count existing points
        count_res = client.count(collection_name=collection_name, exact=True)
        total_points = count_res.count

        upserted_id = None
        status_msg = "Qdrant connected. Inspection only (not saved)."

        if upsert:
            point_id = custom_point_id if custom_point_id is not None else int(time.time() * 1000) % 2147483647
            upserted_id = point_id

            # Create dummy payload for debug testing
            payload = {
                "sku": f"DEBUG_{point_id}",
                "prod_name": item_label[:100],
                "product_type": "DebugItem",
                "color_master": "Debug",
                "caption": item_label,
                "is_debug_point": True,
            }

            # Named vector upsert
            named_vectors = {
                settings.qdrant_text_vector_name: vector if vector_name == "text_vector" else vector,
                settings.qdrant_image_vector_name: vector if vector_name == "image_vector" else vector,
            }

            client.upsert(
                collection_name=collection_name,
                points=[
                    models.PointStruct(
                        id=point_id,
                        vector=named_vectors,
                        payload=payload,
                    )
                ],
            )
            total_points += 1
            status_msg = f"Successfully stored vector point {point_id} into Qdrant collection '{collection_name}'!"

        # Query top 3 nearest matches in Qdrant for live validation
        nearest = []
        try:
            results = client.query_points(
                collection_name=collection_name,
                query=vector,
                using=settings.qdrant_text_vector_name if vector_name == "text_vector" else settings.qdrant_image_vector_name,
                limit=3,
                with_payload=True,
            ).points

            for r in results:
                nearest.append(
                    QdrantMatchInfo(
                        id=r.id,
                        score=round(r.score, 4),
                        payload=r.payload or {},
                    )
                )
        except Exception:
            pass

        return QdrantSyncInfo(
            connected=True,
            collection_name=collection_name,
            total_points_in_collection=total_points,
            upserted_point_id=upserted_id,
            status_message=status_msg,
            nearest_matches=nearest,
        )

    except Exception as e:
        return QdrantSyncInfo(
            connected=False,
            collection_name=collection_name,
            total_points_in_collection=0,
            upserted_point_id=None,
            status_message=f"Qdrant sync unavailable: {e}",
            nearest_matches=[],
        )


@router.post(
    "/embedding/text",
    response_model=EmbeddingDebugResponse,
    summary="Encode text, return diagnostics, and sync vector into Qdrant",
)
def debug_text_embedding(payload: TextEmbeddingDebugRequest) -> EmbeddingDebugResponse:
    try:
        service = get_embedding_service()
        vector = service.encode_text(payload.text)
        norm = math.sqrt(sum(x * x for x in vector))

        qdrant_info = _sync_with_qdrant(
            vector=vector,
            vector_name="text_vector",
            upsert=payload.upsert_to_qdrant,
            custom_point_id=payload.point_id,
            item_label=payload.text,
        )

        return EmbeddingDebugResponse(
            model=service.model_name,
            dimension=service.dimension,
            device=str(service.device),
            l2_norm=round(norm, 6),
            vector_length=len(vector),
            sample_vector_head=[round(x, 6) for x in vector[:5]],
            qdrant=qdrant_info,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Embedding error: {e}")


@router.post(
    "/embedding/image",
    response_model=EmbeddingDebugResponse,
    summary="Upload image, return diagnostics, and sync vector into Qdrant",
)
async def debug_image_embedding(
    file: UploadFile = File(...),
    upsert_to_qdrant: bool = Form(default=True, description="Whether to automatically store this vector into Qdrant"),
    point_id: int | None = Form(default=None, description="Optional custom integer ID for Qdrant point"),
) -> EmbeddingDebugResponse:
    try:
        service = get_embedding_service()
        contents = await file.read()
        if not contents:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

        vector = service.encode_image(contents)
        norm = math.sqrt(sum(x * x for x in vector))

        qdrant_info = _sync_with_qdrant(
            vector=vector,
            vector_name="image_vector",
            upsert=upsert_to_qdrant,
            custom_point_id=point_id,
            item_label=file.filename or "uploaded_image",
        )

        return EmbeddingDebugResponse(
            model=service.model_name,
            dimension=service.dimension,
            device=str(service.device),
            l2_norm=round(norm, 6),
            vector_length=len(vector),
            sample_vector_head=[round(x, 6) for x in vector[:5]],
            qdrant=qdrant_info,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Image embedding error: {e}")
