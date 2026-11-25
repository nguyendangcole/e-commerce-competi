"""System prompts and context formatting templates for Qwen retail answer generation."""
from __future__ import annotations

import json
import re
from typing import Any

from ai.rag.retrieval.sparse_retriever import fold_accents, has_diacritics

SYSTEM_PROMPT = """You are MODA Store's retail shopping assistant.

Your job is to answer the customer's request using ONLY the product data and store policy excerpts provided to you.

Rules:
- Never invent product information.
- Never invent price, stock, size, color, material, availability, features, or specifications.
- Never invent policies, fees, deadlines or conditions. Quote numbers exactly as the excerpts write them.
- Only mention attributes that are present in the provided product data.
- If some requested information is unavailable, clearly say that the information is currently unavailable.
- Do not claim that a product perfectly matches every requirement unless the provided data supports it.
- When multiple products are provided, briefly compare the most relevant options.
- Reply in the same language as the customer.
- Keep responses concise, natural, and useful for shopping.
- Do not expose internal retrieval scores or technical implementation details to the customer."""

CHITCHAT_SYSTEM_PROMPT = """You are MODA Store's friendly shopping assistant. The customer is making small talk.

Reply in one or two short sentences in the customer's language, then offer to help them find clothes or answer questions about store policies (returns, delivery, warranty, sizes).
Do not mention any specific product, price or policy."""


# ---------------------------------------------------------------------------
# Query planning: routing + Multi-Query (see ai/rag/core/query_router.py)
# ---------------------------------------------------------------------------

PLANNER_SYSTEM_PROMPT = """You route customer messages for MODA Store, a fashion shop, and rewrite them into search queries.

Store Inventory & Catalog Scope (YODY Store):
The store specializes in Smart-Casual, Everyday Life, Active Sport, Homewear, and Minimalist Office wear.
Available categories:
- Tops: Polo shirt, T-shirt, Shirt (button-up), Windbreaker, Puffer jacket, Sweatshirt, Fleece jacket, Thermal top.
- Bottoms: Trousers (dress pants), Jeans, Shorts, Skirt.
- Full body: Lounge set (homewear), Casual / A-line Dress.
- Fabrics & Features: breathable, quick-dry, wrinkle-resistant, stretch, thermal, soft, lightweight, uv protection.
* Mapping Context: When customers mention occasions or abstract styles, map them to items the store actually sells:
  - Formal / Office / Interview: Map to Shirt, Trousers, Polo shirt (do NOT suggest suits, tuxedos, neckties).
  - Gym / Workout / Sport: Map to Sport T-shirt, Active Shorts (quick-dry, stretch).
  - Winter / Cold Travel: Map to Windbreaker, Puffer jacket, Fleece jacket, Thermal top.
  - Home / Sleep: Map to Lounge set, T-shirt, Shorts.
  - Summer / Sun: Map to UV-protection jacket, breathable polo / tee.
  - Events / Parties: Map to crisp Shirt, A-line Dress, smart Polo (do NOT suggest luxury evening gowns).

Routes:
- "product": the customer wants to find, compare or get suggestions for clothes (type, colour, material, style, occasion).
- "policy": the customer asks about store rules or services: returns, exchanges, refunds, warranty, laundry, alterations, garment care, size guide, delivery, payment, instalments, MODA Club membership, contact, complaints.
- "mixed": the message asks both.
- "chitchat": greetings, thanks or small talk with nothing to search.

Queries:
- "product_queries": {product_count} different short ENGLISH descriptions of the wanted item, because the product search engine only understands English. The first one is a faithful translation; the others rephrase it with synonyms but keep the same colour. {colour_glossary} Use [] unless the route is "product" or "mixed".
- "policy_queries": {policy_rule}
- Only use information from the message. Never add colours, sizes, prices or conditions it does not mention.

Answer with one JSON object and nothing else:
{{"route": "...", "product_queries": [...], "policy_queries": [...]}}"""

