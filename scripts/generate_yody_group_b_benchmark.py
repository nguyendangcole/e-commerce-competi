#!/usr/bin/env python3
"""Generates the 180-query Group B (Semantic & Contextual Search) Benchmark for YODY.

Structure:
  - 3 Scenarios: B1_occasion, B2_style, B3_sensory (60 queries each)
  - 4 Sub-scenarios per Scenario
  - 5 Distinct Intents per Sub-scenario
  - 3 Linguistic Paraphrases per Intent (English)
  Total: 3 x 4 x 5 x 3 = 180 Queries.

Ground Truth:
  Graded Relevance (0, 1, 2) following Amazon ESCI / TREC standard:
    - Grade 2 (Exact / Primary Match)
    - Grade 1 (Versatile / Substitute Match)
    - Grade 0 (Irrelevant - all other catalog SKUs)

Outputs:
  - data/evaluation/retrieval/group_b_yody_180.json
  - data/evaluation/retrieval/group_b_yody_180.csv
"""
import csv
import json
import logging
from pathlib import Path
from typing import Any

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("generate_group_b")

DEFAULT_CSV = Path("/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv")
OUTPUT_JSON = Path("data/evaluation/retrieval/group_b_yody_180.json")
OUTPUT_CSV = Path("data/evaluation/retrieval/group_b_yody_180.csv")


