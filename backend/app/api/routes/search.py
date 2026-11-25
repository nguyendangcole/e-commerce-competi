"""Product search endpoints: AI-16 (text), AI-17 (image) and hybrid image+text."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from ...core.config import get_settings
from ...schemas.search import (
    ErrorResponse,
    ImageSearchResponse,
    MultimodalSearchResponse,
    TextSearchRequest,
    TextSearchResponse,
)
from ...services.retrieval_service import SearchService
from ..dependencies import get_search_service

router = APIRouter(prefix="/search", tags=["Search"])

_ERROR_RESPONSES = {
    422: {"model": ErrorResponse, "description": "Validation error"},
    503: {
        "model": ErrorResponse,
        "description": "Embedding model or vector database unavailable",
    },
}


@router.post(
    "/text",
    response_model=TextSearchResponse,
    summary="Text-to-product semantic search",
    description=(
        "Search the catalog with a natural-language query.\n\n"
        "Pipeline: **User Query** -> **FashionSigLIP Text Encoder** -> **Query Embedding (768-d)** "
        "-> **Qdrant Cosine Similarity** -> **Top-K Products**.\n\n"
        "Which vector the query is matched against is set by `SEARCH_TEXT_STRATEGY`:\n"
        "* `image` *(default)* - query text vs the product **image** vector. This is the "
        "direction FashionSigLIP was trained for (text-image alignment).\n"
        "* `text` - query text vs the product **description** vector (text-to-text). Legacy "
        "behaviour; a CLIP-family text tower is not trained for text-to-text similarity, so "
        "scores bunch up and ranking degrades.\n"
        "* `rrf` - both branches, fused by Reciprocal Rank Fusion.\n\n"
        "Compare the three with `python evaluation/multimodal/run_eval.py --compare`."
    ),
    responses=_ERROR_RESPONSES,
)
def search_text(
    body: TextSearchRequest,
    service: SearchService = Depends(get_search_service),
) -> TextSearchResponse:
    return service.search_text(body.query, top_k=body.top_k)


@router.post(
    "/image",
    response_model=ImageSearchResponse,
    summary="Image-to-product search",
    description=(
        "Upload a photo and get visually similar catalog products.\n\n"
        "Pipeline: upload -> **validation** -> "
        "**E1b Grounding DINO Category-Guided Box Crop** (optional, fallback to E0 raw image) -> "
        "**FashionSigLIP image embedding** -> Multi-Variant MaxSim Qdrant search -> top-K products.\n\n"
        "If `use_detection=True`, Grounding DINO detects the target garment using optional `category` / `product_type` "
        "and crops with padding. If no garment is detected, it cleanly falls back to the full image without errors.\n"
        "Set `return_crop_preview=True` to receive a base64 preview of the cropped detection in the response."
    ),
    responses={
        **_ERROR_RESPONSES,
        400: {"model": ErrorResponse, "description": "Invalid image"},
    },
)
async def search_image(
    file: Annotated[UploadFile, File(description="Query image (JPEG, PNG or WebP, max 5 MB).")],
    top_k: Annotated[int, Form(ge=1, le=50, description="Number of products to return (1-50).")] = 10,
    category: Annotated[
        str | None,
        Form(description="Optional category guidance: Tops, Bottoms, Full body, Accessories."),
    ] = None,
    product_type: Annotated[
        str | None,
        Form(description="Optional specific product type: Shirt, Polo shirt, Jeans, Dress, Jacket..."),
    ] = None,
    use_detection: Annotated[
        bool,
        Form(description="Enable E1b Grounding DINO Category-Guided Box Crop (default true)."),
    ] = True,
    use_maxsim: Annotated[
        bool,
        Form(description="Enable Multi-Colorway MaxSim retrieval (default true)."),
    ] = True,
    return_crop_preview: Annotated[
        bool,
        Form(description="Include base64 preview string of cropped image in detection response."),
    ] = False,
    service: SearchService = Depends(get_search_service),
) -> ImageSearchResponse:
    settings = get_settings()
    # Read at most limit+1 bytes so an oversized upload never fills memory.
    data = await file.read(settings.upload_max_image_bytes + 1)
    return service.search_image(
        data,
        filename=file.filename or "upload",
        content_type=file.content_type,
        top_k=top_k,
        category=category,
        product_type=product_type,
        use_detection=use_detection,
        use_maxsim=use_maxsim,
        return_crop_preview=return_crop_preview,
    )


@router.post(
    "/multimodal",
    response_model=MultimodalSearchResponse,
    summary="Hybrid search: image + text, fused",
    description=(
        "Search the catalog with **an image, a text query, or both**.\n\n"
        "Fusion modes (`mode`):\n"
        "* `auto` *(default)* - uses `blend` for an image-edit instruction such as "
        "'same dress but grey'; otherwise uses `rrf`.\n"
        "* `rrf` - each signal runs as its own branch and the ranked lists are "
        "merged by **Reciprocal Rank Fusion**. Rank-based, so the scale gap between "
        "text-to-image cosines (~0.2) and image-to-image cosines (~0.8) cannot let one "
        "branch dominate.\n"
        "* `weighted` - min-max normalise each branch, then weighted sum.\n"
        "* `blend` - fuse on the query side: one vector "
        "`normalize(alpha*v_image + (1-alpha)*v_text)`, one search. Use it for "
        "'this photo, but in black'; `alpha` is the weight of the image (0..1). When "
        "`MULTIMODAL_LLM_ALPHA_ENABLED` is enabled and `alpha` is omitted, Qwen chooses "
        "a bounded alpha for both `auto`-selected and explicitly requested `blend`.\n\n"
        "`evidence[]` reports the rank and the raw score of every product in each branch, "
        "so a hybrid result can be explained rather than trusted blindly."
    ),
    responses={
        **_ERROR_RESPONSES,
        400: {
            "model": ErrorResponse,
            "description": "Invalid image, or neither image nor query supplied",
        },
    },
)
async def search_multimodal(
    file: Annotated[
        UploadFile | None, File(description="Optional query image (JPEG/PNG/WebP, max 5 MB).")
    ] = None,
    query: Annotated[
        str | None, Form(description="Optional text query or modification, e.g. 'but in black'.")
    ] = None,
    top_k: Annotated[int, Form(ge=1, le=50, description="Number of products to return (1-50).")] = 10,
    mode: Annotated[
        str,
        Form(description="Fusion mode: blend (default - vector query blend with LLM alpha) | auto | rrf | weighted."),
    ] = "blend",
    alpha: Annotated[
        float | None,
        Form(
            ge=0.0,
            le=1.0,
            description="Optional manual image weight (0..1). Leave empty to let LLM choose automatically!",
        ),
    ] = None,
    category: Annotated[
        str | None,
        Form(description="Optional category guidance for image: Tops, Bottoms, Full body, Accessories."),
    ] = None,
    product_type: Annotated[
        str | None,
        Form(description="Optional specific product type: Shirt, Polo shirt, Jeans, Dress..."),
    ] = None,
    use_detection: Annotated[
        bool,
        Form(description="Enable E1b Grounding DINO Box Crop on input image (default false)."),
    ] = False,
    use_maxsim: Annotated[
        bool,
        Form(description="Enable Multi-Colorway MaxSim retrieval (default true)."),
    ] = True,
    return_crop_preview: Annotated[
        bool,
        Form(description="Include base64 preview string of cropped image in detection response."),
    ] = False,
    service: SearchService = Depends(get_search_service),
) -> MultimodalSearchResponse:
    settings = get_settings()

    image_bytes: bytes | None = None
    content_type: str | None = None
    if file is not None and file.filename:
        image_bytes = await file.read(settings.upload_max_image_bytes + 1)
        content_type = file.content_type

    return service.search_multimodal(
        query=query,
        image_bytes=image_bytes,
        content_type=content_type,
        top_k=top_k,
        mode=mode,
        alpha=alpha,
        category=category,
        product_type=product_type,
        use_detection=use_detection,
        use_maxsim=use_maxsim,
        return_crop_preview=return_crop_preview,
    )
