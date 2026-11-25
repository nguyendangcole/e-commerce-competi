"""Unit tests for query planning: rule routing, LLM plan parsing and fallbacks."""
from __future__ import annotations

import json

import pytest

from ai.rag.core.query_router import (
    CHITCHAT,
    MIXED,
    POLICY,
    PRODUCT,
    HybridQueryPlanner,
    LLMQueryPlanner,
    QueryPlan,
    RuleBasedRouter,
    parse_json_object,
    plan_from_output,
)
from ai.rag.generation.prompts import build_planner_messages, build_rewrite_messages


class FakeLLM:
    """Returns a canned completion and records the messages it was given."""

    def __init__(self, output: str | Exception) -> None:
        self.output = output
        self.calls: list[list[dict[str, str]]] = []

    def complete(self, messages, *, max_new_tokens=None, temperature=None) -> str:
        self.calls.append(messages)
        if isinstance(self.output, Exception):
            raise self.output
        return self.output


# --- rule-based routing -----------------------------------------------------------


@pytest.mark.parametrize(
    ("query", "route"),
    [
        ("Tìm váy đen ngắn đi tiệc", PRODUCT),
        ("black leggings", PRODUCT),
        ("quan jean xanh", PRODUCT),
        ("Hàng giảm giá có được đổi trả không?", POLICY),
        ("hang giam gia co duoc doi tra khong", POLICY),
        ("giặt đồ giá bao nhiêu", POLICY),
        ("Mình nặng 50kg thì mặc size nào?", POLICY),
        ("Áo khoác da nam, đặt online bao lâu giao?", MIXED),
        ("cảm ơn shop", CHITCHAT),
        ("cam on shop nha", CHITCHAT),
    ],
)
def test_rules_route(query: str, route: str) -> None:
    assert RuleBasedRouter().classify(query)[0] == route


def test_rules_unaccented_collisions_do_not_fire() -> None:
    # "den" (đến / đen) and "do" (đồ / đỏ / do) are not colour words without accents.
    assert RuleBasedRouter().classify("den cua hang do")[1] is False


def test_policy_phrase_does_not_leak_into_product_terms() -> None:
    # "bảo quản" contains "quản", which folds to the same letters as "quần" (trousers).
    assert RuleBasedRouter().classify("bao quan do len the nao")[0] == POLICY


def test_rules_default_to_product_without_evidence() -> None:
    assert RuleBasedRouter().classify("hôm nay trời đẹp quá") == (PRODUCT, False)


def test_rules_plan_searches_the_original_query_only() -> None:
    plan = RuleBasedRouter().plan("Áo khoác da nam, đặt online bao lâu giao?")
    assert plan.planner == "rules"
    assert plan.product_queries == ("Áo khoác da nam, đặt online bao lâu giao?",)
    assert plan.policy_queries == ("Áo khoác da nam, đặt online bao lâu giao?",)


# --- parsing the planner output ------------------------------------------------------


def test_parse_json_object_ignores_surrounding_text() -> None:
    text = 'Sure! {"route": "policy", "policy_queries": ["a"]} Hope this helps.'
    assert parse_json_object(text) == {"route": "policy", "policy_queries": ["a"]}


@pytest.mark.parametrize("text", ["", "no json here", '{"route": "policy",', '["policy"]'])
def test_parse_json_object_rejects_invalid(text: str) -> None:
    assert parse_json_object(text) is None


def test_plan_rejects_unknown_route() -> None:
    assert plan_from_output("q", {"route": "shopping"}, num_queries=3) is None


def test_product_plan_trims_dedupes_and_drops_non_strings() -> None:
    data = {
        "route": "product",
        "product_queries": ["black dress", "Black  dress", 42, "", "mini dress", "extra", "more"],
        "policy_queries": ["should be ignored"],
    }
    plan = plan_from_output("váy đen", data, num_queries=3)
    # Invalid entries do not use up the budget of 3: cleaning happens before the cap.
    assert plan.product_queries == ("black dress", "mini dress", "extra")
    assert plan.policy_queries == ()
    assert plan.planner == "llm"


def test_product_plan_without_queries_searches_the_original() -> None:
    plan = plan_from_output("váy đen", {"route": "product", "product_queries": []}, num_queries=3)
    assert plan.product_queries == ("váy đen",)


def test_policy_plan_keeps_original_query_first() -> None:
    data = {
        "route": "policy",
        "policy_queries": ["hàng sale có đổi được không", "Chính sách đổi trả hàng sale"],
    }
    plan = plan_from_output("hàng sale có đổi được không", data, num_queries=3)
    assert plan.policy_queries == ("hàng sale có đổi được không", "Chính sách đổi trả hàng sale")
    assert plan.product_queries == ()


def test_mixed_plan_fills_both_branches() -> None:
    data = {"route": "mixed", "product_queries": ["blue jeans"], "policy_queries": ["trả góp"]}
    plan = plan_from_output("quần jean, trả góp được không", data, num_queries=2)
    assert plan.searches_products and plan.searches_policy
    assert plan.product_queries == ("blue jeans",)
    assert plan.policy_queries == ("quần jean, trả góp được không", "trả góp")


def test_zero_rewrites_keeps_translation_but_no_policy_variants() -> None:
    data = {"route": "mixed", "product_queries": ["a", "b"], "policy_queries": ["x", "y"]}
    plan = plan_from_output("q", data, num_queries=0)
    assert plan.product_queries == ("a",)
    assert plan.policy_queries == ("q",)


# --- LLM planner end to end ------------------------------------------------------------


