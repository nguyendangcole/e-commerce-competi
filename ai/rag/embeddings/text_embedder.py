"""Text embedding model for knowledge chunks (AI-17).

Why a *second* embedding model next to FashionSigLIP: SigLIP was trained to align fashion
photos with short English product captions. It is the right model for "black leather dress"
-> product image, and the wrong one for "Toi cat the RFID roi co doi tra duoc khong?" ->
a paragraph of a Vietnamese policy handbook (long text, no visual content, Vietnamese).
The knowledge base therefore uses a multilingual *text* encoder; the two collections stay
independent and each keeps the model it is good with.

Default model: ``intfloat/multilingual-e5-base`` - 768 dimensions (same as the product
collection, so the Qdrant config is uniform), 512-token window, strong on Vietnamese,
~1.1 GB. Alternatives worth trying are set through ``KNOWLEDGE_EMBEDDING_MODEL``:

* ``AITeamVN/Vietnamese_Embedding`` - Vietnamese-specialised, 1024-d (set
  ``KNOWLEDGE_EMBEDDING_DIMENSION=1024``).
* ``bkai-foundation-models/vietnamese-bi-encoder`` - 768-d, lighter (~500 MB).
* ``intfloat/multilingual-e5-small`` - 384-d, fastest, for laptops without a GPU.

E5 models are asymmetric: passages must be prefixed with ``passage: `` and queries with
``query: ``. That is handled here so callers never have to think about it.

``torch``/``transformers`` are imported lazily inside ``__init__`` so that importing this
module (or running the unit tests) does not require the ML stack.
"""
from __future__ import annotations

import hashlib
import logging
import math
import re
from collections.abc import Sequence
from typing import Any, Protocol, runtime_checkable

from backend.app.core.config import Settings, get_settings

logger = logging.getLogger("retail_system.ai.rag.embeddings")

_E5_MODEL_RE = re.compile(r"(^|/)(multilingual-)?e5", re.IGNORECASE)


@runtime_checkable
class TextEmbedder(Protocol):
    """Contract used by the ingestion pipeline (AI-19) and the retrieval API (AI-20)."""

    @property
    def dimension(self) -> int: ...

    def encode_query(self, text: str) -> list[float]: ...

    def encode_passages(self, texts: Sequence[str]) -> list[list[float]]: ...


