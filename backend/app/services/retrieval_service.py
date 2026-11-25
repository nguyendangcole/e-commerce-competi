"""Search orchestration for AI-16 (/search/text), AI-17 (/search/image) and the hybrid
image+text endpoint (/search/multimodal).

Flow (text):  query -> FashionSigLIP.encode_text -> 768-d vector
              -> branch(es) over the product collection -> ProductResult[]
Flow (image): bytes -> validate -> FashionSigLIP.encode_image
              -> ProductVectorRepository.search_image_vector -> ProductResult[]
Flow (hybrid): image and/or text -> one or more branches -> fusion (RRF | weighted | blend)
              -> ProductResult[] with per-branch evidence

Which vector a TEXT query is matched against
--------------------------------------------
FashionSigLIP is trained to align *text with images*. Comparing a query embedding with the
product **description** embedding (text-to-text) is off-distribution for a CLIP-family dual
encoder: the text cone is narrow and scores bunch up, which is what makes such a search feel
"random". The default strategy is therefore `image` (text -> product image). `text` keeps
the previous behaviour and `rrf` runs both branches and fuses them by rank. The setting is
`SEARCH_TEXT_STRATEGY`, so the three can be compared with
`evaluation/multimodal/run_eval.py --compare` instead of argued about.
"""
from __future__ import annotations

import base64
import io
import json
import logging
import re
import time
from dataclasses import dataclass
from collections.abc import Sequence

from PIL import Image, UnidentifiedImageError

from ai.rag.retrieval.reranker import Reranker
from ai.multimodal.retrieval.multimodal_search import (
    FusedItem,
    blend_query_vectors,
    normalize_scores,
    reciprocal_rank_fusion,
    weighted_score_fusion,
)
from database.vector.product_repository import ProductFilter, ProductHit, ProductVectorRepository

from ..core.config import Settings, get_settings
from ..core.exceptions import AppError, InvalidImageError
from ..schemas.search import (
    BranchEvidence,
    DetectionInfo,
    ImageSearchResponse,
    MultimodalSearchResponse,
    ProductResult,
    TextSearchResponse,
)
from .embedding_service import EmbeddingService
from .llm_service import LLMService

logger = logging.getLogger(__name__)

IMAGE_BRANCH = "image"
TEXT_BRANCH = "text"
VALID_STRATEGIES = ("image", "text", "rrf")
VALID_FUSION_MODES = ("auto", "rrf", "weighted", "blend")

_COMPOSED_IMAGE_QUERY_PATTERN = re.compile(
    r"\b(?:but|same|change|replace|instead|without|make it|this|like this|find me this|find this)\b"
    r"|\b(?:in|with)\s+(?:black|white|grey|gray|red|blue|green|yellow|pink|brown)\b"
    r"|\b(?:sleeveless|shorter|longer|oversized)\b"
    r"|(?:nhưng|đổi|doi|thay|thành|thanh|màu|mau|giống|giong|tìm|cái này|mẫu này|kiểu này)",
    re.IGNORECASE,
)
_JSON_OBJECT_RE = re.compile(r"\{.*\}", re.DOTALL)
_ALPHA_VALUE_RE = re.compile(r'"alpha"\s*:\s*(-?(?:\d+(?:\.\d*)?|\.\d+))', re.IGNORECASE)

_ALPHA_SYSTEM_PROMPT = """You select the image weight for a fashion image-search blend.
The user has uploaded a reference product image and supplied a text modification.
Return exactly one JSON object: {\"alpha\": number}.
alpha is the image weight: high keeps the reference image; low follows the requested change.
Use 0.70-0.85 for colour, material, or small-detail changes; 0.50-0.70 for fit, length,
or style changes; 0.25-0.50 when replacing the garment category. Do not add prose."""


@dataclass(frozen=True)
class BlendAlphaDecision:
    alpha: float
    source: str


class EmptyQueryError(AppError):
    """Neither an image nor a text query was supplied to /search/multimodal."""

    status_code = 400
    code = "empty_query"


