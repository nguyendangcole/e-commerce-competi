"""Knowledge retrieval service (AI-20).

Flow (hybrid, the default):

    question -> e5 query embedding -> dense search  (Qdrant `text` vector) --+
             -> BM25 query terms   -> sparse search (Qdrant `bm25` vector) --+-> RRF -> Top-K

`mode="dense"` / `mode="sparse"` run a single branch. Both branches apply the same payload
filters inside Qdrant. A collection indexed before hybrid search has no sparse vector; the
service then answers in dense mode instead of failing (the response says `mode="dense"`).

Like `embedding_service.py` on the product side, the encoder is loaded lazily from a
dotted path so the API starts (and answers a clear 503) even when the model weights are
not on the machine.
"""
from __future__ import annotations

import importlib
import logging
from collections.abc import Sequence

from ai.rag.context.context_builder import ContextBuilder, ContextBuilderConfig
from ai.rag.retrieval.hybrid_retriever import SEARCH_MODES, dense_weight_for, fuse_dense_sparse
from ai.rag.retrieval.reranker import Reranker
from ai.rag.retrieval.sparse_retriever import BM25Encoder
from database.vector.knowledge_repository import (
    KnowledgeFilter,
    KnowledgeHit,
    KnowledgeVectorRepository,
)

from ..core.config import Settings, get_settings
from ..core.exceptions import CollectionNotReadyError, ServiceUnavailableError
from ..schemas.knowledge import (
    KnowledgeCitation,
    KnowledgeChunkResult,
    KnowledgeIngestResponse,
    KnowledgeSearchResponse,
    KnowledgeStatsResponse,
)

logger = logging.getLogger(__name__)


class UnavailableTextEmbedder:
    """Fallback that turns a missing text encoder into a clean 503."""

    def __init__(self, reason: str) -> None:
        self.reason = reason

    @property
    def dimension(self) -> int:
        return get_settings().knowledge_embedding_dimension

    def _fail(self) -> None:
        raise ServiceUnavailableError(
            "Knowledge embedding model is not available",
            details={"reason": self.reason, "setting": "KNOWLEDGE_EMBEDDING_IMPL"},
        )

    def encode_query(self, text: str) -> list[float]:  # noqa: ARG002
        self._fail()
        return []

    def encode_passages(self, texts: Sequence[str]) -> list[list[float]]:  # noqa: ARG002
        self._fail()
        return []


def build_knowledge_embedder(settings: Settings | None = None):
    """Instantiate the configured knowledge text embedder, or the unavailable fallback."""
    settings = settings or get_settings()

    if settings.knowledge_embedding_mock_mode:
        from ai.rag.embeddings.text_embedder import HashingTextEmbedder

        logger.warning("KNOWLEDGE_EMBEDDING_MOCK_MODE=true - retrieval quality is lexical only.")
        return HashingTextEmbedder(settings=settings)

    dotted = settings.knowledge_embedding_impl
    if not dotted:
        return UnavailableTextEmbedder("KNOWLEDGE_EMBEDDING_IMPL is empty")

    module_path, _, class_name = dotted.partition(":")
    if not module_path or not class_name:
        return UnavailableTextEmbedder(f"Expected 'module.path:ClassName', got {dotted!r}")

    try:
        module = importlib.import_module(module_path)
        cls = getattr(module, class_name)
        embedder = cls(settings=settings)
    except Exception as exc:  # ImportError, missing weights, no network...
        logger.warning("Knowledge embedder %s not loaded: %s", dotted, exc)
        return UnavailableTextEmbedder(f"{dotted}: {exc}")

    logger.info("Knowledge embedder loaded: %s", dotted)
    return embedder