class KnowledgeTextEmbedder:
    """Mean-pooled, L2-normalised sentence embeddings from a HuggingFace text encoder."""

    def __init__(
        self,
        model_name: str | None = None,
        device: str | None = None,
        *,
        batch_size: int | None = None,
        max_length: int = 512,
        settings: Settings | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.model_name = model_name or self.settings.knowledge_embedding_model
        self.batch_size = batch_size or self.settings.knowledge_embedding_batch_size
        self.max_length = max_length
        self.uses_e5_prefixes = bool(_E5_MODEL_RE.search(self.model_name))

        try:
            import torch
            from transformers import AutoModel, AutoTokenizer
        except ImportError as exc:  # pragma: no cover - depends on the environment
            raise RuntimeError(
                "KnowledgeTextEmbedder needs 'torch' and 'transformers'. Install them with "
                "`pip install -r requirements.txt`, or set KNOWLEDGE_EMBEDDING_MOCK_MODE=true "
                "to use the deterministic offline embedder."
            ) from exc

        self._torch = torch
        from ai.common.device import get_optimal_device

        self.device = get_optimal_device(
            preference=device or self.settings.knowledge_embedding_device
        )
        logger.info("Loading knowledge text encoder %s on %s", self.model_name, self.device)
        self._tokenizer = AutoTokenizer.from_pretrained(self.model_name)
        self._model = AutoModel.from_pretrained(self.model_name).to(self.device)
        self._model.eval()
        self._dimension = int(self._model.config.hidden_size)

        configured = self.settings.knowledge_embedding_dimension
        if self._dimension != configured:
            logger.warning(
                "Model %s outputs %d dimensions but KNOWLEDGE_EMBEDDING_DIMENSION=%d. "
                "Recreate the collection with the correct size.",
                self.model_name,
                self._dimension,
                configured,
            )

    @property
    def dimension(self) -> int:
        return self._dimension

    # --- encoding -------------------------------------------------------------

    def encode_passages(self, texts: Sequence[str]) -> list[list[float]]:
        """Embed document chunks (indexing side)."""
        prepared = [self._prepare(t, is_query=False) for t in texts]
        vectors: list[list[float]] = []
        for start in range(0, len(prepared), self.batch_size):
            vectors.extend(self._encode_batch(prepared[start : start + self.batch_size]))
        return vectors

    def encode_query(self, text: str) -> list[float]:
        """Embed a user question (search side)."""
        if not text or not text.strip():
            raise ValueError("Query text must be a non-empty string.")
        return self._encode_batch([self._prepare(text, is_query=True)])[0]

    # The backend's generic embedding contract also calls encode_text().
    def encode_text(self, text: str) -> list[float]:
        return self.encode_query(text)

    def _prepare(self, text: str, *, is_query: bool) -> str:
        text = " ".join((text or "").split())
        if not self.uses_e5_prefixes:
            return text
        return f"query: {text}" if is_query else f"passage: {text}"

    def _encode_batch(self, texts: list[str]) -> list[list[float]]:
        torch = self._torch
        encoded = self._tokenizer(
            texts,
            padding=True,
            truncation=True,
            max_length=self.max_length,
            return_tensors="pt",
        ).to(self.device)

        with torch.inference_mode():
            output = self._model(**encoded)
            hidden = output.last_hidden_state
            mask = encoded["attention_mask"].unsqueeze(-1).type_as(hidden)
            pooled = (hidden * mask).sum(dim=1) / mask.sum(dim=1).clamp(min=1e-9)
            normed = pooled / pooled.norm(dim=-1, keepdim=True).clamp(min=1e-12)

        return [[float(x) for x in row] for row in normed.detach().cpu().numpy()]


class HashingTextEmbedder:
    """Deterministic offline embedder - no model download, no torch.

    Hashes character 3-grams and word unigrams into a fixed-size vector (the classic
    "hashing trick"). It is *not* semantic, but it is lexical, reproducible and instant,
    which makes the ingestion pipeline, the API and the evaluation script runnable on a
    machine without the ML stack (CI, demos, teammates without a GPU). Enable with
    ``KNOWLEDGE_EMBEDDING_MOCK_MODE=true``.
    """

    def __init__(self, dimension: int | None = None, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self._dimension = dimension or self.settings.knowledge_embedding_dimension

    @property
    def dimension(self) -> int:
        return self._dimension

    def encode_passages(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._encode(t) for t in texts]

    def encode_query(self, text: str) -> list[float]:
        return self._encode(text)

    def encode_text(self, text: str) -> list[float]:
        return self._encode(text)

    def _encode(self, text: str) -> list[float]:
        vector = [0.0] * self._dimension
        normalised = " ".join((text or "").lower().split())
        features: list[str] = normalised.split()
        features += [normalised[i : i + 3] for i in range(max(0, len(normalised) - 2))]
        for feature in features:
            digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
            index = int.from_bytes(digest[:4], "big") % self._dimension
            sign = 1.0 if digest[4] % 2 == 0 else -1.0
            vector[index] += sign
        norm = math.sqrt(sum(v * v for v in vector))
        if norm < 1e-12:
            vector[0] = 1.0
            return vector
        return [v / norm for v in vector]


def build_text_embedder(settings: Settings | None = None, **kwargs: Any) -> TextEmbedder:
    """Return the configured knowledge embedder (real model, or the offline fallback)."""
    settings = settings or get_settings()
    if settings.knowledge_embedding_mock_mode:
        logger.warning(
            "KNOWLEDGE_EMBEDDING_MOCK_MODE=true - using HashingTextEmbedder (lexical, not semantic)."
        )
        return HashingTextEmbedder(settings=settings)
    return KnowledgeTextEmbedder(settings=settings, **kwargs)