def load_catalog(csv_path: Path) -> list[dict[str, Any]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Catalog CSV not found at: {csv_path}")
    with open(csv_path, mode="r", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    logger.info("Loaded %d SKUs from %s", len(rows), csv_path)
    return rows


def build_b1_specs() -> list[dict[str, Any]]:
    """B1: Occasion-Based (4 sub-scenarios x 5 intents x 3 paraphrases = 60 queries)."""
    sub_scenarios = [
        # Sub 1: Office & Formal Work
        {
            "sub_scenario": "office_formal",
            "intents": [
                {
                    "intent_id": "B1_office_interview",
                    "paraphrases": [
                        "What should I wear to a job interview?",
                        "Polished and professional interview outfit for men",
                        "Interview-appropriate formal clothes",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shirt", "Trousers"],
                    "g2_collections": ["Office"],
                    "g1_types": ["Polo shirt"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B1_office_daily",
                    "paraphrases": [
                        "Comfortable clothes for everyday office work",
                        "Business casual attire for working at the office",
                        "Everyday professional work clothes",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shirt", "Trousers", "Polo shirt"],
                    "g2_collections": ["Office"],
                    "g1_types": ["Jeans"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B1_office_meeting",
                    "paraphrases": [
                        "Sharp formal attire for meeting corporate clients",
                        "Professional outfit to impress business clients",
                        "Authoritative corporate clothes for formal client meetings",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shirt", "Trousers"],
                    "g2_collections": ["Office"],
                    "g1_types": ["Polo shirt"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B1_office_presentation",
                    "paraphrases": [
                        "Professional outfit for a company presentation",
                        "Polished clothes for speaking at an annual conference",
                        "Formal stage presentation clothing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shirt", "Trousers"],
                    "g2_collections": ["Office"],
                    "g1_types": ["Polo shirt"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B1_office_tech_casual",
                    "paraphrases": [
                        "Relaxed smart-casual clothing for tech workplace",
                        "Modern startup office outfit",
                        "Smart-casual everyday wear for modern work environment",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "Trousers", "Shirt"],
                    "g2_collections": ["Office", "Lifestyle"],
                    "g1_types": ["Jeans", "T-shirt"],
                    "g1_patterns": ["Solid"],
                },
            ],
        },
        # Sub 2: Workout & Sports
        {
            "sub_scenario": "workout_sports",
            "intents": [
                {
                    "intent_id": "B1_sport_gym",
                    "paraphrases": [
                        "Comfortable clothing for gym workout and lifting",
                        "Breathable gym clothes for men",
                        "Workout attire for weight training sessions",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["T-shirt", "Shorts"],
                    "g1_features": ["stretch", "quick-dry", "breathable"],
                },
                {
                    "intent_id": "B1_sport_running",
                    "paraphrases": [
                        "Lightweight running clothes for morning jog",
                        "Moisture-wicking outfit for marathon training",
                        "Running gear for outdoor jogging",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["T-shirt", "Shorts"],
                    "g1_features": ["quick-dry", "breathable", "lightweight"],
                },
                {
                    "intent_id": "B1_sport_badminton_tennis",
                    "paraphrases": [
                        "Flexible sportswear for playing badminton and tennis",
                        "Athletic clothes for racket sports",
                        "Tennis and court sports performance clothing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "T-shirt", "Shorts"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["Polo shirt", "Shorts"],
                    "g1_features": ["stretch", "quick-dry"],
                },
                {
                    "intent_id": "B1_sport_outdoor",
                    "paraphrases": [
                        "Activewear for outdoor sports and cycling",
                        "Durable sports clothing for outdoor physical activities",
                        "Breathable clothes for outdoor training and biking",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts", "Windbreaker"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["T-shirt", "Windbreaker"],
                    "g1_features": ["breathable", "uv protection"],
                },
                {
                    "intent_id": "B1_sport_heavy_sweat",
                    "paraphrases": [
                        "Quick-drying clothes for intense sweating workout",
                        "High sweat resistance athletic wear for intense cardio",
                        "Moisture-absorbing workout gear for heavy sweating",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["T-shirt", "Shorts"],
                    "g1_features": ["absorbent", "quick-dry"],
                },
            ],
        },
        # Sub 3: Cold Weather & Travel
        {
            "sub_scenario": "cold_winter",
            "intents": [
                {
                    "intent_id": "B1_winter_mountain",
                    "paraphrases": [
                        "Warm clothes for mountain trip in cold weather",
                        "Winter travel outfit for freezing temperatures",
                        "Heavy-duty warm outerwear for high altitude travel",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Puffer jacket", "Fleece jacket", "Thermal top"],
                    "g2_collections": ["Outerwear", "Thermal"],
                    "g1_types": ["Windbreaker", "Sweatshirt"],
                    "g1_features": ["thermal"],
                },
                {
                    "intent_id": "B1_winter_commute",
                    "paraphrases": [
                        "Windproof warm jacket for riding motorbike in winter",
                        "Chilly winter morning commuting jacket",
                        "Wind-resistant outerwear for daily winter rides",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Windbreaker", "Puffer jacket"],
                    "g2_collections": ["Outerwear"],
                    "g1_types": ["Fleece jacket", "Sweatshirt"],
                    "g1_features": ["water-repellent", "wind-resistant", "thermal"],
                },
                {
                    "intent_id": "B1_winter_layering",
                    "paraphrases": [
                        "Base layer thermal clothes for freezing days",
                        "Winter inner thermal underwear for severe cold",
                        "Fitted thermal tops for layering under winter coat",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Thermal top"],
                    "g2_collections": ["Thermal"],
                    "g1_types": ["T-shirt", "Sweatshirt"],
                    "g1_features": ["thermal", "soft"],
                },
                {
                    "intent_id": "B1_winter_casual_stroll",
                    "paraphrases": [
                        "Cozy casual jacket for autumn and winter strolls",
                        "Comfortable warm jacket for walking in cool weather",
                        "Lightweight autumn winter casual outerwear",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Sweatshirt", "Windbreaker", "Fleece jacket"],
                    "g2_collections": ["Outerwear", "Lifestyle"],
                    "g1_types": ["Puffer jacket"],
                    "g1_features": ["soft", "thermal"],
                },
                {
                    "intent_id": "B1_winter_travel_packable",
                    "paraphrases": [
                        "Packable lightweight windbreaker for holiday travel",
                        "Compact wind jacket easy to fold into backpack",
                        "Travel-ready lightweight windbreaker jacket",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Windbreaker"],
                    "g2_collections": ["Outerwear"],
                    "g1_types": ["Jacket"],
                    "g1_features": ["lightweight", "water-repellent"],
                },
            ],
        },
        # Sub 4: Home & Lounge
        {
            "sub_scenario": "home_lounge",
            "intents": [
                {
                    "intent_id": "B1_home_relax",
                    "paraphrases": [
                        "Comfortable clothes to relax at home after work",
                        "Casual loungewear for unwinding on sofa",
                        "Relaxed homewear for evening chill",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Lounge set"],
                    "g2_collections": ["Homewear"],
                    "g1_types": ["T-shirt", "Shorts"],
                    "g1_features": ["soft", "comfortable"],
                },
                {
                    "intent_id": "B1_home_sleep",
                    "paraphrases": [
                        "Soft and breathable pajamas for sleeping",
                        "Comfortable sleepwear set for men",
                        "Gentle sleep clothes for restful night",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Lounge set"],
                    "g2_collections": ["Homewear"],
                    "g1_types": ["T-shirt", "Shorts"],
                    "g1_features": ["soft", "breathable"],
                },
                {
                    "intent_id": "B1_home_weekend",
                    "paraphrases": [
                        "Lazy weekend loungewear for chilling indoors",
                        "Comfortable weekend home outfit",
                        "Casual indoor clothes for staying in all Sunday",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Lounge set", "Shorts"],
                    "g2_collections": ["Homewear"],
                    "g1_types": ["T-shirt"],
                    "g1_features": ["soft", "stretch"],
                },
                {
                    "intent_id": "B1_home_wfh",
                    "paraphrases": [
                        "Presentable but comfortable clothes for working from home",
                        "Comfortable home office attire for remote work",
                        "WFH outfit that looks tidy for casual video calls",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "T-shirt", "Lounge set"],
                    "g2_collections": ["Homewear", "Lifestyle"],
                    "g1_types": ["Shorts", "Trousers"],
                    "g1_features": ["soft", "wrinkle-resistant"],
                },
                {
                    "intent_id": "B1_home_summer",
                    "paraphrases": [
                        "Cool and airy indoor clothes for hot humid days",
                        "Lightweight summer homewear set",
                        "Cooling home shorts and top for hot weather",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Lounge set", "Shorts"],
                    "g2_collections": ["Homewear"],
                    "g1_types": ["T-shirt"],
                    "g1_features": ["breathable", "cooling", "lightweight"],
                },
            ],
        },
    ]
    return sub_scenarios


def build_b2_specs() -> list[dict[str, Any]]:
    """B2: Style & Aesthetic (4 sub-scenarios x 5 intents x 3 paraphrases = 60 queries)."""
    sub_scenarios = [
        # Sub 1: Minimalism
        {
            "sub_scenario": "minimalism",
            "intents": [
                {
                    "intent_id": "B2_minimal_everyday",
                    "paraphrases": [
                        "Minimalist everyday clothing with clean silhouette",
                        "Simple and clean minimalist fashion essentials",
                        "Understated daily clothes with minimal design",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Polo shirt", "Trousers"],
                    "g2_patterns": ["Solid"],
                    "g2_colors": ["Black", "White", "Grey", "Beige"],
                    "g1_types": ["Shirt", "Shorts"],
                    "g1_patterns": ["Melange", "Solid"],
                },
                {
                    "intent_id": "B2_minimal_monochrome",
                    "paraphrases": [
                        "All black minimalist outfit for men",
                        "Monochrome black modern casual attire",
                        "Sleek black monochrome minimalist clothes",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Polo shirt", "Trousers", "Shirt"],
                    "g2_patterns": ["Solid"],
                    "g2_colors": ["Black"],
                    "g1_types": ["Jeans", "Shorts"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B2_minimal_neutral_capsule",
                    "paraphrases": [
                        "Neutral toned capsule wardrobe essentials",
                        "Earthy beige and white capsule wardrobe pieces",
                        "Minimalist neutral color palette clothing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "T-shirt", "Trousers"],
                    "g2_patterns": ["Solid"],
                    "g2_colors": ["Beige", "White", "Brown"],
                    "g1_types": ["Shorts", "Shirt"],
                    "g1_patterns": ["Melange", "Solid"],
                },
                {
                    "intent_id": "B2_minimal_subtle_clean",
                    "paraphrases": [
                        "Clean cut clothes with no bold logos or prints",
                        "Unbranded clean aesthetic casual wear",
                        "Simple plain clothing without graphic prints",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Polo shirt", "Shirt"],
                    "g2_patterns": ["Solid"],
                    "g1_types": ["Trousers", "Shorts"],
                    "g1_patterns": ["Melange"],
                },
                {
                    "intent_id": "B2_minimal_smart",
                    "paraphrases": [
                        "Minimalist smart-casual clothing for modern men",
                        "Clean tailored minimalist pieces for stylish look",
                        "Refined minimal aesthetic smart casual wardrobe",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "Trousers", "Shirt"],
                    "g2_patterns": ["Solid"],
                    "g2_colors": ["Black", "Grey", "Blue", "White"],
                    "g1_types": ["Jeans"],
                    "g1_patterns": ["Solid"],
                },
            ],
        },
        # Sub 2: Sporty & Active
        {
            "sub_scenario": "sporty_active",
            "intents": [
                {
                    "intent_id": "B2_sporty_street",
                    "paraphrases": [
                        "Sporty street style clothing for young men",
                        "Athletic street look with dynamic vibe",
                        "Youthful sporty streetwear essentials",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts", "Windbreaker"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["Sweatshirt", "Jeans"],
                    "g1_features": ["stretch"],
                },
                {
                    "intent_id": "B2_sporty_athleisure",
                    "paraphrases": [
                        "Athleisure outfit bridging gym and casual street",
                        "Comfortable athletic leisure wear for everyday",
                        "Versatile athleisure clothing for active lifestyle",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts", "Windbreaker"],
                    "g2_collections": ["Sport", "Lifestyle"],
                    "g1_types": ["Polo shirt", "Sweatshirt"],
                    "g1_features": ["stretch", "quick-dry"],
                },
                {
                    "intent_id": "B2_sporty_dynamic_colors",
                    "paraphrases": [
                        "Dynamic high-energy activewear in bold colors",
                        "Vibrant athletic clothes for energetic workouts",
                        "Colourful sporty tops for energetic look",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Polo shirt", "Windbreaker"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["Shorts"],
                    "g1_features": ["quick-dry"],
                },
                {
                    "intent_id": "B2_sporty_weekend",
                    "paraphrases": [
                        "Sporty casual weekend outfit for outdoor hangout",
                        "Active casual wear for weekend outdoor activities",
                        "Sporty and relaxed weekend clothing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts", "Windbreaker"],
                    "g2_collections": ["Sport", "Lifestyle"],
                    "g1_types": ["Polo shirt"],
                    "g1_features": ["breathable"],
                },
                {
                    "intent_id": "B2_sporty_performance",
                    "paraphrases": [
                        "Performance-focused athletic attire with sleek fit",
                        "Sleek sporty fit performance sportswear",
                        "Modern athletic fit training apparel",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt", "Shorts"],
                    "g2_collections": ["Sport"],
                    "g1_types": ["Windbreaker"],
                    "g1_features": ["stretch", "quick-dry"],
                },
            ],
        },
        # Sub 3: Smart-Casual
        {
            "sub_scenario": "smart_casual",
            "intents": [
                {
                    "intent_id": "B2_smart_dinner",
                    "paraphrases": [
                        "Smart-casual outfit for dinner date with friends",
                        "Polished evening casual clothes for dining out",
                        "Refined smart-casual dinner wear",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "Shirt", "Trousers"],
                    "g2_collections": ["Office", "Lifestyle"],
                    "g1_types": ["Jeans"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B2_smart_friday",
                    "paraphrases": [
                        "Casual Friday office outfit for men",
                        "Relaxed end-of-week office wear",
                        "Smart-casual Friday workplace clothing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "Shirt", "Trousers"],
                    "g2_collections": ["Office", "Lifestyle"],
                    "g1_types": ["Jeans"],
                    "g1_patterns": ["Solid", "Melange"],
                },
                {
                    "intent_id": "B2_smart_polo_trousers",
                    "paraphrases": [
                        "Elegant polo shirt paired with dress trousers",
                        "Smart polo and tailored slacks combination",
                        "Refined polo shirt and trouser ensemble",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "Trousers"],
                    "g2_patterns": ["Solid"],
                    "g1_types": ["Shirt"],
                    "g1_patterns": ["Melange"],
                },
                {
                    "intent_id": "B2_smart_coffee_date",
                    "paraphrases": [
                        "Effortless stylish smart-casual clothes for cafe meetup",
                        "Neat and fashionable smart casual weekend look",
                        "Polished cafe date clothing for stylish men",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt", "Shirt", "Trousers"],
                    "g2_collections": ["Lifestyle", "Office"],
                    "g1_types": ["Jeans", "Shorts"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B2_smart_contemporary",
                    "paraphrases": [
                        "Contemporary chic smart-casual wardrobe for gentlemen",
                        "Modern sophisticated smart casual attire",
                        "Up-to-date gentlemen smart casual clothing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shirt", "Polo shirt", "Trousers"],
                    "g2_collections": ["Office", "Lifestyle"],
                    "g1_types": ["Jeans"],
                    "g1_patterns": ["Solid"],
                },
            ],
        },
        # Sub 4: Feminine & Elegant
        {
            "sub_scenario": "feminine_elegant",
            "intents": [
                {
                    "intent_id": "B2_fem_weekend_dress",
                    "paraphrases": [
                        "Feminine and graceful dress for weekend outing",
                        "Charming elegant day dress for women",
                        "Graceful feminine dress for leisurely days",
                    ],
                    "target_gender": "Women",
                    "g2_types": ["Dress"],
                    "g2_collections": ["Lifestyle"],
                    "g1_types": ["Skirt", "Shirt"],
                    "g1_colors": ["Pink", "Beige", "White"],
                },
                {
                    "intent_id": "B2_fem_floral_pastel",
                    "paraphrases": [
                        "Gentle pastel or floral outfit for women",
                        "Soft pastel colored feminine ensemble",
                        "Floral patterned lovely dress or skirt",
                    ],
                    "target_gender": "Women",
                    "g2_types": ["Dress", "Skirt"],
                    "g2_colors": ["Pink", "Lilac Purple", "Beige", "White"],
                    "g1_types": ["Polo shirt", "T-shirt", "Shirt"],
                    "g1_colors": ["Pink", "Lilac Purple", "White"],
                },
                {
                    "intent_id": "B2_fem_office_skirt",
                    "paraphrases": [
                        "Modest and elegant skirt for office ladies",
                        "Polished professional skirt for working women",
                        "Refined elegant workplace skirt",
                    ],
                    "target_gender": "Women",
                    "g2_types": ["Skirt", "Dress"],
                    "g2_collections": ["Office", "Lifestyle"],
                    "g1_types": ["Shirt", "Trousers"],
                    "g1_patterns": ["Solid"],
                },
                {
                    "intent_id": "B2_fem_romantic_date",
                    "paraphrases": [
                        "Romantic charming outfit for dinner date",
                        "Delicate feminine clothing for romantic evening",
                        "Sweet and elegant dinner date dress for women",
                    ],
                    "target_gender": "Women",
                    "g2_types": ["Dress", "Skirt"],
                    "g2_collections": ["Lifestyle"],
                    "g1_types": ["Shirt", "Polo shirt"],
                    "g1_colors": ["Pink", "Red", "Beige", "White"],
                },
                {
                    "intent_id": "B2_fem_casual_chic",
                    "paraphrases": [
                        "Casual chic feminine styling for everyday beauty",
                        "Effortless feminine casual chic clothing",
                        "Pretty and comfortable everyday women attire",
                    ],
                    "target_gender": "Women",
                    "g2_types": ["Dress", "Skirt", "Shirt"],
                    "g2_collections": ["Lifestyle"],
                    "g1_types": ["Polo shirt", "T-shirt"],
                    "g1_colors": ["Pink", "Beige", "White"],
                },
            ],
        },
    ]
    return sub_scenarios


def build_b3_specs() -> list[dict[str, Any]]:
    """B3: Semantic & Sensory Description (4 sub-scenarios x 5 intents x 3 paraphrases = 60 queries)."""
    sub_scenarios = [
        # Sub 1: Wrinkle-Resistant
        {
            "sub_scenario": "wrinkle_resistant",
            "intents": [
                {
                    "intent_id": "B3_wrinkle_shirt",
                    "paraphrases": [
                        "Wrinkle-resistant dress shirt that stays crisp all day",
                        "Non-iron button-up shirt for busy professionals",
                        "Crease-free formal shirt that does not need ironing",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shirt"],
                    "g2_features": ["wrinkle-resistant"],
                    "g1_types": ["Polo shirt"],
                    "g1_features": ["wrinkle-resistant", "anti-pilling"],
                },
                {
                    "intent_id": "B3_wrinkle_travel",
                    "paraphrases": [
                        "Travel clothes that do not wrinkle in suitcase",
                        "Packable crease-resistant clothing for business trips",
                        "Anti-wrinkle travel garments straight from luggage",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["wrinkle-resistant"],
                    "g1_types": ["Shirt", "Polo shirt", "Trousers"],
                    "g1_features": ["shape-retaining"],
                },
                {
                    "intent_id": "B3_wrinkle_trousers",
                    "paraphrases": [
                        "Crease-resistant work trousers that keep sharp pleat",
                        "Non-iron dress slacks for daily work",
                        "Wrinkle-free office pants for men",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Trousers"],
                    "g2_features": ["wrinkle-resistant"],
                    "g1_types": ["Trousers", "Jeans"],
                    "g1_features": ["shape-retaining"],
                },
                {
                    "intent_id": "B3_wrinkle_polo",
                    "paraphrases": [
                        "Anti-crease polo shirt that stays smooth after wash",
                        "Easy care polo shirt requiring no ironing",
                        "Wrinkle-resistant polo shirt for casual workwear",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt"],
                    "g2_features": ["wrinkle-resistant"],
                    "g1_types": ["Polo shirt"],
                    "g1_features": ["shape-retaining", "anti-pilling"],
                },
                {
                    "intent_id": "B3_wrinkle_low_maintenance",
                    "paraphrases": [
                        "Low-maintenance clothes that stay flat without ironing",
                        "Easy care non-iron everyday clothing",
                        "Wrinkle-proof clothes for zero-hassle mornings",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["wrinkle-resistant"],
                    "g1_features": ["shape-retaining"],
                },
            ],
        },
        # Sub 2: Breathable & Quick-Dry
        {
            "sub_scenario": "breathable_quickdry",
            "intents": [
                {
                    "intent_id": "B3_breathable_summer_tee",
                    "paraphrases": [
                        "Ultra-breathable t-shirt for hot humid summer",
                        "Lightweight airy t-shirt that lets breeze through",
                        "Cool ventilated cotton tee for scorching days",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt"],
                    "g2_features": ["breathable"],
                    "g1_types": ["Polo shirt"],
                    "g1_features": ["cooling", "lightweight"],
                },
                {
                    "intent_id": "B3_quickdry_active",
                    "paraphrases": [
                        "Fast-drying sportswear that wicks away sweat quickly",
                        "Quick-dry activewear for heavy sweating",
                        "Moisture-wicking fast-dry athletic tops",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["quick-dry", "absorbent"],
                    "g1_features": ["breathable"],
                },
                {
                    "intent_id": "B3_breathable_polo",
                    "paraphrases": [
                        "Airy breathable polo shirt for summer commute",
                        "Cooling breathable polo shirt to stay fresh",
                        "Ventilated coffee yarn polo shirt for warm weather",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt"],
                    "g2_features": ["breathable", "cooling"],
                    "g1_types": ["Shirt"],
                    "g1_features": ["breathable"],
                },
                {
                    "intent_id": "B3_no_sweat_marks",
                    "paraphrases": [
                        "Clothing that prevents visible sweat stains on back",
                        "Sweat-wicking tops that keep skin completely dry",
                        "High absorbency clothes that eliminate sweat marks",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["absorbent", "quick-dry"],
                    "g1_features": ["breathable"],
                },
                {
                    "intent_id": "B3_quickdry_travel",
                    "paraphrases": [
                        "Fast drying travel clothes easy to wash in hotel",
                        "Quick-drying clothes that dry overnight on travel",
                        "Wash and wear fast drying travel garments",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["quick-dry"],
                    "g1_features": ["lightweight", "breathable"],
                },
            ],
        },
        # Sub 3: Soft & Sensitive Skin
        {
            "sub_scenario": "soft_sensitive_skin",
            "intents": [
                {
                    "intent_id": "B3_soft_gentle_touch",
                    "paraphrases": [
                        "Silky soft fabric gentle on sensitive skin",
                        "Non-scratchy comfortable top for delicate skin",
                        "Super soft clothing that feels soothing on body",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["soft"],
                    "g1_features": ["breathable", "absorbent"],
                },
                {
                    "intent_id": "B3_soft_cotton_tee",
                    "paraphrases": [
                        "Pure soft cotton t-shirt with smooth hand feel",
                        "Cloud-soft cotton everyday t-shirt",
                        "Velvety soft feel casual cotton t-shirt",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["T-shirt"],
                    "g2_features": ["soft"],
                    "g1_types": ["Polo shirt"],
                    "g1_features": ["soft"],
                },
                {
                    "intent_id": "B3_soft_lounge",
                    "paraphrases": [
                        "Extra soft loungewear that does not chafe skin",
                        "Comfortable soft touch homewear set",
                        "Ultra-gentle soft loungewear for evening wear",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Lounge set"],
                    "g2_features": ["soft"],
                    "g1_types": ["T-shirt", "Shorts"],
                    "g1_features": ["soft"],
                },
                {
                    "intent_id": "B3_soft_thermal_inner",
                    "paraphrases": [
                        "Soft thermal base layer that feels cozy against skin",
                        "Gentle non-irritating warm thermal top",
                        "Cozy soft touch thermal underwear for winter",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Thermal top"],
                    "g2_features": ["soft", "thermal"],
                    "g1_types": ["Sweatshirt"],
                    "g1_features": ["soft"],
                },
                {
                    "intent_id": "B3_soft_kids",
                    "paraphrases": [
                        "Soft and gentle clothing safe for kids tender skin",
                        "Gentle touch kids tops that do not itch",
                        "Hypoallergenic soft feel t-shirt for children",
                    ],
                    "target_gender": "Kids",
                    "g2_features": ["soft"],
                    "g1_features": ["breathable"],
                },
            ],
        },
        # Sub 4: Stretch & Flexible Mobility
        {
            "sub_scenario": "stretch_mobility",
            "intents": [
                {
                    "intent_id": "B3_stretch_trousers",
                    "paraphrases": [
                        "Stretchy dress trousers that allow easy bending and sitting",
                        "Flexible elastic waist work pants for full mobility",
                        "Comfort stretch office trousers for all-day movement",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Trousers"],
                    "g2_features": ["stretch"],
                    "g1_types": ["Jeans"],
                    "g1_features": ["stretch"],
                },
                {
                    "intent_id": "B3_stretch_jeans",
                    "paraphrases": [
                        "Flexible stretch denim jeans for active daily wear",
                        "Comfortable stretchy jeans that do not restrict movement",
                        "High-stretch durable casual jeans for men",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Jeans"],
                    "g2_features": ["stretch"],
                    "g1_types": ["Trousers"],
                    "g1_features": ["stretch"],
                },
                {
                    "intent_id": "B3_stretch_polo",
                    "paraphrases": [
                        "Flexible stretch polo shirt for athletic movement",
                        "4-way stretch polo shirt that moves with your body",
                        "Comfortable elastic stretch knit polo shirt",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Polo shirt"],
                    "g2_features": ["stretch"],
                    "g1_types": ["T-shirt"],
                    "g1_features": ["stretch"],
                },
                {
                    "intent_id": "B3_stretch_active_shorts",
                    "paraphrases": [
                        "Stretchy lightweight shorts for unhindered strides",
                        "High mobility athletic shorts with stretch fabric",
                        "Flexible training shorts allowing full range of motion",
                    ],
                    "target_gender": "Men",
                    "g2_types": ["Shorts"],
                    "g2_features": ["stretch"],
                    "g1_types": ["Shorts"],
                    "g1_features": ["quick-dry", "lightweight"],
                },
                {
                    "intent_id": "B3_stretch_all_day",
                    "paraphrases": [
                        "Non-constricting elastic clothing for maximum freedom of motion",
                        "High flexibility clothes that bend and stretch naturally",
                        "Full mobility stretch apparel for active daily schedule",
                    ],
                    "target_gender": "Men",
                    "g2_features": ["stretch"],
                    "g1_features": ["soft"],
                },
            ],
        },
    ]
    return sub_scenarios


def evaluate_match(row: dict[str, Any], spec: dict[str, Any], is_grade_2: bool) -> bool:
    """Evaluates whether a catalog row satisfies the Grade 2 or Grade 1 criteria."""
    gender = row.get("gender")
    target_gender = spec.get("target_gender")
    if target_gender and gender != target_gender and gender != "Unisex":
        return False

    prod_type = row.get("product_type", "")
    collection = row.get("collection", "")
    pattern = row.get("pattern", "")
    color = row.get("color_family", "")
    features = (row.get("features", "") or "").lower()

    if is_grade_2:
        types = spec.get("g2_types")
        if types and prod_type not in types:
            return False
        collections = spec.get("g2_collections")
        if collections and collection not in collections:
            return False
        patterns = spec.get("g2_patterns")
        if patterns and pattern not in patterns:
            return False
        colors = spec.get("g2_colors")
        if colors and not any(c.lower() in color.lower() for c in colors):
            return False
        req_features = spec.get("g2_features")
        if req_features and not any(f.lower() in features for f in req_features):
            return False
        return True
    else:
        # Grade 1 (Versatile / Substitute match)
        types = spec.get("g1_types")
        if types and prod_type not in types:
            return False
        patterns = spec.get("g1_patterns")
        if patterns and pattern not in patterns:
            return False
        colors = spec.get("g1_colors")
        if colors and not any(c.lower() in color.lower() for c in colors):
            return False
        req_features = spec.get("g1_features")
        if req_features and not any(f.lower() in features for f in req_features):
            return False
        return True


def generate_benchmark() -> None:
    catalog_rows = load_catalog(DEFAULT_CSV)

    b1_specs = build_b1_specs()
    b2_specs = build_b2_specs()
    b3_specs = build_b3_specs()

    all_queries: list[dict[str, Any]] = []
    q_counter = 1

    scenario_groups = [
        ("B1_occasion", b1_specs),
        ("B2_style", b2_specs),
        ("B3_sensory", b3_specs),
    ]

    for scenario_name, sub_list in scenario_groups:
        for sub_item in sub_list:
            sub_name = sub_item["sub_scenario"]
            for intent in sub_item["intents"]:
                intent_id = intent["intent_id"]
                paraphrases = intent["paraphrases"]

                # Find Grade 2 SKUs
                g2_skus = [
                    r["sku"] for r in catalog_rows if evaluate_match(r, intent, is_grade_2=True)
                ]
                # Find Grade 1 SKUs (exclude Grade 2)
                g1_skus = [
                    r["sku"]
                    for r in catalog_rows
                    if r["sku"] not in g2_skus and evaluate_match(r, intent, is_grade_2=False)
                ]

                # Fallback safeguard if criteria too tight:
                if not g2_skus and g1_skus:
                    g2_skus = g1_skus[:10]
                    g1_skus = g1_skus[10:]
                elif not g2_skus and not g1_skus:
                    # fallback to gender + product type
                    types = intent.get("g2_types") or intent.get("g1_types") or ["T-shirt"]
                    g2_skus = [
                        r["sku"]
                        for r in catalog_rows
                        if r.get("product_type") in types
                        and r.get("gender") == intent.get("target_gender")
                    ][:15]

                relevance_map = {sku: 2 for sku in g2_skus}
                for sku in g1_skus:
                    relevance_map[sku] = 1

                for p_idx, query_text in enumerate(paraphrases, 1):
                    qid = f"{scenario_name[:2].upper()}_{q_counter:03d}"
                    q_counter += 1

                    all_queries.append(
                        {
                            "query_id": qid,
                            "scenario": scenario_name,
                            "sub_scenario": sub_name,
                            "intent_id": intent_id,
                            "paraphrase_index": p_idx,
                            "query": query_text,
                            "grade_2_count": len(g2_skus),
                            "grade_1_count": len(g1_skus),
                            "grade_2_skus": g2_skus,
                            "grade_1_skus": g1_skus,
                            "relevance_map": relevance_map,
                        }
                    )

    logger.info("Generated total %d queries across B1, B2, B3.", len(all_queries))

    # Save to JSON
    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    summary_data = {
        "dataset": "yody-text-retrieval-group-b-v1",
        "catalog_source": str(DEFAULT_CSV),
        "total_catalog_skus": len(catalog_rows),
        "total_queries": len(all_queries),
        "distribution": {
            "B1_occasion": len([q for q in all_queries if q["scenario"] == "B1_occasion"]),
            "B2_style": len([q for q in all_queries if q["scenario"] == "B2_style"]),
            "B3_sensory": len([q for q in all_queries if q["scenario"] == "B3_sensory"]),
        },
        "evaluation_protocol": {
            "primary_metric": "nDCG@10 (Exponential Gain: Grade 2 -> 3, Grade 1 -> 1, Grade 0 -> 0)",
            "tier_1_weak_labels": "Metadata + Catalog Rules (All 180 queries)",
            "tier_2_human_validation": "Candidate Pooling Top-10 (45 queries stratified subset)",
        },
        "queries": all_queries,
    }

    with open(OUTPUT_JSON, mode="w", encoding="utf-8") as f:
        json.dump(summary_data, f, indent=2, ensure_ascii=False)
    logger.info("Saved JSON benchmark to: %s", OUTPUT_JSON)

    # Save to CSV
    with open(OUTPUT_CSV, mode="w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "query_id",
                "scenario",
                "sub_scenario",
                "intent_id",
                "paraphrase_index",
                "query",
                "grade_2_count",
                "grade_1_count",
                "grade_2_skus_sample",
                "grade_1_skus_sample",
            ]
        )
        for q in all_queries:
            writer.writerow(
                [
                    q["query_id"],
                    q["scenario"],
                    q["sub_scenario"],
                    q["intent_id"],
                    q["paraphrase_index"],
                    q["query"],
                    q["grade_2_count"],
                    q["grade_1_count"],
                    ",".join(q["grade_2_skus"][:5]),
                    ",".join(q["grade_1_skus"][:5]),
                ]
            )
    logger.info("Saved CSV benchmark to: %s", OUTPUT_CSV)


if __name__ == "__main__":
    generate_benchmark()
