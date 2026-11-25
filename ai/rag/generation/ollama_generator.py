"""Qwen served by Ollama (GGUF, 4-bit quantised) instead of loaded with transformers.

On a CPU without native bfloat16 the transformers backend takes minutes per call (see
response_generator.resolve_dtype); llama.cpp, inside Ollama, runs quantised weights with
CPU-optimised kernels in a fraction of the memory. The model lives in the Ollama process,
so the API (and its Docker container) only sends HTTP requests.

    ollama pull qwen3:1.7b
    LLM_SERVICE_IMPL=ai.rag.generation.ollama_generator:OllamaResponseGenerator
    LLM_MODEL_NAME=qwen3:1.7b
    OLLAMA_BASE_URL=http://localhost:11434     # http://host.docker.internal:11434 in Docker
"""
from __future__ import annotations

import logging
from typing import Any

import httpx

from .answering import THINK_RE, grounded_answer
from .prompts import (
    build_knowledge_qa_messages,
    template_answer,
    template_knowledge_answer,
)

logger = logging.getLogger("retail_system.ai.rag.generation")

DEFAULT_BASE_URL = "http://localhost:11434"


class OllamaResponseGenerator:
    """Same contract as QwenResponseGenerator: `complete()` and `generate_answer()`."""

    def __init__(
        self,
        model_name: str = "qwen3:1.7b",
        device: str = "auto",  # noqa: ARG002 - Ollama chooses the device itself
        max_new_tokens: int = 384,
        temperature: float = 0.2,
        mock_mode: bool = False,
        dtype: str = "auto",  # noqa: ARG002 - the quantisation is part of the model tag
        base_url: str | None = None,
        timeout_seconds: float = 300.0,
        client: httpx.Client | None = None,
    ) -> None:
        self.model_name = model_name
        self.max_new_tokens = max_new_tokens
        self.temperature = temperature
        self.mock_mode = mock_mode
        if base_url is None:
            from backend.app.core.config import get_settings

            base_url = get_settings().ollama_base_url
        self._client = client or httpx.Client(
            base_url=base_url, timeout=httpx.Timeout(timeout_seconds, connect=5.0)
        )
        if not mock_mode:
            self._check_model()

    def _check_model(self) -> None:
        """Fail at startup (build_llm_service then falls back to mock) instead of per request."""
        try:
            response = self._client.get("/api/tags")
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise RuntimeError(
                f"Ollama is not reachable at {self._client.base_url}: {exc}. "
                "Start the Ollama app (or `ollama serve`)."
            ) from exc
        names = {model["name"] for model in response.json().get("models", [])}
        if self.model_name not in names and f"{self.model_name}:latest" not in names:
            raise RuntimeError(
                f"Ollama has no model {self.model_name!r} (found: {sorted(names)}). "
                f"Run: ollama pull {self.model_name}"
            )
        logger.info(f"Using Ollama model '{self.model_name}' at {self._client.base_url}.")

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        """One chat completion ("" in mock mode). `temperature=0` decodes greedily."""
        if self.mock_mode:
            return ""
        temperature = self.temperature if temperature is None else temperature
        options: dict[str, Any] = {
            "num_predict": max_new_tokens or self.max_new_tokens,
            "temperature": temperature,
        }
        if temperature > 0:
            options.update(top_p=0.8, top_k=20)
        response = self._client.post(
            "/api/chat",
            json={
                "model": self.model_name,
                "messages": messages,
                "stream": False,
                "think": False,  # Qwen3 would otherwise reason before every answer
                "options": options,
                "keep_alive": "30m",  # keep the weights loaded between customer messages
            },
        )
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "")
        return THINK_RE.sub("", content).strip()

    def generate_answer(
        self,
        query: str,
        products: list[dict[str, Any]],
        knowledge: list[dict[str, Any]] | None = None,
    ) -> str:
        if self.mock_mode:
            return template_answer(query, products, knowledge)
        return grounded_answer(self.complete, query, products, knowledge)

    def generate_knowledge_answer(
        self,
        query: str,
        context_text: str,
        citations: list[Any] | None = None,
    ) -> str:
        """Generate a grounded store policy response citing source indices [1], [2]..."""
        if self.mock_mode:
            return template_knowledge_answer(query, context_text, citations)

        messages = build_knowledge_qa_messages(query, context_text)
        return self.complete(messages)