def _json(**plan) -> str:
    return json.dumps(plan, ensure_ascii=False)


def test_llm_planner_uses_the_model_plan() -> None:
    llm = FakeLLM(_json(route="product", product_queries=["white office shirt"], policy_queries=[]))
    plan = LLMQueryPlanner(llm, num_queries=3).plan("áo sơ mi trắng đi làm")
    assert plan.planner == "llm"
    assert plan.product_queries == ("white office shirt",)
    assert llm.calls[0][-1] == {"role": "user", "content": "áo sơ mi trắng đi làm"}


@pytest.mark.parametrize("output", ["", "Tôi không hiểu", RuntimeError("OOM")])
def test_llm_planner_falls_back_to_rules(output) -> None:
    plan = LLMQueryPlanner(FakeLLM(output)).plan("hàng giảm giá có đổi trả không")
    assert plan.planner == "rules"
    assert plan.route == POLICY


def test_chitchat_verdict_cannot_override_keywords() -> None:
    llm = FakeLLM(_json(route="chitchat", product_queries=[], policy_queries=[]))
    plan = LLMQueryPlanner(llm).plan("chào shop, bảo hành bao lâu vậy?")
    assert plan.route == POLICY
    assert plan.planner == "rules"


def test_chitchat_without_keywords_is_kept() -> None:
    llm = FakeLLM(_json(route="chitchat", product_queries=[], policy_queries=[]))
    plan = LLMQueryPlanner(llm).plan("hôm nay trời đẹp quá")
    assert plan.route == CHITCHAT
    assert plan.planner == "llm"


# --- prompt -------------------------------------------------------------------------


def test_planner_examples_follow_the_configured_count() -> None:
    messages = build_planner_messages("q", num_queries=2)
    examples = [json.loads(m["content"]) for m in messages if m["role"] == "assistant"]
    assert {e["route"] for e in examples} == {PRODUCT, POLICY, MIXED, CHITCHAT}
    assert all(len(e["product_queries"]) <= 2 and len(e["policy_queries"]) <= 2 for e in examples)
    assert "2 different short ENGLISH" in messages[0]["content"]


def test_planner_prompt_without_rewrites_still_translates() -> None:
    messages = build_planner_messages("q", num_queries=0)
    examples = [json.loads(m["content"]) for m in messages if m["role"] == "assistant"]
    assert all(e["policy_queries"] == [] for e in examples)
    assert max(len(e["product_queries"]) for e in examples) == 1


# --- hybrid: semantic routing, LLM Multi-Query ----------------------------------------


class FixedRouter:
    """Stands in for SemanticRouter: returns one route, searching the message as typed."""

    def __init__(self, route: str) -> None:
        self.route = route

    def plan(self, query: str) -> QueryPlan:
        return QueryPlan(
            query=query,
            route=self.route,
            product_queries=(query,) if self.route in (PRODUCT, MIXED) else (),
            policy_queries=(query,) if self.route in (POLICY, MIXED) else (),
            planner="semantic",
        )


def test_hybrid_keeps_the_route_and_uses_llm_rewrites() -> None:
    llm = FakeLLM(
        _json(route="policy", product_queries=["blue jeans for men"], policy_queries=["trả góp 0%"])
    )
    plan = HybridQueryPlanner(FixedRouter(MIXED), llm).plan("quần jean nam, trả góp được không")
    assert plan.route == MIXED  # the "policy" in the LLM's JSON is ignored
    assert plan.planner == "semantic+llm"
    assert plan.product_queries == ("blue jeans for men",)
    assert plan.policy_queries == ("quần jean nam, trả góp được không", "trả góp 0%")


def test_hybrid_asks_only_for_the_routed_branch() -> None:
    llm = FakeLLM(_json(product_queries=["white office shirt"], policy_queries=["should be dropped"]))
    plan = HybridQueryPlanner(FixedRouter(PRODUCT), llm).plan("áo sơ mi trắng đi làm")
    assert plan.policy_queries == ()
    system = llm.calls[0][0]["content"]
    assert '"policy_queries": always []' in system
    assert "3 different short ENGLISH" in system


def test_hybrid_skips_the_llm_for_chitchat() -> None:
    llm = FakeLLM(_json(product_queries=["x"], policy_queries=[]))
    plan = HybridQueryPlanner(FixedRouter(CHITCHAT), llm).plan("chào shop")
    assert plan.route == CHITCHAT and llm.calls == []


def test_hybrid_skips_the_llm_when_there_is_nothing_to_rewrite() -> None:
    llm = FakeLLM(_json(policy_queries=["x"]))
    plan = HybridQueryPlanner(FixedRouter(POLICY), llm, num_queries=0).plan("bảo hành bao lâu")
    assert plan.policy_queries == ("bảo hành bao lâu",) and llm.calls == []


@pytest.mark.parametrize("output", ["", "Tôi không hiểu", RuntimeError("OOM")])
def test_hybrid_falls_back_to_the_routed_plan(output) -> None:
    plan = HybridQueryPlanner(FixedRouter(MIXED), FakeLLM(output)).plan("quần jean, trả góp không")
    assert plan.route == MIXED and plan.planner == "semantic"
    assert plan.product_queries == plan.policy_queries == ("quần jean, trả góp không",)


def test_rewrite_prompt_example_matches_the_route() -> None:
    messages = build_rewrite_messages("q", route=POLICY, num_queries=2)
    examples = [json.loads(m["content"]) for m in messages if m["role"] == "assistant"]
    assert len(examples) == 1
    assert examples[0]["product_queries"] == [] and len(examples[0]["policy_queries"]) == 2
