"""Verify that the embedding model actually has its trained weights.

`open_clip` does not raise when it fails to download a checkpoint: it logs
"Model initialized randomly" and hands back an untrained network. Everything downstream
still works - 768-d vectors, L2 norm 1.0, HTTP 200 - while every similarity is noise. An
index built in that state contains meaningless vectors, and no amount of retrieval tuning
can rescue it, so check this first whenever search quality looks random.

    python scripts/check_model_weights.py
    python scripts/check_model_weights.py --model intfloat/multilingual-e5-base --kind text

Exit code 0 = weights look trained, 1 = untrained or unavailable.
"""
from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings  # noqa: E402

# Pairs whose similarity ordering any trained fashion/text encoder must get right.
PROBES: list[tuple[str, str, str]] = [
    ("black leggings", "black tights", "a photo of a dog"),
    ("red summer dress", "red floral dress", "stainless steel kitchen sink"),
    ("padded winter jacket", "warm puffer coat", "a bowl of noodles"),
]
MIN_SPREAD = 0.05


def cosine(a, b) -> float:
    return sum(x * y for x, y in zip(a, b))


def load_encoder(model_name: str, kind: str):
    if kind == "text":
        from ai.rag.embeddings.text_embedder import KnowledgeTextEmbedder

        embedder = KnowledgeTextEmbedder(model_name=model_name)
        return embedder.encode_query

    from ai.multimodal.encoders.multimodal_encoder import MultimodalEmbeddingService

    settings = get_settings().model_copy(update={"embedding_require_pretrained": False})
    service = MultimodalEmbeddingService(model_name=model_name, settings=settings)
    return service.encode_text


def main() -> None:
    parser = argparse.ArgumentParser(description="Check that the encoder is trained, not random.")
    parser.add_argument("--model", default=None, help="Defaults to EMBEDDING_MODEL_NAME.")
    parser.add_argument(
        "--kind",
        default="multimodal",
        choices=("multimodal", "text"),
        help="multimodal = FashionSigLIP (products), text = knowledge-base encoder.",
    )
    parser.add_argument("--min-spread", type=float, default=MIN_SPREAD)
    args = parser.parse_args()

    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(message)s")
    settings = get_settings()
    model_name = args.model or (
        settings.knowledge_embedding_model if args.kind == "text" else settings.embedding_model_name
    )

    print(f"model : {model_name}")
    try:
        encode = load_encoder(model_name, args.kind)
    except Exception as exc:
        print(f"\nFAILED to load the model: {exc}")
        raise SystemExit(1)

    worst = 1.0
    print("\n  related pair                                  similar  unrelated   spread")
    for anchor, related, unrelated in PROBES:
        va, vr, vu = encode(anchor), encode(related), encode(unrelated)
        similar, different = cosine(va, vr), cosine(va, vu)
        spread = similar - different
        worst = min(worst, spread)
        flag = "ok " if spread >= args.min_spread else "BAD"
        print(f"  {flag} {anchor[:38]:<38} {similar:8.4f} {different:10.4f} {spread:8.4f}")

    print(f"\nsmallest spread: {worst:.4f} (threshold {args.min_spread})")
    if worst < args.min_spread:
        print(
            "\nVERDICT: the model is NOT properly trained - the checkpoint was never downloaded.\n"
            "  1. free disk space (the checkpoint needs 1-2 GB) and check the network\n"
            "  2. delete the partial download under ~/.cache/huggingface/hub\n"
            "  3. re-run this script until it passes\n"
            "  4. RE-INDEX the catalog: vectors produced in this state are noise"
        )
        raise SystemExit(1)

    print("\nVERDICT: weights look trained. Retrieval quality issues are elsewhere.")


if __name__ == "__main__":
    main()
