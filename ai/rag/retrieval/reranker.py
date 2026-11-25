"""Cross-encoder reranking for the knowledge-base hybrid retriever.

Dense retrieval and BM25 are efficient candidate generators, but their scores are
computed independently for a query and a chunk.  A cross-encoder reads the query and
each candidate together, so it can make the final relevance decision after RRF has
produced a small candidate pool.

The heavyweight dependencies are imported and model weights are loaded only when
``KNOWLEDGE_RERANKER_ENABLED=true``.  This keeps API startup and the unit-test suite
lightweight when reranking is not needed.
"""
from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import Protocol, runtime_checkable

from backend.app.core.config import Settings, get_settings

logger = logging.getLogger("retail_system.ai.rag.reranker")


@runtime_checkable
class Reranker(Protocol):
    """Scores query/document pairs; higher values mean more relevant."""

    def rerank(self, query: str, documents: Sequence[str]) -> list[float]: ...


class CrossEncoderReranker:
    """HuggingFace sequence-classification cross-encoder, loaded once per process."""

    def __init__(
        self,
        model_name: str | None = None,
        device: str | None = None,
        *,
        batch_size: int | None = None,
        max_length: int | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.model_name = model_name or self.settings.knowledge_reranker_model
        self.batch_size = batch_size or self.settings.knowledge_reranker_batch_size
        self.max_length = max_length or self.settings.knowledge_reranker_max_length
        if self.batch_size < 1:
            raise ValueError("knowledge_reranker_batch_size must be at least 1")
        if self.max_length < 1:
            raise ValueError("knowledge_reranker_max_length must be at least 1")

        try:
            import torch
            from transformers import AutoModelForSequenceClassification, AutoTokenizer
        except ImportError as exc:  # pragma: no cover - installation dependent
            raise RuntimeError(
                "CrossEncoderReranker needs 'torch' and 'transformers'. Install them with "
                "`pip install -r requirements.txt`."
            ) from exc

        from ai.common.device import get_optimal_device

        self._torch = torch
        self.device = get_optimal_device(
            preference=device or self.settings.knowledge_reranker_device
        )
        logger.info("Loading knowledge reranker %s on %s", self.model_name, self.device)
        self._tokenizer = AutoTokenizer.from_pretrained(self.model_name)
        self._model = AutoModelForSequenceClassification.from_pretrained(self.model_name).to(
            self.device
        )
        self._model.eval()

    def rerank(self, query: str, documents: Sequence[str]) -> list[float]:
        if not query or not query.strip():
            raise ValueError("Query text must be a non-empty string.")
        if not documents:
            return []

        scores: list[float] = []
        for start in range(0, len(documents), self.batch_size):
            batch = list(documents[start : start + self.batch_size])
            encoded = self._tokenizer(
                [query] * len(batch),
                batch,
                padding=True,
                truncation=True,
                max_length=self.max_length,
                return_tensors="pt",
            ).to(self.device)
            with self._torch.inference_mode():
                logits = self._model(**encoded).logits
                # bge-reranker-v2-m3 has one logit per pair.  For a classifier with
                # multiple labels, the final (positive) logit is the ranking signal.
                if logits.ndim == 2:
                    logits = logits[:, -1]
            scores.extend(float(value) for value in logits.detach().cpu().tolist())
        return scores


class UnavailableReranker:
    """Defers an optional reranker load failure to the first reranking request."""

    def __init__(self, reason: str) -> None:
        self.reason = reason

    def rerank(self, query: str, documents: Sequence[str]) -> list[float]:  # noqa: ARG002
        from backend.app.core.exceptions import ServiceUnavailableError

        raise ServiceUnavailableError(
            "Knowledge reranker is not available",
            details={
                "reason": self.reason,
                "setting": "KNOWLEDGE_RERANKER_MODEL",
            },
        )


def build_reranker(settings: Settings | None = None) -> Reranker | None:
    """Build the configured reranker, without loading anything when disabled."""
    settings = settings or get_settings()
    if not settings.knowledge_reranker_enabled:
        return None
    try:
        return CrossEncoderReranker(settings=settings)
    except Exception as exc:  # missing weights, dependency, or an invalid device
        logger.warning("Knowledge reranker %s not loaded: %s", settings.knowledge_reranker_model, exc)
        return UnavailableReranker(f"{settings.knowledge_reranker_model}: {exc}")


def build_product_reranker(settings: Settings | None = None) -> Reranker | None:
    """Build the optional product reranker without affecting knowledge retrieval."""
    settings = settings or get_settings()
    if not settings.product_reranker_enabled:
        return None
    try:
        return CrossEncoderReranker(
            model_name=settings.product_reranker_model,
            device=settings.product_reranker_device,
            batch_size=settings.product_reranker_batch_size,
            max_length=settings.product_reranker_max_length,
            settings=settings,
        )
    except Exception as exc:  # missing weights, dependency, or an invalid device
        logger.warning("Product reranker %s not loaded: %s", settings.product_reranker_model, exc)
        return UnavailableReranker(f"{settings.product_reranker_model}: {exc}")
