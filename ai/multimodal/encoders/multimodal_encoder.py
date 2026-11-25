"""Multimodal Embedding Service for text and image feature extraction (AI-01 / AI-05).

Uses pretrained Marqo/marqo-fashionSigLIP from Hugging Face Hub.
"""
from __future__ import annotations

import io
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any, Union

import numpy as np
import open_clip
import torch
from PIL import Image

from ai.common.device import get_optimal_device
from ai.common.embeddings import compute_cosine_similarity
from backend.app.core.config import Settings, get_settings

logger = logging.getLogger("retail_system.ai.embedding")

ImageInput = Union[Image.Image, bytes, bytearray, io.BytesIO, str, Path]


class MultimodalEmbeddingService:
    """Singleton-ready service for encoding text and images into a shared embedding space."""

    def __init__(
        self,
        model_name: str | None = None,
        device: torch.device | str | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.raw_model_name = model_name or self.settings.embedding_model_name
        
        # Format model name for open_clip if loading from Hugging Face
        if not self.raw_model_name.startswith("hf-hub:") and "/" in self.raw_model_name:
            self.model_hub_name = f"hf-hub:{self.raw_model_name}"
        else:
            self.model_hub_name = self.raw_model_name

        # Resolve compute device
        if isinstance(device, torch.device):
            self.device = device
        elif isinstance(device, str):
            self.device = get_optimal_device(preference=device)
        else:
            self.device = get_optimal_device(preference=self.settings.embedding_device)

        logger.info(
            f"Initializing MultimodalEmbeddingService with model='{self.model_hub_name}' on device='{self.device}'"
        )

        try:
            self.model, self._preprocess_train, self.preprocess_val = (
                open_clip.create_model_and_transforms(self.model_hub_name, device=self.device)
            )
            self.tokenizer = open_clip.get_tokenizer(self.model_hub_name)
            self.model.eval()
        except Exception as e:
            logger.error(f"Failed to load embedding model '{self.model_hub_name}': {e}", exc_info=True)
            raise RuntimeError(f"Could not initialize embedding model: {e}") from e

        # Dynamically detect output embedding dimension
        self._dimension = self._detect_dimension()

        if getattr(self.settings, "embedding_require_pretrained", True):
            self._assert_pretrained_weights()

        logger.info(
            f"MultimodalEmbeddingService ready. Detected embedding dimension: {self._dimension}"
        )

    # Phrases whose pairwise similarity must differ for a trained text tower.
    _PROBE_RELATED = ("black leggings", "black tights")
    _PROBE_UNRELATED = "a photo of a dog"
    _PROBE_MIN_SPREAD = 0.05

    def _assert_pretrained_weights(self) -> None:
        """Fail loudly when open_clip fell back to random weights.

        `open_clip.create_model_and_transforms` does NOT raise when it cannot download the
        checkpoint: it logs "Model initialized randomly" and returns an untrained network.
        Everything downstream keeps working - 768-d vectors, L2 norm 1.0, HTTP 200 - while
        every similarity is meaningless and retrieval looks "random" for reasons no amount
        of strategy tuning can fix. The usual cause is a failed or partial download (no disk
        space, no network, HF rate limit).

        The probe costs three short text forwards (~ms) and compares a related pair with an
        unrelated one. A trained tower separates them by far more than 0.05; an untrained
        one puts every pair at ~0.99. Set EMBEDDING_REQUIRE_PRETRAINED=false to bypass.
        """
        try:
            related_a, related_b = (self.encode_text(t) for t in self._PROBE_RELATED)
            unrelated = self.encode_text(self._PROBE_UNRELATED)
        except Exception as exc:  # pragma: no cover - probe must never mask the real error
            logger.warning(f"Could not run the pretrained-weights probe: {exc}")
            return

        similar = compute_cosine_similarity(related_a, related_b)
        different = compute_cosine_similarity(related_a, unrelated)
        spread = similar - different

        if spread < self._PROBE_MIN_SPREAD:
            raise RuntimeError(
                f"Model '{self.raw_model_name}' appears to be UNTRAINED: "
                f"cos({self._PROBE_RELATED[0]!r}, {self._PROBE_RELATED[1]!r})={similar:.4f} vs "
                f"cos({self._PROBE_RELATED[0]!r}, {self._PROBE_UNRELATED!r})={different:.4f} "
                f"(spread {spread:.4f} < {self._PROBE_MIN_SPREAD}). open_clip logs "
                '"Model initialized randomly" when the checkpoint cannot be downloaded - check '
                "free disk space and network, clear the partial download in ~/.cache/huggingface, "
                "then retry. Any index built with this model contains meaningless vectors and "
                "must be rebuilt. Set EMBEDDING_REQUIRE_PRETRAINED=false to bypass this check."
            )
        logger.info(f"Pretrained-weights probe passed (similarity spread {spread:.4f}).")

    def _detect_dimension(self) -> int:
        """Detect actual output vector dimension using a lightweight probe."""
        with torch.inference_mode():
            dummy_text = self.tokenizer(["probe"]).to(self.device)
            text_feat = self.model.encode_text(dummy_text)
            dim = text_feat.shape[-1]
        return int(dim)

    @property
    def dimension(self) -> int:
        """Return the output vector dimension (e.g., 768)."""
        return self._dimension

    @property
    def model_name(self) -> str:
        """Return the base model name."""
        return self.raw_model_name

    def encode_text(self, text: str) -> list[float]:
        """Encode a single text string into a normalized 1D embedding vector.

        Args:
            text: Input string (e.g., 'black oversized t-shirt').

        Returns:
            1D list of floats representing the L2-normalized embedding.

        Raises:
            ValueError: If text is empty, whitespace only, or invalid.
        """
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Input text must be a non-empty string.")

        try:
            tokens = self.tokenizer([text.strip()]).to(self.device)
            with torch.inference_mode():
                features = self.model.encode_text(tokens)
                # L2 normalization
                norm = features.norm(dim=-1, keepdim=True)
                norm_features = features / torch.clamp(norm, min=1e-12)

            vector = norm_features.squeeze(0).detach().cpu().numpy().tolist()
            return [float(x) for x in vector]
        except Exception as e:
            logger.error(f"Error encoding text '{text[:50]}...': {e}", exc_info=True)
            raise

    def _load_pil_image(self, image: ImageInput) -> Image.Image:
        """Convert various image input representations into a PIL RGB Image."""
        if isinstance(image, Image.Image):
            return image.convert("RGB")
        elif isinstance(image, (bytes, bytearray)):
            try:
                img = Image.open(io.BytesIO(image))
                return img.convert("RGB")
            except Exception as e:
                raise ValueError(f"Failed to decode image from bytes: {e}") from e
        elif isinstance(image, io.BytesIO):
            try:
                img = Image.open(image)
                return img.convert("RGB")
            except Exception as e:
                raise ValueError(f"Failed to decode image from BytesIO: {e}") from e
        elif isinstance(image, (str, Path)):
            path = Path(image)
            if not path.exists() or not path.is_file():
                raise FileNotFoundError(f"Image file does not exist: {path}")
            try:
                img = Image.open(path)
                return img.convert("RGB")
            except Exception as e:
                raise ValueError(f"Failed to open image file '{path}': {e}") from e
        else:
            raise TypeError(f"Unsupported image input type: {type(image)}")

    def encode_image(self, image: ImageInput) -> list[float]:
        """Encode an image into a normalized 1D embedding vector.

        Args:
            image: PIL Image, bytes, file path, or BytesIO.

        Returns:
            1D list of floats representing the L2-normalized embedding.

        Raises:
            ValueError/TypeError: If image is invalid or corrupt.
        """
        pil_img = self._load_pil_image(image)

        try:
            tensor = self.preprocess_val(pil_img).unsqueeze(0).to(self.device)
            with torch.inference_mode():
                features = self.model.encode_image(tensor)
                # L2 normalization
                norm = features.norm(dim=-1, keepdim=True)
                norm_features = features / torch.clamp(norm, min=1e-12)

            vector = norm_features.squeeze(0).detach().cpu().numpy().tolist()
            return [float(x) for x in vector]
        except Exception as e:
            logger.error(f"Error encoding image: {e}", exc_info=True)
            raise

    def compute_similarity(self, vec1: list[float], vec2: list[float]) -> float:
        """Compute cosine similarity between two embedding vectors."""
        return compute_cosine_similarity(vec1, vec2)


@lru_cache(maxsize=1)
def get_embedding_service(
    model_name: str | None = None,
    device: str | None = None,
) -> MultimodalEmbeddingService:
    """Return a cached singleton instance of MultimodalEmbeddingService."""
    return MultimodalEmbeddingService(model_name=model_name, device=device)


# Alias to fulfill Person 2 contract (EMBEDDING_SERVICE_IMPL="ai.multimodal.encoders.multimodal_encoder:MultimodalEncoder")
MultimodalEncoder = MultimodalEmbeddingService

