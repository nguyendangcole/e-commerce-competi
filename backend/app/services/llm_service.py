"""LLM Answer Generation Service bridging the FastAPI backend to the Qwen Generator."""
from __future__ import annotations

import importlib
import logging
from typing import Any, Protocol

from ai.rag.generation.prompts import template_answer, template_knowledge_answer

from ..core.config import Settings, get_settings
from ..core.exceptions import ServiceUnavailableError

logger = logging.getLogger(__name__)


class LLMService(Protocol):
    """Protocol for LLM answer generation.

    `complete()` is the raw chat completion the query planner and the small-talk reply
    use. An implementation without a real model returns "" there, and callers fall back
    to rule-based routing / a canned reply.
    """

    def generate_answer(
        self,
        query: str,
        products: list[dict[str, Any]],
        knowledge: list[dict[str, Any]] | None = None,
    ) -> str:
        ...

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        ...

    def generate_knowledge_answer(
        self,
        query: str,
        context_text: str,
        citations: list[Any] | None = None,
    ) -> str:
        ...


class _FallbackMockLLMService:
    """Mock service used when mock mode is requested or during lightweight testing."""

    def generate_answer(
        self,
        query: str,
        products: list[dict[str, Any]],
        knowledge: list[dict[str, Any]] | None = None,
    ) -> str:
        return template_answer(query, products, knowledge)

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        return ""

    def generate_knowledge_answer(
        self,
        query: str,
        context_text: str,
        citations: list[Any] | None = None,
    ) -> str:
        return template_knowledge_answer(query, context_text, citations)


def build_llm_service(settings: Settings | None = None) -> LLMService:
    """Instantiate the configured LLM response generator.

    Reads `llm_service_impl` from settings and dynamically imports the target class.
    Falls back gracefully if weights cannot be loaded.
    """
    settings = settings or get_settings()

    if getattr(settings, "llm_mock_mode", False):
        logger.info("Using FallbackMockLLMService (llm_mock_mode=True).")
        return _FallbackMockLLMService()

    target = settings.llm_service_impl
    module_name, _, class_name = target.partition(":")
    if not class_name:
        raise ValueError(
            f"Invalid llm_service_impl {target!r}; expected 'module.path:ClassName'"
        )

    try:
        mod = importlib.import_module(module_name)
        cls = getattr(mod, class_name)
        return cls(
            model_name=settings.llm_model_name,
            device=settings.llm_device,
            max_new_tokens=settings.llm_max_new_tokens,
            temperature=settings.llm_temperature,
            mock_mode=settings.llm_mock_mode,
            dtype=settings.llm_dtype,
        )
    except Exception as exc:
        logger.warning(
            f"Could not load LLM model '{settings.llm_model_name}' from {target}: {exc}. "
            "Falling back to mock generator."
        )
        return _FallbackMockLLMService()
