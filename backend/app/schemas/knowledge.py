"""Request/response models for the knowledge retrieval endpoint (AI-20)."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

KnowledgeQuery = Annotated[
    str,
    Field(
        min_length=1,
        max_length=500,
        description="Cau hoi cua khach hang ve chinh sach / dich vu (1-500 ky tu).",
        examples=["Toi da cat the RFID roi co doi tra duoc khong?"],
    ),
]

KnowledgeSearchMode = Literal["dense", "hybrid", "sparse"]

KnowledgeTopK = Annotated[
    int,
    Field(ge=1, le=20, description="Số đoạn văn bản trả về (1-20).", examples=[5]),
]


class KnowledgeSearchRequest(BaseModel):
    """Query plus optional payload filters over the knowledge base."""

    query: KnowledgeQuery
    top_k: KnowledgeTopK = 5
    doc_id: str | None = Field(
        default=None, description="Restrict to one document, e.g. 'moda-policy-v1'."
    )
    doc_type: str | None = Field(default=None, description="policy | faq | guide ...")
    section_id: str | None = Field(default=None, description="Restrict to one section, e.g. '4.1'.")
    content_types: list[str] = Field(
        default_factory=list, description="Restrict to chunk kinds: text | table | list | faq."
    )
    score_threshold: float | None = Field(
        default=None,
        ge=-1.0,
        le=1.0,
        description="Drop hits below this cosine score threshold (e.g. 0.7).",
    )
    mode: KnowledgeSearchMode | None = Field(
        default=None,
        description="Search mode: 'dense' (pure semantic cosine search with multilingual-e5).",
    )
    include_context: bool = Field(
        default=True,
        description="Whether to run ContextBuilder and include formatted context with citations.",
    )
    max_context_tokens: int = Field(
        default=1500,
        ge=100,
        le=8000,
        description="Maximum estimated tokens for the synthesized context window.",
    )
    expand_neighbors: bool = Field(
        default=True,
        description="Fetch ±1 contiguous neighbor chunks to avoid cutting mid-table or mid-sentence.",
    )

    @field_validator("query")
    @classmethod
    def _normalise_query(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("query must contain at least one non-whitespace character")
        return value

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"query": "Hàng giảm giá có được đổi trả không?", "top_k": 5},
                {"query": "Giặt áo sơ mi giá bao nhiêu?", "top_k": 3, "content_types": ["table"]},
                {"query": "Tôi cao 1m75 nặng 70kg thì mặc size nào?", "top_k": 5, "doc_id": "moda-policy-v1"},
            ]
        }
    )


class KnowledgeChunkResult(BaseModel):
    """One retrieved chunk, with enough context to cite it in an answer."""

    chunk_id: str
    doc_id: str
    doc_title: str = ""
    source: str = ""
    section_id: str = ""
    section_title: str = ""
    breadcrumb: str = Field(default="", description="Heading path of the chunk.")
    content_type: str = "text"
    content: str
    score: float = Field(
        description=(
            "Ranking score (higher is better): cosine similarity in dense mode, BM25 in "
            "sparse mode, Reciprocal Rank Fusion score in hybrid mode, or the cross-encoder "
            "score when hybrid reranking is enabled."
        )
    )
    char_count: int = 0
    chunk_index: int = 0
    prev_chunk_id: str | None = None
    next_chunk_id: str | None = None
    dense_rank: int | None = Field(default=None, description="Rank in the dense branch (hybrid).")
    dense_score: float | None = Field(default=None, description="Cosine similarity, if retrieved.")
    sparse_rank: int | None = Field(default=None, description="Rank in the BM25 branch (hybrid).")
    sparse_score: float | None = Field(default=None, description="BM25 score, if retrieved.")
    retrieval_score: float | None = Field(
        default=None,
        description="RRF score before cross-encoder reranking; present only when reranked.",
    )
    rerank_score: float | None = Field(
        default=None,
        description="Raw cross-encoder relevance score; present only when reranked.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "chunk_id": "moda-policy-v1::2.1#0",
                    "doc_id": "moda-policy-v1",
                    "doc_title": "Sổ tay chính sách & dịch vụ khách hàng MODA Store",
                    "source": "so_tay_chinh_sach_cua_hang.pdf",
                    "section_id": "2.1",
                    "section_title": "Thời hạn đổi trả",
                    "breadcrumb": "Sổ tay chính sách > 2. Chính sách đổi trả và hoàn tiền > 2.1 Thời hạn đổi trả",
                    "content_type": "table",
                    "content": "| Hàng nguyên giá | 30 ngày | Đổi size / màu, đổi sản phẩm khác hoặc hoàn tiền |",
                    "score": 0.0325,
                    "char_count": 732,
                    "dense_rank": 1,
                    "dense_score": 0.86,
                    "sparse_rank": 2,
                    "sparse_score": 14.2,
                }
            ]
        }
    )


class KnowledgeCitation(BaseModel):
    """Structured provenance metadata for one merged citation block [n] (Task 2)."""

    citation_id: int = Field(description="Sequential citation identifier, e.g. 1 for [1].")
    doc_id: str = Field(description="Origin document identifier.")
    doc_title: str = Field(default="", description="Title of the source document.")
    section_id: str = Field(default="", description="Section ID from the source document.")
    section_title: str = Field(default="", description="Title of the cited section.")
    breadcrumb: str = Field(default="", description="Full heading hierarchy path.")
    source: str = Field(default="", description="Source file or document origin.")
    chunk_ids: list[str] = Field(default_factory=list, description="IDs of chunks merged into this citation.")
    merged_content: str = Field(description="Unified, contiguous content text of this citation.")
    score: float = Field(default=0.0, description="Highest relevance score among constituent chunks.")


class KnowledgeSearchResponse(BaseModel):
    query: str
    results: list[KnowledgeChunkResult]
    total: int = Field(description="Number of chunks returned (<= top_k).")
    collection: str = Field(default="", description="Qdrant collection that was searched.")
    mode: str = Field(
        default="dense",
        description="Retrieval mode actually used (hybrid, dense, or sparse).",
    )
    context: str | None = Field(
        default=None,
        description="Formatted, deduplicated, and citation-tagged Markdown context for LLM prompt.",
    )
    citations: list[KnowledgeCitation] = Field(
        default_factory=list,
        description="Structured citation metadata mapped to [1], [2]... tags.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "Hàng giảm giá có được đổi trả không?",
                    "results": [
                        {
                            "chunk_id": "moda-policy-v1::10#2",
                            "doc_id": "moda-policy-v1",
                            "doc_title": "Sổ tay chính sách & dịch vụ khách hàng MODA Store",
                            "source": "so_tay_chinh_sach_cua_hang.pdf",
                            "section_id": "10",
                            "section_title": "Câu hỏi thường gặp",
                            "breadcrumb": "Sổ tay chính sách > 10. Câu hỏi thường gặp",
                            "content_type": "faq",
                            "content": "**3. Hàng giảm giá có được đổi trả không?** Hàng giảm dưới 50% được đổi (không hoàn tiền) trong 14 ngày.",
                            "score": 0.0328,
                            "char_count": 171,
                            "dense_rank": 1,
                            "dense_score": 0.912,
                            "sparse_rank": 1,
                            "sparse_score": 18.7,
                        }
                    ],
                    "total": 1,
                    "collection": "knowledge_chunks",
                    "mode": "hybrid",
                    "context": "[1] Sổ tay chính sách > 10. Câu hỏi thường gặp\n**3. Hàng giảm giá có được đổi trả không?** Hàng giảm dưới 50% được đổi (không hoàn tiền) trong 14 ngày.",
                    "citations": [
                        {
                            "citation_id": 1,
                            "doc_id": "moda-policy-v1",
                            "doc_title": "Sổ tay chính sách & dịch vụ khách hàng MODA Store",
                            "section_id": "10",
                            "section_title": "Câu hỏi thường gặp",
                            "breadcrumb": "Sổ tay chính sách > 10. Câu hỏi thường gặp",
                            "source": "so_tay_chinh_sach_cua_hang.pdf",
                            "chunk_ids": ["moda-policy-v1::10#2"],
                            "merged_content": "**3. Hàng giảm giá có được đổi trả không?** Hàng giảm dưới 50% được đổi (không hoàn tiền) trong 14 ngày.",
                            "score": 0.0328,
                        }
                    ],
                }
            ]
        }
    )


class KnowledgeIngestTextRequest(BaseModel):
    """Payload to ingest a raw text/markdown document into the knowledge base."""

    doc_id: str = Field(description="Unique identifier for the document, e.g. 'store-policy-v2'.")
    title: str = Field(description="Document title, e.g. 'Chính sách bảo hành và đổi trả'.")
    content: str = Field(min_length=10, description="Raw text or Markdown content to be chunked.")
    doc_type: str = Field(default="policy", description="Document type: policy | faq | guide ...")
    source: str = Field(default="direct_input", description="Origin source name or filename.")
    replace: bool = Field(
        default=True,
        description="If True, existing chunks of this doc_id will be replaced.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "doc_id": "moda-policy-2026",
                    "title": "Chính sách đổi trả 2026",
                    "content": "## 1. Thời hạn đổi trả\nKhách hàng được đổi trả sản phẩm trong vòng 30 ngày kể từ ngày mua.",
                    "doc_type": "policy",
                    "source": "manual_input.md",
                    "replace": True,
                }
            ]
        }
    )


class KnowledgeIngestResponse(BaseModel):
    """Confirmation response after ingesting a knowledge document."""

    message: str = "Document successfully chunked and indexed into Knowledge Base."
    doc_id: str
    doc_title: str
    doc_type: str
    chunks_created: int
    points_written: int
    duration_seconds: float
    preview_chunks: list[KnowledgeChunkResult] = Field(default_factory=list)


class KnowledgeStatsResponse(BaseModel):
    """Current status and chunk count of the knowledge collection in Qdrant."""

    collection_name: str
    total_chunks: int
    embedding_model: str
    embedding_dimension: int
    status: str = "ready"
