"""Knowledge-base schema contract (AI-14).

One row of the knowledge base = one *chunk* of a source document (policy handbook,
size guide, FAQ...). The schema is deliberately independent from the product schema in
`database/vector/schemas.py`: products are multimodal (image + fashion text), knowledge
chunks are pure text and carry document structure instead of catalog metadata.

Design notes
------------
* `chunk_id` is a stable, human-readable key: ``<doc_id>::<section_id>#<chunk_index>``.
  Re-running ingestion for an unchanged document therefore overwrites the same points
  instead of duplicating them (idempotent upsert).
* The Qdrant point id is a UUIDv5 derived from `chunk_id`, because Qdrant only accepts
  unsigned integers or UUIDs as point ids.
* `heading_path` (breadcrumb) is stored *and* prepended to the embedded text, so a chunk
  taken out of a long section still knows which section it came from (AI-16).
* `prev_chunk_id` / `next_chunk_id` let the answer layer widen the context window without
  a second vector search.
"""
from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# Namespace used to turn chunk_id strings into deterministic UUID point ids.
KNOWLEDGE_ID_NAMESPACE = uuid.UUID("6f1b1f9e-1d2a-5a8f-9c41-1f5a1d2a6f1b")

ContentType = Literal["text", "table", "list", "faq"]


def make_chunk_id(doc_id: str, section_id: str, chunk_index: int) -> str:
    """Stable key for one chunk: ``<doc_id>::<section_id>#<chunk_index>``."""
    return f"{doc_id}::{section_id}#{chunk_index}"


def make_point_id(chunk_id: str) -> str:
    """Deterministic Qdrant point id (UUIDv5) for a chunk key."""
    return str(uuid.uuid5(KNOWLEDGE_ID_NAMESPACE, chunk_id))


class KnowledgeChunkPayload(BaseModel):
    """Payload stored in Qdrant for one knowledge chunk."""

    model_config = ConfigDict(extra="ignore")

    # --- identity -------------------------------------------------------------
    chunk_id: str = Field(description="Stable key '<doc_id>::<section_id>#<index>'.")
    doc_id: str = Field(description="Source document identifier, e.g. 'moda-policy-v1'.")
    doc_title: str = Field(default="", description="Human-readable document title.")
    source: str = Field(default="", description="Original file name or URL.")
    doc_type: str = Field(default="policy", description="policy | faq | guide | manual ...")
    language: str = Field(default="vi", description="ISO-639-1 language code.")
    version: str = Field(default="", description="Document version, e.g. '1.0'.")
    effective_date: str | None = Field(default=None, description="ISO date the doc applies from.")

    # --- structure ------------------------------------------------------------
    section_id: str = Field(default="", description="Numbering from the document, e.g. '2.1'.")
    section_title: str = Field(default="", description="Title of the owning (sub)section.")
    heading_path: list[str] = Field(
        default_factory=list,
        description="Breadcrumb from document title down to the section of this chunk.",
    )
    heading_level: int = Field(default=1, description="Depth of the owning heading (1 = H1).")
    content_type: ContentType = Field(default="text", description="text | table | list | faq.")

    # --- content --------------------------------------------------------------
    content: str = Field(description="Clean chunk text shown to the LLM / the user.")
    chunk_index: int = Field(default=0, description="Index of this chunk inside its section.")
    position: int = Field(default=0, description="Global order of the chunk in the document.")
    char_count: int = Field(default=0)
    token_estimate: int = Field(default=0, description="Rough token count (chars / 3 for vi).")

    # --- neighbours (context expansion without a second search) ---------------
    prev_chunk_id: str | None = None
    next_chunk_id: str | None = None

    # --- provenance -----------------------------------------------------------
    ingested_at: str = Field(default="", description="UTC ISO timestamp of the indexing run.")

    @property
    def breadcrumb(self) -> str:
        """'Doc title > 2. Chính sách đổi trả > 2.1 Thời hạn đổi trả'."""
        return " > ".join(part for part in self.heading_path if part)

    @property
    def embedding_text(self) -> str:
        """Text actually sent to the embedding model: breadcrumb + content (AI-16/AI-17)."""
        crumb = self.breadcrumb
        return f"{crumb}\n{self.content}" if crumb else self.content

    @property
    def point_id(self) -> str:
        return make_point_id(self.chunk_id)


class KnowledgeChunkPoint(BaseModel):
    """In-memory contract passed to the Qdrant upsert (AI-17 -> AI-19)."""

    point_id: str
    vector: list[float] = Field(default_factory=list, description="Text embedding of the chunk.")
    sparse_indices: list[int] = Field(default_factory=list, description="BM25 term ids.")
    sparse_values: list[float] = Field(default_factory=list, description="BM25 term weights.")
    payload: KnowledgeChunkPayload

    @classmethod
    def from_payload(
        cls,
        payload: KnowledgeChunkPayload,
        vector: list[float],
        sparse_indices: list[int] | None = None,
        sparse_values: list[float] | None = None,
    ) -> "KnowledgeChunkPoint":
        return cls(
            point_id=payload.point_id,
            vector=vector,
            sparse_indices=sparse_indices or [],
            sparse_values=sparse_values or [],
            payload=payload,
        )


# Keyword payload indexes created on the knowledge_chunks collection (AI-18).
KNOWLEDGE_KEYWORD_FIELDS: tuple[str, ...] = (
    "chunk_id",
    "doc_id",
    "doc_type",
    "language",
    "section_id",
    "content_type",
    "version",
)
