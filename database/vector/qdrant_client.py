"""Shared Qdrant client factory.

Keep Qdrant construction in the repository/infrastructure layer so API routes do not
instantiate database clients directly.
"""
from qdrant_client import QdrantClient

from backend.app.core.config import get_settings


def get_qdrant_client() -> QdrantClient:
    """Create a Qdrant client using the central application settings."""
    settings = get_settings()
    return QdrantClient(url=settings.qdrant_url, timeout=10.0)