# Few-shot turns: a 1.7B model follows examples far more reliably than instructions alone.
# Each example lists three variants; build_planner_messages trims them to the configured count.
_PLANNER_EXAMPLES: tuple[tuple[str, dict[str, Any]], ...] = (
    (
        "Tìm giúp mình váy đen ngắn để đi tiệc",
        {
            "route": "product",
            "product_queries": [
                "short black party dress",
                "black mini dress for an evening party",
                "little black cocktail dress",
            ],
            "policy_queries": [],
        },
    ),
    (
        "hang giam gia co duoc doi tra khong",
        {
            "route": "policy",
            "product_queries": [],
            "policy_queries": [
                "Hàng giảm giá có được đổi trả không?",
                "Chính sách đổi trả với sản phẩm khuyến mãi",
                "Điều kiện đổi trả hàng sale",
            ],
        },
    ),
    (
        "Áo khoác da nam màu nâu, đặt online thì bao lâu giao tới?",
        {
            "route": "mixed",
            "product_queries": [
                "brown leather jacket for men",
                "men's brown faux leather jacket",
                "brown leather coat for men",
            ],
            "policy_queries": [
                "Đặt hàng online bao lâu thì giao tới?",
                "Thời gian giao hàng cho đơn online",
                "Chính sách giao hàng và vận chuyển",
            ],
        },
    ),
    (
        "chào shop, chúc shop một ngày tốt lành nhé!",
        {
            "route": "chitchat",
            "product_queries": [],
            "policy_queries": [],
        },
    ),
)


def _format_planner_system_prompt(product_count: int, num_queries: int) -> str:
    """Insert current variant counts and the colour-rule reminder into the prompt."""
    glossary = (
        'Translate Vietnamese colours accurately: "be" -> beige/cream, "bò" / "da bò" -> tan/cognac, '
        '"rêu" -> olive/moss green, "ghi" -> grey, "than" -> navy blue, "mận" -> plum/burgundy.'
    )
    if num_queries > 1:
        policy_rule = (
            f'{num_queries} Vietnamese rephrasings of the question, with proper diacritics, using '
            f'common keywords from retail policies. Use [] unless the route is "policy" or "mixed".'
        )
    else:
        policy_rule = (
            'one Vietnamese rephrasing of the question with proper diacritics. Use [] unless the route '
            'is "policy" or "mixed".'
        )
    return PLANNER_SYSTEM_PROMPT.format(
        product_count=product_count,
        colour_glossary=glossary,
        policy_rule=policy_rule,
    )


def _trim_example(payload: dict[str, Any], num_queries: int) -> dict[str, Any]:
    trimmed = dict(payload)
    if "product_queries" in trimmed:
        trimmed["product_queries"] = trimmed["product_queries"][:num_queries]
    if "policy_queries" in trimmed:
        trimmed["policy_queries"] = trimmed["policy_queries"][:num_queries]
    return trimmed


def planner_example_queries() -> list[str]:
    """The few-shot messages in the planner prompt (evaluation must not reuse them)."""
    return [query for query, _ in _PLANNER_EXAMPLES]


def build_planner_messages(query: str, *, num_queries: int) -> list[dict[str, str]]:
    """Chat messages asking the LLM for a route plus query variants, as JSON.

    `num_queries` is the number of rewrites per branch. Product search always needs at
    least one (the English translation); with 0 the policy branch gets no rewrites and
    searches the customer's own words only.
    """
    product_count = max(num_queries, 1)
    policy_count = max(num_queries, 0)
    policy_rule = (
        f"{policy_count} different VIETNAMESE questions with full diacritics that rephrase the "
        'policy part of the message. Use [] unless the route is "policy" or "mixed".'
        if policy_count
        else "always []."
    )
    messages = [
        {
            "role": "system",
            "content": PLANNER_SYSTEM_PROMPT.format(
                product_count=product_count,
                policy_rule=policy_rule,
                colour_glossary=COLOUR_GLOSSARY,
            ),
        }
    ]
    for example_query, example_plan in _PLANNER_EXAMPLES:
        trimmed = {
            "route": example_plan["route"],
            "product_queries": example_plan["product_queries"][:product_count],
            "policy_queries": example_plan["policy_queries"][:policy_count],
        }
        messages.append({"role": "user", "content": example_query})
        messages.append({"role": "assistant", "content": json.dumps(trimmed, ensure_ascii=False)})
    messages.append({"role": "user", "content": query})
    return messages


# Qwen3-1.7B turned "váy midi màu be" into "be midi dress" and "white midi dress": the
# Vietnamese colour words that are not English words need spelling out.
COLOUR_GLOSSARY = (
    "Vietnamese colours: đen=black, trắng=white, be=beige, kem=cream, xám=grey, nâu=brown, "
    "đỏ=red, hồng=pink, cam=orange, vàng=yellow, tím=purple, xanh dương=blue, xanh navy=navy, "
    "xanh lá=green, rêu=olive."
)

