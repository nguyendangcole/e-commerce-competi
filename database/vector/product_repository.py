"""Qdrant repository for product_embeddings (AI-14 / AI-15).

This is the only module that talks to Qdrant for product retrieval. Routes call
services, services call this repository - routes never touch Qdrant directly.
"""
from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any

from qdrant_client import QdrantClient, models

from backend.app.core.config import Settings, get_settings
from database.vector.collections import create_product_collection
from database.vector.schemas import ProductVectorPoint


@dataclass(frozen=True)
class ProductFilter:
    """Structured constraints applied as a Qdrant payload filter.

    Every field maps to a keyword payload index defined in AI-04
    (`database/vector/schemas.py::KEYWORD_PAYLOAD_FIELDS`). The keys used here MUST be the
    payload keys written at ingestion time - `color_family` and `gender`, not the legacy
    aliases `color_master` / `target_group`, which exist only as read-only properties on
    ProductPayload and are never stored in Qdrant. Filtering on the alias silently returns
    zero hits.
    """

    product_type: str | None = None
    color: str | None = None
    target_groups: Sequence[str] = field(default_factory=tuple)
    pattern: str | None = None

    def is_empty(self) -> bool:
        return not (self.product_type or self.color or self.target_groups or self.pattern)

    def to_qdrant(self) -> models.Filter | None:
        """Translate into a Qdrant Filter, or None when no constraint is set."""
        must: list[models.Condition] = []
        if self.product_type:
            must.append(
                models.FieldCondition(
                    key="product_type", match=models.MatchValue(value=self.product_type)
                )
            )
        if self.color:
            must.append(
                models.FieldCondition(
                    key="color_family", match=models.MatchValue(value=self.color)
                )
            )
        if self.pattern:
            must.append(
                models.FieldCondition(key="pattern", match=models.MatchValue(value=self.pattern))
            )
        if self.target_groups:
            must.append(
                models.FieldCondition(
                    key="gender", match=models.MatchAny(any=list(self.target_groups))
                )
            )
        return models.Filter(must=must) if must else None


@dataclass(frozen=True)
class ProductHit:
    """One retrieval result: the Qdrant score plus the stored payload."""

    point_id: int
    score: float
    payload: dict[str, Any]


def _resolve_filter(product_filter: Any) -> models.Filter | None:
    if product_filter is None:
        return None
    if hasattr(product_filter, "to_qdrant"):
        return product_filter.to_qdrant()
    if isinstance(product_filter, models.Filter):
        return product_filter
    return None


