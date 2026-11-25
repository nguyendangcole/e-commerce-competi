"""Request/response models for the search and query-understanding endpoints.

Validation rules (AI-19) and Swagger examples (AI-20) live here so every endpoint
documents itself consistently.
"""
from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

QueryText = Annotated[
    str,
    Field(
        min_length=1,
        max_length=500,
        description="Natural-language product query (1-500 characters).",
        examples=["red dress for women"],
    ),
]

TopK = Annotated[
    int,
    Field(
        ge=1,
        le=50,
        description="Number of products to return (1-50).",
        examples=[10],
    ),
]


class _QueryMixin(BaseModel):
    @field_validator("query", check_fields=False)
    @classmethod
    def _strip_and_require_text(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("query must contain at least one non-whitespace character")
        return value


# ---------------------------------------------------------------------------
# Query understanding (AI-18)
# ---------------------------------------------------------------------------


class QueryUnderstandRequest(_QueryMixin):
    query: QueryText

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"query": "I need something red for women this summer"},
                {"query": "find me black Nike shoes for men"},
            ]
        }
    )


class InterpretedQuery(BaseModel):
    """Structured intent extracted from a free-text query.

    `semantic_query` is what gets embedded; the other fields become payload filters.
    A field is null when the query does not mention it.
    """

    semantic_query: str = Field(description="Cleaned text used for vector search.")
    category: str | None = Field(default=None, description="Product type, e.g. 'Dress'.")
    color: str | None = Field(default=None, description="Colour master, e.g. 'Red'.")
    gender: str | None = Field(default=None, description="'women' | 'men' | null.")
    brand: str | None = Field(default=None, description="Brand if mentioned (catalog has none).")
    source: str = Field(
        default="rule_based",
        description="Which parser produced this: 'llm' or 'rule_based'.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "semantic_query": "summer dress",
                    "category": "Dress",
                    "color": "Red",
                    "gender": "women",
                    "brand": None,
                    "source": "rule_based",
                }
            ]
        }
    )


# ---------------------------------------------------------------------------
# Search results
# ---------------------------------------------------------------------------


class ProductResult(BaseModel):
    product_id: str = Field(description="Catalog SKU, e.g. 'SP00002'.")
    article_id: str
    name: str
    product_type: str
    color: str
    target_group: str
    image_path: str
    score: float = Field(description="Cosine similarity from Qdrant (higher is better).")
    description: str = ""
    matched_image_path: str | None = Field(
        default=None, description="Specific multi-view image path that achieved peak similarity."
    )
    matched_view: str | None = Field(
        default=None, description="Angle/view identifier of the winning image (e.g. 's01', 's02', 'back')."
    )

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "product_id": "SP00048",
                    "article_id": "0481148015",
                    "name": "Shania dress",
                    "product_type": "Dress",
                    "color": "Dark Pink",
                    "target_group": "Divided",
                    "image_path": "anh_san_pham/SP00048.jpg",
                    "score": 0.87,
                    "description": "Short, off-the-shoulder dress in a crinkled viscose weave.",
                }
            ]
        }
    )


class AppliedFilters(BaseModel):
    """Exactly which Qdrant payload filters were used (useful when debugging demos)."""

    product_type: str | None = None
    color_master: str | None = None
    target_group: list[str] = Field(default_factory=list)


class TextSearchRequest(_QueryMixin):
    query: QueryText
    top_k: TopK = 10

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"query": "I’m looking for a short black leather dress with a belt for women", "top_k": 10},
                {"query": "black oversized cotton t-shirt", "top_k": 5},
            ]
        }
    )


class TextSearchResponse(BaseModel):
    query: str
    results: list[ProductResult]
    total: int = Field(description="Number of results returned (<= top_k).")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "I’m looking for a short black leather dress with a belt for women",
                    "results": [
                        {
                            "product_id": "SP00048",
                            "article_id": "0481148015",
                            "name": "Shania dress",
                            "product_type": "Dress",
                            "color": "Black",
                            "target_group": "Women",
                            "image_path": "anh_san_pham/SP00048.jpg",
                            "score": 0.89,
                            "description": "Short, off-the-shoulder dress in a crinkled viscose weave.",
                        }
                    ],
                    "total": 1,
                }
            ]
        }
    )


