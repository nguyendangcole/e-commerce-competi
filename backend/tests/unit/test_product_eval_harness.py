"""Unit tests for the product-retrieval evaluation harness (evaluation/multimodal/run_eval.py).

The harness decides whether a retrieval change helped, so its metric arithmetic has to be
right. These tests exercise it without Qdrant and without a model.
"""
from __future__ import annotations

import importlib.util
import json
import math
import sys
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[3]
QUERIES_FILE = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "product_queries.json"


def _load_harness():
    path = PROJECT_ROOT / "evaluation" / "multimodal" / "run_eval.py"
    spec = importlib.util.spec_from_file_location("product_eval_harness", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    # Register before exec: @dataclass resolves annotations through sys.modules.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


harness = _load_harness()


def _result(retrieved, relevant, **kwargs):
    return harness.QueryResult(
        query_id=kwargs.get("query_id", "Q"),
        query_type=kwargs.get("query_type", "text"),
        label="test",
        retrieved=list(retrieved),
        relevant=set(relevant),
        skipped=kwargs.get("skipped"),
    )


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------


def test_ranks_and_reciprocal_rank():
    result = _result(["X", "A", "Y", "B"], {"A", "B"})
    assert result.relevant_ranks == [2, 4]
    assert result.first_relevant_rank == 2
    assert result.reciprocal_rank == 0.5
    assert result.hit is True


def test_a_complete_miss_scores_zero():
    result = _result(["X", "Y"], {"A"})
    assert result.relevant_ranks == []
    assert result.hit is False
    assert result.reciprocal_rank == 0.0
    assert result.ndcg == 0.0


def test_precision_and_recall():
    result = _result(["A", "X", "B", "Y"], {"A", "B", "C"})
    assert result.precision == 0.5           # 2 of 4 retrieved are relevant
    assert pytest.approx(result.recall) == 2 / 3  # 2 of 3 relevant items found


def test_recall_is_capped_by_top_k():
    """With 10 relevant products but only 3 slots, finding all 3 is recall 1.0, not 0.3."""
    result = _result(["A", "B", "C"], {f"P{i}" for i in range(10)} | {"A", "B", "C"})
    assert result.recall == 1.0


def test_ndcg_rewards_putting_hits_first():
    early = _result(["A", "B", "X", "Y"], {"A", "B"})
    late = _result(["X", "Y", "A", "B"], {"A", "B"})
    assert early.ndcg == 1.0
    assert late.ndcg < early.ndcg
    expected_late = (1 / math.log2(4) + 1 / math.log2(5)) / (1 / math.log2(2) + 1 / math.log2(3))
    assert pytest.approx(late.ndcg, abs=1e-9) == expected_late


def test_summary_excludes_skipped_queries():
    results = [
        _result(["A"], {"A"}),
        _result([], {"A"}, skipped="missing image"),
        _result(["X"], {"A"}),
    ]
    summary = harness.summarize(results, top_k=5)
    assert summary["queries"] == 2
    assert summary["skipped"] == 1
    assert summary["hit_rate@5"] == 0.5
    assert summary["misses"] == 1


def test_summary_of_an_all_skipped_run():
    summary = harness.summarize([_result([], {"A"}, skipped="no data")], top_k=5)
    assert summary == {"queries": 0, "skipped": 1}


# ---------------------------------------------------------------------------
# Relevance resolution
# ---------------------------------------------------------------------------


def _catalog():
    return harness.Catalog(
        by_sku={
            "SP00001": {"sku": "SP00001", "product_type": "Leggings/Tights", "color_family": "Black", "material": "Jersey"},
            "SP00005": {"sku": "SP00005", "product_type": "Leggings/Tights", "color_family": "Black", "material": "Faux leather"},
            "SP00009": {"sku": "SP00009", "product_type": "Shorts", "color_family": "Pink", "material": "Viscose"},
        }
    )


def test_attribute_matching_is_conjunctive_and_case_insensitive():
    catalog = _catalog()
    assert catalog.matching({"product_type": "leggings/tights"}) == {"SP00001", "SP00005"}
    assert catalog.matching({"product_type": "Leggings/Tights", "material": "Jersey"}) == {"SP00001"}
    assert catalog.matching({"color_family": "Turquoise"}) == set()
    assert catalog.matching({}) == set()


def test_relevant_set_merges_explicit_skus_and_attributes():
    catalog = _catalog()
    relevant = catalog.relevant_set(
        {"relevant_skus": ["SP00009"], "relevant_attributes": {"material": "Jersey"}}
    )
    assert relevant == {"SP00009", "SP00001"}


def test_exclude_self_drops_the_query_image_from_the_relevant_set():
    catalog = _catalog()
    relevant = catalog.relevant_set(
        {
            "image": "anh_san_pham/SP00001.jpg",
            "exclude_self": True,
            "relevant_attributes": {"product_type": "Leggings/Tights"},
        }
    )
    assert relevant == {"SP00005"}


# ---------------------------------------------------------------------------
# Dataset sanity
# ---------------------------------------------------------------------------


def test_query_file_is_well_formed():
    payload = json.loads(QUERIES_FILE.read_text(encoding="utf-8"))
    queries = payload["queries"]
    assert len(queries) >= 20

    ids = [q["id"] for q in queries]
    assert len(ids) == len(set(ids)), "query ids must be unique"

    types = {q.get("type", "text") for q in queries}
    assert {"text", "image", "hybrid"} <= types

    for q in queries:
        assert q.get("relevant_skus") or q.get("relevant_attributes"), f"{q['id']} has no ground truth"
        if q.get("type") in {"image", "hybrid"}:
            assert q.get("image"), f"{q['id']} is an image query without an image"
        if q.get("type") in {"text", "hybrid"}:
            assert q.get("query"), f"{q['id']} needs a text query"


def test_comparison_table_renders_every_configuration():
    summaries = {
        "text_strategy=text": {"hit_rate@10": 0.3, "recall@10": 0.2, "misses": 7},
        "text_strategy=image": {"hit_rate@10": 0.8, "recall@10": 0.6, "misses": 2},
    }
    table = harness.comparison_table(summaries, top_k=10)
    assert "text_strategy=text" in table and "text_strategy=image" in table
    assert "hit_rate@10" in table and "0.8" in table


def test_build_filter_expands_gender_and_ignores_empty_specs():
    assert harness.build_filter(None) is None
    assert harness.build_filter({}) is None
    product_filter = harness.build_filter({"color": "Black", "gender": "women"})
    assert product_filter is not None
    assert product_filter.color == "Black"
    assert "Women" in product_filter.target_groups