def select_auto_fusion_mode(query: str) -> str:
    """Choose composition for an image edit; otherwise retain robust rank fusion."""
    normalized_query = " ".join(query.split())
    return "blend" if _COMPOSED_IMAGE_QUERY_PATTERN.search(normalized_query) else "rrf"


def select_llm_blend_alpha(
    query: str, *, llm: LLMService | None, settings: Settings
) -> BlendAlphaDecision:
    """Ask Qwen for a bounded blend alpha, with a deterministic fallback."""
    lower = min(max(settings.multimodal_llm_alpha_min, 0.0), 1.0)
    upper = min(max(settings.multimodal_llm_alpha_max, lower), 1.0)
    default_alpha = min(max(settings.search_blend_alpha, lower), upper)
    if not settings.multimodal_llm_alpha_enabled or llm is None:
        return BlendAlphaDecision(default_alpha, "default")

    try:
        raw = llm.complete(
            [
                {"role": "system", "content": _ALPHA_SYSTEM_PROMPT},
                {"role": "user", "content": f"Modification: {query}"},
            ],
            max_new_tokens=settings.multimodal_llm_alpha_max_new_tokens,
            temperature=0.0,
        )
        match = _JSON_OBJECT_RE.search(raw or "")
        value = None
        try:
            value = json.loads(match.group(0)).get("alpha") if match else None
        except json.JSONDecodeError:
            pass
        if value is None:
            value_match = _ALPHA_VALUE_RE.search(raw or "")
            value = value_match.group(1) if value_match else None
        if isinstance(value, bool):
            raise ValueError("alpha must be a number")
        alpha = float(value)
        if not 0.0 <= alpha <= 1.0:
            raise ValueError("alpha must be within 0..1")
    except (TypeError, ValueError, AttributeError) as exc:
        logger.warning("LLM alpha decision failed; using default alpha: %s", exc)
        return BlendAlphaDecision(default_alpha, "default")
    except Exception as exc:  # network/model failure must never block search
        logger.warning("LLM alpha decision unavailable; using default alpha: %s", exc)
        return BlendAlphaDecision(default_alpha, "default")

    return BlendAlphaDecision(min(max(alpha, lower), upper), "llm")


def hit_to_result(hit: ProductHit) -> ProductResult:
    p = hit.payload
    return ProductResult(
        product_id=str(p.get("sku", hit.point_id)),
        article_id=str(p.get("article_id", "")),
        name=str(p.get("product_name") or p.get("prod_name") or ""),
        product_type=str(p.get("product_type", "")),
        color=str(p.get("color") or p.get("color_family", "")),
        target_group=str(p.get("gender") or p.get("target_group", "")),
        image_path=str(p.get("image_path", "")),
        score=round(hit.score, 4),
        description=str(p.get("description") or p.get("caption", "")),
        matched_image_path=str(p.get("image_path", "")),
        matched_view=str(p.get("view_id") or "s01"),
    )


def validate_image(
    data: bytes, content_type: str | None, *, settings: Settings | None = None
) -> tuple[str, int, int]:
    """Check size, declared type and that the bytes decode as an image (AI-19).

    Returns (normalised_content_type, width, height). Raises InvalidImageError.
    """
    settings = settings or get_settings()
    allowed = settings.upload_allowed_image_types

    if not data:
        raise InvalidImageError("Uploaded file is empty")
    if len(data) > settings.upload_max_image_bytes:
        raise InvalidImageError(
            "Image exceeds the maximum allowed size",
            details={"max_bytes": settings.upload_max_image_bytes, "received_bytes": len(data)},
        )
    if content_type not in allowed:
        raise InvalidImageError(
            f"Unsupported content type {content_type!r}", details={"allowed": list(allowed)}
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()  # cheap corruption check without full decode
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
            fmt = (img.format or "").lower()
    except (UnidentifiedImageError, OSError) as exc:
        raise InvalidImageError("File is not a valid image", details={"reason": str(exc)}) from exc

    detected = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}.get(fmt)
    if detected is None:
        raise InvalidImageError(
            f"Unsupported image format {fmt or 'unknown'!r}", details={"allowed": list(allowed)}
        )
    if width < 16 or height < 16:
        raise InvalidImageError(
            "Image is too small", details={"min_side": 16, "width": width, "height": height}
        )
    return detected, width, height


