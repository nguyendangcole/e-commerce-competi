"""FastAPI dependency providers.

Heavy objects (Qdrant client, embedding model, LLM) are created once per process and
cached. Tests override these with `app.dependency_overrides`.
"""
from __future__ import annotations

from functools import lru_cache
import logging
from pathlib import Path
from typing import Any

from fastapi import Depends
import torch

logger = logging.getLogger(__name__)

from ai.rag.core.query_router import (
    HybridQueryPlanner,
    LLMQueryPlanner,
    QueryPlanner,
    RuleBasedRouter,
)
from ai.rag.core.semantic_router import SemanticRouter, load_route_exemplars
from ai.rag.retrieval.reranker import Reranker, build_product_reranker, build_reranker
from ai.rag.memory.conversation_memory import ConversationMemory
from ai.rag.memory.session_store import RedisSessionStore, SessionStore
from database.cache.redis_client import get_redis_client
from database.vector.knowledge_repository import KnowledgeVectorRepository
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

from ..core.config import PROJECT_ROOT, get_settings
from ..services.embedding_service import EmbeddingService, build_embedding_service
from ..services.knowledge_service import KnowledgeSearchService, build_knowledge_embedder
from ..services.llm_service import LLMService, build_llm_service
from ..services.rag_service import RAGChatService
from ..services.retrieval_service import SearchService


@lru_cache
def get_product_repository() -> ProductVectorRepository:
    return ProductVectorRepository(get_qdrant_client())


@lru_cache
def get_embedding_service() -> EmbeddingService:
    return build_embedding_service()


@lru_cache
def get_product_reranker() -> Reranker | None:
    return build_product_reranker()


@lru_cache
def get_llm_service() -> LLMService:
    return build_llm_service()


def get_multimodal_fusion_llm() -> LLMService | None:
    """Only initialise Qwen for direct search when LLM alpha selection is enabled."""
    return get_llm_service() if get_settings().multimodal_llm_alpha_enabled else None


@lru_cache
def get_grounding_dino_detector():
    """Grounding DINO detector singleton for E1b Category-Guided Crop."""
    settings = get_settings()
    if not settings.enable_image_detection:
        return None
    try:
        from ai.multimodal.detection.grounding_dino import GroundingDINODetector

        if settings.detection_device == "auto":
            device = "mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu")
        else:
            device = settings.detection_device

        logger.info("Initializing Grounding DINO (%s) on device: %s", settings.grounding_dino_model_id, device)
        return GroundingDINODetector(model_id=settings.grounding_dino_model_id, device=device)
    except Exception as exc:
        logger.warning("Grounding DINO detector could not be loaded (%s); search will fallback to E0", exc)
        return None


def get_search_service(
    repository: ProductVectorRepository = Depends(get_product_repository),
    embedder: EmbeddingService = Depends(get_embedding_service),
    reranker: Reranker | None = Depends(get_product_reranker),
    fusion_llm: LLMService | None = Depends(get_multimodal_fusion_llm),
    detector: Any = Depends(get_grounding_dino_detector),
) -> SearchService:
    return SearchService(repository, embedder, reranker=reranker, fusion_llm=fusion_llm, detector=detector)


@lru_cache
def get_knowledge_repository() -> KnowledgeVectorRepository:
    return KnowledgeVectorRepository(get_qdrant_client())


@lru_cache
def get_knowledge_embedder():
    """Text encoder used by the knowledge base (AI-17); separate from the product one."""
    return build_knowledge_embedder()


@lru_cache
def get_knowledge_reranker():
    """Optional cross-encoder, loaded once only when KNOWLEDGE_RERANKER_ENABLED is true."""
    return build_reranker()


def get_knowledge_service(
    repository: KnowledgeVectorRepository = Depends(get_knowledge_repository),
    embedder=Depends(get_knowledge_embedder),
    reranker=Depends(get_knowledge_reranker),
) -> KnowledgeSearchService:
    return KnowledgeSearchService(repository, embedder, reranker=reranker)


@lru_cache
def get_semantic_router() -> SemanticRouter:
    """Built once per process: the example embeddings are computed on first use."""
    settings = get_settings()
    path = Path(settings.rag_route_exemplars_path)
    return SemanticRouter(
        get_knowledge_embedder(),
        load_route_exemplars(path if path.is_absolute() else PROJECT_ROOT / path),
        top_k=settings.rag_semantic_top_k,
        margin=settings.rag_semantic_margin,
    )


def get_query_planner(llm: LLMService = Depends(get_llm_service)) -> QueryPlanner:
    """Query planner for /chat, chosen by RAG_QUERY_PLANNER (hybrid, llm, semantic, rules)."""
    settings = get_settings()
    if settings.rag_query_planner == "rules":
        return RuleBasedRouter()
    if settings.rag_query_planner == "semantic":
        return get_semantic_router()
    if settings.rag_query_planner == "hybrid":
        return HybridQueryPlanner(
            get_semantic_router(),
            llm,
            num_queries=settings.rag_multi_query_count,
            max_new_tokens=settings.rag_planner_max_new_tokens,
        )
    if settings.rag_query_planner != "llm":
        raise ValueError(
            f"Unknown RAG_QUERY_PLANNER {settings.rag_query_planner!r}; "
            "use 'hybrid', 'llm', 'semantic' or 'rules'"
        )
    return LLMQueryPlanner(
        llm,
        num_queries=settings.rag_multi_query_count,
        max_new_tokens=settings.rag_planner_max_new_tokens,
    )


def get_rag_chat_service(
    planner: QueryPlanner = Depends(get_query_planner),
    search_service: SearchService = Depends(get_search_service),
    knowledge_service: KnowledgeSearchService = Depends(get_knowledge_service),
    llm: LLMService = Depends(get_llm_service),
) -> RAGChatService:
    return RAGChatService(planner, search_service, knowledge_service, llm, memory=get_conversation_memory())


@lru_cache
def get_conversation_memory() -> ConversationMemory | None:
    """One bounded session store per API process; disabled explicitly by configuration."""
    settings = get_settings()
    if not settings.conversation_memory_enabled:
        return None
    if settings.conversation_memory_backend == "redis":
        store = RedisSessionStore(
            get_redis_client(settings.redis_url),
            ttl_seconds=settings.conversation_memory_ttl_seconds,
            key_prefix=settings.redis_key_prefix,
        )
    elif settings.conversation_memory_backend == "memory":
        store = SessionStore(
            ttl_seconds=settings.conversation_memory_ttl_seconds,
            max_sessions=settings.conversation_memory_max_sessions,
        )
    else:
        raise ValueError("CONVERSATION_MEMORY_BACKEND must be 'memory' or 'redis'")
    return ConversationMemory(
        store,
        history_turns=settings.conversation_memory_history_turns,
        max_context_chars=settings.conversation_memory_max_context_chars,
    )
