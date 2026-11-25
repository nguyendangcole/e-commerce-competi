"""AI-18: expose the query-understanding layer on its own for demos and debugging."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ...schemas.search import ErrorResponse, InterpretedQuery, QueryUnderstandRequest
from ...services.retrieval_service import SearchService
from ..dependencies import get_search_service

router = APIRouter(prefix="/query", tags=["Query understanding"])


@router.post(
    "/understand",
    response_model=InterpretedQuery,
    summary="Parse a shopping query into structured intent",
    description=(
        "Extract `semantic_query`, `category`, `color`, `gender` and `brand` from free text "
        "**without** running a vector search. Useful to verify the LLM/rule-based layer "
        "independently of retrieval.\n\n"
        "`source` tells you whether the LLM (Person 1) or the built-in rule-based parser "
        "produced the result."
    ),
    responses={
        422: {"model": ErrorResponse, "description": "Validation error"}
    },
)
def understand_query(
    body: QueryUnderstandRequest,
    service: SearchService = Depends(get_search_service),
) -> InterpretedQuery:
    return service.understand(body.query)
