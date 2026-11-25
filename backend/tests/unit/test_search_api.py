"""Unit tests for direct multimodal search (AI-16/AI-17)."""
from __future__ import annotations

import io
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api import dependencies
from backend.app.main import app
from backend.app.services.embedding_service import UnavailableEmbeddingService
from database.vector.product_repository import ProductHit

DIM = 768


def _payload(sku: str, product_type: str, color_family: str, gender: str) -> dict:
    return {
        "sku": sku,
        "article_id": "0000000001",
        "product_type": product_type,
        "category": "Full body",
        "gender": gender,
        "color_family": color_family,
        "pattern": "Solid",
        "material": "Jersey",
        "fit": None,
        "season": "All season",
        "image_path": f"anh_san_pham/{sku}.jpg",
    }


class FakeEmbedder:
    def __init__(self) -> None:
        self.text_calls: list[str] = []
        self.image_calls: list[int] = []

    def encode_text(self, text: str):
        self.text_calls.append(text)
        return [0.1] * DIM

    def encode_image(self, image_bytes: bytes):
        self.image_calls.append(len(image_bytes))
        return [0.2] * DIM


class FakeRepository:
    def __init__(self, hits: list[ProductHit]) -> None:
        self._hits = hits
        self.calls: list[str] = []

    def search_text_vector(self, vector, *, top_k=10, product_filter=None):
        self.calls.append("text")
        assert len(vector) == DIM
        return list(self._hits)[:top_k]

    def search_image_vector(self, vector, *, top_k=10, product_filter=None):
        self.calls.append("image")
        assert len(vector) == DIM
        return list(self._hits)[:top_k]


@pytest.fixture
def hits() -> list[ProductHit]:
    return [
        ProductHit(1, 0.91, _payload("SP00001", "Dress", "Red", "Women")),
        ProductHit(2, 0.85, _payload("SP00002", "Dress", "Black", "Women")),
        ProductHit(3, 0.80, _payload("SP00003", "Shirt", "Blue", "Men")),
    ]


@pytest.fixture
def client(hits):
    embedder = FakeEmbedder()
    repo = FakeRepository(hits)
    app.dependency_overrides[dependencies.get_embedding_service] = lambda: embedder
    app.dependency_overrides[dependencies.get_product_repository] = lambda: repo
    test_client = TestClient(app)
    test_client.embedder = embedder  # type: ignore[attr-defined]
    test_client.repo = repo  # type: ignore[attr-defined]
    yield test_client
    app.dependency_overrides.clear()


def _png_bytes(size=(64, 64), fmt="PNG") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 30, 30)).save(buf, format=fmt)
    return buf.getvalue()


# --- AI-16 Direct Text Search ---


def test_text_search_direct_returns_products(client):
    r = client.post(
        "/api/v1/search/text",
        json={"query": "I’m looking for a short black leather dress with a belt for women", "top_k": 5},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 3
    assert body["results"][0]["product_id"] == "SP00001"
    assert body["results"][0]["score"] == 0.91
    # Full exact query passed directly into Text Encoder
    assert client.embedder.text_calls == ["I’m looking for a short black leather dress with a belt for women"]


def test_text_search_respects_top_k(client):
    r = client.post("/api/v1/search/text", json={"query": "anything", "top_k": 2})
    assert r.json()["total"] == 2


# --- AI-19 validation ---


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"query": ""},
        {"query": "   "},
        {"query": "x" * 501},
        {"query": "dress", "top_k": 0},
        {"query": "dress", "top_k": 51},
        {"query": "dress", "top_k": "ten"},
    ],
)
def test_text_search_rejects_invalid_body(client, payload):
    r = client.post("/api/v1/search/text", json=payload)
    assert r.status_code == 422
    body = r.json()
    assert body["error"]["code"] == "validation_error"
    assert isinstance(body["error"]["details"], list) and body["error"]["details"]
    assert "field" in body["error"]["details"][0]


# --- AI-17 Direct Image Search ---


