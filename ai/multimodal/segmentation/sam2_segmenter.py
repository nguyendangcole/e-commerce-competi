"""SAM 2.1 Tiny garment segmenter and studio-background cropper (E2 Stage-2).

Takes cached Grounding DINO bounding boxes (`E1_generic` / `E1_guided`), runs
`facebook/sam2.1-hiera-tiny` in FP16 with a single vision-encoder pass per image,
fills internal garment holes (e.g., open jackets over inner shirts), replaces
exterior background pixels with YODY studio grey `RGB(217, 217, 217)` (`#D9D9D9`),
and crops to the tight garment region.
"""
from __future__ import annotations

from dataclasses import dataclass
import logging
import time
from typing import Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import binary_closing, binary_fill_holes, binary_opening
import torch
import torch.nn.functional as F
from transformers import Sam2Model, Sam2Processor

from ai.multimodal.detection.grounding_dino import DetectionResult

logger = logging.getLogger("retail_system.ai.sam2_segmenter")

DEFAULT_SAM2_MODEL_ID = "facebook/sam2.1-hiera-tiny"
STUDIO_GREY_RGB = (217, 217, 217)


@dataclass
class SegmentationResult:
    """Result of SAM 2 garment segmentation + studio-grey background replacement."""

    segmented: bool
    box: tuple[int, int, int, int] | None
    mask_iou: float
    in_box_mask_ratio: float  # Fraction of pixels inside box belonging to garment mask
    full_image_mask_ratio: float  # Fraction of full image covered by garment mask
    sam2_latency_ms: float
    masked_crop_image: Image.Image
    binary_mask_crop: np.ndarray | None  # 2D bool mask matching det_result.cropped_image


