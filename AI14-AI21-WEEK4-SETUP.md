# Week 4 — AI-14 → AI-21: Knowledge base (RAG trên tài liệu)

Xây dựng nhánh **knowledge** song song với nhánh **product** đã có ở tuần 3: nạp sổ tay
chính sách của cửa hàng vào Qdrant và cho phép tra cứu ngữ nghĩa qua API.

## Bàn giao theo ticket

| Ticket | Nội dung | File |
| --- | --- | --- |
| AI-14 | Schema `knowledge_chunks` | [database/vector/knowledge_schemas.py](database/vector/knowledge_schemas.py) |
| AI-15 | Đọc `.txt/.md/.pdf`, clean + normalize | [ingestion/documents/load_documents.py](ingestion/documents/load_documents.py) |
| AI-16 | Chunking strategy (giữ section context) | [ingestion/documents/chunk_documents.py](ingestion/documents/chunk_documents.py) |
| AI-17 | Embedding từng chunk | [ai/rag/embeddings/text_embedder.py](ai/rag/embeddings/text_embedder.py), [ingestion/documents/embed_documents.py](ingestion/documents/embed_documents.py) |
| AI-18 | Collection + payload index | [database/vector/collections.py](database/vector/collections.py), [database/vector/knowledge_repository.py](database/vector/knowledge_repository.py) |
| AI-19 | Pipeline ingestion | [ingestion/pipelines/rag_pipeline.py](ingestion/pipelines/rag_pipeline.py), [scripts/index_knowledge.py](scripts/index_knowledge.py) |
| AI-20 | `POST /api/v1/search/knowledge` | [backend/app/api/routes/knowledge.py](backend/app/api/routes/knowledge.py), [backend/app/services/knowledge_service.py](backend/app/services/knowledge_service.py) |
| Hybrid | BM25 + dense, gộp bằng RRF | [ai/rag/retrieval/sparse_retriever.py](ai/rag/retrieval/sparse_retriever.py), [ai/rag/retrieval/hybrid_retriever.py](ai/rag/retrieval/hybrid_retriever.py) |
| AI-21 | 22 câu hỏi test + báo cáo | [data/evaluation/rag/knowledge_questions.json](data/evaluation/rag/knowledge_questions.json), [evaluation/rag/run_eval.py](evaluation/rag/run_eval.py) |
| Tài liệu | Giải thích chiến lược chunking | [docs/architecture/rag_pipeline.md](docs/architecture/rag_pipeline.md), [configs/rag.yaml](configs/rag.yaml) |

Nguồn dữ liệu: [data/knowledge/so_tay_chinh_sach_moda_store.md](data/knowledge/so_tay_chinh_sach_moda_store.md)
— bản Markdown của `so_tay_chinh_sach_cua_hang.pdf`, giữ nguyên nội dung, heading và bảng.
Muốn nạp thẳng file PDF thì `pip install pypdf` rồi trỏ `--source` vào file `.pdf`.

## Chạy

```powershell
pip install -r requirements.txt          # thêm pypdf; torch/transformers đã có sẵn
python scripts/download_models.py        # = make models: tải + kiểm tra model 1 lần (~3 GB)
docker compose up -d qdrant

# 1. Xem chunking trước khi index (không cần model, không cần Qdrant)
python scripts/index_knowledge.py --dry-run --preview 5

# 2. Tạo collection + nạp tài liệu (lần đầu sẽ tải model ~1.1 GB)
python scripts/init_qdrant.py --knowledge
python scripts/index_knowledge.py

# 3. Chạy API và thử trên Swagger
python -m uvicorn backend.app.main:app --reload
```

Swagger: http://localhost:8000/docs → nhóm **Knowledge Base (RAG)**.

### Hybrid search (BM25 + dense)