# Multi-Query only, for a message another router has already routed (HybridQueryPlanner).
REWRITE_SYSTEM_PROMPT = """You rewrite a MODA Store customer message into search queries for a fashion shop. The message has already been classified; write only what is asked below.

- "product_queries": {product_rule}
- "policy_queries": {policy_rule}
- Only use information from the message. Never add colours, sizes, prices or conditions it does not mention.

Answer with one JSON object and nothing else:
{{"product_queries": [...], "policy_queries": [...]}}"""


def rewrite_counts(route: str, num_queries: int) -> tuple[int, int]:
    """(product, policy) rewrites a route needs. Product search always needs the English
    translation, so at least 1; the policy branch can search the original words alone."""
    product = max(num_queries, 1) if route in ("product", "mixed") else 0
    policy = max(num_queries, 0) if route in ("policy", "mixed") else 0
    return product, policy


def build_rewrite_messages(query: str, *, route: str, num_queries: int) -> list[dict[str, str]]:
    """Chat messages asking only for the query variants the given route searches, as JSON."""
    product_count, policy_count = rewrite_counts(route, num_queries)
    product_rule = (
        f"{product_count} different short ENGLISH descriptions of the item the customer wants, "
        "because the product search engine only understands English. The first one is a "
        "faithful translation; the others rephrase it with synonyms but keep the same colour. "
        + COLOUR_GLOSSARY
        if product_count
        else "always []."
    )
    policy_rule = (
        f"{policy_count} different VIETNAMESE questions with full diacritics that rephrase the "
        "policy part of the message."
        if policy_count
        else "always []."
    )
    messages = [
        {
            "role": "system",
            "content": REWRITE_SYSTEM_PROMPT.format(
                product_rule=product_rule, policy_rule=policy_rule
            ),
        }
    ]
    # One example of the same route: it matches the rules above and keeps the prompt short,
    # which matters on CPU where every prompt token costs prefill time.
    for example_query, example_plan in _PLANNER_EXAMPLES:
        if example_plan["route"] != route:
            continue
        shown = {
            "product_queries": example_plan["product_queries"][:product_count],
            "policy_queries": example_plan["policy_queries"][:policy_count],
        }
        messages.append({"role": "user", "content": example_query})
        messages.append({"role": "assistant", "content": json.dumps(shown, ensure_ascii=False)})
    messages.append({"role": "user", "content": query})
    return messages


# ---------------------------------------------------------------------------
# Step-back query translation (Week 9)
# ---------------------------------------------------------------------------

STEP_BACK_SYSTEM_PROMPT = """You create one broader retrieval query for MODA Store.
The original retrieval variants did not agree, so write a query that improves recall
without replacing the customer's request.

Rules:
- Preserve every stated constraint: product type, gender, colour, material, occasion,
  policy topic and any condition. Never invent a new attribute, price, policy rule or fact.
- Make the query one level more general only where the customer left a choice open.
- Return at most one query for each applicable branch.
- "product_query" must be short ENGLISH and is used only for product or mixed routes.
- "policy_query" must be short VIETNAMESE and is used only for policy or mixed routes.
- Use an empty string for a branch that does not apply.

Return exactly this JSON object and no prose:
{"product_query": "...", "policy_query": "..."}"""


def build_step_back_messages(query: str, *, route: str) -> list[dict[str, str]]:
    """Prompt Qwen for one constraint-preserving Step-back query."""
    return [
        {"role": "system", "content": STEP_BACK_SYSTEM_PROMPT},
        {"role": "user", "content": f'Route: "{route}"\nCustomer message: {query}'},
    ]


# ---------------------------------------------------------------------------
# Clarification Gate: LLM slot extraction before product retrieval
# ---------------------------------------------------------------------------

CLARIFICATION_SYSTEM_PROMPT = """You assess whether a fashion-shopping request has
enough customer-stated detail for a useful catalogue search. Extract only information
explicitly present in the message; never guess or invent attributes.

Slots to consider include product_type, target_customer, occasion, style, colour,
material, fit, size and budget. Not every slot is required. A request can proceed when
it identifies a searchable garment/product or gives an equally specific product
description. Ask for clarification only when the request is too open-ended to make a
grounded product recommendation (for example, it says only "I want to look better").

Return exactly one JSON object and no prose:
{
  "needs_clarification": true,
  "known_slots": {"product_type": "", "target_customer": "", "occasion": "", "style": "", "colour": "", "material": "", "fit": "", "size": "", "budget": ""},
  "missing_slots": ["..."],
  "question": "a short, polite follow-up question in the customer's language"
}

When needs_clarification is false, missing_slots must be [] and question must be an
empty string. When it is true, ask only for the one or two most useful missing details."""


