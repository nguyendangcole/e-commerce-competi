"""Turn knowledge chunks into vectors (AI-17).

Thin glue between the chunker (AI-16) and the Qdrant upsert (AI-18/AI-19): it batches the
calls, embeds `KnowledgeChunkPayload.embedding_text` (breadcrumb + content, so the section
context is part of the vector) and checks the dimension before anything reaches Qdrant.
When a `BM25Encoder` is given, the same text also gets its BM25 sparse vector (hybrid search).
"""
from __future__ import annotations

import logging
from collections.abc import Iterable, Sequence

from ai.rag.embeddings.text_embedder import TextEmbedder
from ai.rag.retrieval.sparse_retriever import BM25Encoder
from database.vector.knowledge_schemas import KnowledgeChunkPayload, KnowledgeChunkPoint

logger = logging.getLogger(__name__)


def embed_chunks(
    chunks: Sequence[KnowledgeChunkPayload],
    embedder: TextEmbedder,
    *,
    batch_size: int = 16,
    expected_dimension: int | None = None,
    sparse_encoder: BM25Encoder | None = None,
    progress: bool = False,
) -> list[KnowledgeChunkPoint]:
    """Embed every chunk and return upsert-ready points, preserving input order."""
    points: list[KnowledgeChunkPoint] = []
    total = len(chunks)

    for start in range(0, total, batch_size):
        batch = list(chunks[start : start + batch_size])
        vectors = embedder.encode_passages([chunk.embedding_text for chunk in batch])
        if len(vectors) != len(batch):
            raise RuntimeError(
                f"Embedder returned {len(vectors)} vectors for {len(batch)} chunks"
            )
        for chunk, vector in zip(batch, vectors):
            vector = [float(v) for v in vector]
            if expected_dimension is not None and len(vector) != expected_dimension:
                raise ValueError(
                    f"Chunk {chunk.chunk_id} embedded to {len(vector)} dimensions, "
                    f"collection expects {expected_dimension}"
                )
            if sparse_encoder is None:
                points.append(KnowledgeChunkPoint.from_payload(chunk, vector))
                continue
            sparse = sparse_encoder.encode_document(chunk.embedding_text)
            points.append(
                KnowledgeChunkPoint.from_payload(chunk, vector, sparse.indices, sparse.values)
            )
        if progress:
            logger.info("Embedded %d/%d chunks", min(start + batch_size, total), total)

    return points


def iter_embedding_texts(chunks: Iterable[KnowledgeChunkPayload]) -> list[str]:
    """Exactly what gets embedded - handy when debugging retrieval quality."""
    return [chunk.embedding_text for chunk in chunks]
