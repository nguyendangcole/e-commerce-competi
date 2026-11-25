"""Fashion text description builder for multimodal embedding (AI-01 / AI-04)."""
from __future__ import annotations

from typing import Any, Mapping


def build_product_fashion_text(product: Mapping[str, Any]) -> str:
    """Build a rich fashion description prompt from product metadata attributes.

    Combines product name, category, color, material, pattern, fit, season,
    and description into a descriptive paragraph for FashionSigLIP.
    """
    name = str(product.get("product_name") or product.get("prod_name") or "").strip()
    ptype = str(product.get("product_type") or product.get("product_type_name") or "").strip()
    category = str(product.get("category") or product.get("product_group_name") or "").strip()
    color = str(product.get("color_family") or product.get("color") or "").strip()
    material = str(product.get("material") or "").strip()
    pattern = str(product.get("pattern") or product.get("graphical_appearance_name") or "").strip()
    fit = str(product.get("fit") or "").strip()
    season = str(product.get("season") or "").strip()
    gender = str(product.get("gender") or product.get("index_group_name") or "").strip()
    desc = str(product.get("description") or product.get("detail_desc") or "").strip()

    parts: list[str] = []
    if name:
        parts.append(f"Product: {name}")
    if ptype and ptype.lower() not in name.lower():
        parts.append(f"Type: {ptype}")
    if category and category.lower() not in (name.lower(), ptype.lower()):
        parts.append(f"Category: {category}")
    if gender:
        parts.append(f"Gender: {gender}")
    if color:
        parts.append(f"Color: {color}")
    if material:
        parts.append(f"Material: {material}")
    if pattern and pattern.lower() not in ("solid", "plain"):
        parts.append(f"Pattern: {pattern}")
    if fit:
        parts.append(f"Fit: {fit}")
    if season and season.lower() != "all season":
        parts.append(f"Season: {season}")
    if desc:
        parts.append(f"Description: {desc}")

    if not parts:
        return name or "Fashion product"

    return ". ".join(parts) + "."
