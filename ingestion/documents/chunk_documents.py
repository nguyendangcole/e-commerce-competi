"""Chunking strategy for the knowledge base (AI-16).

Strategy: **structure-aware section chunking with breadcrumb enrichment**.

The MODA policy handbook is not prose: it is 11 numbered sections, sub-sections (2.1,
4.2, 7.3 ...), price/size tables and a 14-item FAQ. A fixed-size sliding window over such
a document cuts a price row away from its table header ("45.000" with no idea what is
45.000) and glues the end of "Bao hanh" onto the start of "Giat ui". So the chunker works
top-down instead:

1. **Split on document structure.** Markdown headings (``#``/``##``/``###``) or, for a raw
   PDF/TXT export, numbered headings such as ``4.1 Bang gia``. A leaf (sub)section is the
   natural unit of meaning - a customer question is almost always answered by exactly one
   of them.
2. **Split a section into blocks**: paragraph, markdown table, bullet/numbered list, FAQ
   item. Never split *inside* a table row or a list item.
3. **Pack blocks up to `max_chars`.** A short section stays one chunk; a long one is split
   at block -> sentence/row/item boundaries, with `overlap_chars` of semantic overlap
   (whole sentences or items, never half a word) so a fact on a seam is not lost.
4. **Repeat the table header** in each piece of a split table, so every price row keeps its
   column meaning.
5. **Keep FAQ entries atomic** - one question + answer = one chunk.
6. **Prepend the breadcrumb** ("So tay ... > 4. Dich vu giat ui > 4.1 Bang gia") to the
   embedded text (`KnowledgeChunkPayload.embedding_text`). This is the "giu section
   context" requirement: an isolated price row still embeds as laundry pricing. The
   breadcrumb is *not* baked into `content`, so the LLM answer layer can show clean text.
7. **Absorb runt chunks** (< `min_chars`) into their neighbour inside the same section.

Defaults (`ChunkingConfig`): max 900 chars / min 200 / overlap 120. For Vietnamese, 1
token is roughly 3 characters with a multilingual tokenizer, so 900 chars is about 300
tokens - comfortably inside the 512-token window of the e5 text embedding models and
small enough that 4-6 retrieved chunks still fit in a modest LLM context.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone

from database.vector.knowledge_schemas import (
    ContentType,
    KnowledgeChunkPayload,
    make_chunk_id,
)
from ingestion.documents.load_documents import RawDocument

logger = logging.getLogger(__name__)

_MD_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")
# "2.1 Thoi han doi tra" / "10. Cau hoi thuong gap" in a plain-text export.
_PLAIN_HEADING_RE = re.compile(r"^(\d+(?:\.\d+){0,3})\.?\s+(\S.{2,99})$")
_SECTION_NUMBER_RE = re.compile(r"^(\d+(?:\.\d+){0,3})\.?\s+(.*)$")
_LIST_ITEM_RE = re.compile(r"^\s*(?:[-*]\s+|\d+[.)]\s+)")
_FAQ_ITEM_RE = re.compile(r"^\*\*\d+\.\s")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?…])\s+(?=[^\s])")
# Vietnamese: ~3 characters per token with a multilingual SentencePiece tokenizer.
_CHARS_PER_TOKEN = 3


@dataclass(frozen=True)
class ChunkingConfig:
    """Tunable knobs of the chunking strategy."""

    max_chars: int = 900
    min_chars: int = 200
    overlap_chars: int = 120
    include_breadcrumb: bool = True
    faq_atomic: bool = True
    repeat_table_header: bool = True
    merge_tolerance: float = 1.3  # a merged runt may exceed max_chars by this factor


@dataclass
class Block:
    """A homogeneous piece of a section: paragraph, table, list or FAQ item."""

    text: str
    kind: ContentType = "text"

    def __len__(self) -> int:  # pragma: no cover - trivial
        return len(self.text)


@dataclass
class Section:
    """One (sub)section of the document, with its heading breadcrumb."""

    section_id: str
    title: str
    level: int
    heading_path: list[str]
    lines: list[str] = field(default_factory=list)

    @property
    def body(self) -> str:
        return "\n".join(self.lines).strip()


# ---------------------------------------------------------------------------
# 1. Document -> sections
# ---------------------------------------------------------------------------


def parse_sections(text: str, *, doc_title: str = "") -> list[Section]:
    """Split cleaned text into sections following its heading hierarchy."""
    sections: list[Section] = []
    stack: list[tuple[int, str]] = []  # (level, heading label)
    root = doc_title.strip()
    current: Section | None = None

    def start_section(level: int, heading: str) -> None:
        nonlocal current
        while stack and stack[-1][0] >= level:
            stack.pop()
        stack.append((level, heading))
        number, title = _split_heading(heading)
        path = ([root] if root else []) + [h for _, h in stack]
        current = Section(
            section_id=number or _slug(heading),
            title=title,
            level=level,
            heading_path=path,
        )
        sections.append(current)

    for line in text.split("\n"):
        heading = _match_heading(line)
        if heading is not None:
            level, label = heading
            if level == 1 and not sections:
                # The document H1 is the breadcrumb root, not a section of its own.
                root = _split_heading(label)[1] or root
                continue
            start_section(level, label)
            continue

        if current is None:
            # Preamble before the first heading (contact block, effective date...).
            current = Section(
                section_id="0",
                title=root or "Introduction",
                level=1,
                heading_path=[root] if root else [],
            )
            sections.append(current)
        current.lines.append(line)

    return [s for s in sections if s.body or s.title]


def _match_heading(line: str) -> tuple[int, str] | None:
    md = _MD_HEADING_RE.match(line)
    if md:
        return len(md.group(1)), md.group(2).strip()

    plain = _PLAIN_HEADING_RE.match(line.strip())
    if plain and not line.rstrip().endswith((".", ",", ":", ";")) and "|" not in line:
        number = plain.group(1)
        return number.count(".") + 1, line.strip()
    return None


def _split_heading(heading: str) -> tuple[str, str]:
    """'2.1 Thoi han doi tra' -> ('2.1', 'Thoi han doi tra')."""
    match = _SECTION_NUMBER_RE.match(heading.strip())
    if match:
        return match.group(1), match.group(2).strip()
    return "", heading.strip()


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "section"


# ---------------------------------------------------------------------------
# 2. Section -> blocks
# ---------------------------------------------------------------------------


def split_blocks(section: Section) -> list[Block]:
    """Split a section body into paragraph / table / list / FAQ blocks."""
    blocks: list[Block] = []
    buffer: list[str] = []

    def flush() -> None:
        if not buffer:
            return
        raw = "\n".join(buffer).strip()
        buffer.clear()
        if raw:
            blocks.append(Block(text=raw, kind=_classify(raw)))

    for line in section.body.split("\n"):
        if not line.strip():
            flush()
            continue
        # A table starting right after a paragraph is still its own block.
        if buffer and line.lstrip().startswith("|") and not buffer[-1].lstrip().startswith("|"):
            flush()
        if buffer and buffer[-1].lstrip().startswith("|") and not line.lstrip().startswith("|"):
            flush()
        buffer.append(line)
    flush()
    return blocks


def _classify(raw: str) -> ContentType:
    lines = [line for line in raw.split("\n") if line.strip()]
    if lines and all(line.lstrip().startswith("|") for line in lines):
        return "table"
    if _FAQ_ITEM_RE.match(lines[0]) if lines else False:
        return "faq"
    if lines and all(_LIST_ITEM_RE.match(line) or line.startswith("  ") for line in lines):
        return "list"
    return "text"


# ---------------------------------------------------------------------------
# 3. Blocks -> chunk texts
# ---------------------------------------------------------------------------


def _pack_units(units: list[str], config: ChunkingConfig, *, joiner: str, prefix: str = "") -> list[str]:
    """Greedily pack units into <= max_chars pieces, repeating `prefix` and overlapping.

    Overlap is expressed in whole units (sentences, rows, list items) so a chunk never
    starts mid-sentence.
    """
    pieces: list[str] = []
    current: list[str] = []
    current_len = len(prefix)

    def flush() -> None:
        nonlocal current, current_len
        if not current:
            return
        pieces.append((prefix + joiner.join(current)).strip())
        # Carry the tail units over as overlap for the next piece.
        carry: list[str] = []
        carried = 0
        for unit in reversed(current):
            if carried + len(unit) > config.overlap_chars:
                break
            carry.insert(0, unit)
            carried += len(unit) + len(joiner)
        current = carry if carried < config.max_chars // 2 else []
        current_len = len(prefix) + carried

    for unit in units:
        unit = unit.strip()
        if not unit:
            continue
        if current and current_len + len(unit) + len(joiner) > config.max_chars:
            flush()
        if len(unit) > config.max_chars:
            # A single oversized unit (very long sentence / table row): keep it whole
            # rather than cutting mid-word; it stays slightly above the budget.
            flush()
            pieces.append((prefix + unit).strip())
            current, current_len = [], len(prefix)
            continue
        current.append(unit)
        current_len += len(unit) + len(joiner)
    flush()
    # Drop a pure-overlap tail piece (identical content already emitted).
    return [p for i, p in enumerate(pieces) if i == 0 or p not in pieces[:i]]


def split_block(block: Block, config: ChunkingConfig) -> list[str]:
    """Split one oversized block at its natural internal boundaries."""
    if len(block) <= config.max_chars:
        return [block.text]

    if block.kind == "table":
        lines = [line for line in block.text.split("\n") if line.strip()]
        header: list[str] = []
        if config.repeat_table_header and len(lines) >= 2 and set(lines[1].replace("|", "").strip()) <= set("- :"):
            header = lines[:2]
            lines = lines[2:]
        prefix = ("\n".join(header) + "\n") if header else ""
        return _pack_units(lines, config, joiner="\n", prefix=prefix)

    if block.kind in ("list", "faq"):
        return _pack_units(block.text.split("\n"), config, joiner="\n")

    sentences = _SENTENCE_SPLIT_RE.split(block.text.replace("\n", " "))
    return _pack_units(sentences, config, joiner=" ")


def chunk_section(section: Section, config: ChunkingConfig) -> list[tuple[str, ContentType]]:
    """Turn one section into (text, content_type) chunks."""
    blocks = split_blocks(section)
    if not blocks:
        return []

    chunks: list[tuple[str, ContentType]] = []
    buffer: list[Block] = []

    def flush() -> None:
        if not buffer:
            return
        text = "\n\n".join(b.text for b in buffer).strip()
        chunks.append((text, _dominant_kind(buffer)))
        buffer.clear()

    for block in blocks:
        atomic_faq = config.faq_atomic and block.kind == "faq"
        too_big = len(block) > config.max_chars
        fits = sum(len(b) + 2 for b in buffer) + len(block) <= config.max_chars

        if atomic_faq or too_big or not fits:
            flush()
        if atomic_faq or too_big:
            for piece in split_block(block, config):
                chunks.append((piece, block.kind))
            continue
        buffer.append(block)
    flush()

    return _merge_runts(chunks, config)


def _dominant_kind(blocks: list[Block]) -> ContentType:
    kinds = [b.kind for b in blocks]
    for kind in ("table", "faq", "list"):
        if kind in kinds:
            return kind  # type: ignore[return-value]
    return "text"


def _merge_runts(
    chunks: list[tuple[str, ContentType]], config: ChunkingConfig
) -> list[tuple[str, ContentType]]:
    """Fold chunks shorter than min_chars into their neighbour in the same section.

    FAQ entries are exempt: one question + answer stays one chunk even when short, because
    that is exactly the granularity a customer question is asked at.
    """
    if len(chunks) < 2:
        return chunks

    merged: list[tuple[str, ContentType]] = []
    limit = int(config.max_chars * config.merge_tolerance)
    for text, kind in chunks:
        if merged and len(text) < config.min_chars and kind != "faq":
            prev_text, prev_kind = merged[-1]
            if prev_kind != "faq" and len(prev_text) + len(text) + 2 <= limit:
                merged[-1] = (f"{prev_text}\n\n{text}", prev_kind if prev_kind != "text" else kind)
                continue
        merged.append((text, kind))
    return merged


# ---------------------------------------------------------------------------
# 4. Document -> KnowledgeChunkPayload[]
# ---------------------------------------------------------------------------


def chunk_document(
    document: RawDocument, config: ChunkingConfig | None = None
) -> list[KnowledgeChunkPayload]:
    """Full AI-16 pipeline: cleaned document -> ordered list of knowledge chunks."""
    config = config or ChunkingConfig()
    sections = parse_sections(document.text, doc_title=document.title)
    ingested_at = datetime.now(timezone.utc).isoformat(timespec="seconds")

    payloads: list[KnowledgeChunkPayload] = []
    position = 0
    for section in sections:
        for index, (text, kind) in enumerate(chunk_section(section, config)):
            heading_path = section.heading_path if config.include_breadcrumb else []
            chunk_id = make_chunk_id(document.doc_id, section.section_id, index)
            payloads.append(
                KnowledgeChunkPayload(
                    chunk_id=chunk_id,
                    doc_id=document.doc_id,
                    doc_title=document.title,
                    source=document.source,
                    doc_type=document.doc_type,
                    language=document.language,
                    version=document.version,
                    effective_date=document.effective_date,
                    section_id=section.section_id,
                    section_title=section.title,
                    heading_path=heading_path,
                    heading_level=section.level,
                    content_type=kind,
                    content=text,
                    chunk_index=index,
                    position=position,
                    char_count=len(text),
                    token_estimate=max(1, len(text) // _CHARS_PER_TOKEN),
                    ingested_at=ingested_at,
                )
            )
            position += 1

    for i, payload in enumerate(payloads):
        payload.prev_chunk_id = payloads[i - 1].chunk_id if i else None
        payload.next_chunk_id = payloads[i + 1].chunk_id if i + 1 < len(payloads) else None

    logger.info(
        "Chunked %s into %d chunks from %d sections (max_chars=%d, overlap=%d)",
        document.doc_id,
        len(payloads),
        len(sections),
        config.max_chars,
        config.overlap_chars,
    )
    return payloads


def chunk_documents(
    documents: list[RawDocument], config: ChunkingConfig | None = None
) -> list[KnowledgeChunkPayload]:
    chunks: list[KnowledgeChunkPayload] = []
    for document in documents:
        chunks.extend(chunk_document(document, config))
    return chunks


def describe_chunks(chunks: list[KnowledgeChunkPayload]) -> dict[str, float | int]:
    """Summary statistics used by the ingestion CLI and the chunking report."""
    if not chunks:
        return {"count": 0}
    sizes = [c.char_count for c in chunks]
    kinds: dict[str, int] = {}
    for chunk in chunks:
        kinds[chunk.content_type] = kinds.get(chunk.content_type, 0) + 1
    return {
        "count": len(chunks),
        "sections": len({c.section_id for c in chunks}),
        "min_chars": min(sizes),
        "max_chars": max(sizes),
        "avg_chars": round(sum(sizes) / len(sizes), 1),
        "avg_tokens_est": round(sum(c.token_estimate for c in chunks) / len(chunks), 1),
        **{f"kind_{k}": v for k, v in sorted(kinds.items())},
    }
