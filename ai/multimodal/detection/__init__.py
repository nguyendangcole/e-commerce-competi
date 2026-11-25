"""Object detection and region cropping modules for visual retrieval preprocessing."""
from .grounding_dino import (
    CandidateBox,
    DetectionResult,
    GroundingDINODetector,
    build_category_prompt,
)

__all__ = ["CandidateBox", "DetectionResult", "GroundingDINODetector", "build_category_prompt"]
