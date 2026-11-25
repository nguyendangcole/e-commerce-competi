"""Conversation-memory policy used by the retail chat service."""
from __future__ import annotations

from .session_store import ConversationStore, SessionStore, StoredMessage


class ConversationMemory:
    """Build a bounded, labelled context from recent chat turns.

    The customer message remains the final instruction.  This is important for
    follow-ups such as "the same one, but black" while preventing old turns from
    growing indefinitely into the LLM prompt.
    """

    def __init__(
        self,
        store: ConversationStore | None = None,
        *,
        history_turns: int = 6,
        max_context_chars: int = 3_000,
    ) -> None:
        self._store = store or SessionStore()
        self._history_turns = max(0, history_turns)
        self._max_context_chars = max(200, max_context_chars)

    def contextualize(self, session_id: str, query: str) -> str:
        """Return a prompt-safe query containing the recent conversation, if any."""
        history = self.history(session_id)
        if not history:
            return query

        lines = ["Previous conversation (use only to resolve references):"]
        for message in history:
            speaker = "Customer" if message.role == "user" else "Assistant"
            lines.append(f"{speaker}: {message.content}")
        lines.extend(["", f"Current customer message: {query}"])
        context = "\n".join(lines)
        # Preserve the newest/current content when the history is unusually long.
        return context[-self._max_context_chars :]

    def history(self, session_id: str) -> list[StoredMessage]:
        if self._history_turns == 0:
            return []
        messages = self._store.get(session_id)
        return messages[-(self._history_turns * 2) :]

    def record(self, session_id: str, query: str, answer: str) -> None:
        self._store.append(session_id, "user", _clean_message(query))
        self._store.append(session_id, "assistant", _clean_message(answer))

    def clear(self, session_id: str) -> bool:
        return self._store.clear(session_id)


def _clean_message(value: str, *, max_chars: int = 1_500) -> str:
    """Collapse whitespace and cap one stored turn so a client cannot bloat memory."""
    return " ".join(value.split())[:max_chars]
