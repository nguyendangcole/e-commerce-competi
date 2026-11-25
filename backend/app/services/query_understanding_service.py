"""Query understanding: free text -> structured search intent (AI-18).

Two implementations share one contract:

* `RuleBasedQueryUnderstanding` - keyword matching against the catalog vocabulary
  (colour master names, product types, gender words). Always available, deterministic,
  good enough for demos and as a fallback.
* Person 1's LLM (AI-11/12/13) - configured through `QUERY_UNDERSTANDING_IMPL` and used
  when it imports successfully. It must expose `understand_query(query) -> dict|InterpretedQuery`.

The service also owns the intent -> Qdrant filter mapping, because that mapping depends
on how AI-04 named the payload fields (gender, color_family, product_type).
"""
from __future__ import annotations

import logging
import re
from typing import Any, Protocol, runtime_checkable

from database.vector.product_repository import ProductFilter

from ..core.config import get_settings
from ..schemas.search import InterpretedQuery

logger = logging.getLogger(__name__)


@runtime_checkable
class QueryUnderstandingService(Protocol):
    def understand_query(self, query: str) -> InterpretedQuery: ...


# ---------------------------------------------------------------------------
# Catalog vocabulary (derived from catalog_final.csv, AI-04 payload naming)
# ---------------------------------------------------------------------------

# user words -> perceived_colour_master_name
COLOR_SYNONYMS: dict[str, str] = {
    "black": "Black",
    "grey": "Grey",
    "gray": "Grey",
    "white": "White",
    "off white": "White",
    "cream": "White",
    "blue": "Blue",
    "navy": "Blue",
    "denim": "Blue",
    "red": "Red",
    "pink": "Pink",
    "orange": "Orange",
    "green": "Green",
    "khaki": "Khaki green",
    "olive": "Khaki green",
    "beige": "Beige",
    "yellow": "Yellow",
    "brown": "Brown",
    "turquoise": "Turquoise",
    "teal": "Turquoise",
    "purple": "Lilac Purple",
    "lilac": "Lilac Purple",
    "violet": "Lilac Purple",
    "silver": "Metal",
    "gold": "Metal",
    "metallic": "Metal",
}

# user words -> product_type_name
CATEGORY_SYNONYMS: dict[str, str] = {
    "dress": "Dress",
    "dresses": "Dress",
    "gown": "Dress",
    "skirt": "Skirt",
    "skirts": "Skirt",
    "shorts": "Shorts",
    "trousers": "Trousers",
    "trouser": "Trousers",
    "pants": "Trousers",
    "jeans": "Trousers",
    "chinos": "Trousers",
    "joggers": "Trousers",
    "leggings": "Leggings/Tights",
    "tights": "Leggings/Tights",
    "jacket": "Jacket",
    "jackets": "Jacket",
    "coat": "Coat",
    "coats": "Coat",
    "parka": "Jacket",
    "blazer": "Blazer",
    "shirt": "Shirt",
    "shirts": "Shirt",
    "blouse": "Blouse",
    "t-shirt": "T-shirt",
    "tshirt": "T-shirt",
    "tee": "T-shirt",
    "top": "Top",
    "tank": "Vest top",
    "vest": "Vest top",
    "sweater": "Sweater",
    "jumper": "Sweater",
    "pullover": "Sweater",
    "knit": "Sweater",
    "cardigan": "Cardigan",
    "hoodie": "Hoodie",
    "hoodies": "Hoodie",
    "jumpsuit": "Jumpsuit/Playsuit",
    "playsuit": "Jumpsuit/Playsuit",
    "dungarees": "Dungarees",
    "overalls": "Dungarees",
    "polo": "Polo shirt",
    "bodysuit": "Bodysuit",
    "body": "Bodysuit",
}

GENDER_SYNONYMS: dict[str, str] = {
    "women": "women",
    "woman": "women",
    "womens": "women",
    "ladies": "women",
    "lady": "women",
    "female": "women",
    "girl": "women",
    "girls": "women",
    "her": "women",
    "men": "men",
    "man": "men",
    "mens": "men",
    "male": "men",
    "guy": "men",
    "guys": "men",
    "him": "men",
}

