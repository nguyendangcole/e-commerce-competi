#!/usr/bin/env python3
"""Generates the 90-query Group D (Ambiguous / Subjective Search: Clarification Gate + Step-Back) Benchmark for YODY.

Structure:
  - D1: Underspecified / Open-Ended (30 Queries) -> expected_needs_clarification = True
      * D1a: Level 0 Zero Grounding (15 Qs)
      * D1b: Level 1 Single Abstract Slot (15 Qs)
  - D2: Subjective / Ambiguous Search (30 Queries) -> expected_needs_clarification = False, expected_step_back_active = True
      * Level 2 Product Type with Subjective / Aesthetic Attributes
  - D3: Well-Specified Control Baseline (30 Queries) -> expected_needs_clarification = False, expected_step_back_active = False
      * Level 3 Fully Grounded Queries (Category + Color/Material/Fit)

Outputs:
  - data/evaluation/retrieval/group_d_yody_90.json
  - data/evaluation/retrieval/group_d_yody_90.csv
"""

import csv
import json
import logging
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("generate_group_d")

OUTPUT_JSON = Path("data/evaluation/retrieval/group_d_yody_90.json")
OUTPUT_CSV = Path("data/evaluation/retrieval/group_d_yody_90.csv")

BENCHMARK_SPEC = [
    # =========================================================================
    # D1: UNDERSPECIFIED / OPEN-ENDED (30 QUERIES) -> Gate MUST Trigger (True)
    # =========================================================================
    {
        "sub_scenario": "D1a_level0_zero_grounding",
        "expected_needs_clarification": True,
        "expected_step_back_active": False,
        "expected_missing_slots": ["target_customer", "product_type"],
        "queries": [
            "I want to find something nice to wear today.",
            "Can you help me choose an attractive outfit?",
            "What are the best-selling clothes at your store right now?",
            "Suggest some trendy clothes for me to check out.",
            "I need an outfit that makes me look handsome and attractive.",
            "What should I buy from your shop this season?",
            "Recommend me some nice fashion items available in stock.",
            "I have some budget and want to buy fresh new clothes.",
            "Can you recommend popular clothes for me to wear?",
            "I need fashion advice on what looks good on me.",
            "Show me top trending fashion picks from your catalog.",
            "I want a complete wardrobe upgrade, what do you have?",
            "Give me some good fashion ideas for modern daily life.",
            "What are your most fashionable clothing items right now?",
            "Can you consult and help me pick out suitable clothing?",
        ],
    },
    {
        "sub_scenario": "D1b_level1_single_abstract_slot",
        "expected_needs_clarification": True,
        "expected_step_back_active": False,
        "expected_missing_slots": ["target_customer", "product_type"],
        "queries": [
            "I need an appropriate outfit for an upcoming party.",
            "Comfortable clothes for traveling this weekend.",
            "What should I wear to look really stylish and impressive?",
            "Clothing suitable for cold winter weather.",
            "Clothes that help keep me cool in extremely hot weather.",
            "I am looking for an outfit for an informal reunion.",
            "What to wear for an outdoor weekend outing with friends?",
            "Fashionable clothes that make my body look slim and fit.",
            "I need something respectable to wear for an important event.",
            "Attire for going out on a romantic evening dinner date.",
            "What clothes are ideal for relaxing at home on weekends?",
            "I need proper clothing for morning physical exercise.",
            "Clothes to wear on a sunny summer beach vacation.",
            "What is a good outfit for meeting new colleagues?",
            "I want to dress smartly for a creative workshop session.",
        ],
    },

    # =========================================================================
    # D2: SUBJECTIVE / AMBIGUOUS SEARCH (30 QUERIES) -> Gate MUST Pass (False), Step-Back Active (True)
    # =========================================================================
    {
        "sub_scenario": "D2_subjective_step_back",
        "expected_needs_clarification": False,
        "expected_step_back_active": True,
        "expected_missing_slots": [],
        "queries": [
            # 1-10: Office / Smart-Casual Subjective
            {"query": "An elegant and flattering shirt for everyday office work.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Tasteful polo shirt for a smart casual office look.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Sophisticated trousers that look professional yet modern.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "A chic skirt suitable for business casual meetings.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Neat dress shirt for professional presentation days.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Polite trousers that match well with work shirts.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Smart casual polo shirt that gives a neat impression.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Modest office dress for semi-formal workplace environments.", "target_gender": "Women", "target_category": "Dresses"},
            {"query": "Stylish blazer to elevate a simple work outfit.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Tailored trousers that feel comfortable for long desk hours.", "target_gender": "Men", "target_category": "Bottoms"},

            # 11-20: Weekend / Leisure / Outdoor Subjective
            {"query": "Comfortable and trendy shorts for a weekend getaway.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Cozy warm jacket for a chilly evening street walk.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Breezy summer dress for relaxed weekend coffee dates.", "target_gender": "Women", "target_category": "Dresses"},
            {"query": "Youthful sporty t-shirt for outdoor park activities.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Easygoing denim jeans that offer great freedom of movement.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Lightweight windbreaker jacket for breezy morning jogs.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Casual shorts for lounging around and quick neighborhood errands.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Relaxed fit sweatshirt for comfortable travel days.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Flattering feminine skirt for romantic outdoor photography.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Pleasant and soft lounge set for cozy resting at home.", "target_gender": "Women", "target_category": "Homewear"},

            # 21-30: Aesthetic / Sensory Subjective
            {"query": "Minimalist plain t-shirt with a premium aesthetic feel.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Flowy gentle dress that gives a delicate graceful vibe.", "target_gender": "Women", "target_category": "Dresses"},
            {"query": "Versatile dark jeans that can be easily dressed up or down.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Crisp clean polo shirt that stays fresh all day long.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Subtle textured trousers for an understated fashionable style.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Modern cropped jacket to create an edgy youthful silhouette.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Supple stretch pants for people on the move constantly.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Comfortable breathable top for hot humid weather conditions.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Warm snug fleece jacket that feels very soft on the skin.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Charming floral dress for garden parties and sunny days.", "target_gender": "Women", "target_category": "Dresses"},
        ],
    },

    # =========================================================================
    # D3: WELL-SPECIFIED CONTROL BASELINE (30 QUERIES) -> Gate MUST Pass (False), Step-Back False
    # =========================================================================
    {
        "sub_scenario": "D3_well_specified_control",
        "expected_needs_clarification": False,
        "expected_step_back_active": False,
        "expected_missing_slots": [],
        "queries": [
            # Men
            {"query": "Men's black cotton polo shirt.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's long sleeve white button-up dress shirt.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's dark navy slim-fit tailored dress trousers.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Men's straight-leg blue denim jeans.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Men's black athletic shorts with elastic waistband.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Men's lightweight hooded windbreaker jacket in grey.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's warm down-filled puffer jacket for winter.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's crewneck white cotton t-shirt.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's zip-up fleece sweatshirt jacket.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's khaki casual flat-front shorts.", "target_gender": "Men", "target_category": "Bottoms"},
            {"query": "Men's short sleeve linen button-down shirt.", "target_gender": "Men", "target_category": "Tops"},
            {"query": "Men's dark grey stretch dress trousers.", "target_gender": "Men", "target_category": "Bottoms"},

            # Women
            {"query": "Women's yellow floral print A-line summer dress.", "target_gender": "Women", "target_category": "Dresses"},
            {"query": "Women's high-waisted blue wide-leg jeans.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Women's black pleated knee-length skirt.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Women's white short-sleeve collared polo shirt.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Women's formal tailored blazer in beige.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Women's long-sleeve sun protection jacket in pastel pink.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Women's soft cotton short-sleeve loungewear set.", "target_gender": "Women", "target_category": "Homewear"},
            {"query": "Women's slim-fit black formal trousers.", "target_gender": "Women", "target_category": "Bottoms"},
            {"query": "Women's sleeveless tiered maxi dress.", "target_gender": "Women", "target_category": "Dresses"},
            {"query": "Women's knitted crewneck sweater in cream.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Women's lightweight breathable athletic t-shirt.", "target_gender": "Women", "target_category": "Tops"},
            {"query": "Women's denim A-line button-front skirt.", "target_gender": "Women", "target_category": "Bottoms"},

            # General / Kids / Specifics
            {"query": "Unisex oversized graphic printed black t-shirt.", "target_gender": "Unisex", "target_category": "Tops"},
            {"query": "Boys short sleeve polo shirt in bright red.", "target_gender": "Kids", "target_category": "Tops"},
            {"query": "Girls casual floral skirt with elastic waist.", "target_gender": "Kids", "target_category": "Bottoms"},
            {"query": "Thermal long-sleeve base layer top in charcoal.", "target_gender": "Unisex", "target_category": "Tops"},
            {"query": "Water-resistant outdoor sports windbreaker in navy.", "target_gender": "Unisex", "target_category": "Tops"},
            {"query": "Solid black straight cut cotton casual pants.", "target_gender": "Unisex", "target_category": "Bottoms"},
        ],
    },
]


def generate_benchmark() -> list[dict]:
    items = []
    idx = 1

    for block in BENCHMARK_SPEC:
        sub_sc = block["sub_scenario"]
        exp_clarif = block["expected_needs_clarification"]
        exp_step_back = block["expected_step_back_active"]
        exp_missing = block["expected_missing_slots"]
        queries = block["queries"]

        scenario_name = "D1_underspecified" if exp_clarif else ("D2_subjective" if exp_step_back else "D3_well_specified")

        for q in queries:
            if isinstance(q, str):
                query_text = q
                target_gender = "Unspecified"
                target_category = "Unspecified"
            else:
                query_text = q["query"]
                target_gender = q.get("target_gender", "Unspecified")
                target_category = q.get("target_category", "Unspecified")

            item = {
                "query_id": f"D_{idx:03d}",
                "scenario": scenario_name,
                "sub_scenario": sub_sc,
                "query": query_text,
                "target_gender": target_gender,
                "target_category": target_category,
                "expected_needs_clarification": exp_clarif,
                "expected_step_back_active": exp_step_back,
                "expected_missing_slots": exp_missing,
            }
            items.append(item)
            idx += 1

    return items


def main():
    logger.info("Generating Group D 90-query benchmark dataset...")
    items = generate_benchmark()
    logger.info(f"Generated {len(items)} queries across D1, D2, D3.")

    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
    logger.info(f"Saved JSON benchmark to {OUTPUT_JSON}")

    # CSV export
    with open(OUTPUT_CSV, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "query_id",
                "scenario",
                "sub_scenario",
                "query",
                "target_gender",
                "target_category",
                "expected_needs_clarification",
                "expected_step_back_active",
                "expected_missing_slots",
            ],
        )
        writer.writeheader()
        for it in items:
            row = dict(it)
            row["expected_missing_slots"] = "|".join(row["expected_missing_slots"])
            writer.writerow(row)
    logger.info(f"Saved CSV benchmark to {OUTPUT_CSV}")


if __name__ == "__main__":
    main()

