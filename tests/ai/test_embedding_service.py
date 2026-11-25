"""Unit and smoke tests for MultimodalEmbeddingService (AI-01 / AI-05)."""
import io
import math
import numpy as np
import pytest
import torch
from PIL import Image

from ai.common.device import get_optimal_device
from ai.common.embeddings import compute_cosine_similarity
from ai.multimodal.encoders import MultimodalEmbeddingService, get_embedding_service


class TestDeviceDetection:
    def test_get_optimal_device_auto(self):
        device = get_optimal_device(preference="auto")
        assert isinstance(device, torch.device)
        assert device.type in ["cuda", "mps", "cpu"]

    def test_get_optimal_device_explicit_cpu(self):
        device = get_optimal_device(preference="cpu")
        assert device.type == "cpu"


class TestMultimodalEmbeddingService:
    @pytest.fixture(scope="class")
    def embedding_service(self):
        """Create or reuse singleton embedding service."""
        return get_embedding_service()

    def test_dynamic_dimension_detection(self, embedding_service):
        dim = embedding_service.dimension
        assert isinstance(dim, int)
        assert dim == 768
        assert embedding_service.model_name == "Marqo/marqo-fashionSigLIP"

    def test_encode_text_success(self, embedding_service):
        text = "black oversized cotton t-shirt"
        vector = embedding_service.encode_text(text)

        assert isinstance(vector, list)
        assert len(vector) == embedding_service.dimension
        assert all(math.isfinite(x) for x in vector)

        # L2 norm must be approximately 1.0
        norm = np.linalg.norm(np.array(vector))
        assert abs(norm - 1.0) < 1e-4

    def test_encode_text_validation_errors(self, embedding_service):
        with pytest.raises(ValueError):
            embedding_service.encode_text("")

        with pytest.raises(ValueError):
            embedding_service.encode_text("   ")

        with pytest.raises(ValueError):
            embedding_service.encode_text(None)

    def test_encode_image_pil_success(self, embedding_service):
        # Create a small synthetic RGB image
        img = Image.new("RGB", (224, 224), color=(255, 100, 50))
        vector = embedding_service.encode_image(img)

        assert isinstance(vector, list)
        assert len(vector) == embedding_service.dimension
        assert all(math.isfinite(x) for x in vector)

        # L2 norm must be approximately 1.0
        norm = np.linalg.norm(np.array(vector))
        assert abs(norm - 1.0) < 1e-4

    def test_encode_image_bytes_success(self, embedding_service):
        img = Image.new("RGB", (100, 100), color=(0, 255, 128))
        buf = io.BytesIO()
        img.save(buf, format="JPEG")
        image_bytes = buf.getvalue()

        vector = embedding_service.encode_image(image_bytes)
        assert len(vector) == embedding_service.dimension
        norm = np.linalg.norm(np.array(vector))
        assert abs(norm - 1.0) < 1e-4

    def test_encode_image_invalid_bytes(self, embedding_service):
        invalid_bytes = b"not an image file data"
        with pytest.raises(ValueError):
            embedding_service.encode_image(invalid_bytes)

    def test_cross_modal_sanity_similarity(self, embedding_service):
        text = "vintage brown leather jacket"
        img = Image.new("RGB", (224, 224), color=(139, 69, 19))

        text_vec = embedding_service.encode_text(text)
        img_vec = embedding_service.encode_image(img)

        assert len(text_vec) == len(img_vec) == embedding_service.dimension

        # Cosine similarity calculation
        similarity = embedding_service.compute_similarity(text_vec, img_vec)
        assert isinstance(similarity, float)
        assert math.isfinite(similarity)
        assert -1.0 <= similarity <= 1.0

    def test_singleton_consistency(self):
        svc1 = get_embedding_service()
        svc2 = get_embedding_service()
        assert svc1 is svc2
