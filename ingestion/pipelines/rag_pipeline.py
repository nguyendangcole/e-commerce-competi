"""Knowledge indexing pipeline (AI-19).

    document (.txt/.md/.pdf)
      -> load + clean            (AI-15, ingestion.documents.load_documents)
      -> structure-aware chunks  (AI-16, ingestion.documents.chunk_documents)
      -> text embeddings         (AI-17, ai.rag.embeddings.text_embedder)
         + BM25 sparse vectors   (hybrid search, ai.rag.retrieval.sparse_retriever)
      -> upsert knowledge_chunks (AI-18, database.vector.knowledge_repository)

The pipeline is idempotent: chunk ids are derived from ``doc_id + section + index``, so
re-indexing an unchanged document overwrites the same points. ``replace=True`` additionally
deletes the document's previous chunks first, which matters when an edit *reduces* the
number of chunks.
"""
from __future__ import annotations

import logging
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

from ai.rag.embeddings.text_embedder import TextEmbedder, build_text_embedder
from ai.rag.retrieval.sparse_retriever import BM25Encoder
from backend.app.core.config import Settings, get_settings
from database.vector.knowledge_repository import KnowledgeVectorRepository
from database.vector.knowledge_schemas import KnowledgeChunkPayload
from database.vector.qdrant_client import get_qdrant_client
from ingestion.documents.chunk_documents import (
    ChunkingConfig,
    chunk_document,
    describe_chunks,
)
from ingestion.documents.embed_documents import embed_chunks
from ingestion.documents.load_documents import RawDocument, load_documents

logger = logging.getLogger(__name__)


@dataclass
class IngestionReport:
    """What one indexing run did - printed by the CLI and asserted in tests."""

    documents: int = 0
    chunks: int = 0
    points_written: int = 0
    duration_seconds: float = 0.0
    per_document: dict[str, dict[str, float | int]] = field(default_factory=dict)
    dry_run: bool = False

    def as_dict(self) -> dict[str, object]:
        return {
            "documents": self.documents,
            "chunks": self.chunks,
            "points_written": self.points_written,
            "duration_seconds": round(self.duration_seconds, 2),
            "dry_run": self.dry_run,
            "per_document": self.per_document,
        }


def chunking_config_from_settings(settings: Settings | None = None) -> ChunkingConfig:
    settings = settings or get_settings()
    return ChunkingConfig(
        max_chars=settings.knowledge_chunk_max_chars,
        min_chars=settings.knowledge_chunk_min_chars,
        overlap_chars=settings.knowledge_chunk_overlap_chars,
    )


def build_chunks(
    source: str | Path,
    *,
    settings: Settings | None = None,
    config: ChunkingConfig | None = None,
) -> tuple[list[RawDocument], list[KnowledgeChunkPayload]]:
    """Load + clean + chunk, without touching the embedder or Qdrant (AI-15 + AI-16)."""
    settings = settings or get_settings()
    config = config or chunking_config_from_settings(settings)
    documents = load_documents(source)
    chunks: list[KnowledgeChunkPayload] = []
    for document in documents:
        chunks.extend(chunk_document(document, config))
    return documents, chunks


def index_knowledge(
    source: str | Path | None = None,
    *,
    settings: Settings | None = None,
    repository: KnowledgeVectorRepository | None = None,
    embedder: TextEmbedder | None = None,
    config: ChunkingConfig | None = None,
    recreate: bool = False,
    replace: bool = True,
    dry_run: bool = False,
    limit: int | None = None,
) -> IngestionReport:
    """Run the full pipeline over a file or a directory of documents."""
    settings = settings or get_settings()
    source = Path(source or settings.knowledge_docs_dir)
    started = time.perf_counter()

    documents, chunks = build_chunks(source, settings=settings, config=config)
    if limit is not None:
        chunks = chunks[:limit]

    report = IngestionReport(documents=len(documents), chunks=len(chunks), dry_run=dry_run)
    for document in documents:
        doc_chunks = [c for c in chunks if c.doc_id == document.doc_id]
        report.per_document[document.doc_id] = {
            "source": document.source,
            "characters": document.char_count,
            **describe_chunks(doc_chunks),
        }

    if dry_run:
        report.duration_seconds = time.perf_counter() - started
        logger.info("Dry run: %d chunks from %d documents (nothing written)", len(chunks), len(documents))
        return report

    embedder = embedder or build_text_embedder(settings)
    repository = repository or KnowledgeVectorRepository(get_qdrant_client(), settings)

    created = repository.create_collection(recreate=recreate)
    logger.info(
        "Collection %s %s",
        settings.knowledge_collection_name,
        "created" if created else "already existed",
    )
    if not repository.has_sparse_vector():
        raise RuntimeError(
            f"Collection {settings.knowledge_collection_name} was created before hybrid search "
            f"and has no '{settings.knowledge_sparse_vector_name}' sparse vector. Re-create it "
            "(the documents are re-indexed from source): "
            "python scripts/index_knowledge.py --recreate"
        )

    points = embed_chunks(
        chunks,
        embedder,
        batch_size=settings.knowledge_embedding_batch_size,
        expected_dimension=settings.knowledge_embedding_dimension,
        sparse_encoder=BM25Encoder.from_settings(settings),
        progress=True,
    )

    if replace and not recreate:
        for document in documents:
            repository.delete_document(document.doc_id)

    report.points_written = repository.upsert_chunks(points)
    report.duration_seconds = time.perf_counter() - started
    logger.info(
        "Indexed %d chunks from %d documents into %s in %.1fs",
        report.points_written,
        len(documents),
        settings.knowledge_collection_name,
        report.duration_seconds,
    )
    return report


def preview_chunks(chunks: Sequence[KnowledgeChunkPayload], limit: int = 5) -> str:
    """Readable preview used by ``scripts/index_knowledge.py --dry-run``."""
    lines: list[str] = []
    for chunk in list(chunks)[:limit]:
        lines.append(f"[{chunk.position}] {chunk.chunk_id} ({chunk.content_type}, {chunk.char_count} chars)")
        lines.append(f"    breadcrumb: {chunk.breadcrumb}")
        preview = chunk.content.replace("\n", " ")[:200]
        lines.append(f"    {preview}{'...' if len(chunk.content) > 200 else ''}")
    return "\n".join(lines)
