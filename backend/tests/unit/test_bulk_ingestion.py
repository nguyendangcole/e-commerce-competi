"""Unit tests for Bulk Ingestion API and utilities."""
import io
import zipfile
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.main import app
from backend.app.utils.csv_parser import parse_products_csv
from backend.app.utils.file_extractor import extract_and_store_images
from backend.app.utils.text_builder import build_product_fashion_text


@pytest.fixture
def client():
    return TestClient(app)


def create_sample_zip(images_dict: dict[str, Image.Image]) -> bytes:
    """Create in-memory zip file from a dict of {filename: PIL.Image}."""
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w") as zf:
        for fname, img in images_dict.items():
            img_buf = io.BytesIO()
            img.save(img_buf, format="JPEG")
            zf.writestr(fname, img_buf.getvalue())
    return zip_buf.getvalue()


def test_text_builder():
    product = {
        "product_name": "Black Dress",
        "product_type": "Dress",
        "color_family": "Black",
        "material": "Silk",
        "description": "Elegant silk dress.",
    }
    prompt = build_product_fashion_text(product)
    assert "Product: Black Dress" in prompt
    assert "Color: Black" in prompt
    assert "Material: Silk" in prompt
    assert "Description: Elegant silk dress." in prompt


def test_csv_parser():
    csv_text = """sku,article_id,product_name,product_type,category,color_family,material,description
SP001,101,Black Dress,Dress,Full body,Black,Silk,Elegant dress
SP002,102,White Shirt,Shirt,Tops,White,Cotton,Classic shirt
"""
    products, errors = parse_products_csv(csv_text)
    assert len(errors) == 0
    assert len(products) == 2
    assert products[0].sku == "SP001"
    assert products[0].product_name == "Black Dress"
    assert products[1].sku == "SP002"
    assert products[1].color_family == "White"


def test_file_extractor_and_matcher(tmp_path):
    img1 = Image.new("RGB", (32, 32), color=(255, 0, 0))
    img2 = Image.new("RGB", (32, 32), color=(0, 255, 0))

    zip_bytes = create_sample_zip({
        "SP001.jpg": img1,
        "SP002.jpg": img2,
        "readme.txt": img1,  # Unsupported file
    })

    image_map, warnings = extract_and_store_images(zip_bytes, target_dir=tmp_path)
    assert "SP001" in image_map
    assert "SP002" in image_map
    assert any(w["file"] == "readme.txt" for w in warnings)


def test_bulk_ingest_endpoint(client, tmp_path):
    img1 = Image.new("RGB", (32, 32), color=(255, 0, 0))
    img2 = Image.new("RGB", (32, 32), color=(0, 255, 0))

    zip_bytes = create_sample_zip({
        "SP001.jpg": img1,
        "SP002.jpg": img2,
    })

    csv_text = """sku,article_id,product_name,product_type,category,color_family,material,description
SP001,101,Red Silk Dress,Dress,Full body,Red,Silk,Elegant red dress
SP002,102,Green Cotton Shirt,Shirt,Tops,Green,Cotton,Classic green shirt
SP003,103,Missing Image Item,Pants,Bottoms,Blue,Denim,Jeans without image
"""

    response = client.post(
        "/api/v1/products/bulk-ingest",
        files={
            "products_file": ("products.csv", csv_text.encode("utf-8"), "text/csv"),
            "images_file": ("images.zip", zip_bytes, "application/zip"),
        },
    )

    assert response.status_code == 200
    data = response.json()

    assert data["total_csv_rows"] == 3
    assert data["valid_products"] == 2
    assert data["upserted_points"] == 2
    assert data["skipped_or_failed"] == 1
    assert "timing_seconds" in data
    assert len(data["warnings"]) >= 1
    assert any(w.get("sku") == "SP003" for w in data["warnings"])


def test_multiview_bulk_ingest_endpoint(client, tmp_path):
    img1 = Image.new("RGB", (32, 32), color=(255, 0, 0))
    img2 = Image.new("RGB", (32, 32), color=(0, 255, 0))
    img3 = Image.new("RGB", (32, 32), color=(0, 0, 255))

    # SKU SP001 with 3 multi-view angles (front, back, side)
    zip_bytes = create_sample_zip({
        "studio/SP001/SP001_s01.jpg": img1,
        "studio/SP001/SP001_s02.jpg": img2,
        "studio/SP001/SP001_s03.jpg": img3,
    })

    csv_text = """sku,article_id,product_name,product_type,category,color_family,material,description
SP001,101,Red Silk Dress,Dress,Full body,Red,Silk,Elegant red dress with 3 views
"""

    response = client.post(
        "/api/v1/products/bulk-ingest",
        files={
            "products_file": ("products.csv", csv_text.encode("utf-8"), "text/csv"),
            "images_file": ("images.zip", zip_bytes, "application/zip"),
        },
    )

    assert response.status_code == 200
    data = response.json()

    assert data["total_csv_rows"] == 1
    assert data["valid_products"] == 1
    # All 3 multi-view points are upserted into Qdrant for this SKU!
    assert data["upserted_points"] == 3
    assert data["status"] == "completed"

