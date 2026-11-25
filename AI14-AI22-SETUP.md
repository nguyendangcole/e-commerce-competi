# Week 3 - Person 2 - AI-14 → AI-22 (retrieval layer + search API)

Builds on AI-01…AI-04. Adds the Qdrant retrieval layer and the three search/query
endpoints, with validation, Swagger examples and a clean contract for Person 1's AI code.

## What was added

| Ticket | Deliverable | Where |
|---|---|---|
| AI-14 / AI-15 (shared) | `create_collection`, `upsert_products`, `search_text_vector`, `search_image_vector`, `ProductFilter` | `database/vector/product_repository.py` |
| AI-16 | `POST /api/v1/search/text` | `backend/app/api/routes/search.py`, `services/retrieval_service.py` |
| AI-17 | `POST /api/v1/search/image` | same |
| AI-18 | `POST /api/v1/query/understand` (rule-based parser, LLM pluggable) | `routes/query.py`, `services/query_understanding_service.py` |
| AI-19 | Pydantic rules, image validation, one error envelope for all errors | `schemas/search.py`, `core/exceptions.py`, `middleware/error_handler.py` |
| AI-20 | Request/response examples + error responses in Swagger | `schemas/search.py`, route decorators |
| AI-22 | This file, `docs/api/api_spec.md`, `.env.example`, `RUN_GUIDE.md` | — |
| glue | `scripts/index_products.py` — embed CSV rows and upsert via the repository | `scripts/` |

Layering is strictly `route → service → repository → Qdrant`; no route imports Qdrant.

## Run

```powershell
docker compose up -d qdrant            # or: docker compose up --build -d  (backend + qdrant)
python scripts/init_qdrant.py          # AI-04 collection (idempotent)
python -m uvicorn backend.app.main:app --reload
```

Open http://localhost:8000/docs — three new endpoints appear under **Search** and
**Query understanding**, each with example bodies and documented 4xx/5xx responses.

`POST /api/v1/query/understand` works immediately (rule-based). The two `/search/*`
endpoints return **503 `service_unavailable`** until an embedding model is plugged in
(see next section) and products are indexed.

## Contract for Person 1 (how to plug the AI in)

Set in `.env`:

```
EMBEDDING_SERVICE_IMPL=ai.multimodal.encoders.multimodal_encoder:MultimodalEncoder
QUERY_UNDERSTANDING_IMPL=ai.rag.generation.llm_client:LLMService
```

The classes are imported lazily and instantiated with **no arguments**.

```python
class MultimodalEncoder:                      # AI-05/06/07
    def encode_text(self, text: str) -> list[float]: ...          # 768-d, L2-normalised
    def encode_image(self, image_bytes: bytes) -> list[float]: ...  # 768-d, L2-normalised

class LLMService:                             # AI-11/12/13
    def understand_query(self, query: str) -> dict: ...
    # -> {"semantic_query": str, "category": str|None, "color": str|None,
    #     "gender": "women"|"men"|None, "brand": str|None}
```

Rules of the contract:

* `category` must be a value of `product_type_name` (e.g. `Dress`, `Trousers`, `T-shirt`).
* `color` must be a value of `perceived_colour_master_name` (e.g. `Red`, `Khaki green`).
* Backend maps `gender` → `target_group` itself (`women` → Ladieswear+Divided, `men` → Menswear).
* If the LLM raises or returns junk, the backend silently falls back to the rule-based parser
  and marks the response `source: "rule_based"`, so the API never breaks during a demo.

Verify without touching the API:

```powershell
python -c "from backend.app.services.embedding_service import build_embedding_service as b; print(len(b().encode_text('red dress')))"
```
Expected: `768`.

## Index the catalog (after the encoder exists)

```powershell
python scripts/index_products.py --csv path\to\catalog_final.csv --images-root path\to\folder_containing_anh_san_pham --limit 100
python scripts/index_products.py --csv path\to\catalog_final.csv --images-root path\to\folder_containing_anh_san_pham
```

Then try in Swagger or with curl:

```bash
curl -X POST localhost:8000/api/v1/search/text -H "content-type: application/json" \
     -d '{"query":"red dress for women","top_k":5}'
curl -X POST localhost:8000/api/v1/search/image -F "file=@anh_san_pham/SP00048.jpg" -F "top_k=5"
```

## Tests

```powershell
python -m pytest -q
```

`backend/tests/unit/test_search_api.py` covers all three endpoints with in-memory fakes for
the embedder and Qdrant, so the suite runs without Docker or a model. It checks:
filter extraction, filter → Qdrant mapping, fallback-to-unfiltered, `top_k`, all validation
failures (422/400/503) and that Swagger contains the examples.

## Sanity test against real Qdrant (optional)

Upserts two random points into a throw-away collection, searches with filters, deletes it:

```powershell
$env:PYTHONPATH="."; python - <<'PY'
import random
from backend.app.core.config import Settings
from database.vector.qdrant_client import get_qdrant_client
from database.vector.product_repository import ProductVectorRepository, ProductFilter
s = Settings(_env_file=None, qdrant_collection_name="product_embeddings_smoketest")
repo = ProductVectorRepository(get_qdrant_client(), s); repo.create_collection(recreate=True)
print(repo.search_text_vector([random.random() for _ in range(768)], top_k=3, product_filter=ProductFilter(color="Red")))
get_qdrant_client().delete_collection(s.qdrant_collection_name)
PY
```

## Known limits / next steps

* `brand` is always `null` — the catalog has no brand column (agreed in AI-04).
* Rule-based parser handles English only; Vietnamese queries go straight to the embedding
  model with no filters (the LLM parser is expected to handle multilingual intent).
* The search still hits only Qdrant; joining SQL "hard facts" (price/stock) is a later ticket.