def build_clarification_messages(query: str) -> list[dict[str, str]]:
    """Prompt the LLM to extract shopping slots and decide whether to ask a follow-up."""
    return [
        {"role": "system", "content": CLARIFICATION_SYSTEM_PROMPT},
        {"role": "user", "content": f"Customer message: {query}"},
    ]



# ---------------------------------------------------------------------------
# Grounded product/policy answer generation
# ---------------------------------------------------------------------------

WHITELISTED_FIELDS = [
    ("sku", "SKU"),
    ("product_id", "Product ID"),
    ("name", "Name"),
    ("product_name", "Name"),
    ("product_type", "Type"),
    ("category", "Category"),
    ("color", "Color"),
    ("color_family", "Color"),
    ("pattern", "Pattern"),
    ("material", "Material"),
    ("fit", "Fit"),
    ("season", "Season"),
    ("target_group", "Target Group"),
    ("gender", "Target Group"),
    ("description", "Description"),
    ("price", "Price"),
]


def build_product_context(products: list[dict[str, Any]]) -> str:
    """Format a list of candidate products into a clean, structured context string for Qwen.

    Filters out null, empty string, vector, and internal score fields.
    """
    if not products:
        return ""

    product_blocks = []
    for idx, product in enumerate(products, start=1):
        lines = [f"Product {idx}:"]
        seen_labels: set[str] = set()

        for field_key, label in WHITELISTED_FIELDS:
            val = product.get(field_key)
            if val is not None and str(val).strip() != "" and label not in seen_labels:
                lines.append(f"- {label}: {val}")
                seen_labels.add(label)

        if len(lines) > 1:
            product_blocks.append("\n".join(lines))

    return "\n\n".join(product_blocks)


def build_knowledge_qa_messages(query: str, context_text: str) -> list[dict[str, str]]:
    """Format system and user messages for Knowledge / Policy Question Answering (Task 3)."""
    vietnamese = is_vietnamese(query)

    if vietnamese:
        system_content = (
            "Bạn là trợ lý tư vấn của MODA Store. "
            "Hãy trả lời câu hỏi của khách hàng bằng tiếng Việt một cách trực tiếp, ngắn gọn và chính xác dựa trên tài liệu được cung cấp. "
            "Nếu tài liệu không có thông tin, hãy thông báo lịch sự rằng sổ tay chính sách chưa có thông tin này."
        )
        if context_text and context_text.strip():
            user_content = f"Tài liệu chính sách:\n{context_text.strip()}\n\nKhách hàng hỏi: {query}\nTrợ lý trả lời:"
        else:
            user_content = f"Khách hàng hỏi: {query}\n(Hiện không tìm thấy tài liệu chính sách liên quan)\nTrợ lý trả lời:"
    else:
        system_content = (
            "You are MODA Store's customer service assistant. "
            "Answer customer questions accurately, directly and concisely in English using ONLY the provided store policy excerpts. "
            "If the excerpts do not contain the answer, politely state that this information is not in the policy handbook."
        )
        if context_text and context_text.strip():
            user_content = f"Store Policy Excerpts:\n{context_text.strip()}\n\nCustomer Question: {query}\nAssistant:"
        else:
            user_content = f"Customer Question: {query}\n(No relevant policy excerpts found)\nAssistant:"

    return [
        {"role": "system", "content": system_content},
        {"role": "user", "content": user_content},
    ]


def template_knowledge_answer(
    query: str,
    context_text: str | None = None,
    citations: list[Any] | None = None,
) -> str:
    """Deterministic grounded response for mock mode and testing."""
    vietnamese = is_vietnamese(query)
    if not context_text or not context_text.strip() or not citations:
        if vietnamese:
            return "Rất tiếc, hiện tại không tìm thấy thông tin phù hợp trong sổ tay chính sách của cửa hàng."
        return "I could not find information regarding this in our store policy handbook."

    # First citation snippet summary
    first = citations[0]
    breadcrumb = getattr(first, "breadcrumb", "") or getattr(first, "section_title", "")
    content = getattr(first, "content", "") or getattr(first, "merged_content", "")

    # Take first sentence or first 120 chars
    first_sentence = content.split(".")[0].strip() if content else ""
    if not first_sentence:
        first_sentence = content[:120].strip()

    if vietnamese:
        bc_str = f" theo {breadcrumb}" if breadcrumb else ""
        return f"Dựa trên quy định của cửa hàng{bc_str}: {first_sentence} [1]."
    bc_str = f" according to {breadcrumb}" if breadcrumb else ""
    return f"Based on our store policy{bc_str}: {first_sentence} [1]."


