"""Request and response models for Chat and LLM Answer Generation endpoints."""
from __future__ import annotations

from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .knowledge import KnowledgeChunkResult, KnowledgeCitation


class _QueryMixin(BaseModel):
    @field_validator("query", check_fields=False)
    @classmethod
    def _strip_and_require_text(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("query must contain at least one non-whitespace character")
        return value


class ChatProduct(BaseModel):
    """Clean product record presented to the customer."""

    product_id: str = Field(description="Product SKU/ID, e.g. 'SP02999'.")
    name: str = Field(default="", description="Product display name.")
    product_type: str = Field(default="", description="Type of fashion product.")
    color: str = Field(default="", description="Primary colour.")
    material: str | None = Field(default=None, description="Material/fabric if known.")
    image_path: str = Field(default="", description="Relative path to product image.")
    score: float | None = Field(
        default=None,
        description=(
            "Cosine similarity for a single search query; the RAG-Fusion (RRF) score when "
            "several query variants were fused."
        ),
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "product_id": "SP02999",
                    "name": "Honey PU dress",
                    "product_type": "Dress",
                    "color": "Black",
                    "material": "Faux leather",
                    "image_path": "anh_san_pham/SP02999.jpg",
                    "score": 0.63,
                }
            ]
        }
    )


class ChatRequest(_QueryMixin):
    """Customer chat question asking for product recommendations."""

    query: Annotated[
        str,
        Field(
            min_length=1,
            max_length=500,
            description="Customer natural-language shopping inquiry.",
            examples=["I want a short black leather dress with a belt"],
        ),
    ]
    top_k: Annotated[
        int,
        Field(
            default=5,
            ge=1,
            le=50,
            description="Number of candidate products to retrieve from Qdrant.",
            examples=[5],
        ),
    ]
    session_id: Annotated[
        str | None,
        Field(
            default=None,
            min_length=1,
            max_length=128,
            description="Optional ID returned by a previous chat response. Omit to start a new conversation.",
        ),
    ]
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "I want a short black leather dress with a belt",
                    "top_k": 5,
                }
            ]
        }
    )


class ChatPlan(BaseModel):
    """How the query was routed and rewritten before retrieval (Routing + Multi-Query)."""

    route: str = Field(description="product | policy | mixed | chitchat")
    planner: str = Field(
        description=(
            "'llm' (Qwen JSON plan), 'semantic' (e5 example similarity), 'rules' (keywords), "
            "or '<router>+llm' when Qwen wrote the query variants of a routed message (hybrid)."
        )
    )
    product_queries: list[str] = Field(
        default_factory=list, description="English queries searched in the product catalog."
    )
    policy_queries: list[str] = Field(
        default_factory=list, description="Queries searched in the policy handbook."
    )
    step_back_product_queries: list[str] = Field(
        default_factory=list,
        description="Broader English query added by Gate 2 when product retrieval is weak.",
    )
    step_back_policy_queries: list[str] = Field(
        default_factory=list,
        description="Broader Vietnamese query added by Gate 2 when policy retrieval is weak.",
    )


class ChatSource(BaseModel):
    """Handbook chunk given to the LLM; sources[n-1] is the excerpt cited as [n]."""

    chunk_id: str
    section_id: str = ""
    breadcrumb: str = ""
    content: str = ""
    score: float | None = Field(default=None, description="RAG-Fusion, search, or reranker score.")
    retrieval_score: float | None = Field(
        default=None,
        description="RAG-Fusion score before final cross-encoder reranking.",
    )
    rerank_score: float | None = Field(
        default=None,
        description="Final cross-encoder score, when reranking is enabled.",
    )


class ChatClarification(BaseModel):
    """LLM-extracted shopping constraints that require a follow-up before retrieval."""

    reason: str = Field(description="Why product retrieval was skipped.")
    known_slots: dict[str, str] = Field(
        default_factory=dict,
        description="Shopping attributes the LLM found explicitly in the customer message.",
    )
    missing_constraints: list[str] = Field(
        default_factory=list, description="Most useful customer details still needed for a reliable search."
    )
    question: str = Field(description="Question the UI should show to the customer.")


class ChatResponse(BaseModel):
    """End-to-End Chat response combining Qwen LLM answer, retrieved products and sources."""

    query: str = Field(description="Original user query.")
    session_id: str | None = Field(
        default=None,
        description="Conversation ID. Send it with the next /chat request to retain short-term context.",
    )
    answer: str = Field(description="Grounded natural-language answer generated by Qwen.")
    plan: ChatPlan | None = Field(default=None, description="Route and query variants used.")
    clarification: ChatClarification | None = Field(
        default=None,
        description="Present when the request is too underspecified for reliable product retrieval.",
    )
    products: list[ChatProduct] = Field(
        default_factory=list,
        description="Retrieved products used as grounded context.",
    )
    sources: list[ChatSource] = Field(
        default_factory=list,
        description="Policy handbook excerpts used as grounded context, in citation order.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "Váy da đen ngắn có thắt lưng, mua online đổi trả được không?",
                    "answer": "Honey PU dress là váy ngắn màu đen chất liệu da PU, có thắt lưng... Đơn online được đổi trả theo mục 2.6 [1].",
                    "plan": {
                        "route": "mixed",
                        "planner": "llm",
                        "product_queries": [
                            "short black leather dress with a belt",
                            "black faux leather mini dress with belt",
                        ],
                        "policy_queries": [
                            "Váy da đen ngắn có thắt lưng, mua online đổi trả được không?",
                            "Chính sách đổi trả đơn hàng online",
                        ],
                    },
                    "products": [
                        {
                            "product_id": "SP02999",
                            "name": "Honey PU dress",
                            "product_type": "Dress",
                            "color": "Black",
                            "material": "Faux leather",
                            "image_path": "anh_san_pham/SP02999.jpg",
                            "score": 0.0325,
                        }
                    ],
                    "sources": [
                        {
                            "chunk_id": "moda-policy::2.6#0",
                            "section_id": "2.6",
                            "breadcrumb": "Sổ tay chính sách > 2. Chính sách đổi trả và hoàn tiền > 2.6 Đổi trả đơn hàng mua online",
                            "content": "...",
                            "score": 0.0331,
                        }
                    ],
                }
            ]
        }
    )


