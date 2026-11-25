"""Versioned API router aggregating all v1 endpoints."""
from fastapi import APIRouter

from .chat import router as chat_router
from .debug import router as debug_router
from .knowledge import router as knowledge_router
from .products import router as products_router
from .search import router as search_router

api_v1_router = APIRouter()
api_v1_router.include_router(debug_router)
api_v1_router.include_router(products_router)
api_v1_router.include_router(search_router)
api_v1_router.include_router(knowledge_router)
api_v1_router.include_router(chat_router)

__all__ = ["api_v1_router"]

