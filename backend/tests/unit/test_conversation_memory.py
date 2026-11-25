"""Tests for bounded conversation context and its /chat integration."""
from __future__ import annotations

from ai.rag.core.query_router import QueryPlan
from ai.rag.memory.conversation_memory import ConversationMemory
from ai.rag.memory.session_store import RedisSessionStore, SessionStore
from backend.app.schemas.search import TextSearchResponse
from backend.app.services.rag_service import RAGChatService


class CapturingPlanner:
    def __init__(self) -> None:
        self.queries: list[str] = []

    def plan(self, query: str) -> QueryPlan:
        self.queries.append(query)
        return QueryPlan(query=query, route="product", product_queries=(query,), policy_queries=(), planner="rules")


class EmptySearch:
    def search_text(self, query: str, *, top_k: int) -> TextSearchResponse:
        return TextSearchResponse(query=query, results=[], total=0)


class EmptyKnowledge:
    pass


class CapturingLLM:
    def __init__(self) -> None:
        self.queries: list[str] = []

    def generate_answer(self, query, products, knowledge=None) -> str:
        self.queries.append(query)
        return "I couldn't find a matching product in the current catalog."

    def complete(self, messages, **kwargs) -> str:
        return ""


def test_memory_adds_previous_turn_to_follow_up_and_can_be_cleared() -> None:
    memory = ConversationMemory(SessionStore(), history_turns=2, max_context_chars=1_000)
    planner = CapturingPlanner()
    llm = CapturingLLM()
    service = RAGChatService(planner, EmptySearch(), EmptyKnowledge(), llm, memory=memory)

    first = service.chat("I need a short black dress", top_k=1)
    assert first.session_id

    service.chat("same one, but grey", top_k=1, session_id=first.session_id)
    assert "Customer: I need a short black dress" in planner.queries[-1]
    assert "Current customer message: same one, but grey" in llm.queries[-1]

    assert service.clear_session(first.session_id) is True
    service.chat("same one, but blue", top_k=1, session_id=first.session_id)
    assert planner.queries[-1] == "same one, but blue"


def test_memory_keeps_only_recent_turns_and_truncates_context() -> None:
    memory = ConversationMemory(SessionStore(), history_turns=1, max_context_chars=300)
    memory.record("s", "first preference", "first answer")
    memory.record("s", "second preference", "second answer")

    context = memory.contextualize("s", "follow up")
    assert "first preference" not in context
    assert "second preference" in context
    assert context.endswith("Current customer message: follow up")


class FakeRedis:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}
        self.ttls: dict[str, int] = {}

    def get(self, key: str):
        return self.values.get(key)

    def setex(self, key: str, ttl: int, value: str) -> None:
        self.values[key] = value
        self.ttls[key] = ttl

    def delete(self, key: str) -> int:
        existed = key in self.values
        self.values.pop(key, None)
        return int(existed)


def test_redis_store_serializes_messages_and_refreshes_ttl() -> None:
    redis = FakeRedis()
    store = RedisSessionStore(redis, ttl_seconds=90, key_prefix="test:")
    store.append("session", "user", "black dress")
    store.append("session", "assistant", "Here are options")

    assert [(m.role, m.content) for m in store.get("session")] == [
        ("user", "black dress"),
        ("assistant", "Here are options"),
    ]
    assert redis.ttls["test:session"] == 90
    assert store.clear("session") is True
    assert store.get("session") == []
