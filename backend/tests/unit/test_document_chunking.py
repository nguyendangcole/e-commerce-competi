"""Unit tests for the knowledge ingestion pipeline (AI-14 / AI-15 / AI-16 / AI-17)."""
from __future__ import annotations

from pathlib import Path

import pytest

from ai.rag.embeddings.text_embedder import HashingTextEmbedder
from database.vector.knowledge_schemas import (
    KnowledgeChunkPayload,
    make_chunk_id,
    make_point_id,
)
from ingestion.documents.chunk_documents import (
    ChunkingConfig,
    chunk_document,
    describe_chunks,
    parse_sections,
    split_blocks,
)
from ingestion.documents.embed_documents import embed_chunks
from ingestion.documents.load_documents import (
    RawDocument,
    clean_text,
    detect_document_language,
    is_noise_line,
    load_document,
    parse_front_matter,
)

POLICY_DOC = Path(__file__).resolve().parents[3] / "data" / "knowledge" / "so_tay_chinh_sach_moda_store.md"


@pytest.fixture(scope="module")
def policy_document() -> RawDocument:
    return load_document(POLICY_DOC)


@pytest.fixture(scope="module")
def policy_chunks(policy_document: RawDocument) -> list[KnowledgeChunkPayload]:
    return chunk_document(policy_document)


# ---------------------------------------------------------------------------
# AI-15 preprocessing
# ---------------------------------------------------------------------------


def test_clean_text_drops_page_furniture():
    raw = (
        "Trang 3 / 14\n"
        "Noi dung thuc su\n"
        "Phiên bản 1.0 · Áp dụng từ 01/10/2026\n"
    )
    assert clean_text(raw) == "Noi dung thuc su"


def test_clean_text_normalises_bullets_and_whitespace():
    cleaned = clean_text("• mục một\n·  mục hai\n\n\n\nmục ba   ")
    assert cleaned.split("\n") == ["- mục một", "- mục hai", "", "mục ba"]


def test_clean_text_normalises_unicode_to_nfc():
    decomposed = "đổi trả"  # combining marks
    assert clean_text(decomposed) == "đổi trả"


def test_is_noise_line_detects_page_numbers():
    assert is_noise_line("Trang 12 / 14")
    assert is_noise_line("  7 ")
    assert not is_noise_line("2.1 Thời hạn đổi trả")


def test_front_matter_is_parsed_and_stripped():
    meta, body = parse_front_matter('---\ndoc_id: abc\ntitle: "Hello"\n---\n# Body\n')
    assert meta == {"doc_id": "abc", "title": "Hello"}
    assert body.strip() == "# Body"


def test_load_document_reads_metadata(policy_document: RawDocument):
    assert policy_document.doc_id == "moda-policy-v1"
    assert policy_document.doc_type == "policy"
    assert policy_document.language == "vi"
    assert policy_document.version == "1.0"
    assert "---" not in policy_document.text.split("\n")[0]


def test_detect_document_language():
    assert detect_document_language("store_policy_handbook_en.pdf", "Some text") == "en"
    assert detect_document_language("policy-en.txt", "Some text") == "en"
    assert detect_document_language("chinh_sach_vi.md", "Some text") == "vi"
    assert detect_document_language("policy.md", "Chính sách đổi trả hàng cho khách") == "vi"
    assert detect_document_language("handbook.txt", "Terms and conditions of the store") == "en"


def test_load_document_detects_english(tmp_path: Path):
    en_file = tmp_path / "store_policy_en.md"
    en_file.write_text("# Store Policy\nDiscounted items can be returned within 14 days.", encoding="utf-8")
    doc = load_document(en_file)
    assert doc.language == "en"


def test_load_document_rejects_unsupported_type(tmp_path: Path):
    bad = tmp_path / "data.csv"
    bad.write_text("a,b\n1,2\n", encoding="utf-8")
    with pytest.raises(ValueError):
        load_document(bad)


# ---------------------------------------------------------------------------
# AI-16 chunking strategy
# ---------------------------------------------------------------------------


def test_sections_follow_the_heading_hierarchy(policy_document: RawDocument):
    sections = parse_sections(policy_document.text, doc_title=policy_document.title)
    ids = [s.section_id for s in sections]
    assert "2" in ids and "2.1" in ids and "7.3" in ids

    subsection = next(s for s in sections if s.section_id == "2.1")
    assert subsection.title == "Thời hạn đổi trả"
    assert subsection.level == 3
    # Breadcrumb keeps the parent section - this is the "section context" of AI-16.
    assert any("2. Chính sách đổi trả" in part for part in subsection.heading_path)


def test_blocks_separate_prose_from_tables(policy_document: RawDocument):
    sections = parse_sections(policy_document.text, doc_title=policy_document.title)
    section = next(s for s in sections if s.section_id == "2.1")
    kinds = [b.kind for b in split_blocks(section)]
    assert "table" in kinds
    assert "text" in kinds


