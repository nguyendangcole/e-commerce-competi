"""ZIP extraction and product image storage manager."""
from __future__ import annotations

import io
import logging
import os
import shutil
import tempfile
import zipfile
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def extract_and_store_multiview_images(
    zip_content: bytes,
    target_dir: str | Path = "storage/products",
) -> tuple[dict[str, list[str]], list[dict[str, Any]]]:
    """Extract product images from ZIP bytes, preserving all multi-view angles per SKU.

    Handles both flat ZIP structures (<SKU>_<view>.<ext>) and nested subfolders (<SKU>/<filename>).

    Returns:
        tuple of (image_map, warnings)
        where image_map is {sku: [saved_file_path_1, saved_file_path_2, ...]}
        and warnings is a list of issues found during extraction.
    """
    target_path = Path(target_dir)
    target_path.mkdir(parents=True, exist_ok=True)

    image_map: dict[str, list[str]] = {}
    warnings: list[dict[str, Any]] = []

    try:
        zip_file = zipfile.ZipFile(io.BytesIO(zip_content))
    except Exception as e:
        return {}, [{"sku": "ZIP_ERROR", "reason": f"Invalid or corrupted ZIP archive: {e}"}]

    with tempfile.TemporaryDirectory() as temp_dir:
        temp_path = Path(temp_dir)
        try:
            zip_file.extractall(temp_path)
        except Exception as e:
            return {}, [{"sku": "ZIP_ERROR", "reason": f"Failed to extract ZIP contents: {e}"}]

        # Traverse extracted files in deterministic order
        for root, _, files in os.walk(temp_path):
            for filename in sorted(files):
                # Ignore macOS hidden files like .DS_Store or __MACOSX
                if filename.startswith(".") or "__MACOSX" in root:
                    continue

                file_ext = Path(filename).suffix.lower()
                if file_ext not in ALLOWED_IMAGE_EXTENSIONS:
                    warnings.append({
                        "file": filename,
                        "reason": f"Skipped unsupported file format '{file_ext}'",
                    })
                    continue

                # Determine SKU from filename or parent folder
                stem = Path(filename).stem
                parts = stem.split("_")
                potential_sku = parts[0].strip()

                parent_dir = Path(root).name
                generic_names = {"s01", "s02", "s03", "s04", "s05", "s06", "image", "front", "back", "side", "detail"}

                if (not potential_sku or potential_sku.lower() in generic_names) and parent_dir and parent_dir != temp_path.name:
                    sku = parent_dir.strip()
                    view_suffix = stem
                else:
                    sku = potential_sku
                    view_suffix = "_".join(parts[1:]) if len(parts) > 1 else "s01"

                if not sku:
                    warnings.append({
                        "file": filename,
                        "reason": "Could not determine SKU from image filename or folder",
                    })
                    continue

                # Source temp file
                src_file = Path(root) / filename

                # Preserve angle suffix in destination filename so views do not overwrite each other
                dest_filename = f"{sku}_{view_suffix}{file_ext}" if view_suffix else f"{sku}{file_ext}"
                dest_file = target_path / dest_filename

                try:
                    shutil.copy2(src_file, dest_file)
                    saved_path = dest_file.as_posix()
                    if sku not in image_map:
                        image_map[sku] = []
                    if saved_path not in image_map[sku]:
                        image_map[sku].append(saved_path)
                except Exception as e:
                    logger.error(f"Failed to copy image {filename} to {dest_file}: {e}")
                    warnings.append({
                        "file": filename,
                        "sku": sku,
                        "reason": f"Failed to save image: {e}",
                    })

    return image_map, warnings


def extract_and_store_images(
    zip_content: bytes,
    target_dir: str | Path = "storage/products",
) -> tuple[dict[str, str], list[dict[str, Any]]]:
    """Legacy backward-compatible wrapper returning {sku: primary_image_path}."""
    multiview_map, warnings = extract_and_store_multiview_images(zip_content, target_dir)
    primary_map = {sku: paths[0] for sku, paths in multiview_map.items() if paths}
    return primary_map, warnings

