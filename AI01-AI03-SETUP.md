# Week 3 - Person 2 - AI-01, AI-02, AI-03

This setup completes the backend foundation and local Qdrant bootstrap.

## Agreed named vectors

- `image_vector`
- `text_vector`

Collection name: `product_embeddings`.

Vector dimensions are deliberately left unset until Person 1 confirms the embedding model dimensions.

## 1. Create the local environment file

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS/Linux:

```bash
cp .env.example .env
```

## 2. Install Python dependencies

```bash
python -m venv .venv
```

Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

macOS/Linux:

```bash
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

## 3. Start FastAPI

From the repository root:

```bash
python -m uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify:

- API health: http://localhost:8000/health
- Swagger: http://localhost:8000/docs
- OpenAPI JSON: http://localhost:8000/openapi.json

Expected `/health` response:

```json
{
  "status": "ok",
  "service": "Fashion Retail AI API",
  "environment": "development"
}
```

## 4. Start Qdrant locally with Docker

Docker Desktop must be installed and running.

```bash
docker compose up -d qdrant
```

Verify the container:

```bash
docker compose ps
```

Then open:

- Qdrant HTTP: http://localhost:6333
- Qdrant dashboard: http://localhost:6333/dashboard

Optional Python connectivity check:

```bash
python scripts/check_qdrant.py
```

Expected first-run output contains:

```text
Qdrant connection: OK (http://localhost:6333)
Collections: []
Named vectors reserved for this project: image_vector, text_vector
```

An empty collection list is correct at this stage. `create_collection()` belongs to the next Qdrant integration task.

## 5. Run tests

```bash
python -m pytest backend/tests/unit/test_health.py -q
```

Expected result: 3 tests passed.

## Definition of Done

### AI-01 Backend project structure

Existing repository structure is retained:

```text
backend/app/
├── main.py
├── api/
├── schemas/
├── services/
├── core/
└── middleware/
```

Qdrant code remains under `database/vector/` so there is no duplicated vector-database layer.

### AI-02 FastAPI bootstrap

- FastAPI app starts without error.
- `GET /health` returns HTTP 200.
- `/docs` loads Swagger UI.
- `/openapi.json` is available.
- Configuration is loaded from `.env`.

### AI-03 Qdrant local setup

- Qdrant runs in Docker.
- Ports 6333 (HTTP) and 6334 (gRPC) are exposed.
- Data is persisted in Docker volume `qdrant_storage`.
- Backend config reserves collection `product_embeddings`.
- Named vectors are fixed as `image_vector` and `text_vector`.
- Local Qdrant connection can be verified with `scripts/check_qdrant.py`.