class SAM2Segmenter:
    """Stage-2 Garment Segmenter powered by Hugging Face SAM 2.1 Tiny."""

    def __init__(
        self,
        model_id: str = DEFAULT_SAM2_MODEL_ID,
        device: str | torch.device | None = None,
        studio_bg_rgb: tuple[int, int, int] = STUDIO_GREY_RGB,
    ) -> None:
        self.model_id = model_id
        self.studio_bg_rgb = studio_bg_rgb
        self._bg_np = np.array(studio_bg_rgb, dtype=np.float32)

        if device is not None:
            self.device = torch.device(device)
        elif torch.cuda.is_available():
            self.device = torch.device("cuda")
        elif torch.backends.mps.is_available():
            self.device = torch.device("mps")
        else:
            self.device = torch.device("cpu")

        self.dtype = torch.float16 if self.device.type in ("mps", "cuda") else torch.float32

        logger.info(
            f"Loading SAM 2.1 Tiny '{self.model_id}' on device='{self.device}' (dtype={self.dtype})..."
        )
        self.processor = Sam2Processor.from_pretrained(self.model_id)
        self.model = Sam2Model.from_pretrained(self.model_id, torch_dtype=self.dtype).to(
            self.device
        )
        self.model.eval()
        logger.info("SAM 2.1 Tiny ready.")

    @staticmethod
    def _fill_garment_silhouette(mask_bool: np.ndarray) -> np.ndarray:
        """Clean speckles and fill internal holes at low resolution (~150x180, <0.4ms)."""
        cleaned = binary_opening(mask_bool, structure=np.ones((2, 2), dtype=bool))
        filled = binary_fill_holes(cleaned)
        eroded_thick = binary_opening(filled, structure=np.ones((4, 4), dtype=bool))
        row_left = np.maximum.accumulate(eroded_thick, axis=1)
        row_right = np.maximum.accumulate(eroded_thick[:, ::-1], axis=1)[:, ::-1]
        col_top = np.maximum.accumulate(eroded_thick, axis=0)
        col_bot = np.maximum.accumulate(eroded_thick[::-1, :], axis=0)[::-1, :]
        interior_bridge = (row_left & row_right) & (col_top & col_bot)
        combined = filled | interior_bridge
        return binary_closing(combined, structure=np.ones((3, 3), dtype=bool))

    def _build_masked_crop(
        self,
        det_res: DetectionResult,
        lowres_crop_masks: torch.Tensor,
        ious_3: Sequence[float],
        full_area: int,
        latency_ms: float,
    ) -> SegmentationResult:
        """Convert 3 low-res cropped SAM 2 masks [3, mh, mw] into a full-res studio-grey masked crop."""
        if not det_res.detected or det_res.box is None or lowres_crop_masks.numel() == 0:
            return SegmentationResult(
                segmented=False,
                box=None,
                mask_iou=0.0,
                in_box_mask_ratio=1.0,
                full_image_mask_ratio=1.0,
                sam2_latency_ms=latency_ms,
                masked_crop_image=det_res.cropped_image,
                binary_mask_crop=None,
            )

        crop_np = np.asarray(det_res.cropped_image.convert("RGB"), dtype=np.float32)
        ch, cw = crop_np.shape[:2]

        best_i = 0
        best_score = -1.0
        for i in range(3):
            fill_r = float((lowres_crop_masks[i] > 0.0).float().mean())
            sc = float(ious_3[i]) * (max(0.05, fill_r) ** 0.35) * (0.2 if fill_r < 0.22 else 1.0)
            if sc > best_score:
                best_score = sc
                best_i = i

        # Combine hierarchy masks at low-res (~150x180) and fill interior holes (0.3ms!)
        m_union_low = (
            (lowres_crop_masks[0] > 0.0)
            | (lowres_crop_masks[best_i] > 0.0)
            | (lowres_crop_masks[2] > 0.0)
        ).numpy()
        m_sil_low = self._fill_garment_silhouette(m_union_low)

        in_box_ratio = float(m_sil_low.mean()) if m_sil_low.size > 0 else 1.0
        if in_box_ratio < 0.12:
            return SegmentationResult(
                segmented=False,
                box=det_res.box,
                mask_iou=round(float(ious_3[best_i]), 4),
                in_box_mask_ratio=round(in_box_ratio, 4),
                full_image_mask_ratio=det_res.area_ratio,
                sam2_latency_ms=round(latency_ms, 2),
                masked_crop_image=det_res.cropped_image,
                binary_mask_crop=None,
            )

        # Upsample 1-channel low-res mask to full crop size (ch, cw) with bilinear feathering
        low_t = torch.from_numpy(m_sil_low.astype(np.float32))[None, None, :, :]
        alpha_t = F.interpolate(low_t, size=(ch, cw), mode="bilinear", align_corners=False)[0, 0]
        alpha_np = alpha_t.numpy()
        m_sil_full = alpha_np >= 0.5

        alpha_3d = alpha_np[..., None]
        composited_np = (crop_np * alpha_3d + self._bg_np * (1.0 - alpha_3d)).astype(np.uint8)
        masked_pil = Image.fromarray(composited_np)

        # Refine bounding box slightly around the non-empty garment mask
        ys, xs = np.where(m_sil_full)
        if len(xs) > 20 and len(ys) > 20:
            pad_x = max(4, int((xs.max() - xs.min()) * 0.03))
            pad_y = max(4, int((ys.max() - ys.min()) * 0.03))
            tx1 = max(0, int(xs.min()) - pad_x)
            ty1 = max(0, int(ys.min()) - pad_y)
            tx2 = min(cw, int(xs.max()) + pad_x)
            ty2 = min(ch, int(ys.max()) + pad_y)
            masked_pil = masked_pil.crop((tx1, ty1, tx2, ty2))

        full_mask_ratio = float(m_sil_full.sum()) / max(1, full_area)

        return SegmentationResult(
            segmented=True,
            box=det_res.box,
            mask_iou=round(float(ious_3[best_i]), 4),
            in_box_mask_ratio=round(in_box_ratio, 4),
            full_image_mask_ratio=round(full_mask_ratio, 4),
            sam2_latency_ms=round(latency_ms, 2),
            masked_crop_image=masked_pil,
            binary_mask_crop=m_sil_full,
        )

    @staticmethod
    def _slice_lowres_mask(
        mask_3_256: torch.Tensor,
        box: tuple[int, int, int, int] | None,
        width: int,
        height: int,
    ) -> torch.Tensor:
        if box is None:
            return torch.empty(0)
        px1, py1, px2, py2 = box
        mh, mw = mask_3_256.shape[-2:]
        mx1 = max(0, int(round(px1 * mw / max(1, width))))
        my1 = max(0, int(round(py1 * mh / max(1, height))))
        mx2 = min(mw, max(mx1 + 1, int(round(px2 * mw / max(1, width)))))
        my2 = min(mh, max(my1 + 1, int(round(py2 * mh / max(1, height)))))
        return mask_3_256[:, my1:my2, mx1:mx2]

    def segment_single_batch(
        self,
        items: Sequence[tuple[Image.Image, DetectionResult]],
    ) -> list[SegmentationResult]:
        """Run a batched SAM 2 forward pass with ONLY 1 box per image (50% less decoder/CPU load)."""
        if not items:
            return []

        rgb_imgs: list[Image.Image] = []
        sizes: list[tuple[int, int]] = []
        batched_boxes: list[list[list[int]]] = []

        for img, det in items:
            rgb = img.convert("RGB")
            rgb_imgs.append(rgb)
            w, h = rgb.size
            sizes.append((h, w))
            b = det.raw_box or det.box or (0, 0, w, h)
            batched_boxes.append([list(b)])

        t0 = time.perf_counter()
        inputs = self.processor(
            images=rgb_imgs,
            input_boxes=batched_boxes,
            return_tensors="pt",
        ).to(self.device, dtype=self.dtype)

        with torch.inference_mode():
            outputs = self.model(**inputs, multimask_output=True)
            pred_masks_cpu = outputs.pred_masks.float().cpu()  # [B, 1, 3, 256, 256]
            ious_batch = outputs.iou_scores.float().cpu().tolist()  # [B, 1, 3]

        per_img_lat = ((time.perf_counter() - t0) * 1000.0) / len(items)
        results: list[SegmentationResult] = []

        for idx, ((_, det), (height, width)) in enumerate(zip(items, sizes)):
            full_area = max(1, width * height)
            low_0 = self._slice_lowres_mask(pred_masks_cpu[idx, 0], det.box, width, height)
            res = self._build_masked_crop(
                det, low_0, ious_batch[idx][0], full_area, per_img_lat
            )
            results.append(res)

        return results

    def segment_pairs_batch(
        self,
        items: Sequence[tuple[Image.Image, DetectionResult, DetectionResult]],
    ) -> list[tuple[SegmentationResult, SegmentationResult]]:
        """Run a batched SAM 2 forward pass for multiple images (each with generic + guided box)."""
        if not items:
            return []

        rgb_imgs: list[Image.Image] = []
        sizes: list[tuple[int, int]] = []
        batched_boxes: list[list[list[int]]] = []

        for img, det_gen, det_gui in items:
            rgb = img.convert("RGB")
            rgb_imgs.append(rgb)
            w, h = rgb.size
            sizes.append((h, w))

            b_gen = det_gen.raw_box or det_gen.box or (0, 0, w, h)
            b_gui = det_gui.raw_box or det_gui.box or b_gen
            batched_boxes.append([list(b_gen), list(b_gui)])

        t0 = time.perf_counter()
        inputs = self.processor(
            images=rgb_imgs,
            input_boxes=batched_boxes,
            return_tensors="pt",
        ).to(self.device, dtype=self.dtype)

        with torch.inference_mode():
            outputs = self.model(**inputs, multimask_output=True)
            pred_masks_cpu = outputs.pred_masks.float().cpu()  # [B, 2, 3, 256, 256]
            ious_batch = outputs.iou_scores.float().cpu().tolist()  # [B, 2, 3]

        per_img_lat = ((time.perf_counter() - t0) * 1000.0) / len(items)
        results: list[tuple[SegmentationResult, SegmentationResult]] = []

        for idx, ((_, det_gen, det_gui), (height, width)) in enumerate(zip(items, sizes)):
            full_area = max(1, width * height)
            same_box = (det_gen.raw_box == det_gui.raw_box) and (det_gen.box == det_gui.box)

            if same_box:
                low_0 = self._slice_lowres_mask(pred_masks_cpu[idx, 0], det_gen.box, width, height)
                res_gen = self._build_masked_crop(
                    det_gen, low_0, ious_batch[idx][0], full_area, per_img_lat
                )
                res_gui = SegmentationResult(
                    segmented=res_gen.segmented,
                    box=det_gui.box,
                    mask_iou=res_gen.mask_iou,
                    in_box_mask_ratio=res_gen.in_box_mask_ratio,
                    full_image_mask_ratio=res_gen.full_image_mask_ratio,
                    sam2_latency_ms=res_gen.sam2_latency_ms,
                    masked_crop_image=res_gen.masked_crop_image,
                    binary_mask_crop=res_gen.binary_mask_crop,
                )
                results.append((res_gen, res_gui))
            else:
                low_0 = self._slice_lowres_mask(pred_masks_cpu[idx, 0], det_gen.box, width, height)
                low_1 = self._slice_lowres_mask(pred_masks_cpu[idx, 1], det_gui.box, width, height)
                half_lat = per_img_lat / 2.0
                res_gen = self._build_masked_crop(
                    det_gen, low_0, ious_batch[idx][0], full_area, half_lat
                )
                res_gui = self._build_masked_crop(
                    det_gui, low_1, ious_batch[idx][1], full_area, half_lat
                )
                results.append((res_gen, res_gui))

        return results

    @staticmethod
    def render_audit_preview(
        original: Image.Image,
        det_res: DetectionResult,
        seg_res: SegmentationResult,
        *,
        target_info: str = "",
    ) -> Image.Image:
        """Render 3-panel [Original + Box + Mask Overlay] | [E1 Box Crop] | [E2 SAM 2 Mask Crop (#D9D9D9)]."""
        orig_rgb = original.convert("RGB").copy()

        # Overlay translucent green mask inside the padded box on Panel 1
        if det_res.box is not None and seg_res.binary_mask_crop is not None:
            px1, py1, px2, py2 = det_res.box
            orig_np = np.asarray(orig_rgb, dtype=np.float32).copy()
            sub = orig_np[py1:py2, px1:px2]
            m = seg_res.binary_mask_crop
            if sub.shape[:2] == m.shape[:2]:
                green = np.array([30.0, 210.0, 95.0], dtype=np.float32)
                sub[m] = sub[m] * 0.68 + green * 0.32
                orig_np[py1:py2, px1:px2] = sub
                orig_rgb = Image.fromarray(orig_np.astype(np.uint8))

        draw = ImageDraw.Draw(orig_rgb)
        if det_res.box is not None:
            x1, y1, x2, y2 = det_res.box
            line_w = max(3, int(min(orig_rgb.size) * 0.008))
            draw.rectangle([x1, y1, x2, y2], outline=(230, 35, 35), width=line_w)
            caption = (
                f"{det_res.label} (DINO:{det_res.score:.2f} | SAM2 IoU:{seg_res.mask_iou:.2f} | "
                f"Fill:{seg_res.in_box_mask_ratio*100:.0f}%)"
            )
            if target_info:
                caption = f"{target_info} -> {caption}"
            draw.rectangle(
                [x1, max(0, y1 - 26), min(orig_rgb.width, x1 + 620), y1],
                fill=(25, 115, 65),
            )
            draw.text((x1 + 6, max(0, y1 - 22)), caption, fill=(255, 255, 255))

        target_h = 460
        p1_w = int(round(orig_rgb.width * (target_h / max(1, orig_rgb.height))))
        e1_rgb = det_res.cropped_image.convert("RGB")
        p2_w = int(round(e1_rgb.width * (target_h / max(1, e1_rgb.height))))
        e2_rgb = seg_res.masked_crop_image.convert("RGB")
        p3_w = int(round(e2_rgb.width * (target_h / max(1, e2_rgb.height))))

        p1 = orig_rgb.resize((max(1, p1_w), target_h), Image.Resampling.LANCZOS)
        p2 = e1_rgb.resize((max(1, p2_w), target_h), Image.Resampling.LANCZOS)
        p3 = e2_rgb.resize((max(1, p3_w), target_h), Image.Resampling.LANCZOS)

        gap = 14
        header_h = 30
        total_w = p1.width + p2.width + p3.width + gap * 2
        canvas = Image.new("RGB", (total_w, target_h + header_h), (242, 242, 242))
        cdraw = ImageDraw.Draw(canvas)

        cdraw.rectangle([0, 0, p1.width, header_h], fill=(45, 45, 45))
        cdraw.text((8, 7), "1. Original + DINO Box + SAM 2 Mask", fill=(255, 255, 255))

        x2_off = p1.width + gap
        cdraw.rectangle([x2_off, 0, x2_off + p2.width, header_h], fill=(180, 50, 40))
        cdraw.text((x2_off + 8, 7), "2. E1: Grounding DINO Box Crop", fill=(255, 255, 255))

        x3_off = x2_off + p2.width + gap
        cdraw.rectangle([x3_off, 0, x3_off + p3.width, header_h], fill=(25, 120, 65))
        cdraw.text((x3_off + 8, 7), "3. E2: SAM 2 Mask Crop (#D9D9D9)", fill=(255, 255, 255))

        canvas.paste(p1, (0, header_h))
        canvas.paste(p2, (x2_off, header_h))
        canvas.paste(p3, (x3_off, header_h))
        return canvas
