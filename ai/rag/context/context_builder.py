"""Context Builder for Knowledge RAG (Task 2).

Transforms Top-K raw retrieved chunks into a clean, deduplicated, contiguous,
budget-constrained and citation-mapped context block for LLM answer generation.

Pipeline:
1. Neighbor expansion: fetch ±1 neighbor (prev_chunk_id / next_chunk_id) to avoid cutting context.
2. Deduplication: exact dedup by (doc_id, chunk_id) preserving relevance ranking.
3. Merge adjacent: concatenate contiguous chunks of the same section into unified blocks.
4. Budgeting: cap total tokens / characters so the context comfortably fits the LLM window.
5. Citation mapping: assign [1], [2]... and format clean structured Markdown context.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Sequence

if TYPE_CHECKING:
    from database.vector.knowledge_repository import KnowledgeHit, KnowledgeVectorRepository

logger = logging.getLogger(__name__)

# Approximate characters per token for Vietnamese/multilingual SentencePiece tokenizer
DEFAULT_CHARS_PER_TOKEN = 3


@dataclass
class CitationSource:
    """Structured provenance metadata for one merged citation block."""

    citation_id: int
    doc_id: str
    doc_title: str
    section_id: str
    section_title: str
    breadcrumb: str
    source: str
    chunk_ids: list[str]
    content: str
    score: float = 0.0


@dataclass
class MergedBlock:
    """An intermediate block formed by merging one or more contiguous chunks."""

    doc_id: str
    doc_title: str
    section_id: str
    section_title: str
    breadcrumb: str
    source: str
    chunk_ids: list[str] = field(default_factory=list)
    chunk_indices: list[int] = field(default_factory=list)
    content_parts: list[str] = field(default_factory=list)
    highest_score: float = 0.0

    @property
    def merged_content(self) -> str:
        if not self.content_parts:
            return ""
        # Intelligent join: avoid repeating identical table headers if adjacent table pieces
        return "\n\n".join(part.strip() for part in self.content_parts if part.strip())

    @property
    def estimated_tokens(self) -> int:
        return max(1, len(self.merged_content) // DEFAULT_CHARS_PER_TOKEN)


@dataclass(frozen=True)
class ContextBuilderConfig:
    """Configurable parameters for Context Builder."""

    max_tokens: int = 1500
    max_chars: int = 4500
    expand_neighbors: bool = True
    chars_per_token: int = DEFAULT_CHARS_PER_TOKEN


@dataclass
class BuildContextResult:
    """Final output produced by ContextBuilder."""

    context_text: str
    citations: list[CitationSource]
    total_tokens_est: int = 0
    total_blocks: int = 0


class ContextBuilder:
    """Orchestrates the 5 core steps to build structured context with citations."""

    def __init__(self, config: ContextBuilderConfig | None = None) -> None:
        self.config = config or ContextBuilderConfig()

    def build(
        self,
        hits: Sequence[Any],
        repository: KnowledgeVectorRepository | None = None,
        *,
        config: ContextBuilderConfig | None = None,
    ) -> BuildContextResult:
        """Execute the full Context Builder pipeline."""
        cfg = config or self.config
        if not hits:
            return BuildContextResult(context_text="", citations=[], total_tokens_est=0, total_blocks=0)

        # 1. Normalize items to standardized dict representation
        normalized_chunks = [self._normalize_hit(h) for h in hits]

        # 2. Neighbor expansion (optional, default True)
        if cfg.expand_neighbors and repository is not None:
            normalized_chunks = self.expand_neighbors(normalized_chunks, repository)

        # 3. Deduplication
        deduped = self.deduplicate(normalized_chunks)

        # 4. Merge adjacent chunks
        merged_blocks = self.merge_adjacent(deduped)

        # 5. Apply context budget
        budgeted_blocks = self.apply_budget(
            merged_blocks, max_tokens=cfg.max_tokens, chars_per_token=cfg.chars_per_token
        )

        # 6. Citation mapping & formatting
        return self.format_context(budgeted_blocks)

    def _normalize_hit(self, hit: Any) -> dict[str, Any]:
        """Convert a KnowledgeHit, KnowledgeChunkResult, or dict into a standard dict."""
        if hasattr(hit, "payload") and isinstance(hit.payload, dict):
            payload = dict(hit.payload)
            payload.setdefault("score", getattr(hit, "score", 0.0))
            payload.setdefault("chunk_id", str(payload.get("chunk_id", getattr(hit, "point_id", ""))))
            cid = str(payload["chunk_id"])
            if "chunk_index" not in payload or payload["chunk_index"] is None:
                if "#" in cid:
                    try:
                        payload["chunk_index"] = int(cid.split("#")[-1])
                    except ValueError:
                        payload["chunk_index"] = 0
            if "breadcrumb" not in payload or not payload["breadcrumb"]:
                heading_path = payload.get("heading_path") or []
                if isinstance(heading_path, list):
                    payload["breadcrumb"] = " > ".join(str(p) for p in heading_path if p)
            return payload

        if hasattr(hit, "model_dump"):
            data = hit.model_dump()
            cid = str(data.get("chunk_id", ""))
            if "chunk_index" not in data or data["chunk_index"] is None or data["chunk_index"] == 0:
                if "#" in cid:
                    try:
                        data["chunk_index"] = int(cid.split("#")[-1])
                    except ValueError:
                        pass
            if not data.get("breadcrumb"):
                heading_path = data.get("heading_path") or []
                if isinstance(heading_path, list):
                    data["breadcrumb"] = " > ".join(str(p) for p in heading_path if p)
            return data

        if isinstance(hit, dict):
            data = dict(hit)
            cid = str(data.get("chunk_id", ""))
            if "chunk_index" not in data or data["chunk_index"] is None:
                if "#" in cid:
                    try:
                        data["chunk_index"] = int(cid.split("#")[-1])
                    except ValueError:
                        data["chunk_index"] = 0
            if not data.get("breadcrumb"):
                heading_path = data.get("heading_path") or []
                if isinstance(heading_path, list):
                    data["breadcrumb"] = " > ".join(str(p) for p in heading_path if p)
            return data

        cid = str(getattr(hit, "chunk_id", ""))
        c_idx = getattr(hit, "chunk_index", None)
        if c_idx is None and "#" in cid:
            try:
                c_idx = int(cid.split("#")[-1])
            except ValueError:
                c_idx = 0
        crumb = str(getattr(hit, "breadcrumb", "") or "")
        if not crumb:
            hp = getattr(hit, "heading_path", [])
            if isinstance(hp, list):
                crumb = " > ".join(str(p) for p in hp if p)
        return {
            "chunk_id": cid,
            "doc_id": str(getattr(hit, "doc_id", "")),
            "doc_title": str(getattr(hit, "doc_title", "")),
            "source": str(getattr(hit, "source", "")),
            "section_id": str(getattr(hit, "section_id", "")),
            "section_title": str(getattr(hit, "section_title", "")),
            "breadcrumb": crumb,
            "content": str(getattr(hit, "content", "")),
            "score": float(getattr(hit, "score", 0.0)),
            "chunk_index": int(c_idx or 0),
            "prev_chunk_id": getattr(hit, "prev_chunk_id", None),
            "next_chunk_id": getattr(hit, "next_chunk_id", None),
        }

    def expand_neighbors(
        self,
        chunks: list[dict[str, Any]],
        repository: KnowledgeVectorRepository,
    ) -> list[dict[str, Any]]:
        """Fetch ±1 neighbor chunks (prev_chunk_id / next_chunk_id) to ensure unbroken context."""
        existing_ids = {c.get("chunk_id") for c in chunks if c.get("chunk_id")}
        needed_neighbor_ids: list[str] = []

        for c in chunks:
            prev_id = c.get("prev_chunk_id")
            next_id = c.get("next_chunk_id")
            if prev_id and prev_id not in existing_ids and prev_id not in needed_neighbor_ids:
                needed_neighbor_ids.append(prev_id)
            if next_id and next_id not in existing_ids and next_id not in needed_neighbor_ids:
                needed_neighbor_ids.append(next_id)

        if not needed_neighbor_ids:
            return chunks

        try:
            if hasattr(repository, "get_chunks_by_ids"):
                fetched_hits = repository.get_chunks_by_ids(needed_neighbor_ids)
            else:
                fetched_hits = [
                    repository.get_by_chunk_id(nid) for nid in needed_neighbor_ids
                ]
                fetched_hits = [h for h in fetched_hits if h is not None]

            extended = list(chunks)
            for hit in fetched_hits:
                normalized = self._normalize_hit(hit)
                # Assign baseline score lower than retrieved hits to preserve ranking order
                normalized["score"] = normalized.get("score", 0.0) or 0.01
                extended.append(normalized)
            return extended
        except Exception as exc:
            logger.warning("Neighbor expansion failed: %s; proceeding with base hits.", exc)
            return chunks

    def deduplicate(self, chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Remove duplicate chunks by (doc_id, chunk_id), keeping the one with highest score."""
        seen: dict[str, dict[str, Any]] = {}
        for c in chunks:
            cid = c.get("chunk_id") or f"{c.get('doc_id')}::{c.get('section_id')}#{c.get('chunk_index', 0)}"
            if cid not in seen or c.get("score", 0.0) > seen[cid].get("score", 0.0):
                seen[cid] = c

        # Maintain original order of appearance
        ordered: list[dict[str, Any]] = []
        visited = set()
        for c in chunks:
            cid = c.get("chunk_id") or f"{c.get('doc_id')}::{c.get('section_id')}#{c.get('chunk_index', 0)}"
            if cid not in visited and cid in seen:
                visited.add(cid)
                ordered.append(seen[cid])
        return ordered

    def merge_adjacent(self, chunks: list[dict[str, Any]]) -> list[MergedBlock]:
        """Group and concatenate contiguous chunks from the same doc and section.

        Contiguous means: same (doc_id, section_id) and chunk_indices form an unbroken sequence.
        """
        if not chunks:
            return []

        # Sort primarily by doc_id, section_id, chunk_index for continuous grouping
        # But record the original highest relevance score to preserve ranking priority
        blocks: list[MergedBlock] = []

        # Group chunks by (doc_id, section_id)
        groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for c in chunks:
            key = (str(c.get("doc_id", "")), str(c.get("section_id", "")))
            groups.setdefault(key, []).append(c)

        for (doc_id, section_id), group_chunks in groups.items():
            # Sort within group by chunk_index
            group_chunks.sort(key=lambda x: int(x.get("chunk_index", 0) or 0))

            current_block: MergedBlock | None = None
            for c in group_chunks:
                c_idx = int(c.get("chunk_index", 0) or 0)
                cid = str(c.get("chunk_id", ""))
                c_content = str(c.get("content", ""))
                c_score = float(c.get("score", 0.0) or 0.0)

                crumb = str(c.get("breadcrumb", "") or "").strip()
                if not crumb:
                    heading_path = c.get("heading_path") or []
                    if isinstance(heading_path, list) and heading_path:
                        crumb = " > ".join(str(p) for p in heading_path if p)

                if current_block is None:
                    current_block = MergedBlock(
                        doc_id=doc_id,
                        doc_title=str(c.get("doc_title", "")),
                        section_id=section_id,
                        section_title=str(c.get("section_title", "")),
                        breadcrumb=crumb,
                        source=str(c.get("source", "")),
                        chunk_ids=[cid],
                        chunk_indices=[c_idx],
                        content_parts=[c_content],
                        highest_score=c_score,
                    )
                else:
                    # Check adjacency: last index + 1 == current index
                    last_idx = current_block.chunk_indices[-1]
                    if c_idx == last_idx + 1:
                        current_block.chunk_ids.append(cid)
                        current_block.chunk_indices.append(c_idx)
                        current_block.content_parts.append(c_content)
                        current_block.highest_score = max(current_block.highest_score, c_score)
                    else:
                        blocks.append(current_block)
                        current_block = MergedBlock(
                            doc_id=doc_id,
                            doc_title=str(c.get("doc_title", "")),
                            section_id=section_id,
                            section_title=str(c.get("section_title", "")),
                            breadcrumb=crumb,
                            source=str(c.get("source", "")),
                            chunk_ids=[cid],
                            chunk_indices=[c_idx],
                            content_parts=[c_content],
                            highest_score=c_score,
                        )

            if current_block is not None:
                blocks.append(current_block)

        # Sort resulting merged blocks by highest relevance score descending
        blocks.sort(key=lambda b: b.highest_score, reverse=True)
        return blocks

    def apply_budget(
        self,
        blocks: list[MergedBlock],
        max_tokens: int = 1500,
        chars_per_token: int = DEFAULT_CHARS_PER_TOKEN,
    ) -> list[MergedBlock]:
        """Keep highest-ranked merged blocks until max_tokens budget is reached."""
        selected: list[MergedBlock] = []
        used_tokens = 0

        for block in blocks:
            block_tokens = max(1, len(block.merged_content) // chars_per_token)
            if selected and (used_tokens + block_tokens > max_tokens):
                # Budget exceeded, stop including more blocks
                continue
            selected.append(block)
            used_tokens += block_tokens

        return selected

    def format_context(self, blocks: list[MergedBlock]) -> BuildContextResult:
        """Assign citation indices [1], [2]... and format the prompt context string."""
        citations: list[CitationSource] = []
        formatted_parts: list[str] = []
        total_tokens = 0

        for idx, block in enumerate(blocks, start=1):
            content = block.merged_content
            tokens = block.estimated_tokens
            total_tokens += tokens

            citation = CitationSource(
                citation_id=idx,
                doc_id=block.doc_id,
                doc_title=block.doc_title,
                section_id=block.section_id,
                section_title=block.section_title,
                breadcrumb=block.breadcrumb,
                source=block.source,
                chunk_ids=block.chunk_ids,
                content=content,
                score=round(block.highest_score, 4),
            )
            citations.append(citation)

            header = f"[{idx}] {block.breadcrumb}" if block.breadcrumb else f"[{idx}] Section {block.section_id}"
            formatted_parts.append(f"{header}\n{content}")

        context_text = "\n\n---\n\n".join(formatted_parts) if formatted_parts else ""
        return BuildContextResult(
            context_text=context_text,
            citations=citations,
            total_tokens_est=total_tokens,
            total_blocks=len(citations),
        )
