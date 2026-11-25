"""Knowledge retrieval endpoint (AI-20).

`POST /api/v1/search/knowledge` - semantic search over the store's policy / FAQ documents.
`POST /api/v1/search_knowledge` is kept as an alias for the ticket's original path.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from ...schemas.knowledge import (
    KnowledgeIngestResponse,
    KnowledgeIngestTextRequest,
    KnowledgeSearchRequest,
    KnowledgeSearchResponse,
    KnowledgeStatsResponse,
)
from ...schemas.search import ErrorResponse
from ...services.knowledge_service import KnowledgeSearchService
from ..dependencies import get_knowledge_service

router = APIRouter(tags=["Knowledge Base (RAG)"])

_ERROR_RESPONSES = {
    422: {"model": ErrorResponse, "description": "Validation error"},
    503: {
        "model": ErrorResponse,
        "description": "Text embedding model or knowledge_chunks collection unavailable",
    },
}

_DESCRIPTION = (
    "Retrieve the most relevant passages from the store policy/handbook that answer a customer question.\n\n"
    "Pipeline: **Customer question** → **e5 query embedding** (`intfloat/multilingual-e5-base`, 768-d) "
    "→ **Qdrant Cosine Similarity Search** over `knowledge_chunks` → **Top-K Chunks**.\n\n"
    "Each returned chunk includes its heading breadcrumb (`section_id`, `breadcrumb`), content, and "
    "cosine similarity score, allowing the answer generator (Qwen LLM) to ground and cite the exact policy section."
)


@router.post(
    "/search/knowledge",
    response_model=KnowledgeSearchResponse,
    summary="Semantic search over store policy & FAQ documents",
    description=_DESCRIPTION,
    responses=_ERROR_RESPONSES,
)
def search_knowledge(
    body: KnowledgeSearchRequest,
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeSearchResponse:
    return service.search(
        body.query,
        top_k=body.top_k,
        doc_id=body.doc_id,
        doc_type=body.doc_type,
        section_id=body.section_id,
        content_types=body.content_types,
        score_threshold=body.score_threshold,
        mode=body.mode,
        include_context=body.include_context,
        max_context_tokens=body.max_context_tokens,
        expand_neighbors=body.expand_neighbors,
    )


@router.post(
    "/search_knowledge",
    response_model=KnowledgeSearchResponse,
    summary="Alias of /search/knowledge (AI-20 ticket path)",
    include_in_schema=False,
    responses=_ERROR_RESPONSES,
)
def search_knowledge_alias(
    body: KnowledgeSearchRequest,
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeSearchResponse:
    return search_knowledge(body, service)


@router.post(
    "/knowledge/upload",
    response_model=KnowledgeIngestResponse,
    summary="Upload & ingest document (.md, .txt, .pdf) into Knowledge Base",
    description=(
        "Upload a policy or FAQ document file. The document is automatically cleaned, "
        "chunked using structure-aware rules, embedded via `intfloat/multilingual-e5-base`, "
        "and indexed into Qdrant."
    ),
    responses={
        **_ERROR_RESPONSES,
        400: {"model": ErrorResponse, "description": "Invalid file format or empty file"},
    },
)
async def upload_knowledge_document(
    file: UploadFile = File(description="Document file (.md, .txt, or .pdf)"),
    doc_id: str | None = Form(default=None, description="Optional custom document ID"),
    title: str | None = Form(default=None, description="Optional custom title"),
    doc_type: str = Form(default="policy", description="Document type: policy | faq | guide ..."),
    replace: bool = Form(default=True, description="Replace existing chunks with same doc_id"),
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeIngestResponse:
    try:
        content_bytes = await file.read()
        return service.ingest_file(
            content_bytes,
            filename=file.filename or "uploaded_document.md",
            doc_id=doc_id,
            title=title,
            doc_type=doc_type,
            replace=replace,
        )
    except ValueError as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post(
    "/knowledge/ingest-text",
    response_model=KnowledgeIngestResponse,
    summary="Ingest raw text/markdown directly into Knowledge Base",
    description="Chunk, embed and index raw text/markdown content directly without uploading a file.",
    responses={
        **_ERROR_RESPONSES,
        400: {"model": ErrorResponse, "description": "Invalid or empty text content"},
    },
)
def ingest_knowledge_text(
    body: KnowledgeIngestTextRequest,
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeIngestResponse:
    try:
        return service.ingest_raw_text(
            text=body.content,
            doc_id=body.doc_id,
            title=body.title,
            doc_type=body.doc_type,
            source=body.source,
            replace=body.replace,
        )
    except ValueError as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.get(
    "/knowledge/stats",
    response_model=KnowledgeStatsResponse,
    summary="Get Knowledge Base collection status and total chunk count",
    description="Returns current status, vector dimension and total number of indexed chunks.",
)
def get_knowledge_stats(
    service: KnowledgeSearchService = Depends(get_knowledge_service),
) -> KnowledgeStatsResponse:
    return service.get_stats()

