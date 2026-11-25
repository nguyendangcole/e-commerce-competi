"""YODY Empirical Benchmark: E0 (Full Image) vs E1 (Grounding DINO) vs E2 (DINO + SAM 2.1 Tiny).

Supports:
  - Split selection:
      * `model`    (Happy Case — `ảnh model/`, 815 SKUs, 7,295 images)
      * `feedback` (Worst Case — `ảnh feedback/`, 79 SKUs, 1,987 images)
  - Experiments:
      * `E0`: Full Image -> FashionSigLIP -> Qdrant MaxSim (`group_by="sku"`)
      * `E1_generic` (`E1a`): Grounding DINO (Generic/Blind) -> Box Crop -> FashionSigLIP -> Qdrant MaxSim
      * `E1_guided`  (`E1b`): Grounding DINO (Category-Guided) -> Box Crop -> FashionSigLIP -> Qdrant MaxSim
      * `E2_generic` (`E2a`): Cached DINO (Generic) -> SAM 2.1 Tiny Mask (#D9D9D9) -> FashionSigLIP -> Qdrant MaxSim
      * `E2_guided`  (`E2b`): Cached DINO (Guided)  -> SAM 2.1 Tiny Mask (#D9D9D9) -> FashionSigLIP -> Qdrant MaxSim
  - Low-Thermal E2 Mode:
      * Reads cached Grounding DINO boxes from `evaluation/reports/yody_dino_boxes_<split>.json` without loading DINO.
      * Runs a unified single vision-encoder pass per image in `SAM2Segmenter.segment_pair` (FP16) for both
        `E2_generic` and `E2_guided`, and shares the FashionSigLIP + Qdrant query whenever both modes select the same box.
      * Sleeps `0.2s` and clears MPS cache every 20 images to keep Apple Silicon temperatures low.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
import gc
import json
import logging
import math
from pathlib import Path
import sys
import time
from typing import Any
import unicodedata

from PIL import Image
import torch

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.multimodal.detection.grounding_dino import CandidateBox, GroundingDINODetector
from ai.multimodal.segmentation.sam2_segmenter import SAM2Segmenter, SegmentationResult
from backend.app.core.config import get_settings
from backend.app.services.embedding_service import build_embedding_service
from database.vector.product_repository import ProductVectorRepository
from database.vector.qdrant_client import get_qdrant_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("eval_yody_experiments")

DEFAULT_YODY_DIR = Path("/Users/nguyencolece/Downloads/ảnh tải")
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def resolve_unicode_subdir(parent: Path, target_name: str) -> Path:
    target_nfc = unicodedata.normalize("NFC", target_name)
    for child in parent.iterdir():
        if unicodedata.normalize("NFC", child.name) == target_nfc:
            return child
    return parent / target_name


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="YODY Retrieval Benchmark (E0 vs E1 vs E2)")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=DEFAULT_YODY_DIR,
        help="Root directory of YODY dataset.",
    )
    parser.add_argument(
        "--split",
        choices=["model", "feedback"],
        default="model",
        help="Query split to evaluate: 'model' (Happy Case) or 'feedback' (Worst Case).",
    )
    parser.add_argument(
        "--experiments",
        type=str,
        default="E0,E1_generic,E1_guided",
        help="Comma-separated list of experiments: E0,E1_generic,E1_guided,E2_generic,E2_guided",
    )
    parser.add_argument(
        "--samples-per-sku",
        type=int,
        default=1,
        help="Max query images per SKU (0 for ALL images in the split, 1 for 1 primary image per SKU).",
    )
    parser.add_argument(
        "--max-skus",
        type=int,
        default=None,
        help="Limit number of SKUs evaluated (None for all SKUs in split).",
    )
    parser.add_argument(
        "--dino-batch-size",
        type=int,
        default=8,
        help="Batch size for Grounding DINO candidate detection.",
    )
    parser.add_argument(
        "--preview-count",
        type=int,
        default=50,
        help="Number of side-by-side Sanity Check images to save for Manual Validation.",
    )
    parser.add_argument(
        "--low-thermal-sleep",
        type=float,
        default=0.20,
        help="Seconds to sleep every 20 images during E2 to keep thermal load low.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=PROJECT_ROOT / "evaluation" / "reports",
        help="Directory to store reports, classified CSVs, cached boxes, and sanity-check previews.",
    )
    return parser.parse_args()


def load_catalog_metadata(csv_path: Path) -> dict[str, dict[str, str]]:
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        return {row["sku"].strip(): row for row in csv.DictReader(f) if row.get("sku")}


def collect_split_queries(
    split_dir: Path,
    *,
    samples_per_sku: int = 0,
    max_skus: int | None = None,
) -> list[tuple[str, Path]]:
    sku_dirs = [
        d for d in sorted(split_dir.iterdir()) if d.is_dir() and not d.name.startswith(".")
    ]
    if max_skus:
        sku_dirs = sku_dirs[:max_skus]

    queries: list[tuple[str, Path]] = []
    for sku_dir in sku_dirs:
        sku = sku_dir.name
        imgs = [
            p
            for p in sorted(sku_dir.iterdir())
            if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith(".")
        ]
        if not imgs:
            continue
        selected = imgs[:samples_per_sku] if samples_per_sku > 0 else imgs
        for img_path in selected:
            queries.append((sku, img_path))
    return queries


def compute_retrieval_metrics(
    records: list[dict[str, Any]],
) -> dict[str, Any]:
    total = max(1, len(records))
    hit1 = sum(1 for r in records if r["rank"] == 1)
    hit3 = sum(1 for r in records if 1 <= r["rank"] <= 3)
    hit5 = sum(1 for r in records if 1 <= r["rank"] <= 5)

    mrr5 = sum((1.0 / r["rank"]) if 1 <= r["rank"] <= 5 else 0.0 for r in records) / total
    ndcg5 = (
        sum((1.0 / math.log2(r["rank"] + 1)) if 1 <= r["rank"] <= 5 else 0.0 for r in records)
        / total
    )

    by_sku: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_category: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in records:
        by_sku[r["target_sku"]].append(r)
        by_category[r.get("target_category") or "Unknown"].append(r)

    macro_hit1 = (
        sum(
            sum(1 for item in items if item["rank"] == 1) / len(items)
            for items in by_sku.values()
        )
        / max(1, len(by_sku))
    )
    macro_hit5 = (
        sum(
            sum(1 for item in items if 1 <= item["rank"] <= 5) / len(items)
            for items in by_sku.values()
        )
        / max(1, len(by_sku))
    )

    avg_latency = sum(r["total_latency_ms"] for r in records) / total
    detected_count = sum(1 for r in records if r.get("detected", True))
    avg_area_ratio = sum(r.get("area_ratio", 1.0) for r in records) / total
    avg_in_box_mask_ratio = sum(r.get("in_box_mask_ratio", 1.0) for r in records) / total
    avg_mask_iou = sum(r.get("mask_iou", 1.0) for r in records) / total
    cross_cat_errors = sum(
        1
        for r in records
        if r["rank"] != 1
        and r.get("target_product_type")
        and r.get("pred_top1_product_type")
        and r["target_product_type"] != r["pred_top1_product_type"]
    )

    category_breakdown: dict[str, dict[str, Any]] = {}
    for cat, items in sorted(by_category.items(), key=lambda x: -len(x[1])):
        c_total = len(items)
        c_hit1 = sum(1 for r in items if r["rank"] == 1)
        c_hit5 = sum(1 for r in items if 1 <= r["rank"] <= 5)
        c_mrr5 = sum((1.0 / r["rank"]) if 1 <= r["rank"] <= 5 else 0.0 for r in items) / c_total
        category_breakdown[cat] = {
            "queries": c_total,
            "hit_at_1_count": c_hit1,
            "fail_at_1_count": c_total - c_hit1,
            "hit_at_1": round(c_hit1 / c_total * 100, 2),
            "hit_at_5": round(c_hit5 / c_total * 100, 2),
            "mrr_at_5": round(c_mrr5, 4),
        }

    return {
        "total_queries": len(records),
        "total_skus": len(by_sku),
        "correct_top1_count": hit1,
        "correct_top5_count": hit5,
        "failed_top1_count": len(records) - hit1,
        "failed_top5_count": len(records) - hit5,
        "cross_type_fail_count": cross_cat_errors,
        "micro_hit_at_1": round(hit1 / total * 100, 2),
        "micro_hit_at_3": round(hit3 / total * 100, 2),
        "micro_hit_at_5": round(hit5 / total * 100, 2),
        "macro_hit_at_1": round(macro_hit1 * 100, 2),
        "macro_hit_at_5": round(macro_hit5 * 100, 2),
        "mrr_at_5": round(mrr5, 4),
        "ndcg_at_5": round(ndcg5, 4),
        "detection_coverage_rate": round(detected_count / total * 100, 2),
        "fallback_rate": round((total - detected_count) / total * 100, 2),
        "avg_box_area_ratio": round(avg_area_ratio * 100, 2),
        "background_removed_ratio": round((1.0 - avg_area_ratio) * 100, 2),
        "avg_in_box_mask_ratio": round(avg_in_box_mask_ratio * 100, 2),
        "avg_mask_iou": round(avg_mask_iou, 4),
        "avg_latency_ms": round(avg_latency, 2),
        "by_category": category_breakdown,
    }


def write_experiment_outputs(
    exp_dir: Path,
    exp: str,
    split: str,
    records: list[dict[str, Any]],
    metrics: dict[str, Any],
) -> None:
    exp_dir.mkdir(parents=True, exist_ok=True)
    prefix = f"{exp.lower()}_{split}"

    all_csv = exp_dir / f"{prefix}_all.csv"
    correct_top1_csv = exp_dir / f"{prefix}_correct_top1.csv"
    correct_top5_csv = exp_dir / f"{prefix}_correct_top5.csv"
    failed_top1_csv = exp_dir / f"{prefix}_failed_top1.csv"
    failed_top5_csv = exp_dir / f"{prefix}_failed_top5.csv"

    if records:
        fieldnames = list(records[0].keys())
        with open(all_csv, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, fieldnames=fieldnames)
            w.writeheader()
            w.writerows(records)

        correct_1 = [r for r in records if r["is_correct_top1"] == "CORRECT"]
        failed_1 = [r for r in records if r["is_correct_top1"] == "FAIL"]
        correct_5 = [r for r in records if r["is_correct_top5"] == "CORRECT"]
        failed_5 = [r for r in records if r["is_correct_top5"] == "FAIL"]

        for path, rows in [
            (correct_top1_csv, correct_1),
            (failed_top1_csv, failed_1),
            (correct_top5_csv, correct_5),
            (failed_top5_csv, failed_5),
        ]:
            with open(path, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=fieldnames)
                w.writeheader()
                w.writerows(rows)

    summary_json = exp_dir / f"{prefix}_summary.json"
    with open(summary_json, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2, ensure_ascii=False)

    summary_md = exp_dir / f"{prefix}_summary.md"
    lines = [
        f"# Báo cáo Thực nghiệm `{exp}` trên Tập `{split}` (YODY Dataset)",
        "",
        "## 1. Tổng quan Kết quả (Overall Retrieval Metrics)",
        "",
        "| Chỉ số (Metric) | Giá trị | Ghi chú |",
        "| :--- | :---: | :--- |",
        f"| **Tổng số ảnh truy vấn (Total Queries)** | **{metrics['total_queries']}** | Trên **{metrics['total_skus']}** SKUs |",
        f"| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **{metrics['correct_top1_count']}** | Tương đương **Hit@1 = {metrics['micro_hit_at_1']}%** |",
        f"| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **{metrics['failed_top1_count']}** | Trong đó nhầm chéo loại trang phục: **{metrics['cross_type_fail_count']}** ảnh |",
        f"| **Micro Hit@1 (Top-1 Accuracy)** | **{metrics['micro_hit_at_1']}%** | Đúng ngay vị trí đầu tiên |",
        f"| **Micro Hit@3 (Recall@3)** | **{metrics['micro_hit_at_3']}%** | Đúng trong Top 3 |",
        f"| **Micro Hit@5 (Recall@5)** | **{metrics['micro_hit_at_5']}%** | Đúng trong Top 5 ({metrics['correct_top5_count']} ảnh) |",
        f"| **Macro Hit@1 (Balanced per SKU)** | **{metrics['macro_hit_at_1']}%** | Trung bình đều giữa các SKU |",
        f"| **Macro Hit@5 (Balanced per SKU)** | **{metrics['macro_hit_at_5']}%** | Trung bình đều giữa các SKU |",
        f"| **MRR@5 (Mean Reciprocal Rank)** | **{metrics['mrr_at_5']}** | Thang điểm 0..1 |",
        f"| **nDCG@5** | **{metrics['ndcg_at_5']}** | Thang điểm 0..1 |",
        f"| **Detection/Segmentation Coverage Rate** | **{metrics['detection_coverage_rate']}%** | Fallback: {metrics['fallback_rate']}% |",
        f"| **Background Removed Ratio** | **{metrics['background_removed_ratio']}%** | Diện tích giữ lại: {metrics['avg_box_area_ratio']}% (In-box Mask Fill: {metrics['avg_in_box_mask_ratio']}%) |",
        f"| **Latency trung bình** | **{metrics['avg_latency_ms']} ms/ảnh** | Tổng thời gian xử lý |",
        "",
        "## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)",
        "",
        "| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for cat, cm in metrics["by_category"].items():
        lines.append(
            f"| **{cat}** | {cm['queries']} | {cm['hit_at_1_count']} | {cm['fail_at_1_count']} | "
            f"**{cm['hit_at_1']}%** | {cm['hit_at_5']}% | {cm['mrr_at_5']} |"
        )

    lines.extend(
        [
            "",
            "## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail",
            "",
            f"- Toàn bộ kết quả (`{metrics['total_queries']}` ảnh): `{all_csv.name}`",
            f"- Ảnh dự đoán **ĐÚNG Top-1** (`{metrics['correct_top1_count']}` ảnh): `{correct_top1_csv.name}`",
            f"- Ảnh dự đoán **SAI Top-1** (`{metrics['failed_top1_count']}` ảnh): `{failed_top1_csv.name}`",
            f"- Ảnh dự đoán **ĐÚNG trong Top-5** (`{metrics['correct_top5_count']}` ảnh): `{correct_top5_csv.name}`",
            f"- Ảnh dự đoán **SAI ngoài Top-5** (`{metrics['failed_top5_count']}` ảnh): `{failed_top5_csv.name}`",
        ]
    )
    summary_md.write_text("\n".join(lines) + "\n", encoding="utf-8")


def ensure_dino_candidates_cache(
    detector: GroundingDINODetector | None,
    queries: list[tuple[str, Path]],
    cache_path: Path,
    batch_size: int = 8,
) -> dict[str, dict[str, Any]]:
    """Load or compute Grounding DINO candidate boxes for all query images."""
    cached: dict[str, dict[str, Any]] = {}
    if cache_path.exists():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf-8"))
            logger.info(f"Loaded {len(cached)} cached DINO detections from {cache_path}")
        except Exception as e:
            logger.warning(f"Could not read cache {cache_path}: {e}")

    missing = [(sku, p) for sku, p in queries if p.name not in cached]
    if not missing:
        return cached

    if detector is None or detector.model is None:
        logger.info("Initializing GroundingDINODetector for missing cache entries...")
        detector = GroundingDINODetector()

    from concurrent.futures import ThreadPoolExecutor

    def _load_rgb(p: Path) -> Image.Image:
        with Image.open(p) as im:
            return im.convert("RGB")

    logger.info(
        f"Running Grounding DINO candidate detection on {len(missing)} images (batch_size={batch_size})..."
    )
    t_start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i in range(0, len(missing), batch_size):
            chunk = missing[i : i + batch_size]
            pil_imgs = list(pool.map(lambda item: _load_rgb(item[1]), chunk))

            batch_outs = detector.detect_candidates_batch(pil_imgs)
            for (sku, p), (cands, lat_ms) in zip(chunk, batch_outs):
                cached[p.name] = {
                    "sku": sku,
                    "image": p.name,
                    "latency_ms": lat_ms,
                    "candidates": [c.to_dict() for c in cands],
                }

            done = min(i + batch_size, len(missing))
            if done % 160 == 0 or done == len(missing):
                cache_path.write_text(
                    json.dumps(cached, indent=2, ensure_ascii=False), encoding="utf-8"
                )
                cov = (
                    sum(1 for v in cached.values() if v.get("candidates"))
                    / max(1, len(cached))
                    * 100
                )
                elapsed = time.perf_counter() - t_start
                rate = done / max(0.1, elapsed)
                eta_min = (len(missing) - done) / max(0.1, rate) / 60.0
                logger.info(
                    f"[DINO Stage-1 | {done}/{len(missing)}] Total Cached={len(cached)} | "
                    f"Coverage={cov:.2f}% | Speed={rate:.1f} img/s | ETA={eta_min:.1f} min"
                )

    return cached


def _build_record(
    *,
    img_path: Path,
    sku: str,
    prod_type: str,
    category: str,
    prod_name: str,
    hits: list[Any],
    detected: bool,
    box_coords: tuple[int, int, int, int] | None,
    det_label: str,
    det_score: float,
    area_ratio: float,
    in_box_mask_ratio: float,
    mask_iou: float,
    det_latency: float,
    sam2_latency: float,
    retr_latency: float,
) -> dict[str, Any]:
    rank = 0
    top5_skus = []
    for r_idx, h in enumerate(hits, start=1):
        h_sku = str(h.payload.get("sku", ""))
        top5_skus.append(h_sku)
        if h_sku == sku and rank == 0:
            rank = r_idx

    top1_hit = hits[0] if hits else None
    pred_top1_sku = str(top1_hit.payload.get("sku", "")) if top1_hit else ""
    pred_top1_type = str(top1_hit.payload.get("product_type", "")) if top1_hit else ""
    pred_top1_view = str(top1_hit.payload.get("view_id", "")) if top1_hit else ""
    pred_top1_score = round(top1_hit.score, 4) if top1_hit else 0.0

    is_correct_top1 = "CORRECT" if rank == 1 else "FAIL"
    is_correct_top5 = "CORRECT" if 1 <= rank <= 5 else "FAIL"
    status_detail = (
        "CORRECT_TOP1"
        if rank == 1
        else (f"CORRECT_TOP{rank}" if 1 < rank <= 5 else "FAIL_OUTSIDE_TOP5")
    )
    total_latency = det_latency + sam2_latency + retr_latency

    return {
        "image_name": img_path.name,
        "image_path": str(img_path),
        "target_sku": sku,
        "target_product_type": prod_type,
        "target_category": category,
        "target_product_name": prod_name,
        "is_correct_top1": is_correct_top1,
        "is_correct_top5": is_correct_top5,
        "status_detail": status_detail,
        "rank": rank,
        "pred_top1_sku": pred_top1_sku,
        "pred_top1_product_type": pred_top1_type,
        "pred_top1_matched_view": pred_top1_view,
        "pred_top1_score": pred_top1_score,
        "pred_top5_skus": "|".join(top5_skus),
        "detected": detected,
        "box": json.dumps(box_coords) if box_coords else "",
        "det_label": det_label,
        "det_score": det_score,
        "area_ratio": area_ratio,
        "in_box_mask_ratio": in_box_mask_ratio,
        "mask_iou": mask_iou,
        "det_latency_ms": round(det_latency, 2),
        "sam2_latency_ms": round(sam2_latency, 2),
        "retr_latency_ms": round(retr_latency, 2),
        "total_latency_ms": round(total_latency, 2),
    }


def run_unified_e2_pass(
    *,
    queries: list[tuple[str, Path]],
    catalog: dict[str, dict[str, str]],
    dino_cache: dict[str, dict[str, Any]],
    crop_helper: GroundingDINODetector,
    segmenter: SAM2Segmenter,
    embedder: Any,
    repo: ProductVectorRepository,
    run_generic: bool,
    run_guided: bool,
    args: argparse.Namespace,
    suffix: str,
) -> dict[str, dict[str, Any]]:
    """Run E2_generic and/or E2_guided in a single Low-Thermal pass over queries."""
    torch.set_num_threads(2)

    records_gen: list[dict[str, Any]] = []
    records_gui: list[dict[str, Any]] = []
    sanity_gen: list[dict[str, Any]] = []
    sanity_gui: list[dict[str, Any]] = []
    seen_preview_skus_gen: set[str] = set()
    seen_preview_skus_gui: set[str] = set()

    gen_dir = args.output_dir / f"yody_{args.split}_e2_generic_{suffix}_results"
    gui_dir = args.output_dir / f"yody_{args.split}_e2_guided_{suffix}_results"
    gen_prev_dir = gen_dir / "sam2_sanity_check_previews"
    gui_prev_dir = gui_dir / "sam2_sanity_check_previews"

    if run_generic:
        gen_dir.mkdir(parents=True, exist_ok=True)
        if args.preview_count > 0:
            gen_prev_dir.mkdir(parents=True, exist_ok=True)
    if run_guided:
        gui_dir.mkdir(parents=True, exist_ok=True)
        if args.preview_count > 0:
            gui_prev_dir.mkdir(parents=True, exist_ok=True)

    # Load existing checkpoints if resuming
    ckpt_gui_path = gui_dir / "e2_guided_checkpoint.jsonl"
    done_gui_names: set[str] = set()
    if run_guided and not run_generic and ckpt_gui_path.exists():
        with open(ckpt_gui_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                row = json.loads(line)
                records_gui.append(row)
                done_gui_names.add(row["image_name"])
        logger.info(
            f"Resumed {len(records_gui)} completed E2_guided records from {ckpt_gui_path}"
        )

    pending_queries = [
        (sku, p) for sku, p in queries if p.name not in done_gui_names
    ]
    t_start = time.perf_counter()
    shared_box_count = 0
    sam2_batch_size = 2
    newly_processed = 0

    for batch_start in range(0, len(pending_queries), sam2_batch_size):
        chunk = pending_queries[batch_start : batch_start + sam2_batch_size]

        if run_guided and not run_generic:
            # Fast single-branch E2b (Guided) mode: 1 box per image, 50% less GPU/CPU load
            single_items: list[tuple[Image.Image, Any]] = []
            single_meta: list[tuple[str, Path, str, str, str, float]] = []

            for sku, img_path in chunk:
                meta = catalog.get(sku, {})
                prod_type = meta.get("product_type", "")
                category = meta.get("category", "")
                prod_name = meta.get("product_name", "")

                with Image.open(img_path) as im:
                    pil_img = im.convert("RGB")

                entry = dino_cache.get(img_path.name, {})
                cands = [CandidateBox.from_dict(c) for c in entry.get("candidates", [])]
                det_latency = float(entry.get("latency_ms", 0.0))

                det_gui = crop_helper.select_and_crop(
                    pil_img,
                    cands,
                    mode="guided",
                    product_type=prod_type,
                    category=category,
                    latency_ms=det_latency,
                )
                single_items.append((pil_img, det_gui))
                single_meta.append((sku, img_path, prod_type, category, prod_name, det_latency))

            seg_results = segmenter.segment_single_batch(single_items)

            with open(ckpt_gui_path, "a", encoding="utf-8") as ckpt_f:
                for (pil_img, det_gui), seg_gui, m_info in zip(
                    single_items, seg_results, single_meta
                ):
                    newly_processed += 1
                    sku, img_path, prod_type, category, prod_name, det_latency = m_info

                    t_e1 = time.perf_counter()
                    vec_gui = list(embedder.encode_image(seg_gui.masked_crop_image))
                    hits_gui = repo.search_maxsim(vec_gui, top_k=5)
                    retr_lat_gui = (time.perf_counter() - t_e1) * 1000.0

                    rec_gui = _build_record(
                        img_path=img_path,
                        sku=sku,
                        prod_type=prod_type,
                        category=category,
                        prod_name=prod_name,
                        hits=hits_gui,
                        detected=seg_gui.segmented,
                        box_coords=seg_gui.box,
                        det_label=det_gui.label,
                        det_score=det_gui.score,
                        area_ratio=seg_gui.full_image_mask_ratio,
                        in_box_mask_ratio=seg_gui.in_box_mask_ratio,
                        mask_iou=seg_gui.mask_iou,
                        det_latency=det_latency,
                        sam2_latency=seg_gui.sam2_latency_ms,
                        retr_latency=retr_lat_gui,
                    )
                    records_gui.append(rec_gui)
                    ckpt_f.write(json.dumps(rec_gui, ensure_ascii=False) + "\n")

                    if len(sanity_gui) < args.preview_count and sku not in seen_preview_skus_gui:
                        seen_preview_skus_gui.add(sku)
                        prev_name = f"{len(sanity_gui)+1:03d}_{sku}_{img_path.stem}.jpg"
                        prev_path = gui_prev_dir / prev_name
                        if not prev_path.exists():
                            prev_img = segmenter.render_audit_preview(
                                pil_img, det_gui, seg_gui, target_info=f"{sku} ({prod_type})"
                            )
                            prev_img.save(prev_path, quality=88)
                        sanity_gui.append(
                            {
                                "sample_index": len(sanity_gui) + 1,
                                "image_id": img_path.name,
                                "target_sku": sku,
                                "target_product_type": prod_type,
                                "target_category": category,
                                "dino_label": det_gui.label,
                                "dino_score": det_gui.score,
                                "sam2_mask_iou": seg_gui.mask_iou,
                                "in_box_mask_fill_pct": round(seg_gui.in_box_mask_ratio * 100, 1),
                                "full_img_mask_area_pct": round(
                                    seg_gui.full_image_mask_ratio * 100, 1
                                ),
                                "e2_pred_top1_sku": rec_gui["pred_top1_sku"],
                                "e2_status": rec_gui["status_detail"],
                                "preview_file": prev_name,
                                "Manual_Mask_Check (Yes/No)": "",
                            }
                        )

                    total_done = len(records_gui)
                    # Low-Thermal throttling every 16 images (~15 images)
                    if newly_processed % 16 == 0:
                        gc.collect()
                        if torch.backends.mps.is_available():
                            torch.mps.empty_cache()
                        if args.low_thermal_sleep > 0:
                            time.sleep(args.low_thermal_sleep)

                    # Auto-save CSV snapshot and log progress every 100 images
                    if total_done % 100 == 0 or total_done == len(queries):
                        cgui = compute_retrieval_metrics(records_gui)
                        write_experiment_outputs(
                            gui_dir, "E2_guided", args.split, records_gui, cgui
                        )
                        elapsed = time.perf_counter() - t_start
                        rate = newly_processed / max(0.1, elapsed)
                        rem = len(queries) - total_done
                        eta_min = rem / max(0.1, rate) / 60.0
                        logger.info(
                            f"[E2b Guided Checkpoint | {total_done}/{len(queries)}] "
                            f"Speed={rate:.2f} img/s | ETA={eta_min:.1f}m | "
                            f"Hit@1={cgui['micro_hit_at_1']}% ({cgui['correct_top1_count']} correct) | "
                            f"Hit@5={cgui['micro_hit_at_5']}% | MRR@5={cgui['mrr_at_5']}"
                        )
            continue

        batch_items: list[tuple[Image.Image, Any, Any]] = []
        batch_meta: list[tuple[str, Path, str, str, str, float, bool]] = []

        for sku, img_path in chunk:
            meta = catalog.get(sku, {})
            prod_type = meta.get("product_type", "")
            category = meta.get("category", "")
            prod_name = meta.get("product_name", "")

            with Image.open(img_path) as im:
                pil_img = im.convert("RGB")

            entry = dino_cache.get(img_path.name, {})
            cands = [CandidateBox.from_dict(c) for c in entry.get("candidates", [])]
            det_latency = float(entry.get("latency_ms", 0.0))

            det_gen = crop_helper.select_and_crop(
                pil_img,
                cands,
                mode="generic",
                product_type=prod_type,
                category=category,
                latency_ms=det_latency,
            )
            det_gui = crop_helper.select_and_crop(
                pil_img,
                cands,
                mode="guided",
                product_type=prod_type,
                category=category,
                latency_ms=det_latency,
            )

            same_box = (det_gen.raw_box == det_gui.raw_box) and (det_gen.box == det_gui.box)
            if same_box:
                shared_box_count += 1

            batch_items.append((pil_img, det_gen, det_gui))
            batch_meta.append((sku, img_path, prod_type, category, prod_name, det_latency, same_box))

        seg_pairs = segmenter.segment_pairs_batch(batch_items)

        for local_i, ((pil_img, det_gen, det_gui), (seg_gen, seg_gui), m_info) in enumerate(
            zip(batch_items, seg_pairs, batch_meta)
        ):
            idx = batch_start + local_i + 1
            sku, img_path, prod_type, category, prod_name, det_latency, same_box = m_info

            hits_gen: list[Any] = []
            retr_lat_gen = 0.0
            if run_generic:
                t_e0 = time.perf_counter()
                vec_gen = list(embedder.encode_image(seg_gen.masked_crop_image))
                hits_gen = repo.search_maxsim(vec_gen, top_k=5)
                retr_lat_gen = (time.perf_counter() - t_e0) * 1000.0

                rec_gen = _build_record(
                    img_path=img_path,
                    sku=sku,
                    prod_type=prod_type,
                    category=category,
                    prod_name=prod_name,
                    hits=hits_gen,
                    detected=seg_gen.segmented,
                    box_coords=seg_gen.box,
                    det_label=det_gen.label,
                    det_score=det_gen.score,
                    area_ratio=seg_gen.full_image_mask_ratio,
                    in_box_mask_ratio=seg_gen.in_box_mask_ratio,
                    mask_iou=seg_gen.mask_iou,
                    det_latency=det_latency,
                    sam2_latency=seg_gen.sam2_latency_ms,
                    retr_latency=retr_lat_gen,
                )
                records_gen.append(rec_gen)

                if len(sanity_gen) < args.preview_count and sku not in seen_preview_skus_gen:
                    seen_preview_skus_gen.add(sku)
                    prev_name = f"{len(sanity_gen)+1:03d}_{sku}_{img_path.stem}.jpg"
                    prev_img = segmenter.render_audit_preview(
                        pil_img, det_gen, seg_gen, target_info=f"{sku} ({prod_type})"
                    )
                    prev_img.save(gen_prev_dir / prev_name, quality=88)
                    sanity_gen.append(
                        {
                            "sample_index": len(sanity_gen) + 1,
                            "image_id": img_path.name,
                            "target_sku": sku,
                            "target_product_type": prod_type,
                            "target_category": category,
                            "dino_label": det_gen.label,
                            "dino_score": det_gen.score,
                            "sam2_mask_iou": seg_gen.mask_iou,
                            "in_box_mask_fill_pct": round(seg_gen.in_box_mask_ratio * 100, 1),
                            "full_img_mask_area_pct": round(seg_gen.full_image_mask_ratio * 100, 1),
                            "e2_pred_top1_sku": rec_gen["pred_top1_sku"],
                            "e2_status": rec_gen["status_detail"],
                            "preview_file": prev_name,
                            "Manual_Mask_Check (Yes/No)": "",
                        }
                    )

            if run_guided:
                if same_box and run_generic:
                    hits_gui = hits_gen
                    retr_lat_gui = retr_lat_gen
                else:
                    t_e1 = time.perf_counter()
                    vec_gui = list(embedder.encode_image(seg_gui.masked_crop_image))
                    hits_gui = repo.search_maxsim(vec_gui, top_k=5)
                    retr_lat_gui = (time.perf_counter() - t_e1) * 1000.0

                rec_gui = _build_record(
                    img_path=img_path,
                    sku=sku,
                    prod_type=prod_type,
                    category=category,
                    prod_name=prod_name,
                    hits=hits_gui,
                    detected=seg_gui.segmented,
                    box_coords=seg_gui.box,
                    det_label=det_gui.label,
                    det_score=det_gui.score,
                    area_ratio=seg_gui.full_image_mask_ratio,
                    in_box_mask_ratio=seg_gui.in_box_mask_ratio,
                    mask_iou=seg_gui.mask_iou,
                    det_latency=det_latency,
                    sam2_latency=seg_gui.sam2_latency_ms,
                    retr_latency=retr_lat_gui,
                )
                records_gui.append(rec_gui)

                if len(sanity_gui) < args.preview_count and sku not in seen_preview_skus_gui:
                    seen_preview_skus_gui.add(sku)
                    prev_name = f"{len(sanity_gui)+1:03d}_{sku}_{img_path.stem}.jpg"
                    prev_img = segmenter.render_audit_preview(
                        pil_img, det_gui, seg_gui, target_info=f"{sku} ({prod_type})"
                    )
                    prev_img.save(gui_prev_dir / prev_name, quality=88)
                    sanity_gui.append(
                        {
                            "sample_index": len(sanity_gui) + 1,
                            "image_id": img_path.name,
                            "target_sku": sku,
                            "target_product_type": prod_type,
                            "target_category": category,
                            "dino_label": det_gui.label,
                            "dino_score": det_gui.score,
                            "sam2_mask_iou": seg_gui.mask_iou,
                            "in_box_mask_fill_pct": round(seg_gui.in_box_mask_ratio * 100, 1),
                            "full_img_mask_area_pct": round(seg_gui.full_image_mask_ratio * 100, 1),
                            "e2_pred_top1_sku": rec_gui["pred_top1_sku"],
                            "e2_status": rec_gui["status_detail"],
                            "preview_file": prev_name,
                            "Manual_Mask_Check (Yes/No)": "",
                        }
                    )

            # Low-Thermal throttling every 20 images
            if idx % 20 == 0:
                gc.collect()
                if torch.backends.mps.is_available():
                    torch.mps.empty_cache()
                if args.low_thermal_sleep > 0:
                    time.sleep(args.low_thermal_sleep)

            if idx % 200 == 0 or idx == len(queries):
                elapsed = time.perf_counter() - t_start
                rate = idx / max(0.1, elapsed)
                eta_min = (len(queries) - idx) / max(0.1, rate) / 60.0
                msg_parts = [
                    f"[E2 Low-Thermal | {idx}/{len(queries)}] Speed={rate:.2f} img/s | ETA={eta_min:.1f}m | SharedBox={shared_box_count}/{idx}"
                ]
                if run_generic and records_gen:
                    cg = compute_retrieval_metrics(records_gen)
                    msg_parts.append(
                        f"E2a_Hit@1={cg['micro_hit_at_1']}% (Hit@5={cg['micro_hit_at_5']}%, MRR={cg['mrr_at_5']})"
                    )
                if run_guided and records_gui:
                    cgui = compute_retrieval_metrics(records_gui)
                    msg_parts.append(
                        f"E2b_Hit@1={cgui['micro_hit_at_1']}% (Hit@5={cgui['micro_hit_at_5']}%, MRR={cgui['mrr_at_5']})"
                    )
                logger.info(" | ".join(msg_parts))

    out_summaries: dict[str, dict[str, Any]] = {}
    if run_generic:
        m_gen = compute_retrieval_metrics(records_gen)
        out_summaries["E2_generic"] = m_gen
        write_experiment_outputs(gen_dir, "E2_generic", args.split, records_gen, m_gen)
        if sanity_gen:
            sc_path = gen_dir / f"sam2_sanity_check_{args.split}_e2_generic.csv"
            with open(sc_path, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=list(sanity_gen[0].keys()))
                w.writeheader()
                w.writerows(sanity_gen)

    if run_guided:
        m_gui = compute_retrieval_metrics(records_gui)
        out_summaries["E2_guided"] = m_gui
        write_experiment_outputs(gui_dir, "E2_guided", args.split, records_gui, m_gui)
        if sanity_gui:
            sc_path = gui_dir / f"sam2_sanity_check_{args.split}_e2_guided.csv"
            with open(sc_path, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=list(sanity_gui[0].keys()))
                w.writeheader()
                w.writerows(sanity_gui)

    return out_summaries


def main() -> None:
    args = parse_args()
    data_dir = args.data_dir
    csv_path = resolve_unicode_subdir(data_dir, "catalog_yody_enriched_en.csv")
    split_folder_name = "ảnh model" if args.split == "model" else "ảnh feedback"
    split_dir = resolve_unicode_subdir(data_dir, split_folder_name)

    catalog = load_catalog_metadata(csv_path)
    queries = collect_split_queries(
        split_dir, samples_per_sku=args.samples_per_sku, max_skus=args.max_skus
    )
    experiments = [e.strip() for e in args.experiments.split(",") if e.strip()]

    logger.info(
        f"Evaluating split='{args.split}' ({len(queries)} query images across {len({s for s, _ in queries})} SKUs) on experiments={experiments}"
    )

    settings = get_settings()
    client = get_qdrant_client()
    repo = ProductVectorRepository(client, settings=settings)
    embedder = build_embedding_service()

    args.output_dir.mkdir(parents=True, exist_ok=True)
    cache_path = args.output_dir / f"yody_dino_boxes_{args.split}.json"

    needs_dino_boxes = any(exp.startswith("E1") or exp.startswith("E2") for exp in experiments)
    needs_live_dino = any(exp.startswith("E1") for exp in experiments) and not cache_path.exists()

    detector = (
        GroundingDINODetector()
        if needs_live_dino
        else (GroundingDINODetector.create_crop_only_helper() if needs_dino_boxes else None)
    )

    dino_cache: dict[str, dict[str, Any]] = {}
    if needs_dino_boxes:
        dino_cache = ensure_dino_candidates_cache(
            detector, queries, cache_path, batch_size=args.dino_batch_size
        )

    suffix = f"s{args.samples_per_sku}" if args.samples_per_sku > 0 else "full"
    summary_by_exp: dict[str, dict[str, Any]] = {}

    non_e2_exps = [e for e in experiments if not e.startswith("E2")]
    e2_exps = [e for e in experiments if e.startswith("E2")]

    for exp in non_e2_exps:
        logger.info(f"=== Running Experiment: {exp} on {len(queries)} images ===")
        records: list[dict[str, Any]] = []
        exp_results_dir = args.output_dir / f"yody_{args.split}_{exp.lower()}_{suffix}_results"
        preview_dir = exp_results_dir / "dino_sanity_check_previews"
        sanity_rows: list[dict[str, Any]] = []
        if exp.startswith("E1") and args.preview_count > 0:
            preview_dir.mkdir(parents=True, exist_ok=True)

        for idx, (sku, img_path) in enumerate(queries, start=1):
            meta = catalog.get(sku, {})
            prod_type = meta.get("product_type", "")
            category = meta.get("category", "")
            prod_name = meta.get("product_name", "")

            with Image.open(img_path) as im:
                pil_img = im.convert("RGB")

            if exp == "E0":
                det_latency = 0.0
                detected = True
                area_ratio = 1.0
                target_img = pil_img
                box_coords = None
                det_label = "full_image"
                det_score = 1.0
            else:
                assert detector is not None
                entry = dino_cache.get(img_path.name, {})
                cands = [CandidateBox.from_dict(c) for c in entry.get("candidates", [])]
                det_latency = float(entry.get("latency_ms", 0.0))
                mode = "generic" if exp == "E1_generic" else "guided"
                det_res = detector.select_and_crop(
                    pil_img,
                    cands,
                    mode=mode,
                    product_type=prod_type,
                    category=category,
                    latency_ms=det_latency,
                )
                detected = det_res.detected
                area_ratio = det_res.area_ratio
                target_img = det_res.cropped_image
                box_coords = det_res.box
                det_label = det_res.label
                det_score = det_res.score

                if len(sanity_rows) < args.preview_count:
                    preview_name = f"{idx:03d}_{sku}_{img_path.stem}.jpg"
                    preview_img = detector.render_audit_preview(
                        pil_img, det_res, target_info=f"{sku} ({prod_type})"
                    )
                    preview_img.save(preview_dir / preview_name, quality=88)
                    sanity_rows.append(
                        {
                            "image_id": img_path.name,
                            "target_sku": sku,
                            "target_product_type": prod_type,
                            "target_category": category,
                            "dino_detected_label": det_label,
                            "dino_confidence": det_score,
                            "box_area_ratio": area_ratio,
                            "preview_file": preview_name,
                            "correct_crop": "",
                        }
                    )

            t_emb0 = time.perf_counter()
            vec = list(embedder.encode_image(target_img))
            hits = repo.search_maxsim(vec, top_k=5)
            retr_latency = (time.perf_counter() - t_emb0) * 1000.0

            records.append(
                _build_record(
                    img_path=img_path,
                    sku=sku,
                    prod_type=prod_type,
                    category=category,
                    prod_name=prod_name,
                    hits=hits,
                    detected=detected,
                    box_coords=box_coords,
                    det_label=det_label,
                    det_score=det_score,
                    area_ratio=area_ratio,
                    in_box_mask_ratio=1.0,
                    mask_iou=1.0,
                    det_latency=det_latency,
                    sam2_latency=0.0,
                    retr_latency=retr_latency,
                )
            )

            if idx % 200 == 0 or idx == len(queries):
                cur = compute_retrieval_metrics(records)
                logger.info(
                    f"[{exp} | {idx}/{len(queries)}] "
                    f"Hit@1={cur['micro_hit_at_1']}% ({cur['correct_top1_count']} correct / {cur['failed_top1_count']} fail) | "
                    f"Hit@5={cur['micro_hit_at_5']}% | MRR@5={cur['mrr_at_5']} | "
                    f"Coverage={cur['detection_coverage_rate']}%"
                )

        metrics = compute_retrieval_metrics(records)
        summary_by_exp[exp] = metrics
        write_experiment_outputs(exp_results_dir, exp, args.split, records, metrics)
        logger.info(f"Saved classified CSVs and report to: {exp_results_dir}")

        if sanity_rows:
            sanity_csv = exp_results_dir / f"dino_sanity_check_{args.split}_{exp.lower()}.csv"
            with open(sanity_csv, "w", newline="", encoding="utf-8-sig") as f:
                writer = csv.DictWriter(f, fieldnames=list(sanity_rows[0].keys()))
                writer.writeheader()
                writer.writerows(sanity_rows)
            logger.info(f"Saved {len(sanity_rows)} sanity-check previews & CSV to {sanity_csv}")

    if e2_exps:
        assert detector is not None
        segmenter = SAM2Segmenter()
        e2_summaries = run_unified_e2_pass(
            queries=queries,
            catalog=catalog,
            dino_cache=dino_cache,
            crop_helper=detector,
            segmenter=segmenter,
            embedder=embedder,
            repo=repo,
            run_generic=("E2_generic" in e2_exps),
            run_guided=("E2_guided" in e2_exps),
            args=args,
            suffix=suffix,
        )
        summary_by_exp.update(e2_summaries)

    comp_json = args.output_dir / f"yody_comparison_{args.split}_{suffix}.json"
    existing_exps: dict[str, Any] = {}
    if comp_json.exists():
        try:
            existing_exps = json.loads(comp_json.read_text(encoding="utf-8")).get("experiments", {})
        except Exception:
            existing_exps = {}
    existing_exps.update(summary_by_exp)
    with open(comp_json, "w", encoding="utf-8") as f:
        json.dump(
            {"split": args.split, "experiments": existing_exps},
            f,
            indent=2,
            ensure_ascii=False,
        )
    logger.info(f"Saved comparison JSON to {comp_json}")


if __name__ == "__main__":
    main()
