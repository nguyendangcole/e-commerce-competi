"""Product/Qdrant schema contract for AI-04.

The project CSV uses H&M-style column names. Qdrant stores normalized payload keys
so retrieval/filter code does not depend on raw CSV naming conventions.
"""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ProductPayload(BaseModel):
    """Metadata stored in the Qdrant payload for one catalog product."""

    model_config = ConfigDict(extra="ignore")

    # Identifiers
    sku: str
    article_id: str

    # Product taxonomy & metadata
    product_name: str | None = None
    product_type: str
    category: str
    gender: str | None = None
    color_family: str | None = None
    pattern: str | None = None
    material: str | None = None
    fit: str | None = None
    season: str | None = None
    description: str | None = None

    # Media & Multi-view
    image_path: str | None = None
    view_id: str | None = None
    is_primary: bool = True

    # Backwards compatibility / alias properties
    @property
    def prod_name(self) -> str:
        return self.product_name or self.product_type

    @property
    def color(self) -> str | None:
        return self.color_family

    @property
    def color_master(self) -> str | None:
        return self.color_family

    @property
    def target_group(self) -> str | None:
        return self.gender

    @classmethod
    def from_catalog_row(cls, row: Mapping[str, Any]) -> "ProductPayload":
        """Map one row from catalog_final.csv into the normalized payload schema."""
        return cls(
            sku=str(row["sku"]),
            article_id=str(row["article_id"]),
            product_name=str(row.get("prod_name") or row.get("product_name") or row.get("name") or ""),
            product_type=str(row.get("product_type_name") or row.get("product_type", "")),
            category=str(row.get("product_group_name") or row.get("category", "")),
            gender=str(row.get("index_group_name") or row.get("gender", "") or ""),
            color_family=str(row.get("perceived_colour_master_name") or row.get("colour_group_name") or row.get("color_family", "") or ""),
            pattern=str(row.get("graphical_appearance_name") or row.get("pattern", "") or ""),
            material=str(row.get("material", "") or "Jersey"),
            fit=row.get("fit"),
            season=str(row.get("season", "") or "All season"),
            description=str(row.get("detail_desc") or row.get("description") or row.get("caption") or ""),
            image_path=str(row.get("duong_dan_anh") or row.get("image_path", "") or ""),
        )

    @property
    def qdrant_point_id(self) -> int:
        """Use numeric article_id as a deterministic Qdrant point id."""
        try:
            return int(self.article_id)
        except ValueError:
            return abs(hash(self.sku)) % 2147483647


class ProductVectorPoint(BaseModel):
    """In-memory contract used by the indexing/upsert pipeline."""

    point_id: int
    image_vector: list[float] = Field(default_factory=list, description="768-d image embedding")
    text_vector: list[float] = Field(default_factory=list, description="768-d fashion_text embedding")
    payload: ProductPayload


# Fields worth indexing as Qdrant keyword payload indexes for exact filtering
KEYWORD_PAYLOAD_FIELDS: tuple[str, ...] = (
    "sku",
    "article_id",
    "product_type",
    "category",
    "gender",
    "color_family",
    "pattern",
    "material",
    "season",
    "view_id",
)