# gender intent -> values stored in the payload field `gender`.
# Two ingestion paths coexist: /products/ingest writes the catalog value ("Women"/"Men"),
# while ProductPayload.from_catalog_row can carry H&M's index_group_name
# ("Ladieswear"/"Divided"/"Menswear"). MatchAny accepts either, so the filter keeps working
# whichever path indexed the catalog.
GENDER_TO_TARGET_GROUPS: dict[str, tuple[str, ...]] = {
    "women": ("Women", "Ladieswear", "Divided"),
    "men": ("Men", "Menswear"),
}

# Words that carry no retrieval signal once colour/category/gender are extracted.
STOPWORDS = {
    "a", "an", "the", "for", "me", "i", "need", "want", "find", "show", "some",
    "something", "looking", "look", "please", "with", "and", "in", "of", "to", "this",
    "that", "get", "buy", "give", "any", "nice", "good",
}

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)?")


class RuleBasedQueryUnderstanding:
    """Deterministic parser over the catalog vocabulary."""

    def understand_query(self, query: str) -> InterpretedQuery:
        lowered = query.lower()
        tokens = _TOKEN_RE.findall(lowered)

        color = _first_match(lowered, tokens, COLOR_SYNONYMS)
        category = _first_match(lowered, tokens, CATEGORY_SYNONYMS)
        gender = _first_match(lowered, tokens, GENDER_SYNONYMS)

        # Build semantic query: drop gender/stop words, keep colour+category because the
        # embedding model benefits from them even when they are also used as filters.
        kept = [
            tok
            for tok in tokens
            if tok not in STOPWORDS and tok not in GENDER_SYNONYMS
        ]
        semantic_query = " ".join(kept) or query

        return InterpretedQuery(
            semantic_query=semantic_query,
            category=category,
            color=color,
            gender=gender,
            brand=None,
            source="rule_based",
        )


def _first_match(lowered: str, tokens: list[str], vocab: dict[str, str]) -> str | None:
    # Multi-word keys first (e.g. "off white"), then single tokens in query order.
    for key, value in vocab.items():
        if " " in key and key in lowered:
            return value
    for tok in tokens:
        if tok in vocab:
            return vocab[tok]
    return None


class _ExternalAdapter:
    """Wrap Person 1's LLM service so it returns InterpretedQuery, with rule fallback."""

    def __init__(self, impl: Any) -> None:
        self._impl = impl
        self._fallback = RuleBasedQueryUnderstanding()

    def understand_query(self, query: str) -> InterpretedQuery:
        try:
            raw = self._impl.understand_query(query)
        except Exception as exc:  # LLM timeout, bad JSON, ...
            logger.warning("LLM query understanding failed, using rules: %s", exc)
            return self._fallback.understand_query(query)

        if isinstance(raw, InterpretedQuery):
            return raw.model_copy(update={"source": "llm"})
        if isinstance(raw, dict):
            data = {k: raw.get(k) for k in ("semantic_query", "category", "color", "gender", "brand")}
            data["semantic_query"] = data.get("semantic_query") or query
            return InterpretedQuery(**data, source="llm")

        logger.warning("Unexpected LLM output type %s, using rules", type(raw))
        return self._fallback.understand_query(query)


def build_query_understanding_service() -> QueryUnderstandingService:
    """Instantiate the configured LLM parser, or the rule-based fallback."""
    impl_path = get_settings().query_understanding_impl
    if impl_path:
        try:
            from .embedding_service import load_impl

            impl = load_impl(impl_path)
            if hasattr(impl, "understand_query"):
                logger.info("Query understanding loaded: %s", impl_path)
                return _ExternalAdapter(impl)
            logger.warning("%s has no understand_query(); using rule-based parser", impl_path)
        except Exception as exc:
            logger.warning("Query understanding %s not loaded: %s", impl_path, exc)
    return RuleBasedQueryUnderstanding()


def intent_to_filter(intent: InterpretedQuery) -> ProductFilter:
    """Map an InterpretedQuery onto AI-04 payload fields."""
    return ProductFilter(
        product_type=intent.category,
        color=intent.color,
        target_groups=GENDER_TO_TARGET_GROUPS.get(intent.gender or "", ()),
    )
