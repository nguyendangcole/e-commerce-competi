"""Index knowledge documents into Qdrant (AI-19).

Examples
--------
    # inspect the chunking without loading a model or touching Qdrant
    python scripts/index_knowledge.py --dry-run --preview 5

    # index everything under data/knowledge into knowledge_chunks
    python scripts/index_knowledge.py

    # one file, wiping the collection first
    python scripts/index_knowledge.py --source data/knowledge/so_tay_chinh_sach_moda_store.md --recreate
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings  # noqa: E402
from ingestion.documents.chunk_documents import ChunkingConfig, describe_chunks  # noqa: E402
from ingestion.pipelines.rag_pipeline import (  # noqa: E402
    build_chunks,
    index_knowledge,
    preview_chunks,
)


def main() -> None:
    parser = argparse.ArgumentParser(description="Chunk, embed and index knowledge documents.")
    parser.add_argument("--source", default=None, help="File or directory (default: KNOWLEDGE_DOCS_DIR).")
    parser.add_argument("--max-chars", type=int, default=None, help="Chunk size budget.")
    parser.add_argument("--min-chars", type=int, default=None, help="Minimum chunk size before merging.")
    parser.add_argument("--overlap", type=int, default=None, help="Overlap between split chunks.")
    parser.add_argument("--recreate", action="store_true", help="Delete and recreate knowledge_chunks.")
    parser.add_argument("--no-replace", action="store_true", help="Keep previous chunks of the same document.")
    parser.add_argument("--dry-run", action="store_true", help="Chunk only: no embedding, no Qdrant.")
    parser.add_argument("--preview", type=int, default=0, help="Print the first N chunks.")
    parser.add_argument("--limit", type=int, default=None, help="Index at most N chunks (debugging).")
    parser.add_argument("--json", action="store_true", help="Print the report as JSON.")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    settings = get_settings()
    source = args.source or settings.knowledge_docs_dir

    config = ChunkingConfig(
        max_chars=args.max_chars or settings.knowledge_chunk_max_chars,
        min_chars=args.min_chars or settings.knowledge_chunk_min_chars,
        overlap_chars=settings.knowledge_chunk_overlap_chars if args.overlap is None else args.overlap,
    )

    if args.preview:
        _, chunks = build_chunks(source, settings=settings, config=config)
        print(preview_chunks(chunks, args.preview))
        print()
        print("chunk stats:", json.dumps(describe_chunks(chunks), ensure_ascii=False))
        if args.dry_run:
            return

    report = index_knowledge(
        source,
        settings=settings,
        config=config,
        recreate=args.recreate,
        replace=not args.no_replace,
        dry_run=args.dry_run,
        limit=args.limit,
    )

    if args.json:
        print(json.dumps(report.as_dict(), ensure_ascii=False, indent=2))
        return

    print(f"documents      : {report.documents}")
    print(f"chunks         : {report.chunks}")
    print(f"points written : {report.points_written}{' (dry run)' if report.dry_run else ''}")
    print(f"collection     : {settings.knowledge_collection_name}")
    print(f"embedding model: {settings.knowledge_embedding_model} ({settings.knowledge_embedding_dimension}-d)")
    print(f"duration       : {report.duration_seconds:.1f}s")
    for doc_id, stats in report.per_document.items():
        print(f"  - {doc_id}: {json.dumps(stats, ensure_ascii=False)}")


if __name__ == "__main__":
    main()
