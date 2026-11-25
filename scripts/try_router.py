"""Try the /chat routers on your own messages from the terminal.

Prints the semantic route with its per-route scores and clause votes, next to the keyword
rules route for comparison. Needs the e5 model (already used by the knowledge base), but
no Qdrant, no API server and no LLM.

    python scripts/try_router.py "Tìm váy midi màu be" "hàng sale có đổi trả không"
    python scripts/try_router.py            # interactive: type a message, empty line quits
"""
from __future__ import annotations

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from ai.rag.core.query_router import RuleBasedRouter  # noqa: E402
from ai.rag.core.semantic_router import SemanticRouter, load_route_exemplars  # noqa: E402
from ai.rag.embeddings.text_embedder import build_text_embedder  # noqa: E402
from backend.app.core.config import get_settings  # noqa: E402


def show(router: SemanticRouter, rules: RuleBasedRouter, message: str) -> None:
    decision = router.decide(message)
    scores = "  ".join(f"{route}={score:.3f}" for route, score in decision.scores.items())
    print(f"\n{message}")
    print(f"  semantic: {decision.route:8s} ({scores})")
    for clause, vote, _ in decision.clauses:
        print(f"    clause {clause!r} -> {vote or 'not confident'}")
    print(f"  rules:    {rules.classify(message)[0]}")


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    settings = get_settings()
    path = Path(settings.rag_route_exemplars_path)
    router = SemanticRouter(
        build_text_embedder(settings),
        load_route_exemplars(path if path.is_absolute() else PROJECT_ROOT / path),
        top_k=settings.rag_semantic_top_k,
        margin=settings.rag_semantic_margin,
    )
    router.warm_up()
    rules = RuleBasedRouter()

    if len(sys.argv) > 1:
        for message in sys.argv[1:]:
            show(router, rules, message)
        return

    print("Type a message (empty line to quit).")
    while True:
        try:
            message = input("> ").strip()
        except EOFError:
            break
        if not message:
            break
        show(router, rules, message)


if __name__ == "__main__":
    main()
