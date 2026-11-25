"""Unit tests for Task 2 — Context Builder."""
from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from ai.rag.context.context_builder import (
    BuildContextResult,
    CitationSource,
    ContextBuilder,
    ContextBuilderConfig,
    MergedBlock,
)
from backend.app.schemas.knowledge import KnowledgeChunkResult, KnowledgeSearchRequest
from backend.app.services.knowledge_service import KnowledgeSearchService
from database.vector.knowledge_repository import KnowledgeHit


@pytest.fixture
def sample_hits() -> list[KnowledgeChunkResult]:
    """Sample search hits representing various sections and chunk indices."""
    return [
        KnowledgeChunkResult(
            chunk_id="moda-policy-v1::2.1#0",
            doc_id="moda-policy-v1",
            doc_title="Sổ tay chính sách MODA",
            section_id="2.1",
            section_title="Thời hạn đổi trả",
            breadcrumb="Sổ tay chính sách > 2. Đổi trả > 2.1 Thời hạn",
            source="chinh_sach.md",
            content="Hàng nguyên giá được đổi trả trong vòng 30 ngày.",
            score=0.92,
            chunk_index=0,
            prev_chunk_id=None,
            next_chunk_id="moda-policy-v1::2.1#1",
        ),
        KnowledgeChunkResult(
            chunk_id="moda-policy-v1::2.1#1",
            doc_id="moda-policy-v1",
            doc_title="Sổ tay chính sách MODA",
            section_id="2.1",
            section_title="Thời hạn đổi trả",
            breadcrumb="Sổ tay chính sách > 2. Đổi trả > 2.1 Thời hạn",
            source="chinh_sach.md",
            content="Hàng giảm giá dưới 50% chỉ được đổi size trong 14 ngày.",
            score=0.88,
            chunk_index=1,
            prev_chunk_id="moda-policy-v1::2.1#0",
            next_chunk_id="moda-policy-v1::2.1#2",
        ),
        KnowledgeChunkResult(
            chunk_id="moda-policy-v1::10#3",
            doc_id="moda-policy-v1",
            doc_title="Sổ tay chính sách MODA",
            section_id="10",
            section_title="Câu hỏi thường gặp",
            breadcrumb="Sổ tay chính sách > 10. FAQ",
            source="chinh_sach.md",
            content="**3. Có hỗ trợ trả góp không?** MODA hỗ trợ trả góp 0% qua thẻ tín dụng.",
            score=0.75,
            chunk_index=3,
            prev_chunk_id="moda-policy-v1::10#2",
            next_chunk_id=None,
        ),
    ]


def test_merge_adjacent_chunks(sample_hits: list[KnowledgeChunkResult]) -> None:
    """Chunks 2.1#0 and 2.1#1 from same section should merge into one citation block."""
    builder = ContextBuilder(ContextBuilderConfig(expand_neighbors=False))
    result: BuildContextResult = builder.build(sample_hits)

    # 3 raw hits -> 2 merged blocks (2.1 merged, 10 standalone)
    assert result.total_blocks == 2
    assert len(result.citations) == 2

    # Check citation 1 (Section 2.1 with merged chunks #0 and #1)
    cit1: CitationSource = result.citations[0]
    assert cit1.citation_id == 1
    assert cit1.section_id == "2.1"
    assert cit1.chunk_ids == ["moda-policy-v1::2.1#0", "moda-policy-v1::2.1#1"]
    assert "Hàng nguyên giá được đổi trả trong vòng 30 ngày." in cit1.content
    assert "Hàng giảm giá dưới 50% chỉ được đổi size trong 14 ngày." in cit1.content

    # Check citation 2 (Section 10)
    cit2: CitationSource = result.citations[1]
    assert cit2.citation_id == 2
    assert cit2.section_id == "10"
    assert cit2.chunk_ids == ["moda-policy-v1::10#3"]

    # Check formatted prompt context text
    assert "[1] Sổ tay chính sách > 2. Đổi trả > 2.1 Thời hạn" in result.context_text
    assert "[2] Sổ tay chính sách > 10. FAQ" in result.context_text
    assert "\n\n---\n\n" in result.context_text


