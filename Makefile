.PHONY: setup run test qdrant-up qdrant-down qdrant-logs qdrant-check qdrant-init index \
        knowledge-init knowledge-index knowledge-preview knowledge-eval knowledge-rerank-eval models

setup:
	python -m pip install -r requirements.txt

# download + verify all models once (shared with the Docker container via HF cache)
models:
	python scripts/download_models.py

run:
	python -m uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000

test:
	python -m pytest -q

qdrant-up:
	docker compose up -d qdrant

qdrant-down:
	docker compose down

qdrant-logs:
	docker compose logs -f qdrant

qdrant-check:
	python scripts/check_qdrant.py

qdrant-init:
	python scripts/init_qdrant.py

# usage: make index CSV=path/to/catalog_final.csv IMAGES=path/to/folder_with_anh_san_pham
index:
	python scripts/index_products.py --csv $(CSV) --images-root $(IMAGES)

# --- Knowledge base (AI-14 ... AI-21) -------------------------------------
knowledge-init:
	python scripts/init_qdrant.py --knowledge

# chunk the documents and print stats without embedding or writing anything
knowledge-preview:
	python scripts/index_knowledge.py --dry-run --preview 5

# usage: make knowledge-index [SOURCE=data/knowledge]
knowledge-index:
	python scripts/index_knowledge.py --source $(or $(SOURCE),data/knowledge)

# retrieval quality report -> evaluation/reports/
knowledge-eval:
	python evaluation/rag/run_eval.py --top-k 5 --report

# A/B test: hybrid RRF baseline versus the same pool with the cross-encoder.
knowledge-rerank-eval:
	python evaluation/rag/run_eval.py --mode hybrid --compare-reranker --top-k 5 --report
