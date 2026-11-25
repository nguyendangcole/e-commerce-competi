"""Chat and LLM Answer Generation routes (AI Assistant).

Provides:
- POST /api/v1/chat: Routing + Multi-Query / RAG-Fusion retrieval + Qwen answer generation.
- POST /api/v1/chat/knowledge: End-to-End Knowledge & Store Policy RAG QA (Context Builder + Multi-language Grounded Prompt).
- POST /api/v1/chat/generate: Standalone LLM generation block for independent testing/custom contexts.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Response, status

from ...schemas.chat import (
    ChatRequest,
    ChatResponse,
    KnowledgeChatRequest,
    KnowledgeChatResponse,
    LLMGenerateRequest,
    LLMGenerateResponse,
)
from ...schemas.search import ErrorResponse
from ...services.knowledge_service import KnowledgeSearchService
from ...services.llm_service import LLMService
from ...services.rag_service import RAGChatService
from ..dependencies import (
    get_knowledge_service,
    get_llm_service,
    get_rag_chat_service,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/chat",
    tags=["AI Assistant & Chat"],
    responses={
        status.HTTP_422_UNPROCESSABLE_ENTITY: {"model": ErrorResponse, "description": "Validation error."},
        status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ErrorResponse, "description": "AI Service unavailable."},
    },
)


@router.post(
    "",
    response_model=ChatResponse,
    summary="End-to-End Chat & Shopping Assistant (Routing + RAG-Fusion + Qwen)",
    description=(
        "Full retail assistant pipeline:\n"
        "1. **Routing + Multi-Query**: one Qwen call classifies the message "
        "(product | policy | mixed | chitchat) and rewrites it into several search queries "
        "(English for the catalog, Vietnamese for the handbook). Keyword rules take over "
        "when the LLM output is not valid JSON.\n"
        "2. **RAG-Fusion**: every query variant is searched - products via FashionSigLIP, "
        "policies via the knowledge base - and the ranked lists are fused with RRF.\n"
        "3. Qwen writes an answer grounded only on the retrieved products and policy "
        "excerpts, citing excerpts as [n] (`sources[n-1]`).\n"
        "4. Returns the answer, the plan (`plan`), product cards and policy sources."
    ),
)
def chat_with_assistant(
    request: ChatRequest,
    chat_service: RAGChatService = Depends(get_rag_chat_service),
) -> ChatResponse:
    return chat_service.chat(
        request.query,
        top_k=request.top_k,
        session_id=request.session_id,
    )


@router.delete(
    "/sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Forget a conversation's short-term memory",
)
def clear_chat_session(
    session_id: str,
    chat_service: RAGChatService = Depends(get_rag_chat_service),
) -> Response:
    chat_service.clear_session(session_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/knowledge",
    response_model=KnowledgeChatResponse,
    summary="End-to-End Knowledge & Policy RAG QA (Task 2 + Task 3)",
    description=(
        "Ask questions about store policies, guidelines, warranty, FAQs in Vietnamese or English.\n\n"
        "Pipeline:\n"
        "1. **Knowledge Retrieval**: Hybrid (Dense E5 + BM25) search on store policy handbook.\n"
        "2. **Context Builder**: Neighbor expansion (±1 chunks), exact deduplication, adjacent chunk merging, token budgeting, citation tagging [1], [2]...\n"
        "3. **Prompt Builder**: Dynamically formats multi-language system prompt enforcing strict grounding and mandatory [n] citation tags.\n"
        "4. **LLM Generation**: Qwen generates an answer citing [n] tags; Web UI can convert citations into clickable links."
    ),
)
def chat_with_knowledge(
    request: KnowledgeChatRequest,
    knowledge_service: KnowledgeSearchService = Depends(get_knowledge_service),
    llm_service: LLMService = Depends(get_llm_service),
) -> KnowledgeChatResponse:
    search_output = knowledge_service.search(
        request.query,
        top_k=request.top_k,
        doc_id=request.doc_id,
        doc_type=request.doc_type,
        section_id=request.section_id,
        score_threshold=request.score_threshold,
        mode=request.mode,
        include_context=True,
        max_context_tokens=request.max_context_tokens,
        expand_neighbors=request.expand_neighbors,
    )

    context_str = search_output.context or ""
    answer = llm_service.generate_knowledge_answer(
        request.query,
        context_str,
        citations=search_output.citations,
    )

    return KnowledgeChatResponse(
        query=request.query,
        answer=answer,
        citations=search_output.citations,
        context_used=search_output.context,
        chunks=search_output.results,
        total_chunks=len(search_output.results),
    )


@router.post(
    "/generate",
    response_model=LLMGenerateResponse,
    summary="Standalone LLM Response Generation (Prompt / LLM Testing)",
    description=(
        "Dedicated standalone endpoint for Qwen LLM generation.\n"
        "Pass any arbitrary query and product list directly to test the LLM reasoning & response "
        "independently of the vector database."
    ),
)
def generate_llm_response(
    request: LLMGenerateRequest,
    llm_service: LLMService = Depends(get_llm_service),
) -> LLMGenerateResponse:
    answer = llm_service.generate_answer(request.query, request.products)
    return LLMGenerateResponse(
        query=request.query,
        answer=answer,
    )