def test_image_search_returns_products(client):
    r = client.post(
        "/api/v1/search/image",
        files={"file": ("q.png", _png_bytes(), "image/png")},
        data={"top_k": "2"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["content_type"] == "image/png"
    assert body["filename"] == "q.png"
    assert body["total"] == 2
    assert client.repo.calls == ["image"]
    assert client.embedder.image_calls and client.embedder.image_calls[0] > 0


def test_image_search_rejects_wrong_content_type(client):
    r = client.post("/api/v1/search/image", files={"file": ("q.txt", b"hello", "text/plain")})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_image"
    assert "allowed" in r.json()["error"]["details"]


def test_image_search_rejects_corrupt_image(client):
    r = client.post("/api/v1/search/image", files={"file": ("q.jpg", b"not-an-image", "image/jpeg")})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_image"


def test_image_search_trusts_real_format_over_declared_type(client):
    r = client.post("/api/v1/search/image", files={"file": ("q.jpg", _png_bytes(), "image/jpeg")})
    assert r.status_code == 200
    assert r.json()["content_type"] == "image/png"


def test_image_search_rejects_oversized_image(client, monkeypatch):
    from backend.app.core import config

    settings = config.get_settings()
    monkeypatch.setattr(settings, "upload_max_image_bytes", 100)
    r = client.post("/api/v1/search/image", files={"file": ("q.png", _png_bytes(), "image/png")})
    assert r.status_code == 400
    assert r.json()["error"]["details"]["max_bytes"] == 100


def test_image_search_rejects_bad_top_k(client):
    r = client.post(
        "/api/v1/search/image",
        files={"file": ("q.png", _png_bytes(), "image/png")},
        data={"top_k": "0"},
    )
    assert r.status_code == 422


# --- Embedding service missing -> 503 ---


def test_returns_503_when_embedding_service_unavailable(client):
    app.dependency_overrides[dependencies.get_embedding_service] = (
        lambda: UnavailableEmbeddingService("model not installed")
    )
    r = client.post("/api/v1/search/text", json={"query": "red dress"})
    assert r.status_code == 503
    body = r.json()["error"]
    assert body["code"] == "service_unavailable"
    assert body["details"]["reason"] == "model not installed"


# --- AI-20 Swagger ---


def test_openapi_documents_endpoints_with_examples(client):
    spec = client.get("/openapi.json").json()
    for path in ("/api/v1/search/text", "/api/v1/search/image"):
        assert path in spec["paths"]
        assert "post" in spec["paths"][path]

    schemas = spec["components"]["schemas"]
    assert "examples" in schemas["TextSearchRequest"]
    assert "examples" in schemas["TextSearchResponse"]
    assert "examples" in schemas["ErrorResponse"]
    text_op = spec["paths"]["/api/v1/search/text"]["post"]
    assert "422" in text_op["responses"] and "503" in text_op["responses"]
    image_op = spec["paths"]["/api/v1/search/image"]["post"]
    assert "400" in image_op["responses"]


# --- E1b Grounding DINO Guided Detection Tests ---


class FakeDetector:
    def __init__(self, mode_response: str = "success") -> None:
        self.mode_response = mode_response
        self.calls: list[dict] = []

    def detect_and_crop(self, image, *, mode="generic", category=None, product_type=None):
        from ai.multimodal.detection.grounding_dino import DetectionResult

        self.calls.append({"mode": mode, "category": category, "product_type": product_type})
        if self.mode_response == "error":
            raise RuntimeError("Model runtime inference failed")
        if self.mode_response == "no_detection":
            return DetectionResult(
                detected=False,
                box=None,
                raw_box=None,
                score=0.0,
                label="",
                prompt_used="polo . shirt .",
                area_ratio=0.0,
                num_candidates=0,
                latency_ms=12.5,
                cropped_image=None,  # type: ignore[arg-type]
            )

        # Successful detection
        cropped = image.crop((10, 10, 50, 50))
        return DetectionResult(
            detected=True,
            box=(10, 10, 50, 50),
            raw_box=(12, 12, 48, 48),
            score=0.9234,
            label="polo shirt",
            prompt_used="polo shirt . clothing .",
            area_ratio=0.35,
            num_candidates=2,
            latency_ms=45.2,
            cropped_image=cropped,
        )


def test_image_search_with_e1b_guided_detection_success(client):
    detector = FakeDetector(mode_response="success")
    app.dependency_overrides[dependencies.get_grounding_dino_detector] = lambda: detector

    r = client.post(
        "/api/v1/search/image",
        files={"file": ("query.png", _png_bytes((100, 100)), "image/png")},
        data={
            "category": "Tops",
            "product_type": "Polo shirt",
            "use_detection": "true",
            "return_crop_preview": "true",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 3
    assert "detection" in body and body["detection"] is not None

    det = body["detection"]
    assert det["applied"] is True
    assert det["mode"] == "guided"
    assert det["label"] == "polo shirt"
    assert det["box"] == [10, 10, 50, 50]
    assert det["confidence"] == 0.9234
    assert det["preview_base64"] is not None
    assert len(detector.calls) == 1
    assert detector.calls[0]["category"] == "Tops"
    assert detector.calls[0]["product_type"] == "Polo shirt"


def test_image_search_fallback_to_e0_when_no_garment_detected(client):
    detector = FakeDetector(mode_response="no_detection")
    app.dependency_overrides[dependencies.get_grounding_dino_detector] = lambda: detector

    r = client.post(
        "/api/v1/search/image",
        files={"file": ("blank.png", _png_bytes((100, 100)), "image/png")},
        data={"use_detection": "true"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 3
    assert body["detection"] is not None
    assert body["detection"]["applied"] is False
    assert body["detection"]["mode"] == "fallback_e0"


def test_image_search_fallback_to_e0_on_detector_error(client):
    detector = FakeDetector(mode_response="error")
    app.dependency_overrides[dependencies.get_grounding_dino_detector] = lambda: detector

    r = client.post(
        "/api/v1/search/image",
        files={"file": ("query.png", _png_bytes((100, 100)), "image/png")},
        data={"use_detection": "true"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 3
    assert body["detection"] is not None
    assert body["detection"]["applied"] is False
    assert body["detection"]["mode"] == "fallback_error"


def test_image_search_when_detection_disabled(client):
    detector = FakeDetector(mode_response="success")
    app.dependency_overrides[dependencies.get_grounding_dino_detector] = lambda: detector

    r = client.post(
        "/api/v1/search/image",
        files={"file": ("query.png", _png_bytes((100, 100)), "image/png")},
        data={"use_detection": "false"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["detection"] is None
    assert len(detector.calls) == 0


def test_multimodal_search_with_guided_detection(client):
    detector = FakeDetector(mode_response="success")
    app.dependency_overrides[dependencies.get_grounding_dino_detector] = lambda: detector

    r = client.post(
        "/api/v1/search/multimodal",
        files={"file": ("query.png", _png_bytes((100, 100)), "image/png")},
        data={
            "query": "same polo shirt in navy blue",
            "category": "Tops",
            "product_type": "Polo shirt",
            "use_detection": "true",
            "return_crop_preview": "true",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 3
    assert body["has_image"] is True
    assert body["detection"] is not None
    assert body["detection"]["applied"] is True
    assert body["detection"]["label"] == "polo shirt"
    assert body["detection"]["preview_base64"] is not None