def hit_to_result(
    hit: KnowledgeHit,
    *,
    score: float | None = None,
    dense_rank: int | None = None,
    dense_score: float | None = None,
    sparse_rank: int | None = None,
    sparse_score: float | None = None,
    retrieval_score: float | None = None,
    rerank_score: float | None = None,
) -> KnowledgeChunkResult:
    payload = hit.payload
    heading_path = payload.get("heading_path") or []
    if isinstance(heading_path, str):
        heading_path = [heading_path]
    return KnowledgeChunkResult(
        chunk_id=str(payload.get("chunk_id", hit.point_id)),
        doc_id=str(payload.get("doc_id", "")),
        doc_title=str(payload.get("doc_title", "")),
        source=str(payload.get("source", "")),
        section_id=str(payload.get("section_id", "")),
        section_title=str(payload.get("section_title", "")),
        breadcrumb=" > ".join(str(part) for part in heading_path if part),
        content_type=str(payload.get("content_type", "text")),
        content=str(payload.get("content", "")),
        score=round(hit.score if score is None else score, 4),
        char_count=int(payload.get("char_count", 0) or 0),
        chunk_index=int(payload.get("chunk_index", 0) or 0),
        prev_chunk_id=payload.get("prev_chunk_id"),
        next_chunk_id=payload.get("next_chunk_id"),
        dense_rank=dense_rank,
        dense_score=None if dense_score is None else round(dense_score, 4),
        sparse_rank=sparse_rank,
        sparse_score=None if sparse_score is None else round(sparse_score, 4),
        retrieval_score=None if retrieval_score is None else round(retrieval_score, 4),
        rerank_score=None if rerank_score is None else round(rerank_score, 4),
    )


