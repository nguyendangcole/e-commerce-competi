"""Grounding DINO zero-shot fashion detector and region cropper (E1 Stage-1).

Provides both:
- Generic (blind) fashion detection (`E1a` / `E1_generic`) when no product category is known.
- Category-guided detection (`E1b` / `E1_guided`) when target `product_type` / `category` is known.
- Batched single-pass candidate detection + JSON caching so `E1_generic`, `E1_guided`, and `E2`
  can share the same Grounding DINO detections without redundant GPU/MPS forward passes.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
import logging
import time
from typing import Any, Sequence

from PIL import Image, ImageDraw
import torch
from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

logger = logging.getLogger("retail_system.ai.grounding_dino")

DEFAULT_DINO_MODEL_ID = "IDEA-Research/grounding-dino-tiny"

GENERIC_FASHION_PROMPT = (
    "shirt . t-shirt . polo shirt . jacket . coat . vest . "
    "trousers . jeans . shorts . skirt . dress . tracksuit ."
)

_CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "tops": ("shirt", "t-shirt", "t - shirt", "polo", "jacket", "coat", "vest", "top", "hoodie", "sweater", "blazer"),
    "bottoms": ("trousers", "jeans", "shorts", "skirt", "pants", "leggings"),
    "full body": ("dress", "tracksuit", "jumpsuit", "suit", "outfit"),
    "accessories": ("cap", "hat", "belt", "bag", "socks", "shoes"),
}

_PRODUCT_TYPE_KEYWORDS: dict[str, tuple[str, ...]] = {
    "jeans": ("jeans", "trousers", "pants"),
    "trousers": ("trousers", "jeans", "pants"),
    "shorts": ("shorts", "trousers", "jeans"),
    "denim shorts": ("shorts", "jeans", "trousers"),
    "skirt": ("skirt", "dress"),
    "dress": ("dress", "skirt"),
    "lounge set": ("tracksuit", "shirt", "trousers", "dress"),
    "tracksuit": ("tracksuit", "jacket", "trousers"),
    "windbreaker": ("jacket", "coat", "shirt"),
    "puffer jacket": ("jacket", "coat"),
    "sun protection jacket": ("jacket", "coat", "shirt"),
    "jacket": ("jacket", "coat"),
    "coat": ("coat", "jacket"),
    "vest": ("vest", "jacket", "coat", "shirt"),
    "blazer": ("jacket", "coat", "shirt"),
    "polo shirt": ("polo", "shirt", "t-shirt", "t - shirt"),
    "t-shirt": ("t-shirt", "t - shirt", "shirt", "polo"),
    "shirt": ("shirt", "polo", "t-shirt", "t - shirt", "jacket"),
}


def build_category_prompt(product_type: str | None = None, category: str | None = None) -> str:
    """Build a Grounding DINO text prompt (lowercase, dot-separated) from product metadata."""
    pt = (product_type or "").strip().lower()
    if pt:
        return f"{pt} . clothing ."
    cat = (category or "").strip().lower()
    if cat in _CATEGORY_KEYWORDS:
        return " . ".join(_CATEGORY_KEYWORDS[cat][:5]) + " ."
    return GENERIC_FASHION_PROMPT


@dataclass
class CandidateBox:
    """One candidate bounding box detected by Grounding DINO."""

    box: tuple[int, int, int, int]  # (x1, y1, x2, y2)
    score: float
    label: str
    area_ratio: float
    center_weight: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "CandidateBox":
        b = data["box"]
        return cls(
            box=(int(b[0]), int(b[1]), int(b[2]), int(b[3])),
            score=float(data["score"]),
            label=str(data["label"]),
            area_ratio=float(data["area_ratio"]),
            center_weight=float(data["center_weight"]),
        )


@dataclass
class DetectionResult:
    """Result of selecting & cropping a target region for a query image."""

    detected: bool
    box: tuple[int, int, int, int] | None  # (x1, y1, x2, y2) after padding
    raw_box: tuple[int, int, int, int] | None  # raw DINO box before padding
    score: float
    label: str
    prompt_used: str
    area_ratio: float  # cropped box area / full image area
    num_candidates: int
    latency_ms: float
    cropped_image: Image.Image


class GroundingDINODetector:
    """Zero-shot fashion object detector using Hugging Face Grounding DINO."""

    def __init__(
        self,
        model_id: str = DEFAULT_DINO_MODEL_ID,
        device: str | torch.device | None = None,
        box_threshold: float = 0.20,
        text_threshold: float = 0.18,
        padding_ratio: float = 0.04,
        input_size: tuple[int, int] = (320, 448),
    ) -> None:
        self.model_id = model_id
        self.box_threshold = box_threshold
        self.text_threshold = text_threshold
        self.padding_ratio = padding_ratio
        self.input_size = {"shortest_edge": input_size[0], "longest_edge": input_size[1]}

        if device is not None:
            self.device = torch.device(device)
        elif torch.cuda.is_available():
            self.device = torch.device("cuda")
        elif torch.backends.mps.is_available():
            self.device = torch.device("mps")
        else:
            self.device = torch.device("cpu")

        logger.info(f"Loading Grounding DINO '{self.model_id}' on device='{self.device}'...")
        self.processor = AutoProcessor.from_pretrained(self.model_id)
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(self.model_id).to(
            self.device
        )
        self.model.eval()
        logger.info("Grounding DINO ready.")

    @classmethod
    def create_crop_only_helper(cls, padding_ratio: float = 0.04) -> "GroundingDINODetector":
        """Create a lightweight instance without loading HF model weights (for cached-box E1/E2 runs)."""
        instance = cls.__new__(cls)
        instance.model_id = DEFAULT_DINO_MODEL_ID
        instance.box_threshold = 0.20
        instance.text_threshold = 0.18
        instance.padding_ratio = padding_ratio
        instance.input_size = {"shortest_edge": 320, "longest_edge": 448}
        instance.device = torch.device("cpu")
        instance.processor = None
        instance.model = None
        return instance

    def detect_candidates_batch(
        self,
        images: Sequence[Image.Image],
        *,
        prompt: str = GENERIC_FASHION_PROMPT,
    ) -> list[tuple[list[CandidateBox], float]]:
        """Run batched Grounding DINO forward pass and return candidate boxes per image."""
        if not images:
            return []

        rgb_imgs = [im.convert("RGB") for im in images]
        target_sizes = [(im.height, im.width) for im in rgb_imgs]
        text_prompts = [prompt] * len(rgb_imgs)

        t0 = time.perf_counter()
        inputs = self.processor(
            images=rgb_imgs,
            text=text_prompts,
            size=self.input_size,
            return_tensors="pt",
        ).to(self.device)
        with torch.inference_mode():
            outputs = self.model(**inputs)

        batch_results = self.processor.post_process_grounded_object_detection(
            outputs,
            inputs.input_ids,
            threshold=self.box_threshold,
            text_threshold=self.text_threshold,
            target_sizes=target_sizes,
        )
        per_img_latency_ms = ((time.perf_counter() - t0) * 1000.0) / len(rgb_imgs)

        out: list[tuple[list[CandidateBox], float]] = []
        for (height, width), res in zip(target_sizes, batch_results):
            full_area = max(1, width * height)
            boxes = res["boxes"].detach().cpu().tolist()
            scores = res["scores"].detach().cpu().tolist()
            labels = res.get("text_labels") or res.get("labels") or []

            candidates: list[CandidateBox] = []
            for raw_b, sc, lbl in zip(boxes, scores, labels):
                x1 = max(0, int(round(raw_b[0])))
                y1 = max(0, int(round(raw_b[1])))
                x2 = min(width, int(round(raw_b[2])))
                y2 = min(height, int(round(raw_b[3])))
                bw = max(0, x2 - x1)
                bh = max(0, y2 - y1)
                area_r = (bw * bh) / full_area
                if area_r < 0.025:
                    continue

                cx = (x1 + x2) / 2.0 / width
                cy = (y1 + y2) / 2.0 / height
                dist_from_center = ((cx - 0.5) ** 2 + (cy - 0.5) ** 2) ** 0.5
                # Penalize small boxes clipped at extreme top/bottom edge in generic mode
                edge_penalty = 0.70 if (cy > 0.84 or cy < 0.16) else 1.0
                center_w = max(0.5, (1.0 - 0.5 * dist_from_center) * edge_penalty)

                candidates.append(
                    CandidateBox(
                        box=(x1, y1, x2, y2),
                        score=round(float(sc), 4),
                        label=str(lbl).strip().lower(),
                        area_ratio=round(area_r, 4),
                        center_weight=round(center_w, 4),
                    )
                )
            out.append((candidates, round(per_img_latency_ms, 2)))
        return out

    def select_and_crop(
        self,
        image: Image.Image,
        candidates: Sequence[CandidateBox],
        *,
        mode: str = "generic",
        product_type: str | None = None,
        category: str | None = None,
        latency_ms: float = 0.0,
    ) -> DetectionResult:
        """Select the winning box for `generic` (E1a) or `guided` (E1b) and crop the image."""
        rgb_img = image.convert("RGB")
        width, height = rgb_img.size
        full_area = max(1, width * height)

        if not candidates:
            return DetectionResult(
                detected=False,
                box=None,
                raw_box=None,
                score=0.0,
                label="fallback_full_image",
                prompt_used=mode,
                area_ratio=1.0,
                num_candidates=0,
                latency_ms=latency_ms,
                cropped_image=rgb_img,
            )

        scored: list[tuple[float, CandidateBox]] = []
        if mode == "guided":
            pt_key = (product_type or "").strip().lower()
            cat_key = (category or "").strip().lower()
            target_keywords = _PRODUCT_TYPE_KEYWORDS.get(pt_key) or _CATEGORY_KEYWORDS.get(
                cat_key, ()
            )
            for c in candidates:
                lbl_match = any(kw in c.label for kw in target_keywords) if target_keywords else True
                # Avoid whole-person "dress tracksuit" box when looking for Tops or Bottoms
                is_whole_body_box = ("tracksuit" in c.label or "dress" in c.label) and c.area_ratio > 0.62
                if cat_key in ("tops", "bottoms") and is_whole_body_box:
                    lbl_match = False

                match_mult = 3.5 if lbl_match else 0.25
                cy = (c.box[1] + c.box[3]) / 2.0 / height
                pos_bonus = (
                    1.35
                    if (cat_key == "bottoms" and cy >= 0.45)
                    else (1.25 if (cat_key == "tops" and 0.20 <= cy <= 0.68) else 1.0)
                )
                rank_val = c.score * (c.area_ratio**0.25) * match_mult * pos_bonus
                scored.append((rank_val, c))
        else:
            # Generic (Blind) mode: pick the primary garment, avoiding whole-person box if a tighter garment box exists
            for c in candidates:
                is_whole_body_box = ("tracksuit" in c.label or "dress" in c.label) and c.area_ratio > 0.65
                whole_body_penalty = 0.65 if is_whole_body_box else 1.0
                rank_val = c.score * (c.area_ratio**0.40) * c.center_weight * whole_body_penalty
                scored.append((rank_val, c))

        scored.sort(key=lambda item: item[0], reverse=True)
        winner = scored[0][1]
        padded_box = self._pad_box(winner.box, width=width, height=height, pad_ratio=self.padding_ratio)
        px1, py1, px2, py2 = padded_box
        cropped = rgb_img.crop((px1, py1, px2, py2))
        padded_area_ratio = ((px2 - px1) * (py2 - py1)) / full_area

        return DetectionResult(
            detected=True,
            box=padded_box,
            raw_box=winner.box,
            score=winner.score,
            label=winner.label,
            prompt_used=mode if mode == "generic" else f"guided:{category}/{product_type}",
            area_ratio=round(padded_area_ratio, 4),
            num_candidates=len(candidates),
            latency_ms=latency_ms,
            cropped_image=cropped,
        )

    def detect_and_crop(
        self,
        image: Image.Image,
        *,
        prompt: str | None = None,
        mode: str = "generic",
        product_type: str | None = None,
        category: str | None = None,
    ) -> DetectionResult:
        """Convenience single-image detection + crop."""
        cands, lat = self.detect_candidates_batch([image], prompt=prompt or GENERIC_FASHION_PROMPT)[0]
        return self.select_and_crop(
            image,
            cands,
            mode=mode,
            product_type=product_type,
            category=category,
            latency_ms=lat,
        )

    @staticmethod
    def _pad_box(
        box: Sequence[int], *, width: int, height: int, pad_ratio: float
    ) -> tuple[int, int, int, int]:
        x1, y1, x2, y2 = box
        bw = x2 - x1
        bh = y2 - y1
        dx = int(round(bw * pad_ratio))
        dy = int(round(bh * pad_ratio))
        return (
            max(0, x1 - dx),
            max(0, y1 - dy),
            min(width, x2 + dx),
            min(height, y2 + dy),
        )

    @staticmethod
    def render_audit_preview(
        original: Image.Image, result: DetectionResult, *, target_info: str = ""
    ) -> Image.Image:
        """Render side-by-side [Original with Box] | [Cropped Region] for Manual Crop Validation."""
        orig_rgb = original.convert("RGB").copy()
        draw = ImageDraw.Draw(orig_rgb)
        if result.box is not None:
            x1, y1, x2, y2 = result.box
            line_w = max(3, int(min(orig_rgb.size) * 0.008))
            draw.rectangle([x1, y1, x2, y2], outline=(230, 35, 35), width=line_w)
            caption = f"{result.label} ({result.score:.2f})"
            if target_info:
                caption = f"Target: {target_info} | Pred: {caption}"
            draw.rectangle([x1, max(0, y1 - 24), min(orig_rgb.width, x1 + 420), y1], fill=(230, 35, 35))
            draw.text((x1 + 6, max(0, y1 - 20)), caption, fill=(255, 255, 255))

        target_h = 480
        orig_w = int(round(orig_rgb.width * (target_h / max(1, orig_rgb.height))))
        crop_rgb = result.cropped_image.convert("RGB")
        crop_w = int(round(crop_rgb.width * (target_h / max(1, crop_rgb.height))))

        orig_resized = orig_rgb.resize((max(1, orig_w), target_h), Image.Resampling.LANCZOS)
        crop_resized = crop_rgb.resize((max(1, crop_w), target_h), Image.Resampling.LANCZOS)

        canvas = Image.new("RGB", (orig_resized.width + crop_resized.width + 16, target_h), (245, 245, 245))
        canvas.paste(orig_resized, (0, 0))
        canvas.paste(crop_resized, (orig_resized.width + 16, 0))
        return canvas