class SearchService:
    def __init__(
        self,
        repository: ProductVectorRepository,
        embedder: EmbeddingService,
        settings: Settings | None = None,
        reranker: Reranker | None = None,
        fusion_llm: LLMService | None = None,
        detector: Any | None = None,
    ) -> None:
        self._repo = repository
        self._embedder = embedder
        self._settings = settings or get_settings()
        self._reranker = reranker
        self._fusion_llm = fusion_llm
        self._detector = detector

    # --- AI-16: text -> products -------------------------------------------------

    def search_text(
        self, query: str, *, top_k: int, strategy: str | None = None
    ) -> TextSearchResponse:
        """Text-to-product semantic retrieval.

        strategy="image" (default): query embedding vs product image vectors.
        strategy="text": query embedding vs product description vectors (legacy).
        strategy="rrf": both, fused by Reciprocal Rank Fusion.
        """
        strategy = (strategy or self._settings.search_text_strategy).lower()
        if strategy not in VALID_STRATEGIES:
            raise ValueError(f"Unknown strategy {strategy!r}; expected one of {VALID_STRATEGIES}")

        vector = self._embedder.encode_text(query)
        settings = self._settings

        if strategy == "text":
            hits = self._repo.search_text_vector(vector, top_k=top_k, product_filter=None)
        elif strategy == "image":
            hits = self._repo.search_image_vector(vector, top_k=top_k, product_filter=None)
        else:
            branches = {
                IMAGE_BRANCH: self._repo.search_image_vector(
                    vector, top_k=settings.search_prefetch_limit
                ),
                TEXT_BRANCH: self._repo.search_text_vector(
                    vector, top_k=settings.search_prefetch_limit
                ),
            }
            fused = self._fuse(branches, mode="rrf", limit=top_k)
            hits = [item.payload for item in fused]

        return TextSearchResponse(
            query=query,
            results=[hit_to_result(h) for h in hits],
            total=len(hits),
        )

    # --- E1b Grounding DINO category-guided crop helper --------------------------

    def _apply_detection(
        self,
        image_bytes: bytes,
        *,
        category: str | None = None,
        product_type: str | None = None,
        use_detection: bool = True,
        return_crop_preview: bool = False,
    ) -> tuple[bytes, DetectionInfo | None]:
        if not use_detection or self._detector is None:
            return image_bytes, None

        t0 = time.perf_counter()
        try:
            with Image.open(io.BytesIO(image_bytes)) as raw_img:
                pil_img = raw_img.convert("RGB")
        except Exception as exc:
            logger.warning("Could not decode image for detection (%s); keeping original", exc)
            return image_bytes, None

        mode = "guided" if (category or product_type) else "generic"
        try:
            det_res = self._detector.detect_and_crop(
                pil_img,
                mode=mode,
                category=category,
                product_type=product_type,
            )
        except Exception as exc:
            logger.warning("Grounding DINO detection failed (%s); fallback to E0", exc)
            lat = round((time.perf_counter() - t0) * 1000.0, 2)
            return image_bytes, DetectionInfo(applied=False, mode="fallback_error", latency_ms=lat)

        if not det_res.detected or det_res.cropped_image is None:
            logger.info("No clothing detected by Grounding DINO; fallback to E0 full image")
            return image_bytes, DetectionInfo(
                applied=False,
                mode="fallback_e0",
                prompt_used=det_res.prompt_used,
                latency_ms=round(det_res.latency_ms, 2),
            )

        buf = io.BytesIO()
        det_res.cropped_image.save(buf, format="JPEG", quality=95)
        cropped_bytes = buf.getvalue()

        preview_b64 = None
        if return_crop_preview:
            preview_b64 = base64.b64encode(cropped_bytes).decode("ascii")

        info = DetectionInfo(
            applied=True,
            mode=mode,
            label=det_res.label,
            confidence=round(det_res.score, 4),
            box=list(det_res.box) if det_res.box else None,
            area_ratio=round(det_res.area_ratio, 4),
            prompt_used=det_res.prompt_used,
            latency_ms=round(det_res.latency_ms, 2),
            preview_base64=preview_b64,
        )
        logger.info(
            "E1b Grounding DINO crop applied: label='%s' conf=%.2f box=%s area_ratio=%.2f (%.1f ms)",
            det_res.label,
            det_res.score,
            det_res.box,
            det_res.area_ratio,
            det_res.latency_ms,
        )
        return cropped_bytes, info

    # --- AI-17: image -> products ------------------------------------------------

    def search_image(
        self,
        data: bytes,
        *,
        filename: str,
        content_type: str | None,
        top_k: int,
        category: str | None = None,
        product_type: str | None = None,
        use_detection: bool = True,
        use_maxsim: bool = True,
        return_crop_preview: bool = False,
    ) -> ImageSearchResponse:
        normalised_type, _, _ = validate_image(data, content_type, settings=self._settings)

        target_bytes, detection_info = self._apply_detection(
            data,
            category=category,
            product_type=product_type,
            use_detection=use_detection,
            return_crop_preview=return_crop_preview,
        )

        vector = self._embedder.encode_image(target_bytes)
        if use_maxsim and hasattr(self._repo, "search_maxsim"):
            hits = self._repo.search_maxsim(vector, top_k=top_k)
        else:
            hits = self._repo.search_image_vector(vector, top_k=top_k)
        return ImageSearchResponse(
            filename=filename,
            content_type=normalised_type,
            results=[hit_to_result(h) for h in hits],
            total=len(hits),
            detection=detection_info,
        )

    # --- hybrid: image + text ----------------------------------------------------

    def search_multimodal(
        self,
        *,
        query: str | None = None,
        image_bytes: bytes | None = None,
        content_type: str | None = None,
        top_k: int = 10,
        mode: str = "blend",
        alpha: float | None = None,
        product_filter: ProductFilter | None = None,
        relax_filter_if_empty: bool | None = None,
        text_strategy: str | None = None,
        use_maxsim: bool = True,
        category: str | None = None,
        product_type: str | None = None,
        use_detection: bool = False,
        return_crop_preview: bool = False,
    ) -> MultimodalSearchResponse:
        """Hybrid retrieval from an image, a text query, or both.

        `mode` selects how the two signals are combined:

        * ``rrf``      - run each branch separately, fuse by rank. Scale-invariant, so the
                         modality gap between text->image and image->image scores cannot
                         let one branch dominate. Safe default.
        * ``weighted`` - min-max normalise each branch, then weighted sum. Keeps the margin
                         information; tune with SEARCH_*_BRANCH_WEIGHT.
        * ``blend``    - fuse on the query side: one vector
                         ``normalize(alpha*v_img + (1-alpha)*v_txt)``, one search against
                         the image vectors. The composed-image-retrieval trick, for
                         "this photo, but <modification>" queries.

        Hard constraints (colour, product type, gender) belong in `product_filter`, not in
        the text: a payload filter is exact, a text nudge is not.
        """
        settings = self._settings
        query = (query or "").strip() or None
        if not query and not image_bytes:
            raise EmptyQueryError(
                "Provide an image, a text query, or both",
                details={"fields": ["image", "query"]},
            )

        mode = (mode or "rrf").lower()
        if mode not in VALID_FUSION_MODES:
            raise ValueError(f"Unknown fusion mode {mode!r}; expected one of {VALID_FUSION_MODES}")

        text_vector = self._embedder.encode_text(query) if query else None
        image_vector = None
        detection_info: DetectionInfo | None = None
        if image_bytes:
            validate_image(image_bytes, content_type, settings=settings)
            target_image_bytes = image_bytes
            if use_detection:
                target_image_bytes, detection_info = self._apply_detection(
                    image_bytes,
                    category=category,
                    product_type=product_type,
                    use_detection=use_detection,
                    return_crop_preview=return_crop_preview,
                )
            image_vector = self._embedder.encode_image(target_image_bytes)

        has_both_modalities = image_vector is not None and text_vector is not None
        blend_decision: BlendAlphaDecision | None = None
        if mode == "auto" and has_both_modalities:
            mode = select_auto_fusion_mode(query or "")
        if mode == "blend" and has_both_modalities:
            blend_decision = (
                BlendAlphaDecision(alpha, "request")
                if alpha is not None
                else select_llm_blend_alpha(
                    query or "", llm=self._fusion_llm, settings=settings
                )
            )

        rerank_active = self._reranker is not None and query is not None
        candidate_limit = (
            max(top_k, settings.product_reranker_prefetch) if rerank_active else top_k
        )
        prefetch = max(candidate_limit, settings.search_prefetch_limit)
        relax = settings.search_relax_filter_if_empty if relax_filter_if_empty is None else relax_filter_if_empty
        applied_filter = product_filter if product_filter and not product_filter.is_empty() else None

        can_maxsim = use_maxsim and hasattr(self._repo, "search_maxsim")
        img_search_fn = self._repo.search_maxsim if can_maxsim else self._repo.search_image_vector

        def run(active_filter: ProductFilter | None) -> tuple[list[FusedItem], str]:
            # Single-signal shortcut: no fusion needed, keep the native similarity score.
            if image_vector is not None and text_vector is None:
                hits = img_search_fn(
                    image_vector, top_k=candidate_limit, product_filter=active_filter
                )
                return self._as_items(hits, IMAGE_BRANCH), "image_only"
            if text_vector is not None and image_vector is None:
                return self._text_only(
                    text_vector, candidate_limit, active_filter, prefetch, text_strategy
                )

            if mode == "blend":
                blended = blend_query_vectors(
                    image_vector,
                    text_vector,
                    alpha=(
                        blend_decision
                        or BlendAlphaDecision(settings.search_blend_alpha, "default")
                    ).alpha,
                )
                hits = img_search_fn(
                    blended, top_k=candidate_limit, product_filter=active_filter
                )
                return self._as_items(hits, "blend"), "blend"

            branches = {
                IMAGE_BRANCH: img_search_fn(
                    image_vector, top_k=prefetch, product_filter=active_filter
                ),
                TEXT_BRANCH: self._repo.search_image_vector(
                    text_vector, top_k=prefetch, product_filter=active_filter
                ),
            }
            return self._fuse(branches, mode=mode, limit=candidate_limit), mode

        items, used_mode = run(applied_filter)
        filter_relaxed = False
        if not items and applied_filter is not None and relax:
            logger.info("Filter produced no hits; retrying unfiltered")
            items, used_mode = run(None)
            filter_relaxed = True

        reranker_scores: dict[str, float] = {}
        if rerank_active and items:
            items, reranker_scores = self._rerank_items(query, items, limit=top_k)
        else:
            items = items[:top_k]

        results: list[ProductResult] = []
        evidence: list[BranchEvidence] = []
        for item in items:
            hit = item.payload if isinstance(item.payload, ProductHit) else None
            if hit is None:
                continue
            result = hit_to_result(hit)
            result.score = round(item.score, 6)
            results.append(result)
            evidence.append(
                BranchEvidence(
                    product_id=result.product_id,
                    fused_score=round(item.score, 6),
                    reranker_score=(
                        round(reranker_scores[item.key], 4) if item.key in reranker_scores else None
                    ),
                    ranks={name: rank for name, (rank, _) in item.contributions.items()},
                    scores={name: round(raw, 4) for name, (_, raw) in item.contributions.items()},
                )
            )

        return MultimodalSearchResponse(
            query=query,
            has_image=image_bytes is not None,
            mode=used_mode,
            alpha=blend_decision.alpha if used_mode == "blend" and blend_decision else None,
            alpha_source=blend_decision.source if used_mode == "blend" and blend_decision else None,
            reranked=bool(reranker_scores),
            filter_relaxed=filter_relaxed,
            results=results,
            evidence=evidence,
            total=len(results),
            detection=detection_info,
        )

    # --- helpers -----------------------------------------------------------------

    def _text_only(
        self,
        text_vector: Sequence[float],
        top_k: int,
        active_filter: ProductFilter | None,
        prefetch: int,
        strategy: str | None = None,
    ) -> tuple[list[FusedItem], str]:
        strategy = (strategy or self._settings.search_text_strategy).lower()
        if strategy not in VALID_STRATEGIES:
            raise ValueError(f"Unknown strategy {strategy!r}; expected one of {VALID_STRATEGIES}")
        if strategy == "rrf":
            branches = {
                IMAGE_BRANCH: self._repo.search_image_vector(
                    text_vector, top_k=prefetch, product_filter=active_filter
                ),
                TEXT_BRANCH: self._repo.search_text_vector(
                    text_vector, top_k=prefetch, product_filter=active_filter
                ),
            }
            return self._fuse(branches, mode="rrf", limit=top_k), "text_only_rrf"

        vector_search = (
            self._repo.search_text_vector if strategy == "text" else self._repo.search_image_vector
        )
        hits = vector_search(text_vector, top_k=top_k, product_filter=active_filter)
        return self._as_items(hits, TEXT_BRANCH), f"text_only_{strategy}"

    def _fuse(
        self, branches: dict[str, list[ProductHit]], *, mode: str, limit: int
    ) -> list[FusedItem]:
        settings = self._settings
        weights = {
            IMAGE_BRANCH: settings.search_image_branch_weight,
            TEXT_BRANCH: settings.search_text_branch_weight,
        }
        key = lambda hit: str(hit.payload.get("sku") or hit.point_id)  # noqa: E731
        score = lambda hit: hit.score  # noqa: E731

        if mode == "weighted":
            return weighted_score_fusion(
                branches, key=key, score=score, weights=weights, limit=limit
            )
        return reciprocal_rank_fusion(
            branches, key=key, score=score, weights=weights, k=settings.search_rrf_k, limit=limit
        )

    def _rerank_items(
        self, query: str, items: Sequence[FusedItem], *, limit: int
    ) -> tuple[list[FusedItem], dict[str, float]]:
        if self._reranker is None:
            return list(items)[:limit], {}

        documents = [self._product_document_for_reranking(item) for item in items]
        scores = self._reranker.rerank(query, documents)
        if len(scores) != len(items):
            raise ValueError("Product reranker returned a score count different from the candidate count")

        retrieval_scores = normalize_scores([item.score for item in items])
        reranker_scores_normalized = normalize_scores(scores)
        reranker_weight = self._settings.product_reranker_weight
        if not 0.0 <= reranker_weight <= 1.0:
            raise ValueError("product_reranker_weight must be between 0 and 1")
        combined = [
            (1.0 - reranker_weight) * retrieval + reranker_weight * reranker
            for retrieval, reranker in zip(retrieval_scores, reranker_scores_normalized, strict=True)
        ]
        scored_items = list(zip(items, scores, combined, strict=True))
        scored_items.sort(key=lambda entry: (-entry[2], entry[0].key))
        reranker_scores = {item.key: float(score) for item, score, _ in scored_items}
        return [item for item, _, _ in scored_items[:limit]], reranker_scores

    @staticmethod
    def _product_document_for_reranking(item: FusedItem) -> str:
        hit = item.payload if isinstance(item.payload, ProductHit) else None
        if hit is None:
            return ""
        payload = hit.payload
        fields = (
            payload.get("product_name") or payload.get("prod_name"),
            payload.get("product_type"),
            payload.get("color_family") or payload.get("color"),
            payload.get("gender") or payload.get("target_group"),
            payload.get("description") or payload.get("caption"),
        )
        return "\n".join(str(field) for field in fields if field)

    @staticmethod
    def _as_items(hits: Sequence[ProductHit], branch: str) -> list[FusedItem]:
        return [
            FusedItem(
                key=str(hit.payload.get("sku") or hit.point_id),
                score=hit.score,
                contributions={branch: (rank, hit.score)},
                payload=hit,
            )
            for rank, hit in enumerate(hits, start=1)
        ]
