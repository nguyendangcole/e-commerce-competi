"""Unit tests for the BM25 branch and dense + BM25 fusion of knowledge retrieval."""
from __future__ import annotations

import math
import unicodedata
from types import SimpleNamespace

import pytest

from ai.rag.retrieval.hybrid_retriever import dense_weight_for, fuse_dense_sparse
from ai.rag.retrieval.sparse_retriever import (
    BM25Encoder,
    BM25Index,
    document_terms,
    fold_accents,
    has_diacritics,
    idf,
    query_terms,
    term_index,
    tokenize,
)

DOCS = [
    "8.2 Thanh toán\n- Trả góp 0% qua thẻ tín dụng cho đơn từ 3.000.000 đ, kỳ hạn 3 hoặc 6 tháng.",
    "2.1 Thời hạn đổi trả\nHàng nguyên giá được đổi trả trong 30 ngày, hàng giảm giá 14 ngày.",
    "4.1 Bảng giá giặt ủi\nÁo sơ mi 30.000 đ, quần jeans 35.000 đ, áo len 45.000 đ.",
    "11 Khiếu nại\nMọi khiếu nại được phản hồi trong vòng 24 giờ làm việc.",
]


# --- tokenisation ------------------------------------------------------------------


def test_numbers_are_normalised_but_section_numbers_survive():
    assert tokenize("Phí 30.000 đ, đơn từ 3.000.000 đ") == ["phí", "30000", "đ", "đơn", "từ", "3000000", "đ"]
    assert tokenize("mục 2.1") == ["mục", "2", "1"]
    assert tokenize("1.5 kg") == ["1", "5", "kg"]


def test_percentages_stay_single_tokens():
    assert "0%" in tokenize("Trả góp 0% không?")
    assert "30%" in tokenize("giảm 30%")


def test_text_is_lowercased_and_nfc_normalised():
    assert tokenize(unicodedata.normalize("NFD", "Đổi TRẢ")) == ["đổi", "trả"]


def test_fold_accents():
    assert fold_accents("Đổi trả hàng giảm giá") == "Doi tra hang giam gia"


def test_documents_index_accented_and_folded_forms_with_bigrams():
    terms = document_terms("Đổi trả")
    assert {"đổi", "doi", "trả", "tra", "đổi_trả", "doi_tra"} <= set(terms)


def test_query_terms_are_distinct_and_not_folded():
    assert query_terms("đổi đổi trả") == ["đổi", "trả", "đổi_đổi", "đổi_trả"]
    assert "doi" not in query_terms("đổi")


def test_term_index_is_stable_uint32():
    assert term_index("đổi_trả") == term_index("đổi_trả")
    assert 0 <= term_index("đổi_trả") < 2**32


# --- BM25 ranking ------------------------------------------------------------------


@pytest.fixture(scope="module")
def index() -> BM25Index:
    return BM25Index(DOCS)


def test_exact_token_query_finds_the_right_chunk(index):
    """The case dense retrieval misses on the handbook (Q20)."""
    assert index.search("Cửa hàng có hỗ trợ trả góp 0% không?", 1)[0][0] == 0


def test_amounts_match_across_formats(index):
    assert index.search("áo sơ mi 30000 đ", 1)[0][0] == 2
    assert index.search("áo sơ mi 30.000đ", 1)[0][0] == 2


def test_query_without_diacritics_matches_accented_text(index):
    assert index.search("doi tra hang nguyen gia", 1)[0][0] == 1
    assert index.search("khieu nai phan hoi bao lau", 1)[0][0] == 3


def test_accented_query_does_not_match_a_different_accented_word():
    only = BM25Index(["đội bóng của cửa hàng"])
    assert only.search("đổi", 5) == []  # "đổi" (exchange) must not hit "đội" (team)
    assert only.search("doi", 5) != []  # unaccented query is ambiguous on purpose


def test_zero_score_documents_are_dropped(index):
    assert index.search("xyzzy", 5) == []


def test_in_memory_scores_follow_the_qdrant_idf_formula():
    encoder = BM25Encoder(avg_doc_len=5)
    idx = BM25Index(["áo len", "áo sơ mi", "quần jeans"], encoder)
    doc = encoder.encode_document("áo len").as_dict()
    expected = idf(3, 1) * doc[term_index("len")]  # only doc 0 contains "len"
    assert idx.scores("len")[0] == pytest.approx(expected)
    assert idf(3, 1) == pytest.approx(math.log(1 + (3 - 1 + 0.5) / (1 + 0.5)))


def test_term_weights_saturate_and_penalise_long_documents():
    encoder = BM25Encoder(k1=1.2, b=0.75, avg_doc_len=4)
    key = term_index("len")
    once = encoder.encode_document("áo len mới đẹp").as_dict()[key]
    twice = encoder.encode_document("len len mới đẹp").as_dict()[key]
    long = encoder.encode_document("áo len " + "rất " * 20).as_dict()[key]
    assert once < twice < 2 * once  # tf saturation
    assert long < once  # length normalisation


def test_query_vector_has_unit_weights():
    vector = BM25Encoder().encode_query("trả góp 0%")
    assert vector.values == [1.0] * len(vector.indices)
    assert vector.indices == sorted(vector.indices)


def test_invalid_avg_doc_len_is_rejected():
    with pytest.raises(ValueError):
        BM25Encoder(avg_doc_len=0)


# --- fusion ------------------------------------------------------------------------


def test_rrf_rewards_agreement_and_keeps_single_branch_hits():
    dense = [("a", 0.9), ("b", 0.8), ("c", 0.7)]
    sparse = [("d", 20.0), ("b", 10.0)]
    fused = fuse_dense_sparse(dense, sparse, key=lambda x: x[0], score=lambda x: x[1], k=60)

    assert [hit.item[0] for hit in fused] == ["b", "a", "d", "c"]
    top = fused[0]
    assert (top.dense_rank, top.sparse_rank) == (2, 2)
    assert (top.dense_score, top.sparse_score) == (0.8, 10.0)
    assert top.score == pytest.approx(2 / 62)
    sparse_only = next(hit for hit in fused if hit.item[0] == "d")
    assert sparse_only.dense_rank is None and sparse_only.sparse_rank == 1


def test_has_diacritics():
    assert has_diacritics("Đổi trả hàng")
    assert has_diacritics(unicodedata.normalize("NFD", "trả góp"))
    assert not has_diacritics("doi tra hang giam gia")
    assert not has_diacritics("return policy 0%")


def test_dense_weight_is_lowered_for_queries_typed_without_accents():
    settings = SimpleNamespace(knowledge_dense_weight=1.0, knowledge_unaccented_dense_weight=0.3)
    assert dense_weight_for("Hàng giảm giá có được đổi không?", settings) == 1.0
    assert dense_weight_for("hang giam gia co duoc doi khong", settings) == 0.3


def test_rrf_weights_and_limit():
    dense = [("a", 0.9)]
    sparse = [("b", 5.0)]
    fused = fuse_dense_sparse(
        dense, sparse, key=lambda x: x[0], score=lambda x: x[1], sparse_weight=2.0, limit=1
    )
    assert [hit.item[0] for hit in fused] == ["b"]
