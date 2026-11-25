"""Qdrant collection definitions.

* ``product_embeddings`` - multimodal product index (AI-04).
* ``knowledge_chunks``   - text index over policy / FAQ documents (AI-18).
"""
from __future__ import annotations

from qdrant_client import QdrantClient, models

from backend.app.core.config import Settings, get_settings
from database.vector.knowledge_schemas import KNOWLEDGE_KEYWORD_FIELDS
from database.vector.schemas import KEYWORD_PAYLOAD_FIELDS


def product_vectors_config(settings: Settings | None = None) -> dict[str, models.VectorParams]:
    """Return the named-vector schema used by product_embeddings.

    Marqo/marqo-fashionSigLIP outputs 768-dimensional text and image embeddings.
    Both named vectors therefore share the same size and use cosine distance.
    """
    settings = settings or get_settings()
    return {
        settings.qdrant_image_vector_name: models.VectorParams(
            size=settings.embedding_dimension,
            distance=models.Distance.COSINE,
        ),
        settings.qdrant_text_vector_name: models.VectorParams(
            size=settings.embedding_dimension,
            distance=models.Distance.COSINE,
        ),
    }


def create_product_collection(
    client: QdrantClient,
    *,
    settings: Settings | None = None,
    recreate: bool = False,
) -> bool:
    """Create product_embeddings and its filterable payload indexes.

    Returns True when a collection was created, False when it already existed and
    recreate=False. This does not insert any products; indexing belongs to AI-09/AI-10.
    """
    settings = settings or get_settings()
    collection_name = settings.qdrant_collection_name

    exists = client.collection_exists(collection_name)
    if exists and not recreate:
        return False

    if exists and recreate:
        client.delete_collection(collection_name=collection_name)

    client.create_collection(
        collection_name=collection_name,
        vectors_config=product_vectors_config(settings),
    )

    for field_name in KEYWORD_PAYLOAD_FIELDS:
        client.create_payload_index(
            collection_name=collection_name,
            field_name=field_name,
            field_schema=models.PayloadSchemaType.KEYWORD,
        )

    return True


def knowledge_vectors_config(settings: Settings | None = None) -> dict[str, models.VectorParams]:
    """Named-vector schema of knowledge_chunks (AI-18).

    One named vector (`text` by default) holding the chunk embedding produced by the
    multilingual text encoder (AI-17). Named rather than anonymous so a second vector
    (e.g. a sparse/BM25 or a summary vector) can be added later without a migration.
    """
    settings = settings or get_settings()
    return {
        settings.knowledge_vector_name: models.VectorParams(
            size=settings.knowledge_embedding_dimension,
            distance=models.Distance.COSINE,
        )
    }


def knowledge_sparse_vectors_config(
    settings: Settings | None = None,
) -> dict[str, models.SparseVectorParams]:
    """BM25 sparse vector of knowledge_chunks (hybrid retrieval).

    ``Modifier.IDF`` makes Qdrant maintain the inverse document frequency itself, so the
    stored values are only the BM25 term weights (see ai/rag/retrieval/sparse_retriever.py).
    """
    settings = settings or get_settings()
    return {
        settings.knowledge_sparse_vector_name: models.SparseVectorParams(
            modifier=models.Modifier.IDF
        )
    }


def create_knowledge_collection(
    client: QdrantClient,
    *,
    settings: Settings | None = None,
    recreate: bool = False,
) -> bool:
    """Create knowledge_chunks and its filterable payload indexes (AI-18).

    Returns True when the collection was created, False when it already existed and
    recreate=False. Indexing the documents themselves belongs to AI-19.
    """
    settings = settings or get_settings()
    collection_name = settings.knowledge_collection_name

    exists = client.collection_exists(collection_name)
    if exists and not recreate:
        return False
    if exists and recreate:
        client.delete_collection(collection_name=collection_name)

    client.create_collection(
        collection_name=collection_name,
        vectors_config=knowledge_vectors_config(settings),
        sparse_vectors_config=knowledge_sparse_vectors_config(settings),
    )

    for field_name in KNOWLEDGE_KEYWORD_FIELDS:
        client.create_payload_index(
            collection_name=collection_name,
            field_name=field_name,
            field_schema=models.PayloadSchemaType.KEYWORD,
        )

    return True
