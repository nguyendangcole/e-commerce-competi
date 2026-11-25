# API Specification (v1)

Base URL: `http://localhost:8000` — interactive docs at `/docs` (Swagger) and `/redoc`.

All non-2xx responses share one envelope:

```json
{ "error": { "code": "validation_error", "message": "Request validation failed", "details": [] } }
```

| code | HTTP | when |
|---|---|---|
| `validation_error` | 422 | body/form fails Pydantic validation (`details` lists `{field, message, type}`) |
| `invalid_image` | 400 | upload is not JPEG/PNG/WebP, is corrupt, empty, too small or > 5 MB |
| `service_unavailable` | 503 | embedding model / LLM not loaded (`details.reason`) |
| `vector_db_unavailable` | 503 | Qdrant unreachable |

## GET /health

```json
{ "status": "ok", "service": "Fashion Retail AI API", "environment": "development" }
```

## POST /api/v1/query/understand  (AI-18)

Parse a query into structured intent. No vector search is executed.

Request:
```json
{ "query": "find me black Nike shoes for men" }
```
Response:
```json
{
  "semantic_query": "black nike shoes",
  "category": null,
  "color": "Black",
  "gender": "men",
  "brand": null,
  "source": "rule_based"
}
```
`source` is `"llm"` when Person 1's LLM parser is loaded, otherwise `"rule_based"`.

## POST /api/v1/search/text  (AI-16)

Pipeline: query → query understanding → payload filters + text embedding → Qdrant `text_vector` → top-K.

Request:
```json
{ "query": "red dress for women", "top_k": 10, "use_filters": true }
```
| field | rule |
|---|---|
| `query` | string, 1–500 chars after whitespace normalisation |
| `top_k` | int, 1–50, default 10 |
| `use_filters` | bool, default true; `false` = pure semantic search |

Response:
```json
{
  "query": "red dress for women",
  "interpreted_query": { "semantic_query": "red dress", "category": "Dress", "color": "Red", "gender": "women", "brand": null, "source": "rule_based" },
  "applied_filters": { "product_type": "Dress", "color_master": "Red", "target_group": ["Ladieswear", "Divided"] },
  "results": [
    { "product_id": "SP00374", "article_id": "0558622001", "name": "Worthing dress", "product_type": "Dress",
      "color": "Red", "target_group": "Ladieswear", "image_path": "anh_san_pham/SP00374.jpg", "score": 0.89,
      "description": "Short V-neck dress in a cotton weave..." }
  ],
  "total": 1
}
```
If the extracted filters return no products the search is retried without filters and
`applied_filters` comes back empty, so the client can tell what happened.

Filter mapping (intent → Qdrant payload, see AI-04):

| intent | payload field | note |
|---|---|---|
| `category` | `product_type` | exact match, e.g. `Dress` |
| `color` | `color_master` | exact match, e.g. `Red` |
| `gender=women` | `target_group ∈ {Ladieswear, Divided}` | Divided = H&M young womenswear |
| `gender=men` | `target_group = Menswear` | |

## POST /api/v1/search/image  (AI-17)

`multipart/form-data`: `file` (JPEG/PNG/WebP, ≤ 5 MB), `top_k` (1–50, default 10).

```bash
curl -X POST http://localhost:8000/api/v1/search/image \
  -F "file=@anh_san_pham/SP00048.jpg" -F "top_k=5"
```
Response:
```json
{ "filename": "SP00048.jpg", "content_type": "image/jpeg", "results": [ ... ProductResult ... ], "total": 5 }
```
`content_type` is the format detected from the bytes, not the declared header.
