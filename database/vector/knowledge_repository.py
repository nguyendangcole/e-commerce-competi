"""Qdrant repository for knowledge_chunks (AI-18 / AI-20).

Same layering rule as the product side: routes call services, services call this
repository, only this module talks to Qdrant.
"""
from __future__ import annotations

import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any

from qdrant_client import QdrantClient, models

from backend.app.core.config import Settings, get_settings
from database.vector.collections import create_knowledge_collection
from database.vector.knowledge_schemas import KnowledgeChunkPoint, make_point_id

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class KnowledgeFilter:
    """Payload constraints for a knowledge search (all optional)."""

    doc_id: str | None = None
    doc_type: str | None = None
    language: str | None = None
    section_id: str | None = None
    content_types: Sequence[str] = field(default_factory=tuple)

    def is_empty(self) -> bool:
        return not (
            self.doc_id or self.doc_type or self.language or self.section_id or self.content_types
        )

    def to_qdrant(self) -> models.Filter | None:
        must: list[models.Condition] = []
        for key, value in (
            ("doc_id", self.doc_id),
            ("doc_type", self.doc_type),
            ("language", self.language),
            ("section_id", self.section_id),
        ):
            if value:
                must.append(models.FieldCondition(key=key, match=models.MatchValue(value=value)))
        if self.content_types:
            must.append(
                models.FieldCondition(
                    key="content_type", match=models.MatchAny(any=list(self.content_types))
                )
            )
        return models.Filter(must=must) if must else None


@dataclass(frozen=True)
class KnowledgeHit:
    """One retrieved chunk: Qdrant score + stored payload."""

    point_id: str
    score: float
    payload: dict[str, Any]

    @property
    def content(self) -> str:
        return str(self.payload.get("content", ""))

    @property
    def chunk_id(self) -> str:
        return str(self.payload.get("chunk_id", self.point_id))


class KnowledgeVectorRepository:
    """CRUD + similarity search over the knowledge_chunks collection."""

    def __init__(self, client: QdrantClient, settings: Settings | None = None) -> None:
        self._client = client
        self._settings = settings or get_settings()
        self._has_sparse = False

    @property
    def collection_name(self) -> str:
        return self._settings.knowledge_collection_name

    @property
    def vector_name(self) -> str:
        return self._settings.knowledge_vector_name

    # --- schema -----------------------------------------------------------------

    def create_collection(self, *, recreate: bool = False) -> bool:
        return create_knowledge_collection(
            self._client, settings=self._settings, recreate=recreate
        )

    @property
    def sparse_vector_name(self) -> str:
        return self._settings.knowledge_sparse_vector_name

    def collection_exists(self) -> bool:
        return self._client.collection_exists(self.collection_name)

    def has_sparse_vector(self) -> bool:
        """True when the collection has the BM25 sparse vector (created after hybrid search).

        Collections indexed before hybrid search only hold the dense vector; the service
        then falls back to dense retrieval. A positive answer is cached, a negative one is
        re-checked so a re-index with ``--recreate`` is picked up without a restart.
        """
        if self._has_sparse:
            return True
        try:
            info = self._client.get_collection(self.collection_name)
        except Exception:  # missing collection: let the search itself report it
            return False
        sparse = info.config.params.sparse_vectors or {}
        self._has_sparse = self.sparse_vector_name in sparse
        return self._has_sparse

    # --- write ------------------------------------------------------------------

    def upsert_chunks(self, points: Iterable[KnowledgeChunkPoint], *, batch_size: int = 64) -> int:
        """Upsert chunk points in batches. Returns the number of points written."""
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
            vectors: dict[str, Any] = {self.vector_name: point.vector}
            if point.sparse_indices:
                vectors[self.sparse_vector_name] = models.SparseVector(
                    indices=point.sparse_indices, values=point.sparse_values
                )
            batch.append(
                models.PointStruct(
                    id=point.point_id,
                    vector=vectors,
                    payload=point.payload.model_dump(),
                )
            )
            if len(batch) >= batch_size:
                flush()
        flush()
        return written

    def delete_document(self, doc_id: str) -> None:
        """Remove every chunk of one document (used before a full re-index)."""
        self._client.delete(
            collection_name=self.collection_name,
            points_selector=models.FilterSelector(
                filter=models.Filter(
                    must=[models.FieldCondition(key="doc_id", match=models.MatchValue(value=doc_id))]
                )
            ),
            wait=True,
        )

    # --- read -------------------------------------------------------------------

    def search(
        self,
        vector: Sequence[float],
        *,
        top_k: int = 5,
        knowledge_filter: KnowledgeFilter | None = None,
        score_threshold: float | None = None,
    ) -> list[KnowledgeHit]:
        """Top-K nearest chunks for a query embedding."""
        expected = self._settings.knowledge_embedding_dimension
        if len(vector) != expected:
            raise ValueError(
                f"Query vector has {len(vector)} dimensions, collection expects {expected}"
            )

        response = self._client.query_points(
            collection_name=self.collection_name,
            query=list(vector),
            using=self.vector_name,
            query_filter=knowledge_filter.to_qdrant() if knowledge_filter else None,
            limit=top_k,
            score_threshold=score_threshold,
            with_payload=True,
        )
        return [
            KnowledgeHit(
                point_id=str(point.id), score=float(point.score), payload=point.payload or {}
            )
            for point in response.points
        ]

    def search_sparse(
        self,
        indices: Sequence[int],
        values: Sequence[float],
        *,
        top_k: int = 5,
        knowledge_filter: KnowledgeFilter | None = None,
    ) -> list[KnowledgeHit]:
        """Top-K chunks by BM25 (Qdrant applies the IDF modifier at query time)."""
        if not indices:
            return []
        response = self._client.query_points(
            collection_name=self.collection_name,
            query=models.SparseVector(indices=list(indices), values=list(values)),
            using=self.sparse_vector_name,
            query_filter=knowledge_filter.to_qdrant() if knowledge_filter else None,
            limit=top_k,
            with_payload=True,
        )
        return [
            KnowledgeHit(
                point_id=str(point.id), score=float(point.score), payload=point.payload or {}
            )
            for point in response.points
        ]

    def get_by_chunk_id(self, chunk_id: str) -> KnowledgeHit | None:
        """Fetch one chunk by its stable key (used to widen context around a hit)."""
        response = self._client.scroll(
            collection_name=self.collection_name,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="chunk_id", match=models.MatchValue(value=chunk_id)
                    )
                ]
            ),
            limit=1,
            with_payload=True,
        )
        points = response[0]
        if not points:
            return None
        point = points[0]
        return KnowledgeHit(point_id=str(point.id), score=0.0, payload=point.payload or {})

    def get_chunks_by_ids(self, chunk_ids: Sequence[str]) -> list[KnowledgeHit]:
        """Fetch multiple chunks by their chunk_id strings in batch (used for neighbor expansion)."""
        if not chunk_ids:
            return []
        point_ids = [make_point_id(cid) for cid in chunk_ids]
        try:
            records = self._client.retrieve(
                collection_name=self.collection_name,
                ids=point_ids,
                with_payload=True,
            )
            return [
                KnowledgeHit(
                    point_id=str(record.id),
                    score=0.0,
                    payload=record.payload or {},
                )
                for record in records
            ]
        except Exception as exc:
            logger.warning("Batch retrieve failed for point_ids %s: %s", point_ids, exc)
            return []

    def count(self) -> int:
        return self._client.count(collection_name=self.collection_name, exact=True).count
