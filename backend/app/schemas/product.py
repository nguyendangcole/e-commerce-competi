"""Product Pydantic schemas for API endpoints."""
from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field

from database.vector.schemas import ProductPayload


class ProductVectorResponse(BaseModel):
    image: list[float] = Field(description="768-d image embedding vector")
    fashion_text: list[float] = Field(description="768-d text embedding vector")


class ProductIngestResponse(BaseModel):
    id: int | str = Field(description="Qdrant point ID")
    vector: ProductVectorResponse
    payload: ProductPayload
    qdrant_status: str = Field(description="Confirmation status from Qdrant")


class IngestionTiming(BaseModel):
    extract_and_validate: float = Field(description="Time taken to extract ZIP and parse CSV in seconds")
    embedding_generation: float = Field(description="Time taken to generate text and image embeddings in seconds")
    qdrant_upsert: float = Field(description="Time taken to upsert batch points to Qdrant in seconds")
    total_time: float = Field(description="Total execution time in seconds")


class IngestionWarning(BaseModel):
    sku: str | None = Field(default=None, description="Affected SKU identifier")
    reason: str = Field(description="Description of the warning or skipped item")


class BulkIngestionReport(BaseModel):
    status: str = Field(description="Status of bulk ingestion (e.g., 'completed' or 'partial')")
    total_csv_rows: int = Field(description="Total rows found in uploaded CSV")
    valid_products: int = Field(description="Count of products successfully parsed and matched with images")
    upserted_points: int = Field(description="Count of vector points upserted to Qdrant")
    skipped_or_failed: int = Field(description="Count of products skipped due to errors or missing media")
    timing_seconds: IngestionTiming
    warnings: list[IngestionWarning] = Field(default_factory=list, description="Diagnostic warnings")
