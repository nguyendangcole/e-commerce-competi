"""Unit tests for the AI-04 Qdrant schema contract."""

from qdrant_client import models

from backend.app.core.config import Settings
from database.vector.collections import product_vectors_config
from database.vector.schemas import ProductPayload


def test_named_vectors_are_768_cosine() -> None:
    settings = Settings(_env_file=None)

    config = product_vectors_config(settings)

    assert set(config) == {
        "image",
        "fashion_text",
    }

    assert config["image"].size == 768
    assert config["fashion_text"].size == 768

    assert (
        config["image"].distance
        == models.Distance.COSINE
    )

    assert (
        config["fashion_text"].distance
        == models.Distance.COSINE
    )


def test_catalog_row_maps_to_product_payload() -> None:
    row = {
        "sku": "SP00002",
        "caption_en":
            "solid dark grey short fine-knit dress",

        "article_id": "0192460006",
        "product_code": "0192460",

        "prod_name": "Knit dress",

        "product_type_name": "Dress",

        "product_group_name":
            "Garment Full body",

        "graphical_appearance_name":
            "Solid",

        "colour_group_name":
            "Dark Grey",

        "perceived_colour_master_name":
            "Grey",

        "department_name":
            "Tops Knitwear DS",

        "index_name":
            "Divided",

        "index_group_name":
            "Divided",

        "section_name":
            "Divided Selected",

        "garment_group_name":
            "Knitwear",

        "detail_desc":
            "Short, fine-knit dress.",

        "duong_dan_anh":
            "anh_san_pham/SP00002.jpg",
    }

    payload = ProductPayload.from_catalog_row(row)

    assert payload.sku == "SP00002"

    assert payload.product_type == "Dress"

    assert payload.color_family == "Grey"

    assert payload.gender == "Divided"

    assert payload.product_name == "Knit dress"
    assert payload.description == "Short, fine-knit dress."
    assert payload.qdrant_point_id == 192460006