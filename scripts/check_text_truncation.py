"""Diagnose silent truncation of product descriptions by the SigLIP text tower.

A CLIP/SigLIP text encoder has a fixed context length (64 tokens for SigLIP, 77 for
OpenAI CLIP). Anything beyond it is dropped **without any warning**, so a description like

    "Short dress in imitation leather with a round neckline, concealed press-studs down the
     front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined."

may be indexed as only its first clause - the belt, the sleeves and the neckline never make
it into the vector. This script reports how much of the catalog is affected before you spend
a re-index on it.

    python scripts/check_text_truncation.py --csv catalog_sample_10.csv
    python scripts/check_text_truncation.py --csv catalog_final.csv --show 10

Needs open_clip + torch (the tokenizer only, no GPU).
"""
from __future__ import annotations

import argparse
import csv
import statistics
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings  # noqa: E402

TEXT_COLUMNS = ("description", "detail_desc", "caption")


def load_tokenizer(model_name: str):
    try:
        import open_clip
    except ImportError as exc:  # pragma: no cover
        raise SystemExit(
            "This script needs open_clip. Install with: pip install -r requirements.txt"
        ) from exc

    hub_name = model_name if model_name.startswith("hf-hub:") else f"hf-hub:{model_name}"
    return open_clip.get_tokenizer(hub_name)


def context_length(tokenizer) -> int:
    for attribute in ("context_length", "max_length", "model_max_length"):
        value = getattr(tokenizer, attribute, None)
        if isinstance(value, int) and value > 0:
            return value
    return 64  # SigLIP default


def token_count(tokenizer, text: str, limit: int) -> int:
    """Number of non-padding tokens; saturates at `limit` when the text is truncated."""
    tokens = tokenizer([text])[0]
    return int((tokens != 0).sum())


def pick_text(row: dict[str, str]) -> str:
    for column in TEXT_COLUMNS:
        value = (row.get(column) or "").strip()
        if value:
            return value
    return ""


def main() -> None:
    parser = argparse.ArgumentParser(description="Report description truncation by the text encoder.")
    parser.add_argument("--csv", required=True, help="Catalog CSV to inspect.")
    parser.add_argument("--model", default=None, help="Defaults to EMBEDDING_MODEL_NAME.")
    parser.add_argument("--show", type=int, default=5, help="Print the N longest descriptions.")
    args = parser.parse_args()

    model_name = args.model or get_settings().embedding_model_name
    tokenizer = load_tokenizer(model_name)
    limit = context_length(tokenizer)
    print(f"model           : {model_name}")
    print(f"context length  : {limit} tokens\n")

    rows = list(csv.DictReader(Path(args.csv).open(encoding="utf-8")))
    measured: list[tuple[int, int, str, str]] = []  # (tokens, chars, sku, text)
    for row in rows:
        text = pick_text(row)
        if not text:
            continue
        counted = token_count(tokenizer, text, limit)
        measured.append((counted, len(text), str(row.get("sku", "")), text))

    if not measured:
        print("No description/detail_desc/caption column found.")
        return

    truncated = [m for m in measured if m[0] >= limit]
    counts = [m[0] for m in measured]
    print(f"products with text : {len(measured)}")
    print(f"tokens  min/median/max : {min(counts)} / {statistics.median(counts):.0f} / {max(counts)}")
    print(f"at or over the limit   : {len(truncated)} ({len(truncated) / len(measured):.1%})")

    if truncated:
        print(
            "\nThese descriptions are cut off before the encoder sees them. Fix by indexing a "
            "compact, front-loaded string (name + colour + material + type + first clause) "
            "instead of the raw description, then re-index."
        )
        for counted, chars, sku, text in sorted(measured, reverse=True)[: args.show]:
            print(f"  {sku:>10}  {counted:>3} tokens / {chars:>4} chars  {text[:90]}...")


if __name__ == "__main__":
    main()
