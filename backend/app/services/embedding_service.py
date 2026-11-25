"""Embedding service contract between backend (Person 2) and AI (Person 1).

Person 1 implements a class that satisfies `EmbeddingService` (AI-05/06/07) and points
`EMBEDDING_SERVICE_IMPL` at it, e.g.:

    EMBEDDING_SERVICE_IMPL=ai.multimodal.encoders.multimodal_encoder:MultimodalEncoder

The class must be constructible with no arguments (read its own config). Until it
exists, `UnavailableEmbeddingService` makes the API answer 503 with a clear message
instead of crashing at import time.
"""
from __future__ import annotations

import importlib
import logging
from collections.abc import Sequence
from typing import Protocol, runtime_checkable

from ..core.config import get_settings
from ..core.exceptions import ServiceUnavailableError

logger = logging.getLogger(__name__)


@runtime_checkable
class EmbeddingService(Protocol):
    """Encodes text/images into the shared 768-d fashionSigLIP space."""

    def encode_text(self, text: str) -> Sequence[float]:
        """Return an L2-normalised embedding for a text query."""
        ...

    def encode_image(self, image_bytes: bytes) -> Sequence[float]:
        """Return an L2-normalised embedding for raw image bytes (JPEG/PNG/WebP)."""
        ...


class UnavailableEmbeddingService:
    """Fallback used when Person 1's encoder cannot be imported."""

    def __init__(self, reason: str) -> None:
        self.reason = reason

    def _fail(self) -> None:
        raise ServiceUnavailableError(
            "Embedding service is not available",
            details={"reason": self.reason, "setting": "EMBEDDING_SERVICE_IMPL"},
        )

    def encode_text(self, text: str) -> Sequence[float]:  # noqa: ARG002
        self._fail()
        return []

    def encode_image(self, image_bytes: bytes) -> Sequence[float]:  # noqa: ARG002
        self._fail()
        return []


def load_impl(dotted_path: str):
    """Import "package.module:ClassName" and instantiate it with no arguments."""
    module_path, _, class_name = dotted_path.partition(":")
    if not module_path or not class_name:
        raise ImportError(f"Expected 'module.path:ClassName', got {dotted_path!r}")
    module = importlib.import_module(module_path)
    cls = getattr(module, class_name)
    return cls()


def build_embedding_service() -> EmbeddingService:
    """Instantiate the configured encoder, or the unavailable fallback."""
    impl_path = get_settings().embedding_service_impl
    if not impl_path:
        return UnavailableEmbeddingService("EMBEDDING_SERVICE_IMPL is empty")
    try:
        service = load_impl(impl_path)
    except Exception as exc:  # ImportError, AttributeError, model download failure...
        logger.warning("Embedding service %s not loaded: %s", impl_path, exc)
        return UnavailableEmbeddingService(f"{impl_path}: {exc}")
    if not isinstance(service, EmbeddingService):
        return UnavailableEmbeddingService(
            f"{impl_path} does not implement encode_text/encode_image"
        )
    logger.info("Embedding service loaded: %s", impl_path)
    return service
