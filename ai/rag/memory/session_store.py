"""Small, thread-safe store for short-lived chat sessions.

The API is deliberately backed by memory rather than a module-level list in a route:
it gives every session an expiry, bounds the total amount retained, and is easy to
replace with Redis later without changing the chat service contract.
"""
from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import RLock
from typing import Protocol


@dataclass(frozen=True)
class StoredMessage:
    """A single customer or assistant message retained for one session."""

    role: str
    content: str
    created_at: datetime


class ConversationStore(Protocol):
    def get(self, session_id: str) -> list[StoredMessage]: ...

    def append(self, session_id: str, role: str, content: str) -> None: ...

    def clear(self, session_id: str) -> bool: ...


class SessionStore:
    """Bounded in-process session storage with TTL-based cleanup.

    It intentionally stores only text needed for the current conversation. It is
    not a customer profile or an audit log, and data disappears when the process
    restarts. Production deployments can implement this same interface with Redis.
    """

    def __init__(self, *, ttl_seconds: int = 86_400, max_sessions: int = 1_000) -> None:
        self._ttl = timedelta(seconds=max(1, ttl_seconds))
        self._max_sessions = max(1, max_sessions)
        self._sessions: OrderedDict[str, list[StoredMessage]] = OrderedDict()
        self._updated_at: dict[str, datetime] = {}
        self._lock = RLock()

    def get(self, session_id: str) -> list[StoredMessage]:
        with self._lock:
            self._purge_expired()
            messages = self._sessions.get(session_id, [])
            if session_id in self._sessions:
                self._sessions.move_to_end(session_id)
            return list(messages)

    def append(self, session_id: str, role: str, content: str) -> None:
        if role not in {"user", "assistant"}:
            raise ValueError("role must be 'user' or 'assistant'")
        with self._lock:
            self._purge_expired()
            now = datetime.now(UTC)
            messages = self._sessions.setdefault(session_id, [])
            messages.append(StoredMessage(role=role, content=content, created_at=now))
            self._updated_at[session_id] = now
            self._sessions.move_to_end(session_id)
            while len(self._sessions) > self._max_sessions:
                expired_id, _ = self._sessions.popitem(last=False)
                self._updated_at.pop(expired_id, None)

    def clear(self, session_id: str) -> bool:
        with self._lock:
            existed = session_id in self._sessions
            self._sessions.pop(session_id, None)
            self._updated_at.pop(session_id, None)
            return existed

    def _purge_expired(self) -> None:
        cutoff = datetime.now(UTC) - self._ttl
        expired = [session_id for session_id, updated in self._updated_at.items() if updated < cutoff]
        for session_id in expired:
            self._sessions.pop(session_id, None)
            self._updated_at.pop(session_id, None)


class RedisSessionStore:
    """Redis implementation of :class:`ConversationStore`.

    Messages are stored as one JSON value per session and Redis applies the TTL.
    The client is injected so this class remains easy to test without a running Redis.
    """

    def __init__(self, client, *, ttl_seconds: int = 86_400, key_prefix: str = "retail:chat:") -> None:
        self._client = client
        self._ttl_seconds = max(1, ttl_seconds)
        self._key_prefix = key_prefix

    def get(self, session_id: str) -> list[StoredMessage]:
        import json

        raw = self._client.get(self._key(session_id))
        if raw is None:
            return []
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8")
        try:
            rows = json.loads(raw)
            return [
                StoredMessage(
                    role=row["role"],
                    content=row["content"],
                    created_at=datetime.fromisoformat(row["created_at"]),
                )
                for row in rows
                if row.get("role") in {"user", "assistant"}
            ]
        except (TypeError, ValueError, KeyError):
            # A malformed/legacy value must not break a customer's new chat.
            self._client.delete(self._key(session_id))
            return []

    def append(self, session_id: str, role: str, content: str) -> None:
        import json

        if role not in {"user", "assistant"}:
            raise ValueError("role must be 'user' or 'assistant'")
        messages = self.get(session_id)
        messages.append(StoredMessage(role=role, content=content, created_at=datetime.now(UTC)))
        payload = [
            {"role": item.role, "content": item.content, "created_at": item.created_at.isoformat()}
            for item in messages
        ]
        self._client.setex(self._key(session_id), self._ttl_seconds, json.dumps(payload, ensure_ascii=False))

    def clear(self, session_id: str) -> bool:
        return bool(self._client.delete(self._key(session_id)))

    def _key(self, session_id: str) -> str:
        return f"{self._key_prefix}{session_id}"