class LLMGenerateRequest(_QueryMixin):
    """Direct standalone request for LLM response generation with arbitrary product context."""

    query: Annotated[
        str,
        Field(
            min_length=1,
            max_length=500,
            description="Shopping query.",
            examples=["I'm looking for a warm winter jacket"],
        ),
    ]
    products: list[dict[str, Any]] = Field(
        default_factory=list,
        description="List of product dictionaries to format into context for the LLM.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "I want a warm winter coat",
                    "products": [
                        {
                            "sku": "SP00100",
                            "name": "Puffer Winter Jacket",
                            "product_type": "Jacket",
                            "color": "Navy",
                            "material": "Down & Polyester",
                            "season": "Winter",
                            "description": "Thick warm water-repellent winter jacket.",
                        }
                    ],
                }
            ]
        }
    )


class LLMGenerateResponse(BaseModel):
    """Standalone LLM answer generation response."""

    query: str
    answer: str

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "I want a warm winter coat",
                    "answer": "I recommend the Puffer Winter Jacket (SP00100) in Navy, made of Down & Polyester designed for cold winter weather.",
                }
            ]
        }
    )


class KnowledgeChatRequest(_QueryMixin):
    """Customer chat question for store policies, FAQs, or guidelines (Task 3)."""

    query: Annotated[
        str,
        Field(
            min_length=1,
            max_length=500,
            description="Customer natural-language policy/FAQ question in Vietnamese or English.",
            examples=["Hàng giảm giá có được đổi trả trong 7 ngày không?"],
        ),
    ]
    top_k: Annotated[
        int,
        Field(
            default=5,
            ge=1,
            le=20,
            description="Number of candidate knowledge chunks to retrieve.",
            examples=[5],
        ),
    ]
    doc_id: Annotated[
        str | None,
        Field(
            default=None,
            description="Optional filter by specific document ID.",
            examples=["so-tay-chinh-sach-moda"],
        ),
    ]
    doc_type: Annotated[
        str | None,
        Field(
            default=None,
            description="Optional filter by document type: 'policy' | 'faq' | 'guide'.",
            examples=["policy"],
        ),
    ]
    section_id: Annotated[
        str | None,
        Field(
            default=None,
            description="Optional filter by section ID.",
        ),
    ]
    score_threshold: Annotated[
        float | None,
        Field(
            default=None,
            ge=0.0,
            le=1.0,
            description="Minimum retrieval score threshold.",
        ),
    ]
    mode: Annotated[
        str | None,
        Field(
            default=None,
            description="Retrieval mode: 'hybrid' | 'dense' | 'sparse'. Defaults to system config.",
        ),
    ]
    max_context_tokens: Annotated[
        int,
        Field(
            default=1500,
            ge=100,
            le=4000,
            description="Maximum context token budget passed to LLM.",
        ),
    ]
    expand_neighbors: Annotated[
        bool,
        Field(
            default=True,
            description="Whether to expand ±1 neighboring chunks to prevent broken context.",
        ),
    ]

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "Hàng giảm giá có được đổi trả trong 7 ngày không?",
                    "top_k": 5,
                    "expand_neighbors": True,
                }
            ]
        }
    )


class KnowledgeChatResponse(BaseModel):
    """Knowledge RAG QA response with grounded LLM answer and provenance citations."""

    query: str = Field(description="Original user query.")
    answer: str = Field(description="Grounded natural-language answer with citation brackets [1], [2]...")
    citations: list[KnowledgeCitation] = Field(
        default_factory=list,
        description="Structured citation metadata for each [1], [2] block used by Web UI for linking.",
    )
    context_used: str | None = Field(
        default=None,
        description="Numbered Markdown context text passed to the LLM.",
    )
    chunks: list[KnowledgeChunkResult] = Field(
        default_factory=list,
        description="Raw retrieved knowledge chunks before deduplication/merging.",
    )
    total_chunks: int = Field(default=0, description="Number of retrieved chunks.")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "Hàng giảm giá có được đổi trả trong 7 ngày không?",
                    "answer": "Theo chính sách của cửa hàng, sản phẩm khuyến mãi hoặc giảm giá trên 30% sẽ không được áp dụng đổi trả [1]. Quý khách được hỗ trợ đổi size trong vòng 7 ngày đối với sản phẩm nguyên giá [2].",
                    "citations": [
                        {
                            "citation_id": 1,
                            "doc_id": "so-tay-chinh-sach-moda",
                            "doc_title": "Sổ tay chính sách MODA Store",
                            "section_id": "chinh-sach-doi-tra",
                            "section_title": "Chính sách đổi trả hàng",
                            "breadcrumb": "Đổi trả > Hàng khuyến mãi",
                            "source": "so_tay_chinh_sach_moda_store.md",
                            "chunk_ids": ["chunk_01"],
                            "merged_content": "Sản phẩm giảm giá từ 30% trở lên không áp dụng đổi trả.",
                            "score": 0.85,
                        }
                    ],
                    "total_chunks": 1,
                }
            ]
        }
    )