def test_deduplicate_identical_chunks() -> None:
    """Duplicate chunks should be eliminated while retaining the highest relevance score."""
    builder = ContextBuilder(ContextBuilderConfig(expand_neighbors=False))
    duplicate_hits = [
        {"chunk_id": "doc1::1#0", "doc_id": "doc1", "section_id": "1", "chunk_index": 0, "content": "A", "score": 0.5},
        {"chunk_id": "doc1::1#0", "doc_id": "doc1", "section_id": "1", "chunk_index": 0, "content": "A", "score": 0.9},
        {"chunk_id": "doc1::1#1", "doc_id": "doc1", "section_id": "1", "chunk_index": 1, "content": "B", "score": 0.8},
    ]

    result = builder.build(duplicate_hits)
    assert result.total_blocks == 1
    citation = result.citations[0]
    assert citation.chunk_ids == ["doc1::1#0", "doc1::1#1"]
    assert citation.score == 0.9


def test_neighbor_expansion_with_repository() -> None:
    """If a hit has a next_chunk_id not present in hits, it should fetch it from repository."""
    mock_repo = MagicMock()
    mock_repo.get_chunks_by_ids.return_value = [
        KnowledgeHit(
            point_id="pt-2",
            score=0.0,
            payload={
                "chunk_id": "doc1::2#1",
                "doc_id": "doc1",
                "section_id": "2",
                "chunk_index": 1,
                "breadcrumb": "Doc > Section 2",
                "content": "Neighbor content continuation.",
            },
        )
    ]

    initial_hits = [
        {
            "chunk_id": "doc1::2#0",
            "doc_id": "doc1",
            "section_id": "2",
            "chunk_index": 0,
            "breadcrumb": "Doc > Section 2",
            "content": "Initial chunk.",
            "score": 0.95,
            "next_chunk_id": "doc1::2#1",
        }
    ]

    builder = ContextBuilder(ContextBuilderConfig(expand_neighbors=True))
    result = builder.build(initial_hits, repository=mock_repo)

    mock_repo.get_chunks_by_ids.assert_called_once_with(["doc1::2#1"])
    assert result.total_blocks == 1
    assert result.citations[0].chunk_ids == ["doc1::2#0", "doc1::2#1"]
    assert "Neighbor content continuation." in result.citations[0].content


def test_context_budget_truncation() -> None:
    """When token budget is small, lower-scored blocks should be truncated."""
    hits = [
        {"chunk_id": "doc1::1#0", "doc_id": "doc1", "section_id": "1", "chunk_index": 0, "content": "Short high priority content.", "score": 0.99},
        {"chunk_id": "doc1::2#0", "doc_id": "doc1", "section_id": "2", "chunk_index": 0, "content": "A" * 600, "score": 0.85},
        {"chunk_id": "doc1::3#0", "doc_id": "doc1", "section_id": "3", "chunk_index": 0, "content": "B" * 600, "score": 0.50},
    ]

    # Limit budget to 150 tokens (~450 chars)
    config = ContextBuilderConfig(max_tokens=150, expand_neighbors=False)
    builder = ContextBuilder(config)
    result = builder.build(hits)

    # Only highest scoring block(s) that fit within 150 tokens should be kept
    assert result.total_blocks >= 1
    assert result.citations[0].chunk_ids == ["doc1::1#0"]
    # The lowest scored block (0.50) should be dropped
    included_ids = [cid for c in result.citations for cid in c.chunk_ids]
    assert "doc1::3#0" not in included_ids


def test_knowledge_search_service_includes_context() -> None:
    """KnowledgeSearchService should automatically return context and citations in response."""
    mock_repo = MagicMock()
    mock_repo.has_sparse_vector.return_value = True
    mock_repo.search.return_value = [
        KnowledgeHit(
            point_id="pt-1",
            score=0.91,
            payload={
                "chunk_id": "moda-policy-v1::10#0",
                "doc_id": "moda-policy-v1",
                "doc_title": "MODA Policy",
                "section_id": "10",
                "section_title": "FAQ",
                "heading_path": ["MODA Policy", "10. FAQ"],
                "content": "FAQ item 1 content.",
                "chunk_index": 0,
            },
        )
    ]
    mock_repo.search_sparse.return_value = []
    mock_embedder = MagicMock()
    mock_embedder.encode_query.return_value = [0.1] * 768

    service = KnowledgeSearchService(repository=mock_repo, embedder=mock_embedder)
    response = service.search("FAQ test query", include_context=True, expand_neighbors=False)

    assert response.context is not None
    assert "[1] MODA Policy > 10. FAQ" in response.context
    assert "FAQ item 1 content." in response.context
    assert len(response.citations) == 1
    assert response.citations[0].citation_id == 1
    assert response.citations[0].chunk_ids == ["moda-policy-v1::10#0"]