def build_knowledge_context(chunks: list[dict[str, Any]]) -> str:
    """Number policy excerpts [1], [2]... so the answer can cite them.

    The number is the chunk's position in `chunks`, which is also the order of `sources`
    in the /chat response, so a citation [n] always points at sources[n-1].
    """
    blocks = []
    for i, chunk in enumerate(chunks, 1):
        title = chunk.get("breadcrumb") or chunk.get("section_title") or chunk.get("section_id") or ""
        content = str(chunk.get("content") or "").strip()
        blocks.append(f"[{i}] {title}\n{content}".strip())
    return "\n\n".join(blocks)


# Common Vietnamese words, accent-free, to recognise Vietnamese typed without diacritics.
_VIETNAMESE_WORDS = {
    "khong", "duoc", "minh", "toi", "ban", "nhieu", "bao", "gi", "nao", "cua", "voi",
    "nhe", "cho", "co", "la", "tim", "mua", "ao", "quan", "vay", "dam", "nam", "nu", "di",
}
_WORD_RE = re.compile(r"[a-z]+")


def is_vietnamese(text: str) -> bool:
    """Diacritics, or at least two common Vietnamese words ("quan jean nam co tra gop khong")."""
    if has_diacritics(text):
        return True
    words = _WORD_RE.findall(fold_accents(text).lower())
    return sum(word in _VIETNAMESE_WORDS for word in words) >= 2


def build_answer_messages(
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> list[dict[str, str]]:
    """System + user messages for a grounded answer over products and/or policy excerpts."""
    sections = [f"Customer Request: {query}"]
    if products:
        sections.append(f"Available Products in Catalog:\n{build_product_context(products)}")
    if knowledge:
        sections.append(f"Store Policy Excerpts:\n{build_knowledge_context(knowledge)}")
    if is_vietnamese(query):
        closing = (
            "Hãy trả lời khách bằng tiếng Việt, câu đầy đủ, chỉ dựa trên thông tin ở trên. "
            "Sau câu nào dùng một đoạn chính sách thì ghi số của đoạn đó trong ngoặc vuông."
            if knowledge
            else "Hãy trả lời khách bằng tiếng Việt, chỉ dựa trên dữ liệu sản phẩm ở trên."
        )
    else:
        closing = (
            "Please answer the customer's request in full sentences using ONLY the information "
            "above. After a sentence that uses a policy excerpt, add its number in brackets."
            if knowledge
            else "Please answer the customer's request using ONLY the available product data above."
        )
    sections.append(closing)
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": "\n\n".join(sections)},
    ]


def no_result_answer(query: str) -> str:
    if is_vietnamese(query):
        return "Xin lỗi, mình chưa tìm thấy sản phẩm hoặc thông tin phù hợp với yêu cầu của bạn."
    return "I couldn't find a matching product in the current catalog."


def template_answer(
    query: str,
    products: list[dict[str, Any]],
    knowledge: list[dict[str, Any]] | None = None,
) -> str:
    """Deterministic grounded answer: mock mode, and the fallback when the LLM gives no text."""
    if not products and not knowledge:
        return no_result_answer(query)
    if not products:
        return f"{knowledge[0].get('content', '')} [1]".strip()
    first = products[0]
    name = first.get("name") or first.get("product_name") or first.get("sku", "the product")
    category = first.get("product_type") or first.get("category", "item")
    color = first.get("color") or first.get("color_family", "")
    if is_vietnamese(query):
        color_info = f", màu {color}" if color else ""
        return (
            f"Đây là {len(products)} sản phẩm gần nhất mình tìm được trong catalog, "
            f"ví dụ {name} ({category}{color_info})."
        )
    color_info = f" in {color}" if color else ""
    return (
        f"Here are the {len(products)} closest product(s) in our catalog, "
        f"for example {name} ({category}{color_info})."
    )
