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

### 4.1 Tài sản có sẵn (Điều 12.5, Điều 28.1)

**Mốc phân chia:** commit `06f961b` (29/11/2026), gắn tag `tai-san-co-san`. Toàn bộ mã nguồn tính đến mốc này là **Tài sản có sẵn**: các thành viên nhóm làm trước cuộc thi và chỉ dùng làm nền kỹ thuật.

Lịch sử git của kho này bắt đầu từ 25/11/2026 vì mã nguồn được chuyển sang một kho mới. Ngày của các commit đầu tiên vì thế không phải thời điểm phát triển những phần dưới đây.

| Thành phần | Thư mục | Nguồn gốc |
|---|---|---|
| Backend API (FastAPI): chat, tìm kiếm, tra cứu chính sách, định tuyến câu hỏi | `backend/` | Đồ án môn học của các thành viên nhóm, khoảng 09–11/2026 |
| RAG trên tài liệu: chia đoạn, embedding, tìm kiếm lai BM25 + vector, reranker, bộ nhớ hội thoại | `ai/rag/`, `ingestion/`, `database/` | Đồ án môn học |
| Tìm sản phẩm bằng văn bản hoặc ảnh, phát hiện và cắt vùng trang phục | `ai/multimodal/`, `ai/vision/` | Đồ án môn học |
| Gợi ý phối đồ | `ai/recommendation/` | Đồ án môn học |
| Script nạp dữ liệu, đánh giá và kiểm thử | `scripts/`, `evaluation/`, `tests/` | Đồ án môn học |
| Storefront Next.js và theme cửa hàng: trang sản phẩm, giỏ hàng, trợ lý chat, các công cụ tra đơn, đổi trả, chọn size, phân tích màu | `apps/storefront/` | Thành viên nhóm tự viết từ khoảng 08/2026 (dự án cá nhân, chưa công bố ở đâu) |
| Sổ tay chính sách của cửa hàng giả lập "MODA" | `data/knowledge/` | Nhóm tự soạn |
| Catalogue của cửa hàng "MODA": 23 sản phẩm, ảnh sản phẩm, banner và ảnh bài viết (49 ảnh, tạo bằng công cụ AI tạo ảnh khoảng 08/2026) | `apps/storefront/data/seed/tables.json`, `apps/storefront/public/demo/img/` | Thành viên nhóm tự làm trước cuộc thi. Trong cuộc thi chỉ chuyển ảnh từ CDN cũ về tự host (WebP) |

Ngày trong dữ liệu mẫu (đơn hàng, bài viết, sổ tay chính sách) được đặt lại sang 11/2026 để demo chạy đúng thời hạn đổi trả. Đó không phải thời điểm phát triển.

### 4.2 Phần làm trong cuộc thi

Gồm mọi thay đổi sau mốc `tai-san-co-san` (xem bằng `git diff tai-san-co-san..HEAD`):

* **Bàn làm việc chung giữa AI và nhân viên:** hội thoại lưu trên server, mỗi hội thoại có đúng một chủ (AI trợ lý, nhân viên hoặc mồi nhử). Nhân viên nhận chat và trả lại cho AI; khi người đã nhận, AI không nói với khách nữa.
* **Xác minh với chính chủ:** đối chiếu tin nhắn đáng ngờ với đơn hàng, kênh chính thức và chính sách thật của cửa hàng.
* **Mồi nhử:** AI đóng vai nạn nhân để thu thập tài khoản nhận tiền và đường link lừa đảo. Nhân viên duyệt trước khi đưa vào danh sách cảnh báo.
* **Bộ dữ liệu demo** do nhóm tự thiết kế: hai khách hàng hư cấu và 16 đơn hàng mẫu khớp với các tin nhắn mẫu (`apps/storefront/scripts/seed-demo.mjs`), tin nhắn lừa đảo và tin thật tự soạn (`apps/storefront/public/demo/tin-nhan-mau.json`), tài khoản ngân hàng công ty giả lập của cửa hàng.

### 4.3 Nguồn dữ liệu (Điều 12.4)

| Dữ liệu | Dùng cho | Có trong bản demo và mã nguồn nộp |
|---|---|---|
| Bộ dữ liệu demo: khách hàng, đơn hàng, tin nhắn mẫu, tài khoản ngân hàng của cửa hàng | Bản demo | Có. Nhóm tự tạo trong cuộc thi. Người, email (`example.com`), số điện thoại (đầu số 012x đã thu hồi) và số tài khoản (bắt đầu bằng 0000) đều hư cấu |
| Catalogue và ảnh sản phẩm "MODA" (`apps/storefront/data/seed/tables.json`, `apps/storefront/public/demo/img/`) | Bản demo | Có. Tài sản có sẵn (mục 4.1) |
| Sổ tay chính sách "MODA" | Tra cứu chính sách, xác minh | Có. Nhóm tự soạn cho cửa hàng giả lập |
| Dữ liệu sản phẩm Yody, Sobie | Thử nghiệm và đánh giá nội bộ | Không |
| `catalog_sample_10.csv` | Thử nghiệm nội bộ | Không |

### 4.4 Thư viện và mô hình mã nguồn mở (Điều 28.3)

* **Frontend:** Next.js, React, Tailwind CSS, sharp, qrcode, Supabase JS (tùy chọn), MediaPipe Tasks Vision (phân tích màu ngay trong trình duyệt).
* **Backend:** FastAPI, Pydantic, Uvicorn, PyTorch, Hugging Face Transformers, OpenCLIP, Qdrant, Redis, pypdf.
* **Mô hình:** Marqo-FashionSigLIP (embedding sản phẩm), multilingual-e5-base (embedding tài liệu), bge-reranker-v2-m3 (reranker), Qwen3-1.7B (sinh câu trả lời), Grounding DINO và SAM 2 (phát hiện, cắt vùng trang phục).

Nhóm tuân thủ giấy phép của từng thư viện và mô hình.

### 4.5 Công cụ AI hỗ trợ phát triển (Điều 28.4)

* **Claude Code** (Anthropic): hỗ trợ viết mã, viết tài liệu và rà soát.
