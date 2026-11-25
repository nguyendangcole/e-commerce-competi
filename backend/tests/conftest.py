"""Global pytest configuration and fixtures for backend tests."""
from __future__ import annotations

import os
import pytest

# Ensure mock mode during test runs so model weights are not downloaded
os.environ["LLM_MOCK_MODE"] = "true"