def test_chunks_respect_the_size_budget(policy_chunks: list[KnowledgeChunkPayload]):
    config = ChunkingConfig()
    limit = int(config.max_chars * config.merge_tolerance)
    assert policy_chunks
    assert all(c.char_count <= limit for c in policy_chunks)


def test_chunk_ids_are_unique_and_deterministic(policy_document: RawDocument):
    first = chunk_document(policy_document)
    second = chunk_document(policy_document)
    ids = [c.chunk_id for c in first]
    assert len(ids) == len(set(ids))
    assert ids == [c.chunk_id for c in second]
    assert [c.point_id for c in first] == [c.point_id for c in second]


def test_point_id_is_a_stable_uuid():
    chunk_id = make_chunk_id("doc", "2.1", 0)
    assert chunk_id == "doc::2.1#0"
    assert make_point_id(chunk_id) == make_point_id(chunk_id)
    assert make_point_id(chunk_id) != make_point_id(make_chunk_id("doc", "2.1", 1))


def test_neighbour_links_form_a_chain(policy_chunks: list[KnowledgeChunkPayload]):
    assert policy_chunks[0].prev_chunk_id is None
    assert policy_chunks[-1].next_chunk_id is None
    for previous, current in zip(policy_chunks, policy_chunks[1:]):
        assert previous.next_chunk_id == current.chunk_id
        assert current.prev_chunk_id == previous.chunk_id


def test_embedding_text_carries_the_breadcrumb(policy_chunks: list[KnowledgeChunkPayload]):
    chunk = next(c for c in policy_chunks if c.section_id == "4.1")
    assert "4.1 Bảng giá" in chunk.breadcrumb
    assert chunk.embedding_text.startswith(chunk.breadcrumb)
    # The stored content stays clean for the answer layer.
    assert not chunk.content.startswith(chunk.breadcrumb)


def test_split_tables_repeat_their_header():
    document = RawDocument(
        doc_id="t",
        title="Doc",
        text=(
            "## 1. Bang gia\n\n"
            "| Loai do | Gia |\n| --- | --- |\n"
            + "".join(f"| San pham rat dai so {i} | {i}0.000 dong moi mon |\n" for i in range(40))
        ),
    )
    chunks = chunk_document(document, ChunkingConfig(max_chars=400, min_chars=100, overlap_chars=0))
    assert len(chunks) > 1
    assert all(c.content.startswith("| Loai do | Gia |") for c in chunks)


def test_faq_entries_stay_atomic(policy_chunks: list[KnowledgeChunkPayload]):
    faq = [c for c in policy_chunks if c.content_type == "faq"]
    assert len(faq) == 14  # the handbook has 14 questions
    assert all(c.content.count("**") == 2 for c in faq)


def test_long_prose_is_split_with_overlap():
    sentences = " ".join(f"Cau van thu {i} noi ve chinh sach doi tra cua cua hang." for i in range(40))
    document = RawDocument(doc_id="p", title="Doc", text=f"## 1. Muc dai\n\n{sentences}")
    chunks = chunk_document(document, ChunkingConfig(max_chars=400, min_chars=100, overlap_chars=120))
    assert len(chunks) > 2
    # Consecutive chunks share at least one sentence.
    first_sentences = set(chunks[0].content.split(". "))
    assert first_sentences & set(chunks[1].content.split(". "))


def test_describe_chunks_reports_statistics(policy_chunks: list[KnowledgeChunkPayload]):
    stats = describe_chunks(policy_chunks)
    assert stats["count"] == len(policy_chunks)
    assert stats["max_chars"] >= stats["avg_chars"] >= stats["min_chars"]


# ---------------------------------------------------------------------------
# AI-17 embedding
# ---------------------------------------------------------------------------


def test_hashing_embedder_is_deterministic_and_normalised():
    embedder = HashingTextEmbedder(dimension=64)
    first = embedder.encode_query("chinh sach doi tra")
    second = embedder.encode_query("chinh sach doi tra")
    assert first == second
    assert len(first) == 64
    assert abs(sum(v * v for v in first) - 1.0) < 1e-6


def test_embed_chunks_preserves_order_and_dimension(policy_chunks: list[KnowledgeChunkPayload]):
    embedder = HashingTextEmbedder(dimension=64)
    points = embed_chunks(policy_chunks[:8], embedder, batch_size=3, expected_dimension=64)
    assert [p.payload.chunk_id for p in points] == [c.chunk_id for c in policy_chunks[:8]]
    assert all(len(p.vector) == 64 for p in points)
    assert all(p.point_id == p.payload.point_id for p in points)


def test_embed_chunks_rejects_a_dimension_mismatch(policy_chunks: list[KnowledgeChunkPayload]):
    embedder = HashingTextEmbedder(dimension=32)
    with pytest.raises(ValueError):
        embed_chunks(policy_chunks[:2], embedder, expected_dimension=768)