`/search/knowledge` mặc định chạy **hybrid**: e5 (dense) và BM25 (sparse vector `bm25`
trong cùng collection) được gộp bằng RRF. Chọn chế độ khác bằng `"mode": "dense"` hoặc
`"mode": "sparse"` (sparse không cần model). Mỗi kết quả có `dense_rank` và `sparse_rank`.
Chi tiết và lý do chọn tham số: [docs/architecture/rag_pipeline.md](docs/architecture/rag_pipeline.md#hybrid-retrieval-dense--bm25).

**Máy đã index trước khi có hybrid** phải tạo lại collection một lần, vì collection cũ
chưa có vector `bm25` (API vẫn chạy nhưng tự lùi về dense):

```powershell
python scripts/index_knowledge.py --recreate
```

```bash
curl -X POST localhost:8000/api/v1/search/knowledge \
     -H "content-type: application/json" \
     -d '{"query":"Hàng giảm giá có được đổi trả không?","top_k":5}'
```

Phản hồi gồm `content`, `section_id`, `breadcrumb` và `score` của từng chunk — đủ để tầng
sinh câu trả lời trích dẫn đúng mục trong sổ tay.

Makefile: `make knowledge-preview`, `make knowledge-init`, `make knowledge-index`,
`make knowledge-eval`.

### Build Docker nhanh

- Chỉ cần `docker compose build` khi `requirements.txt` hoặc `backend/Dockerfile` đổi; code
  trong `backend/`, `ai/`, `database/`… đã được mount nên sửa code không cần build lại.
- Không dùng `--no-cache`: torch nằm ở layer riêng (đã ghim version), thêm thư viện nhỏ
  vào `requirements.txt` không làm tải lại torch.
- Container dùng chung HF cache với máy (`HF_CACHE_DIR`, mặc định `~/.cache/huggingface`),
  nên chạy `make models` một lần là cả `.venv` lẫn Docker đều có model. Đặt `HF_TOKEN`
  nếu tải bị giới hạn tốc độ.

## Chiến lược chunking (tóm tắt AI-16)

**Structure-aware section chunking with breadcrumb enrichment** — chi tiết và lý do chọn
nằm trong [docs/architecture/rag_pipeline.md](docs/architecture/rag_pipeline.md).

- Cắt theo heading (`##`, `2.1 …`), rồi theo block (đoạn / bảng / danh sách / FAQ).
- Gộp block đến 900 ký tự (~300 token tiếng Việt), overlap 120 ký tự theo **câu nguyên vẹn**.
- Bảng bị cắt thì **lặp lại dòng tiêu đề**; mỗi câu FAQ là **một chunk riêng**.
- Mỗi chunk được embed kèm **breadcrumb** `Sổ tay… > 4. Dịch vụ giặt ủi > 4.1 Bảng giá`.
- Kết quả trên sổ tay MODA: 23.599 ký tự → **55 chunk** / 33 section, trung bình 412 ký tự
  (17 bảng · 15 danh sách · 14 FAQ · 9 văn bản).

Tham số đọc từ `KNOWLEDGE_CHUNK_MAX_CHARS` / `_MIN_CHARS` / `_OVERLAP_CHARS`.

## Model embedding

Knowledge base **không** dùng FashionSigLIP (model đó dành cho ảnh + caption tiếng Anh).
Mặc định `intfloat/multilingual-e5-base` (768-d, đa ngữ, mạnh tiếng Việt), đổi qua
`KNOWLEDGE_EMBEDDING_MODEL`. Hai collection độc lập nhau:

| | product_embeddings | knowledge_chunks |
| --- | --- | --- |
| Model | Marqo/marqo-fashionSigLIP | intfloat/multilingual-e5-base |
| Vector | `image`, `fashion_text` (768-d) | `text` (768-d) |
| Point id | `article_id` | `uuid5(chunk_id)` |
| Endpoint | `/search/text`, `/search/image` | `/search/knowledge` |

Máy chưa cài torch/transformers: đặt `KNOWLEDGE_EMBEDDING_MOCK_MODE=true` để chạy toàn bộ
pipeline bằng embedder hashing offline (chỉ có tín hiệu từ vựng — dùng để chạy thử luồng,
không dùng để kết luận chất lượng).

## Đánh giá (AI-21)

```powershell
python evaluation/rag/run_eval.py --top-k 5 --report      # offline, dùng model thật
python evaluation/rag/run_eval.py --qdrant --top-k 5      # đo đúng cái API trả về
python evaluation/rag/run_eval.py --max-chars 600 --overlap 80   # thử tham số chunking khác
```

Báo cáo JSON + Markdown ghi vào `evaluation/reports/`.

```powershell
python evaluation/rag/run_eval.py --compare-modes                # hybrid vs dense vs sparse
python evaluation/rag/run_eval.py --qdrant --compare-modes       # cùng bảng, trên Qdrant thật
```

**Kết quả với `multilingual-e5-base`** (top-5; Qdrant thật cho số liệu trùng với offline):

| Retrieval | Có dấu: hit@5 | Có dấu: MRR@5 | Không dấu: hit@5 | Không dấu: MRR@5 |
| --- | --- | --- | --- | --- |
| dense | 0.955 | 0.909 | 0.591 | 0.511 |
| sparse (BM25) | 1.000 | 0.917 | 1.000 | 0.913 |
| **hybrid (mặc định)** | **1.000** | **0.977** | **1.000** | 0.818 |

Dense trượt Q20 "trả góp 0%" (mục 8.2 chỉ đứng hạng 6), hybrid đưa mục này lên hạng 1.
"Không dấu" là cùng 22 câu hỏi nhưng gõ không dấu, dạng khách hay nhắn trong chat. Baseline
cũ (`knowledge_retrieval_20260922-080310.md`) chạy bằng embedder hashing giả nên không so
sánh được với bảng trên.

## Test

```powershell
python -m pytest backend/tests/unit/test_document_chunking.py backend/tests/unit/test_knowledge_api.py backend/tests/unit/test_knowledge_bm25.py -q
```

58 test: làm sạch văn bản, phân tích heading, ràng buộc kích thước chunk, lặp tiêu đề
bảng, FAQ nguyên tử, overlap, id ổn định; tokenizer BM25 (số, %, bỏ dấu), công thức IDF
khớp Qdrant, RRF; và toàn bộ endpoint (200 / 422 / 503, filter cho cả hai nhánh, 3 chế độ,
fallback khi collection cũ chưa có `bm25`, Swagger).

## Ghi chú kỹ thuật

- `backend/app/api/routes/debug.py` và `products.py` trước đây import FashionSigLIP ở mức
  module, khiến toàn bộ app (và cả test suite) không import được trên máy không có
  torch/open_clip. Đã chuyển thành import lười trong hàm, giống đúng cách
  `embedding_service.py` đang làm. Hành vi endpoint không đổi.
- Test `test_debug_endpoints.py` và `test_products_api.py` vẫn cần model thật (chúng
  assert vector 768-d có chuẩn L2 = 1) nên fail trên máy không cài torch; `tests/ai/` cũng
  không collect được vì thiếu torch. Đây là tình trạng có sẵn từ trước, không liên quan
  đến tuần 4.

## Bước tiếp theo

- Nối `KnowledgeSearchService.build_context()` vào Qwen để trả lời có trích dẫn section.
- Router phân loại câu hỏi: hỏi sản phẩm → `/search/text`, hỏi chính sách → `/search/knowledge`.
- Mở rộng bộ eval: thêm câu gõ không dấu và câu nặng con số / mã vào
  `knowledge_questions.json`. Hiện chỉ có 22 câu, nên tham số `rrf_k` / trọng số mới được
  tinh chỉnh trên một tập nhỏ.