class ProductVectorRepository:
    """CRUD + similarity search over the product_embeddings collection."""

    def __init__(self, client: QdrantClient, settings: Settings | None = None) -> None:
        self._client = client
        self._settings = settings or get_settings()

    @property
    def collection_name(self) -> str:
        return self._settings.qdrant_collection_name

    # --- schema -----------------------------------------------------------------

    def create_collection(self, *, recreate: bool = False) -> bool:
        """Create the collection and payload indexes (delegates to AI-04)."""
        return create_product_collection(self._client, settings=self._settings, recreate=recreate)

    # --- write ------------------------------------------------------------------

    def upsert_products(self, points: Iterable[ProductVectorPoint], *, batch_size: int = 64) -> int:
        """Upsert product points in batches. Returns the number of points written."""
        settings = self._settings
        batch: list[models.PointStruct] = []
        written = 0

        def flush() -> None:
            nonlocal written
            if not batch:
                return
            self._client.upsert(collection_name=self.collection_name, points=batch, wait=True)
            written += len(batch)
            batch.clear()

        for point in points:
            batch.append(
                models.PointStruct(
                    id=point.point_id,
                    vector={
                        settings.qdrant_image_vector_name: point.image_vector,
                        settings.qdrant_text_vector_name: point.text_vector,
                    },
                    payload=point.payload.model_dump(),
                )
            )
            if len(batch) >= batch_size:
                flush()
        flush()
        return written

    def upsert_product(self, point: ProductVectorPoint) -> None:
        """Convenience wrapper for a single product."""
        self.upsert_products([point])

    # --- read -------------------------------------------------------------------

    def search_text_vector(
        self,
        vector: Sequence[float],
        *,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Nearest neighbours in the text_vector space (text -> product)."""
        return self._search(self._settings.qdrant_text_vector_name, vector, top_k, product_filter)

    def search_image_vector(
        self,
        vector: Sequence[float],
        *,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Nearest neighbours in the image_vector space (image -> product)."""
        return self._search(self._settings.qdrant_image_vector_name, vector, top_k, product_filter)

    def search_maxsim(
        self,
        vector: Sequence[float],
        *,
        vector_name: str | None = None,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Nearest neighbours across all multi-view image vectors, grouped by SKU (MaxSim).

        Calculates S(q, P) = max_{i} cos(v_q, v_i) natively in Qdrant engine via
        `query_points_groups(group_by="sku", group_size=1)`.
        Returns the top_k products, with each hit holding the winning image's score & payload.
        """
        expected = self._settings.embedding_dimension
        if len(vector) != expected:
            raise ValueError(
                f"Query vector has {len(vector)} dimensions, collection expects {expected}"
            )

        qdrant_filter = _resolve_filter(product_filter)
        target_vector = vector_name or self._settings.qdrant_image_vector_name

        response = self._client.query_points_groups(
            collection_name=self.collection_name,
            query=list(vector),
            using=target_vector,
            query_filter=qdrant_filter,
            group_by="sku",
            group_size=1,
            limit=top_k,
            with_payload=True,
        )

        hits: list[ProductHit] = []
        for group in response.groups:
            if not group.hits:
                continue
            winning_hit = group.hits[0]
            point_id = (
                int(winning_hit.id)
                if isinstance(winning_hit.id, int) or (isinstance(winning_hit.id, str) and winning_hit.id.isdigit())
                else abs(hash(str(winning_hit.id))) % 2147483647
            )
            hits.append(
                ProductHit(
                    point_id=point_id,
                    score=float(winning_hit.score),
                    payload=winning_hit.payload or {},
                )
            )
        return hits

    def search_named_vector(
        self,
        vector_name: str,
        vector: Sequence[float],
        *,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Search an arbitrary named vector - used by the hybrid fusion service."""
        return self._search(vector_name, vector, top_k, product_filter)

    def search_fused(
        self,
        branches: Sequence[tuple[str, Sequence[float]]],
        *,
        top_k: int = 10,
        prefetch_limit: int = 50,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        """Server-side Reciprocal Rank Fusion over several (vector_name, vector) branches.

        One round trip: Qdrant runs every prefetch and fuses the ranked lists itself
        (Query API, Qdrant >= 1.10). Cheaper than fusing client-side, but the response only
        carries the fused score - no per-branch ranks. Use this when latency matters and
        `MultimodalSearchService` (client-side fusion) when explainability matters.
        """
        if not branches:
            return []

        expected = self._settings.embedding_dimension
        for name, vector in branches:
            if len(vector) != expected:
                raise ValueError(
                    f"Branch {name!r} vector has {len(vector)} dimensions, "
                    f"collection expects {expected}"
                )

        qdrant_filter = _resolve_filter(product_filter)
        prefetch = [
            models.Prefetch(
                query=list(vector),
                using=name,
                limit=prefetch_limit,
                filter=qdrant_filter,
            )
            for name, vector in branches
        ]

        response = self._client.query_points(
            collection_name=self.collection_name,
            prefetch=prefetch,
            query=models.FusionQuery(fusion=models.Fusion.RRF),
            limit=top_k,
            with_payload=True,
        )
        return [
            ProductHit(point_id=int(point.id), score=float(point.score), payload=point.payload or {})
            for point in response.points
        ]

    def count(self) -> int:
        return self._client.count(collection_name=self.collection_name, exact=True).count

    def _search(
        self,
        vector_name: str,
        vector: Sequence[float],
        top_k: int,
        product_filter: ProductFilter | None,
    ) -> list[ProductHit]:
        expected = self._settings.embedding_dimension
        if len(vector) != expected:
            raise ValueError(
                f"Query vector has {len(vector)} dimensions, collection expects {expected}"
            )

        response = self._client.query_points(
            collection_name=self.collection_name,
            query=list(vector),
            using=vector_name,
            query_filter=_resolve_filter(product_filter),
            limit=top_k,
            with_payload=True,
        )
        return [
            ProductHit(point_id=int(point.id), score=float(point.score), payload=point.payload or {})
            for point in response.points
        ]
