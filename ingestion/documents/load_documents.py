"""Document loading + text cleaning for the knowledge base (AI-15).

Reads ``.txt`` / ``.md`` / ``.pdf`` and returns a `RawDocument` whose ``text`` is clean,
normalised and safe to chunk (AI-16).

What "clean" means here, driven by the MODA policy handbook:

* Unicode NFC normalisation - Vietnamese diacritics must have exactly one representation,
  otherwise a user query never matches the text extracted from the PDF.
* Page furniture removed - a PDF export repeats the running header ("MODA STORE / So tay
  chinh sach...") and footer ("Trang 7 / 14", "Hotline 1900 0000 ...") on every page. Left
  in, that noise is embedded into every chunk and flattens similarity between chunks.
* Hyphenation and hard line wraps inside a paragraph are joined back together.
* Bullet glyphs become "- " so the chunker can detect list items.
* Runs of blank lines collapse to one, trailing whitespace is dropped.

PDF support needs ``pypdf``; it is imported lazily so the rest of the pipeline (and the
test-suite) runs without it.
"""
from __future__ import annotations

import logging
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

SUPPORTED_SUFFIXES = (".txt", ".md", ".markdown", ".pdf")

# Running header / footer patterns of the MODA handbook and similar exports.
_NOISE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"^\s*Trang\s+\d+\s*/\s*\d+\s*$", re.IGNORECASE),
    re.compile(r"^\s*Page\s+\d+\s*(of|/)\s*\d+\s*$", re.IGNORECASE),
    re.compile(r"^\s*\d+\s*$"),  # bare page number
    re.compile(r"^\s*Phiên bản\s+[\d.]+\s*[·\-|]\s*Áp dụng từ.*$", re.IGNORECASE),
    re.compile(r"^\s*Hotline\s+[\d\s]+·\s*www\..*$", re.IGNORECASE),
    re.compile(r"^\s*MODA STORE\s+Sổ tay chính sách.*$", re.IGNORECASE),
)

_BULLET_CHARS = "•·▪●◦‣"
_BULLET_RE = re.compile(rf"^\s*[{_BULLET_CHARS}]\s*")
_HYPHEN_WRAP_RE = re.compile(r"(\w)-\n(\w)")
_MULTI_BLANK_RE = re.compile(r"\n{3,}")
_FRONT_MATTER_RE = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.DOTALL)
# A previous line that already looks finished: do not glue the next line onto it.
_SENTENCE_END = re.compile(r"[.:;!?…»)\]]$|[-|]$")


@dataclass
class RawDocument:
    """One source document after loading and cleaning."""

    doc_id: str
    title: str
    text: str
    source: str = ""
    doc_type: str = "policy"
    language: str = "vi"
    version: str = ""
    effective_date: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)

    @property
    def char_count(self) -> int:
        return len(self.text)


# ---------------------------------------------------------------------------
# Cleaning
# ---------------------------------------------------------------------------


def normalize_unicode(text: str) -> str:
    """NFC-normalise and replace exotic spaces with plain ASCII ones."""
    text = unicodedata.normalize("NFC", text)
    replacements = {
        " ": " ",  # nbsp
        " ": "\n",
        " ": "\n",
        "﻿": "",
        "​": "",
        "\t": " ",
    }
    for bad, good in replacements.items():
        text = text.replace(bad, good)
    # Strip remaining control characters except newline.
    return "".join(ch for ch in text if ch == "\n" or unicodedata.category(ch) != "Cc")


def is_noise_line(line: str) -> bool:
    """True for running headers, footers and page numbers."""
    return any(pattern.match(line) for pattern in _NOISE_PATTERNS)


def clean_text(text: str, *, join_wrapped_lines: bool = False) -> str:
    """Normalise, drop page furniture, normalise bullets and collapse blank lines.

    `join_wrapped_lines` is meant for PDF text, where a paragraph arrives as many short
    lines. Markdown keeps its own line structure, so it is off by default.
    """
    text = normalize_unicode(text)
    text = _HYPHEN_WRAP_RE.sub(r"\1\2", text)

    lines: list[str] = []
    for raw_line in text.split("\n"):
        line = raw_line.rstrip()
        if is_noise_line(line):
            continue
        line = _BULLET_RE.sub("- ", line)
        line = re.sub(r"[ ]{2,}", " ", line)
        lines.append(line)

    if join_wrapped_lines:
        lines = _join_wrapped_lines(lines)

    text = "\n".join(lines)
    text = _MULTI_BLANK_RE.sub("\n\n", text)
    return text.strip()


def _join_wrapped_lines(lines: list[str]) -> list[str]:
    """Glue a PDF's hard-wrapped paragraph lines back into single logical lines."""
    joined: list[str] = []
    for line in lines:
        stripped = line.strip()
        previous = joined[-1].strip() if joined else ""
        continues_paragraph = (
            bool(previous)
            and bool(stripped)
            and not stripped.startswith(("-", "#", "|", "*"))
            and not re.match(r"^\d+[.)]\s", stripped)
            and not _SENTENCE_END.search(previous)
            and stripped[0].islower()
        )
        if continues_paragraph:
            joined[-1] = f"{joined[-1].rstrip()} {stripped}"
        else:
            joined.append(line)
    return joined


