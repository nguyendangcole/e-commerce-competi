"""Create the Qdrant collections: product_embeddings (AI-04), knowledge_chunks (AI-18).

    python scripts/init_qdrant.py                    # products only
    python scripts/init_qdrant.py --knowledge        # products + knowledge
    python scripts/init_qdrant.py --knowledge-only   # knowledge only
"""

from pathlib import Path
import argparse
import sys

# Allow running:
# python scripts/init_qdrant.py
# from project root.
PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings
from database.vector.collections import (
    create_knowledge_collection,
    create_product_collection,
)
from database.vector.qdrant_client import get_qdrant_client


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Initialize the Qdrant collections (products and/or knowledge)."
    )

    parser.add_argument(
        "--knowledge",
        action="store_true",
        help="Also create knowledge_chunks (AI-18).",
    )

    parser.add_argument(
        "--knowledge-only",
        action="store_true",
        help="Create only knowledge_chunks, leave product_embeddings alone.",
    )

    parser.add_argument(
        "--recreate",
        action="store_true",
        help=(
            "Delete and recreate product_embeddings. "
            "WARNING: removes existing points."
        ),
    )

    args = parser.parse_args()

    settings = get_settings()
    client = get_qdrant_client()

    if args.knowledge or args.knowledge_only:
        knowledge_created = create_knowledge_collection(
            client,
            settings=settings,
            recreate=args.recreate,
        )
        if knowledge_created:
            print(f"Created collection: {settings.knowledge_collection_name}")
        else:
            print(
                f"Collection already exists: {settings.knowledge_collection_name} "
                "(nothing changed)"
            )
        print(
            "Named vector: "
            f"{settings.knowledge_vector_name}="
            f"{settings.knowledge_embedding_dimension} (Cosine)"
        )
        if args.knowledge_only:
            return

    created = create_product_collection(
        client,
        settings=settings,
        recreate=args.recreate,
    )

    if created:
        print(
            f"Created collection: "
            f"{settings.qdrant_collection_name}"
        )
    else:
        print(
            f"Collection already exists: "
            f"{settings.qdrant_collection_name} "
            "(nothing changed)"
        )

    print(
        "Named vectors: "
        f"{settings.qdrant_image_vector_name}="
        f"{settings.embedding_dimension}, "
        f"{settings.qdrant_text_vector_name}="
        f"{settings.embedding_dimension}"
    )

    print("Distance: Cosine")


if __name__ == "__main__":
    main()