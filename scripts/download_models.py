"""Download every model the backend needs, once, and verify it (setup step).

Without this, the models are fetched lazily on the first API request (~3 GB), so a fresh
container looks "stuck" and a failed download can silently leave an untrained encoder
(see scripts/check_model_weights.py). Run it once after cloning; the files land in the
HuggingFace cache (HF_HOME, default ~/.cache/huggingface), which docker-compose mounts
into the backend container, so Docker never downloads them again.

    python scripts/download_models.py              # all models
    python scripts/download_models.py --skip-llm   # without Qwen (search only)

Set HF_TOKEN to avoid anonymous rate limits. Exit code 0 = everything downloaded and the
embedding models passed the trained-weights check.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.core.config import get_settings  # noqa: E402

# Only what transformers actually loads - skips the duplicate .bin / ONNX / OpenVINO
# copies some repos ship next to the safetensors file.
LLM_PATTERNS = ["*.json", "*.safetensors", "*.txt", "*.model", "*.tiktoken"]


def download_llm(model_name: str) -> None:
    from huggingface_hub import snapshot_download

    print(f"\n==> {model_name} (answer generation)")
    path = snapshot_download(model_name, allow_patterns=LLM_PATTERNS)
    print(f"    ok: {path}")


def download_and_check(kind: str, model_name: str) -> bool:
    # check_model_weights loads the model through the same code path as the API, which
    # downloads exactly the files that path needs, then proves the weights are trained.
    print(f"\n==> {model_name} ({kind} embeddings)", flush=True)
    result = subprocess.run(
        [sys.executable, str(PROJECT_ROOT / "scripts" / "check_model_weights.py"),
         "--kind", kind, "--model", model_name],
        cwd=PROJECT_ROOT,
    )
    return result.returncode == 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Pre-download and verify all models.")
    parser.add_argument("--skip-llm", action="store_true", help="Do not download Qwen.")
    args = parser.parse_args()

    settings = get_settings()
    failed: list[str] = []

    if not download_and_check("multimodal", settings.embedding_model_name):
        failed.append(settings.embedding_model_name)
    if not download_and_check("text", settings.knowledge_embedding_model):
        failed.append(settings.knowledge_embedding_model)
    if not args.skip_llm:
        try:
            download_llm(settings.llm_model_name)
        except Exception as exc:  # network / disk errors
            print(f"    FAILED: {exc}")
            failed.append(settings.llm_model_name)

    if failed:
        print(f"\nFAILED: {', '.join(failed)} - check disk space and network, then re-run.")
        raise SystemExit(1)
    print("\nAll models downloaded and verified.")


if __name__ == "__main__":
    main()