def drop_repeated_page_lines(pages: list[str], *, threshold: float = 0.6) -> list[str]:
    """Remove lines repeated at the top/bottom of most pages (generic header/footer).

    Complements `_NOISE_PATTERNS` for documents whose furniture we do not know upfront.
    """
    if len(pages) < 3:
        return pages

    counter: Counter[str] = Counter()
    for page in pages:
        page_lines = [line.strip() for line in page.split("\n") if line.strip()]
        edge_lines = set(page_lines[:2] + page_lines[-2:])
        counter.update(edge_lines)

    repeated = {
        line
        for line, count in counter.items()
        if count >= max(2, int(len(pages) * threshold)) and len(line) < 120
    }
    if not repeated:
        return pages
    logger.debug("Dropping %d repeated header/footer lines", len(repeated))
    return [
        "\n".join(line for line in page.split("\n") if line.strip() not in repeated)
        for page in pages
    ]


# ---------------------------------------------------------------------------
# Front matter
# ---------------------------------------------------------------------------


def parse_front_matter(text: str) -> tuple[dict[str, str], str]:
    """Split an optional ``---`` header (flat ``key: value`` pairs) from the body."""
    match = _FRONT_MATTER_RE.match(text)
    if not match:
        return {}, text

    meta: dict[str, str] = {}
    for line in match.group(1).split("\n"):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition(":")
        if not sep:
            continue
        meta[key.strip()] = value.strip().strip('"').strip("'")
    return meta, text[match.end():]


# ---------------------------------------------------------------------------
# Readers
# ---------------------------------------------------------------------------


def read_pdf(path: Path) -> str:
    """Extract text from a PDF, page by page, with repeated furniture removed."""
    try:
        from pypdf import PdfReader 
    except ImportError as exc:  # pragma: no cover - depends on the environment
        raise RuntimeError(
            "Reading .pdf requires the 'pypdf' package. Install it with "
            "`pip install pypdf`, or convert the document to .md / .txt first."
        ) from exc

    reader = PdfReader(str(path))
    pages = [(page.extract_text() or "") for page in reader.pages]
    pages = drop_repeated_page_lines(pages)
    return "\n\n".join(pages)


def read_text_file(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


_VN_DIACRITICS_RE = re.compile(
    r"[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]",
    re.IGNORECASE,
)
_VI_FILENAME_HINTS = re.compile(r"(_vi|-vi|\.vi\b|tieng_viet|tiengviet)", re.IGNORECASE)
_EN_FILENAME_HINTS = re.compile(r"(_en|-en|\.en\b|english)", re.IGNORECASE)


def detect_document_language(filename: str, text: str) -> str:
    """Detect whether a document is Vietnamese ('vi') or English ('en').

    Checks filename patterns first (_en vs _vi), then inspects content
    for Vietnamese diacritics and characteristic markers.
    """
    fn_lower = filename.lower()
    if _EN_FILENAME_HINTS.search(fn_lower):
        return "en"
    if _VI_FILENAME_HINTS.search(fn_lower):
        return "vi"

    # Check text content for Vietnamese diacritics
    sample = text[:3000]
    diacritic_matches = len(_VN_DIACRITICS_RE.findall(sample))
    if diacritic_matches >= 3:
        return "vi"

    return "en"


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def load_document(
    path: str | Path,
    *,
    doc_id: str | None = None,
    doc_type: str | None = None,
    language: str | None = None,
) -> RawDocument:
    """Load one document, clean it and return a `RawDocument`.

    Metadata comes from the front matter when present, otherwise from the arguments and
    sensible defaults (doc_id = file stem, title = first heading or file stem).
    """
    path = Path(path)
    if not path.is_file():
        raise FileNotFoundError(f"Document not found: {path}")
    suffix = path.suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        raise ValueError(
            f"Unsupported document type {suffix!r}; expected one of {SUPPORTED_SUFFIXES}"
        )

    is_pdf = suffix == ".pdf"
    raw = read_pdf(path) if is_pdf else read_text_file(path)
    meta, body = parse_front_matter(raw)
    text = clean_text(body, join_wrapped_lines=is_pdf)

    title = meta.get("title") or _first_heading(text) or path.stem
    detected_lang = detect_document_language(path.name, text)

    document = RawDocument(
        doc_id=doc_id or meta.get("doc_id") or path.stem,
        title=title,
        text=text,
        source=meta.get("source") or path.name,
        doc_type=doc_type or meta.get("doc_type") or "policy",
        language=language or meta.get("language") or detected_lang,
        version=meta.get("version", ""),
        effective_date=meta.get("effective_date") or None,
        metadata=meta,
    )
    logger.info(
        "Loaded document %s (%s, lang=%s): %d characters",
        document.doc_id,
        path.name,
        document.language,
        document.char_count,
    )
    return document


def load_documents(
    source: str | Path, *, pattern: str = "*", recursive: bool = True
) -> list[RawDocument]:
    """Load every supported document under a directory (or a single file path)."""
    source = Path(source)
    if source.is_file():
        return [load_document(source)]

    globbed = source.rglob(pattern) if recursive else source.glob(pattern)
    files = sorted(p for p in globbed if p.suffix.lower() in SUPPORTED_SUFFIXES)
    if not files:
        raise FileNotFoundError(f"No {'/'.join(SUPPORTED_SUFFIXES)} files under {source}")
    return [load_document(p) for p in files]


def _first_heading(text: str) -> str | None:
    for line in text.split("\n"):
        if line.startswith("#"):
            return line.lstrip("#").strip()
    return None


def today_iso() -> str:
    return date.today().isoformat()