class KnowledgeSearchService:
    """Returns the Top-K knowledge chunks for a question (dense, BM25 or both fused)."""

    def __init__(
        self,
        repository: KnowledgeVectorRepository,
        embedder,
        settings: Settings | None = None,
        context_builder: ContextBuilder | None = None,
        reranker: Reranker | None = None,
    ) -> None:
        self._repo = repository
        self._embedder = embedder
        self._settings = settings or get_settings()
        self._bm25 = BM25Encoder.from_settings(self._settings)
        self._reranker = reranker
        self._context_builder = context_builder or ContextBuilder(
            ContextBuilderConfig(
                max_tokens=1500,
                max_chars=4500,
                expand_neighbors=True,
            )
        )

    def search(
        self,
        query: str,
        *,
        top_k: int | None = None,
        doc_id: str | None = None,
        doc_type: str | None = None,
        section_id: str | None = None,
        content_types: Sequence[str] = (),
        score_threshold: float | None = None,
        mode: str | None = None,
        rerank: bool = True,
        include_context: bool = True,
        max_context_tokens: int = 1500,
        expand_neighbors: bool = True,
    ) -> KnowledgeSearchResponse:
        settings = self._settings
        top_k = top_k or settings.knowledge_search_default_top_k
        top_k = min(top_k, settings.knowledge_search_max_top_k)
        mode = mode or settings.knowledge_search_mode
        if mode not in SEARCH_MODES:
            raise ValueError(f"Unknown knowledge search mode {mode!r}; use one of {SEARCH_MODES}")

        knowledge_filter = KnowledgeFilter(
            doc_id=doc_id,
            doc_type=doc_type,
            section_id=section_id,
            content_types=tuple(content_types or ()),
        )
        qdrant_filter = None if knowledge_filter.is_empty() else knowledge_filter
        threshold = score_threshold
        if threshold is None and settings.knowledge_score_threshold > 0:
            threshold = settings.knowledge_score_threshold

        mode = self._resolve_mode(mode)
        # Encode first: a missing model is a 503 of its own, not a collection problem.
        vector = self._embedder.encode_query(query) if mode != "sparse" else None
        sparse = self._bm25.encode_query(query) if mode != "dense" else None
        # Hybrid takes a wider candidate pool from each branch so fusion has room to work.
        branch_k = max(top_k, settings.knowledge_hybrid_prefetch) if mode == "hybrid" else top_k

        try:
            dense_hits = (
                self._repo.search(
                    vector,
                    top_k=branch_k,
                    knowledge_filter=qdrant_filter,
                    score_threshold=threshold,
                )
                if vector is not None
                else []
            )
            sparse_hits = (
                self._repo.search_sparse(
                    sparse.indices,
                    sparse.values,
                    top_k=branch_k,
                    knowledge_filter=qdrant_filter,
                )
                if sparse is not None
                else []
            )
        except ValueError:
            raise
        except Exception as exc:  # collection missing, Qdrant down...
            logger.warning("Knowledge search failed: %s", exc)
            raise CollectionNotReadyError(
                "Knowledge collection is not searchable",
                details={
                    "collection": settings.knowledge_collection_name,
                    "reason": str(exc),
                    "hint": "Run: python scripts/index_knowledge.py",
                },
            ) from exc

        if mode == "dense":
            results = [
                hit_to_result(hit, dense_rank=rank, dense_score=hit.score)
                for rank, hit in enumerate(dense_hits, start=1)
            ]
        elif mode == "sparse":
            results = [
                hit_to_result(hit, sparse_rank=rank, sparse_score=hit.score)
                for rank, hit in enumerate(sparse_hits, start=1)
            ]
        else:
            rerank_enabled = rerank and self.reranking_enabled
            candidate_limit = (
                max(top_k, settings.knowledge_reranker_prefetch) if rerank_enabled else top_k
            )
            fused = fuse_dense_sparse(
                dense_hits,
                sparse_hits,
                key=lambda hit: hit.chunk_id,
                score=lambda hit: hit.score,
                k=settings.knowledge_rrf_k,
                dense_weight=dense_weight_for(query, settings),
                sparse_weight=settings.knowledge_sparse_weight,
                limit=candidate_limit,
            )
            rerank_scores = self._rerank(query, fused) if rerank_enabled else None
            if rerank_scores is not None:
                ranked = sorted(
                    zip(fused, rerank_scores, strict=True),
                    key=lambda pair: pair[1],
                    reverse=True,
                )[:top_k]
            else:
                ranked = [(entry, None) for entry in fused]
            results = [
                hit_to_result(
                    entry.item,
                    # Cross-encoder scores determine the final order when reranking
                    # is active.  Preserve the original RRF score separately so API
                    # clients can still inspect how a candidate was retrieved.
                    score=rerank_score if rerank_score is not None else entry.score,
                    dense_rank=entry.dense_rank,
                    dense_score=entry.dense_score,
                    sparse_rank=entry.sparse_rank,
                    sparse_score=entry.sparse_score,
                    retrieval_score=entry.score if rerank_score is not None else None,
                    rerank_score=rerank_score,
                )
                for entry, rerank_score in ranked
            ]

        # Context Builder: build deduplicated, merged, citation-tagged context
        context_text: str | None = None
        citations: list[KnowledgeCitation] = []
        if include_context and results:
            cfg = ContextBuilderConfig(
                max_tokens=max_context_tokens or 1500,
                max_chars=max_context_tokens * 3 if max_context_tokens else 4500,
                expand_neighbors=expand_neighbors,
            )
            built = self._context_builder.build(
                results, repository=self._repo if expand_neighbors else None, config=cfg
            )
            context_text = built.context_text
            citations = [
                KnowledgeCitation(
                    citation_id=c.citation_id,
                    doc_id=c.doc_id,
                    doc_title=c.doc_title,
                    section_id=c.section_id,
                    section_title=c.section_title,
                    breadcrumb=c.breadcrumb,
                    source=c.source,
                    chunk_ids=c.chunk_ids,
                    merged_content=c.content,
                    score=c.score,
                )
                for c in built.citations
            ]

        return KnowledgeSearchResponse(
            query=query,
            results=results,
            total=len(results),
            collection=settings.knowledge_collection_name,
            mode=mode,
            context=context_text,
            citations=citations,
        )

    def _rerank(self, query: str, candidates) -> list[float]:
        """Score fused candidates as query/chunk pairs and validate the plugin contract."""
        if self._reranker is None:
            return []
        documents = [self._document_for_reranking(entry.item) for entry in candidates]
        scores = self._reranker.rerank(query, documents)
        if len(scores) != len(candidates):
            raise ValueError(
                "Knowledge reranker returned a score count different from the candidate count"
            )
        return scores

    @property
    def reranking_enabled(self) -> bool:
        """Whether this service has a cross-encoder ready for a final ranking pass."""
        return self._reranker is not None

    def rerank_results(
        self,
        query: str,
        candidates: Sequence[KnowledgeChunkResult],
        *,
        top_k: int | None = None,
    ) -> list[KnowledgeChunkResult]:
        """Rerank already-fused API results against the customer's original question.

        ``/chat`` uses this after RAG-Fusion.  It deliberately runs once on the fused
        pool rather than once for every query rewrite, avoiding repeated cross-encoder
        work and making the final order reflect the customer's actual wording.
        """
        limit = top_k or len(candidates)
        if not self.reranking_enabled or not candidates:
            return list(candidates)[:limit]

        documents = [self._result_document_for_reranking(candidate) for candidate in candidates]
        scores = self._reranker.rerank(query, documents)
        if len(scores) != len(candidates):
            raise ValueError(
                "Knowledge reranker returned a score count different from the candidate count"
            )
        ranked = sorted(zip(candidates, scores, strict=True), key=lambda pair: pair[1], reverse=True)
        return [
            candidate.model_copy(
                update={
                    "score": round(score, 4),
                    "rerank_score": round(score, 4),
                    "retrieval_score": candidate.score,
                }
            )
            for candidate, score in ranked[:limit]
        ]

    @staticmethod
    def _document_for_reranking(hit: KnowledgeHit) -> str:
        """Keep useful section context with the chunk text in the cross-encoder input."""
        payload = hit.payload
        heading_path = payload.get("heading_path") or []
        if isinstance(heading_path, str):
            heading_path = [heading_path]
        parts = [
            str(payload.get("doc_title", "")),
            " > ".join(str(part) for part in heading_path if part),
            str(payload.get("content", "")),
        ]
        return "\n".join(part for part in parts if part)

    @staticmethod
    def _result_document_for_reranking(result: KnowledgeChunkResult) -> str:
        """Turn a public knowledge result back into a readable reranker passage."""
        return "\n".join(
            part for part in (result.doc_title, result.breadcrumb, result.content) if part
        )

    def _resolve_mode(self, mode: str) -> str:
        """Downgrade to dense when the collection has no BM25 vector (legacy index)."""
        if mode == "dense" or self._repo.has_sparse_vector():
            return mode
        if mode == "sparse":
            raise CollectionNotReadyError(
                "Knowledge collection has no BM25 sparse vector",
                details={
                    "collection": self._settings.knowledge_collection_name,
                    "hint": "Run: python scripts/index_knowledge.py --recreate",
                },
            )
        logger.warning(
            "Collection %s has no '%s' sparse vector - hybrid search degraded to dense. "
            "Re-index with: python scripts/index_knowledge.py --recreate",
            self._settings.knowledge_collection_name,
            self._settings.knowledge_sparse_vector_name,
        )
        return "dense"

    def build_context(
        self,
        hits: Sequence[KnowledgeChunkResult],
        *,
        max_chars: int = 3000,
        max_tokens: int = 1500,
        expand_neighbors: bool = False,
    ) -> str:
        """Concatenate retrieved chunks into a clean, deduplicated, grounded context block for the LLM.

        Each citation block keeps its breadcrumb and [1], [2] index so the LLM can cite the section it used.
        """
        cfg = ContextBuilderConfig(
            max_tokens=max_tokens,
            max_chars=max_chars,
            expand_neighbors=expand_neighbors,
        )
        repo = self._repo if expand_neighbors else None
        built = self._context_builder.build(hits, repository=repo, config=cfg)
        return built.context_text

    def ingest_raw_text(
        self,
        *,
        text: str,
        doc_id: str,
        title: str,
        doc_type: str = "policy",
        source: str = "direct_input",
        replace: bool = True,
    ) -> KnowledgeIngestResponse:
        """Chunk, embed and index raw text/markdown into Qdrant."""
        import time
        from ingestion.documents.chunk_documents import chunk_document
        from ingestion.documents.embed_documents import embed_chunks
        from ingestion.documents.load_documents import RawDocument, clean_text
        from ingestion.pipelines.rag_pipeline import chunking_config_from_settings

        started = time.perf_counter()
        cleaned_text = clean_text(text)
        document = RawDocument(
            doc_id=doc_id,
            title=title,
            text=cleaned_text,
            doc_type=doc_type,
            source=source,
        )

        config = chunking_config_from_settings(self._settings)
        chunks = chunk_document(document, config)
        if not chunks:
            raise ValueError("Document produced 0 chunks after text cleaning.")

        self._repo.create_collection(recreate=False)

        sparse_enc = (
            BM25Encoder.from_settings(self._settings)
            if self._repo.has_sparse_vector()
            else None
        )

        points = embed_chunks(
            chunks,
            self._embedder,
            batch_size=self._settings.knowledge_embedding_batch_size,
            expected_dimension=self._settings.knowledge_embedding_dimension,
            sparse_encoder=sparse_enc,
            progress=False,
        )

        if replace:
            self._repo.delete_document(doc_id)

        written = self._repo.upsert_chunks(points)
        duration = time.perf_counter() - started

        preview = [
            KnowledgeChunkResult(
                chunk_id=c.chunk_id,
                doc_id=c.doc_id,
                doc_title=c.doc_title,
                source=c.source,
                section_id=c.section_id,
                section_title=c.section_title,
                breadcrumb=c.breadcrumb,
                content_type=c.content_type,
                content=c.content,
                score=1.0,
                char_count=c.char_count,
            )
            for c in chunks[:5]
        ]

        return KnowledgeIngestResponse(
            message=f"Successfully indexed document '{doc_id}' into Knowledge Base.",
            doc_id=doc_id,
            doc_title=title,
            doc_type=doc_type,
            chunks_created=len(chunks),
            points_written=written,
            duration_seconds=round(duration, 2),
            preview_chunks=preview,
        )

    def ingest_file(
        self,
        data: bytes,
        filename: str,
        *,
        doc_id: str | None = None,
        title: str | None = None,
        doc_type: str = "policy",
        replace: bool = True,
    ) -> KnowledgeIngestResponse:
        """Load an uploaded file (.txt/.md/.pdf), clean, chunk, embed and index into Qdrant."""
        import os
        import tempfile
        from pathlib import Path
        from ingestion.documents.load_documents import load_documents

        if not data:
            raise ValueError("Uploaded file is empty.")

        ext = Path(filename).suffix.lower()
        if ext not in (".txt", ".md", ".markdown", ".pdf"):
            raise ValueError(
                f"Unsupported file format '{ext}'. Supported formats: .txt, .md, .pdf"
            )

        # Write to temporary file to use robust file loaders
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp_path = Path(tmp.name)
            tmp.write(data)

        try:
            documents = load_documents(tmp_path)
            if not documents:
                raise ValueError("Could not extract text from the uploaded file.")

            doc = documents[0]
            final_doc_id = doc_id or Path(filename).stem.replace(" ", "-").lower()
            final_title = title or doc.title or Path(filename).stem

            return self.ingest_raw_text(
                text=doc.text,
                doc_id=final_doc_id,
                title=final_title,
                doc_type=doc_type,
                source=filename,
                replace=replace,
            )
        finally:
            if tmp_path.exists():
                os.unlink(tmp_path)

    def get_stats(self) -> KnowledgeStatsResponse:
        """Return current status and metrics of the knowledge collection in Qdrant."""
        from ..schemas.knowledge import KnowledgeStatsResponse

        try:
            total_chunks = self._repo.count() if self._repo.collection_exists() else 0
        except Exception:
            total_chunks = 0

        return KnowledgeStatsResponse(
            collection_name=self._settings.knowledge_collection_name,
            total_chunks=total_chunks,
            embedding_model=self._settings.knowledge_embedding_model,
            embedding_dimension=self._settings.knowledge_embedding_dimension,
            status="ready" if total_chunks > 0 else "empty",
        )

