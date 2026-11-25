"""BM25 sparse retrieval for the knowledge base (lexical branch of hybrid search).

Why a lexical branch next to the dense encoder
----------------------------------------------
`multilingual-e5-base` is good at paraphrase ("bao lâu tiền về thẻ" ~ "thời gian hoàn
tiền"), but it blurs *exact tokens*: amounts ("30.000 đ"), percentages ("trả góp 0%"),
codes ("RFID", "VNPay-QR"). BM25 is the opposite. Fusing both (see `hybrid_retriever.py`)
keeps the strengths of each.

How BM25 is stored
------------------
Qdrant computes BM25 natively when a sparse vector is declared with ``Modifier.IDF``:

    score(q, d) = Σ_{t ∈ q}  idf(t) · w(t, d) · w(t, q)
    idf(t)      = ln(1 + (N - n_t + 0.5) / (n_t + 0.5))           (computed by Qdrant)
    w(t, d)     = tf·(k1 + 1) / (tf + k1·(1 - b + b·|d| / avgdl))  (computed here)
    w(t, q)     = 1

So this module only produces term weights; the IDF is kept up to date by Qdrant as
chunks are added or deleted. `BM25Index` reproduces the exact same formula in memory,
which the offline evaluation uses (and which the tests use to pin the Qdrant behaviour).

`avgdl` is a fixed setting rather than the mean of each indexing run: a chunk then gets
the same vector no matter which other documents are indexed with it, so re-indexing one
document stays idempotent.

Tokenisation (Vietnamese)
-------------------------
* NFC + lowercase; thousand separators dropped (``30.000`` == ``30000``, ``3.000.000`` ==
  ``3000000``) while section numbers such as ``2.1`` survive.
* ``0%`` / ``30%`` stay single tokens - they carry the meaning of the question.
* Syllable bigrams (``đổi_trả``) because Vietnamese words are mostly two syllables.
* Accent folding is asymmetric: documents index both ``đổi`` and ``doi``; a query token
  typed *with* accents only matches the accented form, a query typed *without* accents
  matches everything that folds to it. "doi tra" therefore finds "đổi trả", while "đội"
  does not match "đổi".

Pure Python, no Qdrant / torch imports: importable from tests and the eval harness.
"""
from __future__ import annotations

import hashlib
import math
import re
import unicodedata
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

DEFAULT_K1 = 1.2
DEFAULT_B = 0.75
# Mean unigram count of a knowledge chunk (breadcrumb + content) on the MODA handbook.
DEFAULT_AVG_DOC_LEN = 103.0

_THOUSANDS_RE = re.compile(r"(?<=\d)[.,](?=\d{3}(?!\d))")
_TOKEN_RE = re.compile(r"\d+%|\w+", re.UNICODE)


def fold_accents(text: str) -> str:
    """'Đổi trả' -> 'Doi tra' (strip Vietnamese diacritics, map đ/Đ to d/D)."""
    decomposed = unicodedata.normalize("NFD", text)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return stripped.replace("đ", "d").replace("Đ", "D")


def has_diacritics(text: str) -> bool:
    """False for 'doi tra hang' (typed without accents), True for 'đổi trả hàng'."""
    text = unicodedata.normalize("NFC", text)
    return fold_accents(text) != text


def tokenize(text: str) -> list[str]:
    """Lowercased unigram tokens with numbers normalised."""
    text = unicodedata.normalize("NFC", text).lower()
    text = _THOUSANDS_RE.sub("", text)
    return [token for token in _TOKEN_RE.findall(text) if token != "_"]


def _terms(tokens: Sequence[str]) -> list[str]:
    """Unigrams + syllable bigrams."""
    bigrams = [f"{a}_{b}" for a, b in zip(tokens, tokens[1:])]
    return [*tokens, *bigrams]


def document_terms(text: str) -> list[str]:
    """Every term a document is indexed under (accented + folded forms)."""
    terms: list[str] = []
    for term in _terms(tokenize(text)):
        terms.append(term)
        folded = fold_accents(term)
        if folded != term:
            terms.append(folded)
    return terms


