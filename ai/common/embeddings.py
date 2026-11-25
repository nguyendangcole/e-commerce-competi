"""Embedding utilities and distance metric helpers."""
from __future__ import annotations
import numpy as np


def compute_cosine_similarity(vec1: list[float] | np.ndarray, vec2: list[float] | np.ndarray) -> float:
    """Compute cosine similarity between two 1D embedding vectors.

    If the vectors are already L2-normalized, this is equivalent to the dot product.

    Args:
        vec1: First embedding vector.
        vec2: Second embedding vector.

    Returns:
        Cosine similarity score as float.
    """
    v1 = np.asarray(vec1, dtype=np.float32)
    v2 = np.asarray(vec2, dtype=np.float32)

    if v1.shape != v2.shape:
        raise ValueError(f"Vector dimension mismatch: {v1.shape} vs {v2.shape}")

    norm1 = np.linalg.norm(v1)
    norm2 = np.linalg.norm(v2)

    if norm1 == 0 or norm2 == 0:
        return 0.0

    return float(np.dot(v1, v2) / (norm1 * norm2))


def l2_normalize(vector: np.ndarray) -> np.ndarray:
    """Normalize a vector to unit length (L2 norm = 1.0)."""
    norm = np.linalg.norm(vector)
    if norm == 0:
        return vector
    return vector / norm
