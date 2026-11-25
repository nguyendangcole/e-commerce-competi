"""Domain exceptions raised by services and translated to HTTP responses.

Keeping HTTP status codes out of the service layer lets the same services be reused
from scripts/tests without FastAPI.
"""


class AppError(Exception):
    """Base class. `code` is a stable machine-readable identifier for clients."""

    status_code = 500
    code = "internal_error"

    def __init__(self, message: str, *, details: dict | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class InvalidImageError(AppError):
    """Uploaded file is not a usable image (bad type, corrupt, too large...)."""

    status_code = 400
    code = "invalid_image"


class ServiceUnavailableError(AppError):
    """A dependency (embedding model, LLM, Qdrant) is not ready or reachable."""

    status_code = 503
    code = "service_unavailable"


class CollectionNotReadyError(ServiceUnavailableError):
    """The Qdrant collection exists but has no indexed products yet."""

    code = "collection_not_ready"
