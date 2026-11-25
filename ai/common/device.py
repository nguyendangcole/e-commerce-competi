"""Device detection and management for PyTorch operations (CUDA / MPS / CPU)."""
import logging
import torch

logger = logging.getLogger("retail_system.ai.device")


def get_optimal_device(preference: str = "auto") -> torch.device:
    """Detect and return the optimal compute device.

    Priority order when preference='auto':
        1. CUDA (NVIDIA GPU - Windows / Linux)
        2. MPS (Metal Performance Shaders - Apple Silicon Mac)
        3. CPU (Universal fallback - Docker, standard CPU)

    Args:
        preference: 'auto', 'cuda', 'mps', or 'cpu'.

    Returns:
        torch.device object configured for the selected backend.
    """
    pref = preference.lower().strip() if preference else "auto"

    if pref == "cuda":
        if torch.cuda.is_available():
            device = torch.device("cuda")
        else:
            logger.warning("CUDA requested but not available. Falling back to auto-detection.")
            pref = "auto"
    elif pref == "mps":
        if torch.backends.mps.is_available():
            device = torch.device("mps")
        else:
            logger.warning("MPS requested but not available. Falling back to auto-detection.")
            pref = "auto"
    elif pref == "cpu":
        device = torch.device("cpu")

    if pref == "auto":
        if torch.cuda.is_available():
            device = torch.device("cuda")
            device_name = torch.cuda.get_device_name(0) if torch.cuda.device_count() > 0 else "CUDA"
            logger.info(f"Using CUDA device: {device_name}")
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            device = torch.device("mps")
            logger.info("Using Apple Silicon MPS (Metal Performance Shaders) device")
        else:
            device = torch.device("cpu")
            logger.info("Using CPU device fallback")

    logger.info(f"Selected computation device: {device}")
    return device