def query_terms(text: str) -> list[str]:
    """Distinct query terms, in first-seen order. No folding: see module docstring."""
    return list(dict.fromkeys(_terms(tokenize(text))))


def term_index(term: str) -> int:
    """Stable uint32 id of a term (Qdrant sparse indices are u32)."""
    return int.from_bytes(hashlib.blake2b(term.encode("utf-8"), digest_size=4).digest(), "little")


@dataclass(frozen=True)
class SparseVector:
    """Sparse vector in the (indices, values) form Qdrant expects."""

    indices: list[int]
    values: list[float]

    def is_empty(self) -> bool:
        return not self.indices

    def as_dict(self) -> dict[int, float]:
        return dict(zip(self.indices, self.values))


class BM25Encoder:
    """Turns documents / queries into BM25 sparse vectors (IDF applied by the store)."""

    def __init__(
        self,
        *,
        k1: float = DEFAULT_K1,
        b: float = DEFAULT_B,
        avg_doc_len: float = DEFAULT_AVG_DOC_LEN,
    ) -> None:
        if avg_doc_len <= 0:
            raise ValueError("avg_doc_len must be positive")
        self.k1 = k1
        self.b = b
        self.avg_doc_len = avg_doc_len

    @classmethod
    def from_settings(cls, settings) -> "BM25Encoder":
        return cls(
            k1=settings.knowledge_bm25_k1,
            b=settings.knowledge_bm25_b,
            avg_doc_len=settings.knowledge_bm25_avg_doc_len,
        )

    def encode_document(self, text: str) -> SparseVector:
        doc_len = len(tokenize(text))
        tf: Counter[int] = Counter(term_index(term) for term in document_terms(text))
        norm = self.k1 * (1 - self.b + self.b * doc_len / self.avg_doc_len)
        indices = sorted(tf)
        values = [tf[i] * (self.k1 + 1) / (tf[i] + norm) for i in indices]
        return SparseVector(indices=indices, values=values)

    def encode_documents(self, texts: Iterable[str]) -> list[SparseVector]:
        return [self.encode_document(text) for text in texts]

    def encode_query(self, text: str) -> SparseVector:
        indices = sorted({term_index(term) for term in query_terms(text)})
        return SparseVector(indices=indices, values=[1.0] * len(indices))


def idf(doc_count: int, doc_freq: int) -> float:
    """Qdrant's IDF modifier (the classic BM25 / Lucene formula)."""
    return math.log(1 + (doc_count - doc_freq + 0.5) / (doc_freq + 0.5))


class BM25Index:
    """In-memory equivalent of a Qdrant sparse vector with ``Modifier.IDF``.

    Used by the offline evaluation; ranks exactly like the live collection does.
    """

    def __init__(self, texts: Sequence[str], encoder: BM25Encoder | None = None) -> None:
        self.encoder = encoder or BM25Encoder()
        self._docs = [vector.as_dict() for vector in self.encoder.encode_documents(texts)]
        doc_freq: Counter[int] = Counter()
        for doc in self._docs:
            doc_freq.update(doc.keys())
        self._idf = {index: idf(len(self._docs), df) for index, df in doc_freq.items()}

    def __len__(self) -> int:
        return len(self._docs)

    def scores(self, query: str) -> list[float]:
        query_vector = self.encoder.encode_query(query).as_dict()
        return [
            sum(self._idf[i] * doc[i] * weight for i, weight in query_vector.items() if i in doc)
            for doc in self._docs
        ]

    def search(self, query: str, top_k: int) -> list[tuple[int, float]]:
        """(document position, score) of the best matches, zero scores dropped."""
        ranked = sorted(
            ((position, score) for position, score in enumerate(self.scores(query)) if score > 0),
            key=lambda pair: pair[1],
            reverse=True,
        )
        return ranked[:top_k]
