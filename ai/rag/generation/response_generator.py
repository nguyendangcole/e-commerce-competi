"""Qwen LLM Response Generator for Retail Product Assistant.

Loads Qwen model once and performs grounded, natural-language retail shopping answer generation
from user queries and retrieved product / policy context.

The same loaded model also serves `complete()`, which the query planner (routing +
Multi-Query, ai/rag/core/query_router.py) uses, so the process holds one copy of the
weights instead of two.
"""
from __future__ import annotations

import logging
import os
from typing import Any

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

from ai.common.device import get_optimal_device
from .answering import THINK_RE, grounded_answer
from .prompts import (
    SYSTEM_PROMPT,
    build_knowledge_qa_messages,
    build_product_context,
    template_answer,
    template_knowledge_answer,
)

logger = logging.getLogger("retail_system.ai.rag.generation")

_DTYPES = {
    "float32": torch.float32,
    "fp32": torch.float32,
    "bfloat16": torch.bfloat16,
    "bf16": torch.bfloat16,
    "float16": torch.float16,
    "fp16": torch.float16,
}


def resolve_dtype(name: str | None, device: torch.device) -> torch.dtype:
    """Map the LLM_DTYPE setting to a torch dtype.

    "auto" uses bfloat16 only where the hardware multiplies it natively (CUDA, or a CPU
    with AVX512-BF16 / AMX). On a plain AVX2 CPU PyTorch runs bfloat16 matmuls ~500x
    slower than float32 (0.45 vs 234 GFLOPS on an i5-1340P: one planner call took 2-4
    minutes), so "auto" picks float32 there, which needs ~7 GB of RAM for Qwen3-1.7B.
    """
    key = (name or "auto").lower()
    if key != "auto":
        if key not in _DTYPES:
            raise ValueError(f"Unknown LLM dtype {name!r}; use auto or one of {sorted(_DTYPES)}")
        return _DTYPES[key]
    if device.type == "cuda":
        return torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    if device.type == "mps":
        return torch.float16
    # Private helpers (torch >= 2.3); an older torch reports no native bfloat16.
    native_bf16 = (
        getattr(torch.cpu, "_is_avx512_bf16_supported", lambda: False)()
        or getattr(torch.cpu, "_is_amx_tile_supported", lambda: False)()
    )
    return torch.bfloat16 if native_bf16 else torch.float32


class QwenResponseGenerator:
    """Generates natural language shopping advice grounded strictly on retrieved data."""

    def __init__(
        self,
        model_name: str = "Qwen/Qwen3-1.7B",
        device: str = "auto",
        max_new_tokens: int = 384,
        temperature: float = 0.2,
        mock_mode: bool = False,
        dtype: str = "auto",
    ) -> None:
        self.model_name = model_name
        self.max_new_tokens = max_new_tokens
        self.temperature = temperature
        self.mock_mode = mock_mode

        if self.mock_mode:
            logger.info("Initializing QwenResponseGenerator in MOCK MODE (no weights loaded).")
            self.tokenizer = None
            self.model = None
            self.device = torch.device("cpu")
            return

        self.device = get_optimal_device(device)
        if self.device.type == "cpu":
            num_threads = min(os.cpu_count() or 4, 8)
            torch.set_num_threads(num_threads)

        resolved_dtype = resolve_dtype(dtype, self.device)
        logger.info(
            f"Loading LLM generator '{model_name}' on device='{self.device}' with dtype={resolved_dtype}"
        )

        try:
            self.tokenizer = AutoTokenizer.from_pretrained(
                model_name,
                trust_remote_code=True,
                padding_side="left",
            )
            if self.tokenizer.pad_token is None:
                self.tokenizer.pad_token = self.tokenizer.eos_token

            self.model = AutoModelForCausalLM.from_pretrained(
                model_name,
                torch_dtype=resolved_dtype,
                trust_remote_code=True,
                low_cpu_mem_usage=True,
            ).to(self.device)
            self.model.eval()
            logger.info("Qwen LLM model loaded successfully.")
        except Exception as e:
            logger.error(f"Failed to load Qwen LLM model '{model_name}': {e}", exc_info=True)
            raise RuntimeError(f"Could not load LLM model: {e}") from e

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        """Complete raw chat messages with the loaded model."""
        if self.mock_mode or self.model is None or self.tokenizer is None:
            return ""

        # Qwen3 thinks before answering by default; that would spend the token budget on
        # reasoning and add seconds of CPU time per call.
        try:
            text = self.tokenizer.apply_chat_template(
                messages,
                tokenize=False,
                add_generation_prompt=True,
                enable_thinking=False,
            )
        except TypeError:
            text = self.tokenizer.apply_chat_template(
                messages,
                tokenize=False,
                add_generation_prompt=True,
            )

        model_inputs = self.tokenizer([text], return_tensors="pt").to(self.device)

        temp = self.temperature if temperature is None else temperature
        do_sample = temp > 0
        with torch.inference_mode():
            generated_ids = self.model.generate(
                **model_inputs,
                max_new_tokens=max_new_tokens or self.max_new_tokens,
                do_sample=do_sample,
                temperature=temp if do_sample else None,
                top_p=0.8 if do_sample else None,
                top_k=20 if do_sample else None,
                pad_token_id=self.tokenizer.pad_token_id or self.tokenizer.eos_token_id,
            )

        # Extract only newly generated tokens
        input_len = model_inputs.input_ids.shape[1]
        output_ids = generated_ids[0][input_len:]
        response = self.tokenizer.decode(output_ids, skip_special_tokens=True)
        return THINK_RE.sub("", response).strip()

    def generate_answer(
        self,
        query: str,
        products: list[dict[str, Any]],
        knowledge: list[dict[str, Any]] | None = None,
    ) -> str:
        """Generate a grounded natural-language shopping response.

        Args:
            query: The customer's original search query.
            products: List of retrieved product metadata dictionaries.
            knowledge: Retrieved policy chunks (content + breadcrumb), cited as [1], [2]...

        Returns:
            Grounded natural language answer string.
        """
        if self.mock_mode or self.model is None or self.tokenizer is None:
            return template_answer(query, products, knowledge)
        return grounded_answer(self.complete, query, products, knowledge)

    def generate_knowledge_answer(
        self,
        query: str,
        context_text: str,
        citations: list[Any] | None = None,
    ) -> str:
        """Generate a grounded store policy response citing source indices [1], [2]..."""
        if self.mock_mode or self.model is None or self.tokenizer is None:
            return template_knowledge_answer(query, context_text, citations)

        messages = build_knowledge_qa_messages(query, context_text)
        return self.complete(messages)
