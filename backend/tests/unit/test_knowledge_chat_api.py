"""Unit tests for Knowledge RAG QA endpoint (POST /api/v1/chat/knowledge) and Prompt Task 3."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ai.rag.generation.prompts import (
    build_knowledge_qa_messages,
    is_vietnamese,
    template_knowledge_answer,
)
from backend.app.api.dependencies import get_knowledge_service, get_llm_service
from backend.app.main import app
from backend.app.schemas.knowledge import (
    KnowledgeChunkResult,
    KnowledgeCitation,
    KnowledgeSearchResponse,
)
from backend.app.services.llm_service import _FallbackMockLLMService


class MockKnowledgeSearchService:
    def __init__(self, sample_results: list[KnowledgeChunkResult] | None = None, sample_context: str = "", citations: list[KnowledgeCitation] | None = None) -> None:
        self.sample_results = sample_results or []
        self.sample_context = sample_context
        self.citations = citations or []

    def search(
        self,
        query: str,
        *,
        top_k: int = 5,
        doc_id: str | None = None,
        doc_type: str | None = None,
        section_id: str | None = None,
        content_types: tuple = (),
        score_threshold: float | None = None,
        mode: str | None = None,
        include_context: bool = True,
        max_context_tokens: int = 1500,
        expand_neighbors: bool = True,
    ) -> KnowledgeSearchResponse:
        results = self.sample_results[:top_k]
        return KnowledgeSearchResponse(
            query=query,
            results=results,
            total=len(results),
            collection="knowledge_chunks",
            mode=mode or "hybrid",
            context=self.sample_context if results else None,
            citations=self.citations if results else [],
        )


@pytest.fixture
def mock_vietnamese_chunks() -> list[KnowledgeChunkResult]:
    return [
        KnowledgeChunkResult(
            chunk_id="so-tay-chinh-sach-moda::chinh-sach-doi-tra#0",
            doc_id="so-tay-chinh-sach-moda",
            doc_title="Sổ tay chính sách MODA Store",
            source="so_tay_chinh_sach_moda_store.md",
            section_id="chinh-sach-doi-tra",
            section_title="Chính sách đổi trả hàng",
            breadcrumb="Chính sách đổi trả > Thời hạn đổi trả",
            content_type="text",
            content="Khách hàng được đổi sản phẩm nguyên giá trong vòng 30 ngày kể từ ngày nhận hàng. Hàng giảm giá trên 30% không áp dụng đổi trả.",
            score=0.88,
            char_count=138,
            chunk_index=0,
        )
    ]


@pytest.fixture
def mock_english_chunks() -> list[KnowledgeChunkResult]:
    return [
        KnowledgeChunkResult(
            chunk_id="store-policy-en::returns-policy#0",
            doc_id="store-policy-en",
            doc_title="MODA Store Policy Handbook",
            source="store_policy_handbook_en (1).pdf",
            section_id="returns-policy",
            section_title="Return and Exchange Policy",
            breadcrumb="Returns > Standard Window",
            content_type="text",
            content="Full-price items can be exchanged within 30 days of purchase. Items discounted by 30% or more are final sale and non-returnable.",
            score=0.91,
            char_count=144,
            chunk_index=0,
        )
    ]


@pytest.fixture
def client_vietnamese(mock_vietnamese_chunks: list[KnowledgeChunkResult]) -> TestClient:
    context = (
        "[1] Chính sách đổi trả > Thời hạn đổi trả\n"
        "Khách hàng được đổi sản phẩm nguyên giá trong vòng 30 ngày kể từ ngày nhận hàng. Hàng giảm giá trên 30% không áp dụng đổi trả."
    )
    citations = [
        KnowledgeCitation(
            citation_id=1,
            doc_id="so-tay-chinh-sach-moda",
            doc_title="Sổ tay chính sách MODA Store",
            section_id="chinh-sach-doi-tra",
            section_title="Chính sách đổi trả hàng",
            breadcrumb="Chính sách đổi trả > Thời hạn đổi trả",
            source="so_tay_chinh_sach_moda_store.md",
            chunk_ids=["so-tay-chinh-sach-moda::chinh-sach-doi-tra#0"],
            merged_content="Khách hàng được đổi sản phẩm nguyên giá trong vòng 30 ngày kể từ ngày nhận hàng. Hàng giảm giá trên 30% không áp dụng đổi trả.",
            score=0.88,
        )
    ]

    mock_search = MockKnowledgeSearchService(
        sample_results=mock_vietnamese_chunks,
        sample_context=context,
        citations=citations,
    )

    app.dependency_overrides[get_knowledge_service] = lambda: mock_search
    app.dependency_overrides[get_llm_service] = lambda: _FallbackMockLLMService()

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest.fixture
def client_english(mock_english_chunks: list[KnowledgeChunkResult]) -> TestClient:
    context = (
        "[1] Returns > Standard Window\n"
        "Full-price items can be exchanged within 30 days of purchase. Items discounted by 30% or more are final sale and non-returnable."
    )
    citations = [
        KnowledgeCitation(
            citation_id=1,
            doc_id="store-policy-en",
            doc_title="MODA Store Policy Handbook",
            section_id="returns-policy",
            section_title="Return and Exchange Policy",
            breadcrumb="Returns > Standard Window",
            source="store_policy_handbook_en (1).pdf",
            chunk_ids=["store-policy-en::returns-policy#0"],
            merged_content="Full-price items can be exchanged within 30 days of purchase. Items discounted by 30% or more are final sale and non-returnable.",
            score=0.91,
        )
    ]

    mock_search = MockKnowledgeSearchService(
        sample_results=mock_english_chunks,
        sample_context=context,
        citations=citations,
    )

    app.dependency_overrides[get_knowledge_service] = lambda: mock_search
    app.dependency_overrides[get_llm_service] = lambda: _FallbackMockLLMService()

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest.fixture
def client_empty() -> TestClient:
    mock_search = MockKnowledgeSearchService(
        sample_results=[],
        sample_context="",
        citations=[],
    )

    app.dependency_overrides[get_knowledge_service] = lambda: mock_search
    app.dependency_overrides[get_llm_service] = lambda: _FallbackMockLLMService()

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


# ============================================================================
# Unit Tests for Prompt Builder and Language Detection (Task 3)
# ============================================================================


def test_is_vietnamese_detection():
    assert is_vietnamese("Hàng giảm giá có được đổi trả không?") is True
    assert is_vietnamese("hang giam gia co doi tra duoc khong") is True
    assert is_vietnamese("phi ship giao hang bao nhieu") is True
    assert is_vietnamese("What is the return window for discounted items?") is False
    assert is_vietnamese("How long does standard delivery take?") is False


def test_build_knowledge_qa_messages_vietnamese():
    query = "Hàng sale có được đổi không?"
    context = "[1] Chính sách > Đổi trả\nKhông hỗ trợ đổi trả hàng sale 30%."
    messages = build_knowledge_qa_messages(query, context)

    assert len(messages) == 2
    assert messages[0]["role"] == "system"
    assert "tiếng Việt" in messages[0]["content"]
    assert "Khách hàng hỏi: Hàng sale có được đổi không?" in messages[1]["content"]
    assert "Tài liệu chính sách:" in messages[1]["content"]


def test_build_knowledge_qa_messages_english():
    query = "Can I exchange items on sale?"
    context = "[1] Returns > Sale Items\nDiscounted items above 30% are final sale."
    messages = build_knowledge_qa_messages(query, context)

    assert len(messages) == 2
    assert "English" in messages[0]["content"]
    assert "Customer Question: Can I exchange items on sale?" in messages[1]["content"]
    assert "Store Policy Excerpts:" in messages[1]["content"]


# ============================================================================
# API Tests for POST /api/v1/chat/knowledge
# ============================================================================


def test_knowledge_chat_vietnamese_success(client_vietnamese: TestClient):
    response = client_vietnamese.post(
        "/api/v1/chat/knowledge",
        json={
            "query": "Hàng giảm giá có được đổi trả không?",
            "top_k": 3,
        },
    )
    assert response.status_code == 200
    data = response.json()

    assert data["query"] == "Hàng giảm giá có được đổi trả không?"
    assert "[1]" in data["answer"]
    assert len(data["citations"]) == 1
    assert data["citations"][0]["citation_id"] == 1
    assert data["citations"][0]["doc_title"] == "Sổ tay chính sách MODA Store"
    assert data["citations"][0]["breadcrumb"] == "Chính sách đổi trả > Thời hạn đổi trả"
    assert data["context_used"] is not None
    assert data["total_chunks"] == 1


def test_knowledge_chat_english_pdf_success(client_english: TestClient):
    response = client_english.post(
        "/api/v1/chat/knowledge",
        json={
            "query": "What is the return policy for full-price items?",
            "top_k": 3,
        },
    )
    assert response.status_code == 200
    data = response.json()

    assert data["query"] == "What is the return policy for full-price items?"
    assert "[1]" in data["answer"]
    assert len(data["citations"]) == 1
    assert data["citations"][0]["source"] == "store_policy_handbook_en (1).pdf"
    assert data["citations"][0]["doc_title"] == "MODA Store Policy Handbook"
    assert data["total_chunks"] == 1


def test_knowledge_chat_no_context_fallback(client_empty: TestClient):
    response = client_empty.post(
        "/api/v1/chat/knowledge",
        json={
            "query": "Hôm nay thời tiết thế nào?",
        },
    )
    assert response.status_code == 200
    data = response.json()

    assert "Rất tiếc" in data["answer"] or "không tìm thấy" in data["answer"]
    assert data["citations"] == []
    assert data["total_chunks"] == 0


def test_knowledge_chat_validation_error(client_vietnamese: TestClient):
    response = client_vietnamese.post(
        "/api/v1/chat/knowledge",
        json={"query": "   "},
    )
    assert response.status_code == 422
