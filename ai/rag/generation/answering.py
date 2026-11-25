"""Grounded answer logic shared by every LLM backend (transformers, Ollama).

Kept free of torch / transformers so a backend that only talks HTTP does not import them.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Callable
from typing import Any

from .prompts import build_answer_messages, no_result_answer, template_answer

logger = logging.getLogger("retail_system.ai.rag.generation")

_CITATION_RE = re.compile(r"\[\d+\]")
THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)


def has_words(text: str) -> bool:
    """True when something other than citations, punctuation and spaces is left."""
    return any(ch.isalpha() for ch in _CITATION_RE.sub("", text or ""))


def grounded_answer(
    complete: Callable[[list[dict[str, str]]], str],
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> str:
    """Ask the LLM for an answer grounded on `products` / `knowledge`, with fallbacks."""
    if not products and not knowledge:
        return no_result_answer(query)
    answer = complete(build_answer_messages(query, products, knowledge))
    if not has_words(answer):
        # Small models sometimes return only a citation ("[1]") or nothing at all.
        logger.warning("LLM answer has no text (%r); using the template answer.", answer)
        return template_answer(query, products, knowledge)
    return answer
