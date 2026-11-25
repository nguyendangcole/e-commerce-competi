"""Small connectivity check for the local Qdrant instance."""
from qdrant_client import QdrantClient

from backend.app.core.config import get_settings


def main() -> None:
    settings = get_settings()
    client = QdrantClient(url=settings.qdrant_url, timeout=5.0)
    collections = client.get_collections().collections

    print(f"Qdrant connection: OK ({settings.qdrant_url})")
    print(f"Collections: {[collection.name for collection in collections]}")
    print(
        "Named vectors reserved for this project: "
        f"{settings.qdrant_image_vector_name}, {settings.qdrant_text_vector_name}"
    )


if __name__ == "__main__":
    main()
