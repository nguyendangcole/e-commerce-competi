"""Ollama High-Speed LLM Client with Automatic Fallback.

Connects to local/host Ollama instance for sub-second LLM generation (~50-150 tokens/s).
If Ollama is not running or unreachable, automatically falls back to HuggingFace
QwenResponseGenerator or mock mode without throwing errors.
"""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from typing import Any

from .prompts import (
    SYSTEM_PROMPT,
    build_knowledge_qa_messages,
    build_product_context,
    template_knowledge_answer,
)

logger = logging.getLogger("retail_system.ai.rag.generation.ollama")


def clean_knowledge_response(text: str) -> str:
    """Strip common small-LLM preamble and instruction echo prefixes."""
    cleaned = text.strip()
    prefixes_to_strip = [
        "Dưới đây là đáp án chính xác và đi thẳng vào câu hỏi của khách:",
        "Dưới đây là câu trả lời cho câu hỏi của bạn:",
        "Dưới đây là câu trả lời:",
        "Here is the direct answer to the customer's question:",
        "Here is the answer:",
        "Trả lời:",
        "Answer:",
    ]
    for p in prefixes_to_strip:
        if cleaned.lower().startswith(p.lower()):
            cleaned = cleaned[len(p):].strip()

    if cleaned.startswith("- Trả lời:"):
        cleaned = cleaned[len("- Trả lời:"):].strip()

    return cleaned


class OllamaResponseGenerator:
    """Ultra-fast LLM Generator via Ollama with automatic PyTorch fallback."""

    def __init__(
        self,
        model_name: str = "qwen2.5:0.5b",
        base_url: str = "http://host.docker.internal:11434",
        max_new_tokens: int = 350,
        temperature: float = 0.2,
        mock_mode: bool = False,
        **kwargs: Any,
    ) -> None:
        self.model_name = model_name
        self.max_new_tokens = max_new_tokens
        self.temperature = temperature
        self.mock_mode = mock_mode
        self._fallback: Any | None = None

        # Candidate URLs to probe (host.docker.internal for container, localhost for host)
        self.candidate_urls = [
            base_url.rstrip("/"),
            "http://host.docker.internal:11434",
            "http://localhost:11434",
            "http://127.0.0.1:11434",
        ]
        self.active_base_url: str | None = None

        if not self.mock_mode:
            self._probe_connection()

    def _probe_connection(self) -> bool:
        """Probe candidate Ollama URLs with a fast 0.5s timeout."""
        for url in self.candidate_urls:
            try:
                req = urllib.request.Request(f"{url}/api/tags", headers={"User-Agent": "RetailSystem/1.0"})
                with urllib.request.urlopen(req, timeout=0.8) as resp:
                    if resp.status == 200:
                        self.active_base_url = url
                        logger.info("Connected successfully to Ollama at %s with model '%s'", url, self.model_name)
                        return True
            except Exception:
                continue

        logger.warning(
            "Ollama service not detected at candidate endpoints. "
            "Initializing HuggingFace PyTorch generator as automatic fallback."
        )
        self._init_fallback()
        return False

    def _init_fallback(self) -> None:
        if self._fallback is None:
            try:
                from .response_generator import QwenResponseGenerator
                self._fallback = QwenResponseGenerator(
                    model_name="Qwen/Qwen2.5-0.5B-Instruct",
                    max_new_tokens=self.max_new_tokens,
                    temperature=self.temperature,
                    mock_mode=self.mock_mode,
                )
            except Exception as exc:
                logger.warning("Could not initialize HuggingFace fallback: %s. Using mock fallback.", exc)

    def generate_answer(self, query: str, products: list[dict[str, Any]]) -> str:
        """Generate shopping recommendation answer."""
        if not products:
            return "I couldn't find a matching product in the current catalog."

        if self.mock_mode:
            first_name = products[0].get("name") or products[0].get("prod_name") or products[0].get("sku", "the product")
            category = products[0].get("product_type") or products[0].get("category", "item")
            color = products[0].get("color") or products[0].get("color_family", "")
            color_str = f" in {color}" if color else ""
            return f"I found {len(products)} matching option(s) for your request. You may like {first_name} ({category}{color_str})."

        product_context = build_product_context(products)
        user_content = (
            f"Customer Request: {query}\n\n"
            f"Available Products in Catalog:\n{product_context}\n\n"
            f"Please answer the customer's request using ONLY the available product data above."
        )
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ]
        return self.complete(messages)

    def generate_knowledge_answer(
        self,
        query: str,
        context_text: str,
        citations: list[Any] | None = None,
    ) -> str:
        """Generate grounded store policy answer citing [1], [2]... via Ollama."""
        if self.mock_mode:
            return template_knowledge_answer(query, context_text, citations)

        messages = build_knowledge_qa_messages(query, context_text)
        raw_answer = self.complete(messages)
        return clean_knowledge_response(raw_answer)

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        """Send chat completion request to Ollama with fallback."""
        if not self.active_base_url:
            if not self._probe_connection():
                if self._fallback:
                    return self._fallback.complete(messages, max_new_tokens=max_new_tokens, temperature=temperature)
                return ""

        tokens_to_gen = max_new_tokens or self.max_new_tokens
        temp = temperature if temperature is not None else self.temperature

        payload = {
            "model": self.model_name,
            "messages": messages,
            "stream": False,
            "options": {
                "num_predict": tokens_to_gen,
                "temperature": temp,
            },
        }

        try:
            req = urllib.request.Request(
                f"{self.active_base_url}/api/chat",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json", "User-Agent": "RetailSystem/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                message = data.get("message", {})
                content = str(message.get("content", "")).strip()
                return content
        except Exception as exc:
            logger.warning("Ollama completion failed (%s). Falling back to PyTorch/mock.", exc)
            self.active_base_url = None
            self._init_fallback()
            if self._fallback:
                return self._fallback.complete(messages, max_new_tokens=max_new_tokens, temperature=temperature)
            return ""
