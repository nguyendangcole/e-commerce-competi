"""CSV parsing and validation utilities for bulk product ingestion."""
from __future__ import annotations

import csv
import io
import logging
from typing import Any

from database.vector.schemas import ProductPayload

logger = logging.getLogger(__name__)

# Required columns in the CSV
REQUIRED_COLUMNS = {"sku"}


def parse_products_csv(
    csv_content: bytes | str,
) -> tuple[list[ProductPayload], list[dict[str, Any]]]:
    """Parse products CSV file into ProductPayload objects and collect validation errors.

    Returns:
        tuple of (valid_products, parsing_errors)
    """
    if isinstance(csv_content, bytes):
        try:
            text = csv_content.decode("utf-8-sig")  # handles potential UTF-8 BOM
        except UnicodeDecodeError:
            text = csv_content.decode("latin-1")
    else:
        text = csv_content

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return [], [{"row": 0, "reason": "CSV file is empty or headers are missing"}]

    # Normalize column names to lowercase/stripped
    field_map = {f: f.strip().lower() for f in reader.fieldnames if f}

    valid_products: list[ProductPayload] = []
    errors: list[dict[str, Any]] = []

    for row_idx, raw_row in enumerate(reader, start=2):  # row 1 is header
        # Clean row keys and values
        clean_row: dict[str, Any] = {}
        for k, v in raw_row.items():
            if k is not None:
                clean_row[k.strip().lower()] = v.strip() if isinstance(v, str) else v

        sku = clean_row.get("sku")
        if not sku:
            errors.append({"row": row_idx, "sku": "UNKNOWN", "reason": "Missing required field 'sku'"})
            continue

        # If article_id is missing, fallback to numeric digits of sku or hash
        article_id = clean_row.get("article_id")
        if not article_id:
            # Extract digits or default to sku
            digits = "".join(c for c in sku if c.isdigit())
            article_id = digits if digits else str(abs(hash(sku)) % 2147483647)

        try:
            payload = ProductPayload(
                sku=str(sku),
                article_id=str(article_id),
                product_name=clean_row.get("product_name") or clean_row.get("prod_name") or clean_row.get("name"),
                product_type=clean_row.get("product_type") or clean_row.get("product_type_name") or "Apparel",
                category=clean_row.get("category") or clean_row.get("product_group_name") or "General",
                gender=clean_row.get("gender") or clean_row.get("index_group_name"),
                color_family=clean_row.get("color_family") or clean_row.get("color") or clean_row.get("colour_group_name"),
                pattern=clean_row.get("pattern") or clean_row.get("graphical_appearance_name"),
                material=clean_row.get("material"),
                fit=clean_row.get("fit"),
                season=clean_row.get("season") or "All season",
                description=clean_row.get("description") or clean_row.get("detail_desc") or clean_row.get("caption"),
                image_path=clean_row.get("image_path") or clean_row.get("duong_dan_anh"),
            )
            valid_products.append(payload)
        except Exception as e:
            logger.warning(f"Error parsing row {row_idx} (sku={sku}): {e}")
            errors.append({"row": row_idx, "sku": sku, "reason": str(e)})

    return valid_products, errors