class DetectionInfo(BaseModel):
    """Metadata regarding Grounding DINO detection & crop applied to query image."""

    applied: bool = Field(default=False, description="True when Grounding DINO detected and cropped the target garment.")
    mode: str = Field(default="guided", description="Detection mode: guided | generic | none.")
    label: str | None = Field(default=None, description="Predicted clothing label from Grounding DINO.")
    confidence: float | None = Field(default=None, description="Detection confidence score (0..1).")
    box: list[int] | None = Field(default=None, description="Padded bounding box coordinates [x1, y1, x2, y2].")
    area_ratio: float | None = Field(default=None, description="Ratio of cropped box area over original image area.")
    prompt_used: str | None = Field(default=None, description="Text prompt passed to Grounding DINO.")
    latency_ms: float | None = Field(default=None, description="Detection inference latency in milliseconds.")
    preview_base64: str | None = Field(default=None, description="Base64-encoded cropped image JPEG preview if requested.")


class ImageSearchResponse(BaseModel):
    filename: str
    content_type: str
    results: list[ProductResult]
    total: int
    detection: DetectionInfo | None = Field(default=None, description="Grounding DINO E1b crop metadata if applied.")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "filename": "my_dress.jpg",
                    "content_type": "image/jpeg",
                    "results": [
                        {
                            "product_id": "SP00048",
                            "article_id": "0481148015",
                            "name": "Shania dress",
                            "product_type": "Dress",
                            "color": "Dark Pink",
                            "target_group": "Divided",
                            "image_path": "anh_san_pham/SP00048.jpg",
                            "score": 0.93,
                            "description": "",
                        }
                    ],
                    "total": 1,
                }
            ]
        }
    )


class BranchEvidence(BaseModel):
    """Why a product ended up where it did, per retrieval branch.

    Makes a hybrid result explainable: "SP00006 was #2 in the image branch and #7 in the
    text branch". `scores` holds the raw cosine of each branch - do NOT compare a value
    from the image branch with one from the text branch, the two modalities live on
    different scales (that is precisely why fusion works on ranks).
    """

    product_id: str
    fused_score: float = Field(description="Score after fusion (RRF scores are small, ~0.03).")
    reranker_score: float | None = Field(
        default=None, description="Cross-encoder score when second-stage reranking is enabled."
    )
    ranks: dict[str, int] = Field(default_factory=dict, description="Branch name -> rank (1 = best).")
    scores: dict[str, float] = Field(default_factory=dict, description="Branch name -> raw cosine.")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "product_id": "SP00006",
                    "fused_score": 0.0325,
                    "ranks": {"image": 2, "text": 7},
                    "scores": {"image": 0.81, "text": 0.24},
                }
            ]
        }
    )


class MultimodalSearchResponse(BaseModel):
    """Result of a hybrid (image + text) search."""

    query: str | None = None
    has_image: bool = False
    mode: str = Field(description="Fusion actually used: rrf | weighted | blend | *_only*.")
    alpha: float | None = Field(default=None, description="Image weight, only for mode=blend.")
    alpha_source: str | None = Field(
        default=None,
        description="How blend alpha was chosen: request | llm | default.",
    )
    reranked: bool = Field(default=False, description="True when a product cross-encoder reranked candidates.")
    filter_relaxed: bool = Field(
        default=False, description="True when the payload filter matched nothing and was dropped."
    )
    results: list[ProductResult]
    evidence: list[BranchEvidence] = Field(default_factory=list)
    total: int
    detection: DetectionInfo | None = Field(default=None, description="Grounding DINO E1b crop metadata if image was processed.")

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "query": "but in black",
                    "has_image": True,
                    "mode": "rrf",
                    "alpha": None,
                    "filter_relaxed": False,
                    "results": [
                        {
                            "product_id": "SP00006",
                            "article_id": "0481148015",
                            "name": "Peggy Padded jacket",
                            "product_type": "Jacket",
                            "color": "Black",
                            "target_group": "Women",
                            "image_path": "anh_san_pham/SP00006.jpg",
                            "score": 0.0325,
                            "description": "Padded jacket in woven fabric.",
                        }
                    ],
                    "evidence": [
                        {
                            "product_id": "SP00006",
                            "fused_score": 0.0325,
                            "ranks": {"image": 2, "text": 7},
                            "scores": {"image": 0.81, "text": 0.24},
                        }
                    ],
                    "total": 1,
                }
            ]
        }
    )


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict | list = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    """Envelope returned by every non-2xx response."""

    error: ErrorDetail

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "error": {
                        "code": "invalid_image",
                        "message": "Unsupported content type 'text/plain'",
                        "details": {"allowed": ["image/jpeg", "image/png", "image/webp"]},
                    }
                }
            ]
        }
    )
