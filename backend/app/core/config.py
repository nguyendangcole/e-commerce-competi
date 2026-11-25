"""Application configuration loaded from environment variables."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[3]
ENV_FILE = PROJECT_ROOT / ".env"


class Settings(BaseSettings):
    """Central configuration for the FastAPI backend and infrastructure."""

    # Application
    app_name: str = "Fashion Retail AI API"
    app_version: str = "0.1.0"
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    api_v1_prefix: str = "/api/v1"

    # Embedding model (AI-01 / AI-05)
    embedding_model_name: str = "Marqo/marqo-fashionSigLIP"
    embedding_device: str = "auto"
    embedding_dimension: int = 768
    hf_home: str | None = None

    # Refuse to serve a randomly-initialised encoder (see MultimodalEmbeddingService).
    embedding_require_pretrained: bool = True

    # Pluggable AI implementations (Person 1 -> Person 2 contract)
    embedding_service_impl: str = "ai.multimodal.encoders.multimodal_encoder:MultimodalEncoder"
    llm_service_impl: str = "ai.rag.generation.ollama_generator:OllamaResponseGenerator"

    # LLM Answer Generation (Qwen)
    llm_model_name: str = "qwen3:1.7b"
    ollama_base_url: str = "http://host.docker.internal:11434"
    llm_device: str = "auto"
    # "auto": bfloat16 on CUDA or a CPU with native bf16 (~3.4 GB); float32 on AVX2-only CPUs
    # (~7 GB), where bfloat16 matmuls are ~500x slower. See resolve_dtype().
    llm_dtype: str = "auto"
    llm_max_new_tokens: int = 384
    llm_temperature: float = 0.2
    llm_mock_mode: bool = False

    # /chat query planning: Routing + Multi-Query / RAG-Fusion (ai/rag/core/query_router.py)
    # "hybrid": semantic routing + Qwen writes the query variants of the routed branches
    # only (no LLM call for chitchat); "llm": one Qwen call returns the route and the query
    # variants (falls back to rules when the output is not valid JSON); "semantic": e5
    # similarity to example messages, no query variants; "rules": keywords, no variants.
    rag_query_planner: str = "hybrid"
    rag_route_exemplars_path: str = "data/routing/route_exemplars.json"
    rag_semantic_top_k: int = 3  # route score = mean of the top-k example similarities
    rag_semantic_margin: float = 0.02  # a clause votes only when this far ahead
    # Rewrites per branch. Products search the English rewrites only (FashionSigLIP reads
    # English); the handbook searches the customer's words plus the rewrites. 0 = routing
    # and translation only, no RAG-Fusion.
    rag_multi_query_count: int = 3
    rag_planner_max_new_tokens: int = 256
    # Week 9 Step-back: after initial Multi-Query retrieval, add one broader query
    # only if top results have insufficient evidence or do not agree across variants.
    rag_step_back_enabled: bool = True
    rag_step_back_top_n: int = 3
    rag_step_back_min_agreement: int = 3
    rag_step_back_min_results: int = 3
    rag_step_back_max_new_tokens: int = 96
    # Before product retrieval, use Qwen to extract shopping slots and ask a follow-up
    # only if the message is too open-ended for a grounded catalogue search.
    rag_clarification_enabled: bool = True
    rag_clarification_max_new_tokens: int = 192
    rag_fusion_rrf_k: int = 60
    rag_fusion_prefetch: int = 10  # candidates per query variant before fusion
    rag_knowledge_top_k: int = 4  # policy chunks passed to the LLM

    # Short-lived multi-turn chat memory. The default in-process store is bounded
    # and suitable for one API worker; use a shared SessionStore implementation
    # (for example Redis) when running multiple workers.
    conversation_memory_enabled: bool = True
    conversation_memory_backend: str = "memory"  # memory | redis
    redis_url: str = "redis://localhost:6379/0"
    redis_key_prefix: str = "retail:chat:"
    conversation_memory_ttl_seconds: int = 86_400
    conversation_memory_history_turns: int = 6
    conversation_memory_max_context_chars: int = 3_000
    conversation_memory_max_sessions: int = 1_000

    # Knowledge base / RAG over documents (AI-14 ... AI-21)
    knowledge_collection_name: str = "knowledge_chunks"
    knowledge_vector_name: str = "text"
    knowledge_embedding_model: str = "intfloat/multilingual-e5-base"
    knowledge_embedding_device: str = "auto"
    knowledge_embedding_dimension: int = 768
    knowledge_embedding_batch_size: int = 16
    knowledge_embedding_impl: str = "ai.rag.embeddings.text_embedder:KnowledgeTextEmbedder"
    # Deterministic offline embedder: no model download, for CI / demos without weights.
    knowledge_embedding_mock_mode: bool = False
    knowledge_docs_dir: str = "data/knowledge"
    knowledge_search_default_top_k: int = 5
    knowledge_search_max_top_k: int = 20
    knowledge_score_threshold: float = 0.0

    # Default retrieval mode: "dense" (pure semantic cosine similarity with multilingual-e5)
    knowledge_search_mode: str = "dense"
    knowledge_sparse_vector_name: str = "bm25"
    knowledge_bm25_k1: float = 1.2
    knowledge_bm25_b: float = 0.75
    # Fixed so a chunk's vector does not depend on what else is indexed (idempotent).
    knowledge_bm25_avg_doc_len: float = 103.0
    knowledge_hybrid_prefetch: int = 20  # candidates taken from each branch before fusion
    # Smaller than the usual 60: with ~50 chunks a flat k=60 lets two weak ranks beat a
    # clear BM25 #1. k=10 won on the handbook eval (unaccented MRR@5 0.77 -> 0.82).
    knowledge_rrf_k: int = 10
    knowledge_dense_weight: float = 1.0
    knowledge_sparse_weight: float = 1.0
    # e5 reads Vietnamese typed without diacritics poorly; BM25 folds accents and does not.
    knowledge_unaccented_dense_weight: float = 0.3
    # Optional second-stage ranking after dense + BM25 RRF.  It is opt-in because the
    # cross-encoder is substantially slower than vector retrieval and downloads model
    # weights on its first use.
    knowledge_reranker_enabled: bool = False
    knowledge_reranker_model: str = "BAAI/bge-reranker-v2-m3"
    knowledge_reranker_device: str = "auto"
    knowledge_reranker_batch_size: int = 8
    knowledge_reranker_max_length: int = 512
    knowledge_reranker_prefetch: int = 20

    # Chunking strategy (AI-16) - see docs/architecture/rag_pipeline.md
    knowledge_chunk_max_chars: int = 900
    knowledge_chunk_min_chars: int = 200
    knowledge_chunk_overlap_chars: int = 120

    # Multimodal retrieval strategy (hybrid search)
    # How a TEXT query is matched against the product collection:
    #   "image"  -> query text vs product IMAGE vector  (what SigLIP is trained for)
    #   "text"   -> query text vs product DESCRIPTION vector (text-to-text; legacy)
    #   "rrf"    -> both branches, fused by Reciprocal Rank Fusion
    search_text_strategy: str = "image"
    search_prefetch_limit: int = 50
    search_rrf_k: int = 60
    search_image_branch_weight: float = 1.0
    search_text_branch_weight: float = 1.0
    search_blend_alpha: float = 0.6  # image weight in query-side vector blending
    # When auto mode recognizes an image-edit query, Qwen can choose the image weight
    # for the blend. It sees the text instruction only; the returned value is bounded
    # and invalid/unavailable LLM responses fall back to search_blend_alpha.
    multimodal_llm_alpha_enabled: bool = True
    multimodal_llm_alpha_max_new_tokens: int = 32
    multimodal_llm_alpha_min: float = 0.25
    multimodal_llm_alpha_max: float = 0.85
    search_relax_filter_if_empty: bool = True
    # Optional second-stage ranking. The cross-encoder reads the customer's text
    # alongside each product's catalog metadata after vector candidate retrieval.
    product_reranker_enabled: bool = False
    product_reranker_model: str = "BAAI/bge-reranker-v2-m3"
    product_reranker_device: str = "auto"
    product_reranker_batch_size: int = 8
    product_reranker_max_length: int = 256
    product_reranker_prefetch: int = 50
    product_reranker_weight: float = 0.35

    # Search / upload limits (AI-19)
    search_default_top_k: int = 10
    search_max_top_k: int = 50
    upload_max_image_bytes: int = 5 * 1024 * 1024
    upload_allowed_image_types: tuple[str, ...] = ("image/jpeg", "image/png", "image/webp")

    # Grounding DINO detection (E1b Category-Guided Crop)
    grounding_dino_model_id: str = "IDEA-Research/grounding-dino-tiny"
    enable_image_detection: bool = True
    default_detection_mode: str = "guided"
    detection_box_padding: float = 0.10
    detection_device: str = "auto"

    # Qdrant
    qdrant_host: str = "localhost"
    qdrant_port: int = 6333
    qdrant_grpc_port: int = 6334
    qdrant_collection_name: str = "product_embeddings"
    qdrant_image_vector_name: str = "image"
    qdrant_text_vector_name: str = "fashion_text"

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def qdrant_url(self) -> str:
        return f"http://{self.qdrant_host}:{self.qdrant_port}"


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
