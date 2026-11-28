# MODA AI — Trợ lý Mua sắm Đa phương thức (MoMo Tech Contest)

Hệ thống trợ lý mua sắm thời trang ứng dụng AI đa phương thức (**Multimodal Retrieval**, **RAG**, **Computer Vision** & **Smart Styling Recommendation**), giúp người dùng tìm kiếm sản phẩm bằng hình ảnh/ngôn ngữ tự nhiên, nhận tư vấn phối đồ và tra cứu chính sách cửa hàng theo thời gian thực.

---

## 1. Cấu trúc dự án

```text
.
├── apps/
│   └── storefront/        # Giao diện web bán hàng & trợ lý AI (Next.js)
├── backend/               # Core API service (FastAPI)
├── ai/                    # Lõi AI: RAG, Multimodal Search, Vision, Recommendation
├── database/              # Relational DB, Vector DB (Qdrant), Cache (Redis)
├── ingestion/             # Pipeline nạp dữ liệu sản phẩm & tài liệu RAG
├── data/
│   └── knowledge/         # Tài liệu kiến thức cửa hàng cho RAG
├── configs/               # Cấu hình hệ thống (YAML)
├── scripts/               # Scripts khởi tạo index & chạy môi trường dev
├── tests/                 # Unit & integration tests
├── docker-compose.yml     # Cấu hình Docker cho các service
├── Makefile               # Lệnh tự động hóa
├── pyproject.toml         # Cấu hình Python package
└── requirements.txt       # Danh sách thư viện Python
```

---

## 2. Công nghệ sử dụng

* **Frontend:** Next.js (App Router, TypeScript, Tailwind CSS)
* **Backend:** Python, FastAPI, Pydantic
* **AI & Retrieval:**
  * Multimodal Embeddings & Search (CLIP / Fashion-CLIP, Grounding DINO, SAM2)
  * RAG Pipeline (Hybrid Dense + Sparse Retrieval, Reranker, Query Router, Conversation Memory)
  * Recommendation & Styling Rules
* **Lưu trữ & Hạ tầng:** PostgreSQL / Supabase, Qdrant (Vector DB), Redis, Docker

---

## 3. Hướng dẫn chạy (Local Development)

### Backend (FastAPI)
```bash
cp .env.example .env
pip install -r requirements.txt
uvicorn backend.app.main:app --reload --port 8000
```

### Frontend (Next.js Storefront)
```bash
cd apps/storefront
cp .env.example .env.local
npm install
npm run dev
```

Hoặc chạy toàn bộ stack qua Docker Compose:
```bash
docker compose up -d
```

---

## 4. Khai báo theo Thể lệ Cuộc thi

### Tài sản có sẵn (Điều 12.5 & Điều 28.1)
* Nền tảng lõi Backend (`backend/`), module AI (`ai/rag/`, `ai/multimodal/`, `ai/recommendation/`, `ai/vision/`) và giao diện storefront nền (`apps/storefront/`) được sử dụng làm nền tảng kỹ thuật ban đầu.
* Các tính năng mới, luồng trải nghiệm người dùng và dữ liệu/cấu hình phục vụ bài toán cuộc thi được phát triển và tích hợp bổ sung trong thời gian diễn ra cuộc thi.

### Nguồn dữ liệu & Giấy phép (Điều 12.4 & Điều 28.3)
* **Dữ liệu sản phẩm & chính sách:** Dữ liệu mẫu mở (`catalog_sample_10.csv` và tài liệu chính sách giả lập `data/knowledge/so_tay_chinh_sach_moda_store.md`), không chứa dữ liệu cá nhân của người dùng thật.
* **Thư viện & Mô hình mã nguồn mở:** Tuân thủ giấy phép của từng thư viện/mô hình sử dụng (FastAPI, Next.js, Qdrant, MediaPipe, CLIP, Grounding DINO, SAM2, v.v.).

### Công cụ AI hỗ trợ phát triển (Điều 28.4)
* *(Cập nhật danh sách công cụ AI đã dùng khi nộp bài: ví dụ LLM APIs, công cụ hỗ trợ lập trình, tạo ảnh mẫu nếu có).*
