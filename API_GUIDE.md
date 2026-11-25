# 📖 HƯỚNG DẪN SỬ DỤNG VÀ TEST API RETAIL SYSTEM

Tài liệu này hướng dẫn chi tiết cách khởi chạy, nhập dữ liệu sản phẩm (Ingestion), tìm kiếm đa phương thức (Multimodal Vector Search) và tư vấn mua sắm với AI Assistant (Qwen LLM) thông qua giao diện **Swagger UI**, **cURL** hoặc **Postman**.

---

## 🚀 1. Khởi Chạy Hệ Thống

Trước khi test API, đảm bảo Docker containers đang chạy:

```bash
# Khởi động toàn bộ dịch vụ (Backend FastAPI + Qdrant Vector DB)
docker compose up -d

# Xem log Backend
docker compose logs -f backend
```

- **Swagger UI (FastAPI Docs):** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Qdrant Dashboard:** [http://localhost:6333/dashboard](http://localhost:6333/dashboard)
- **API Base URL:** `http://localhost:8000/api/v1`

---

## 📥 2. API Nhập Sản Phẩm (Product Ingestion)

Endpoint này dùng để nhập từng sản phẩm vào cơ sở dữ liệu vector Qdrant.
Hệ thống sử dụng model **`Marqo/marqo-fashionSigLIP`** để:
- Mã hoá mô tả (`description`) thành vector `fashion_text` (768 chiều).
- Mã hoá file ảnh (`image`) thành vector `image` (768 chiều).
- Lưu trữ toàn bộ metadata sản phẩm (`payload` bao gồm cả `description` và `product_name` làm ngữ cảnh cho LLM) vào Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/products/ingest`
- **Content-Type:** `multipart/form-data`

### Các tham số truyền vào:

| Tham số | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `image` | File (`.jpg`, `.png`, `.webp`) | **Có** | File hình ảnh thực tế của sản phẩm. |
| `description` | Text | Không | Mô tả thời trang để mã hoá text vector (nếu để trống, hệ thống tự lấy `description` trong JSON payload). |
| `payload` | Text (JSON String) | **Có** | Chuỗi JSON chứa đầy đủ các trường thông tin metadata sản phẩm. |
| `id` | Integer / UUID | Không | ID tuỳ chọn cho điểm vector trong Qdrant (mặc định tự sinh ngẫu nhiên theo article_id). |

---

### 📝 Cấu trúc chuẩn của JSON `payload`:

```json
{
  "sku": "SP02999",
  "article_id": "942506001",
  "product_name": "Honey PU dress",
  "product_type": "Dress",
  "category": "Full body",
  "gender": "Women",
  "color_family": "Black",
  "pattern": "Solid",
  "material": "Faux leather",
  "fit": null,
  "season": "All season",
  "description": "Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined.",
  "image_path": "anh_san_pham/SP02999.jpg"
}
```

---

### 💻 Cách test trên Swagger UI:
1. Mở [http://localhost:8000/docs](http://localhost:8000/docs).
2. Tìm mục **`Products & Catalog Ingestion`** -> chọn `POST /api/v1/products/ingest`.
3. Bấm **"Try it out"**.
4. Chọn file ảnh ở ô **`image`**.
5. Nhập mô tả vào ô **`description`** hoặc dán JSON vào ô **`payload`**.
6. Bấm **"Execute"**.

---

## 🔍 3. API Tìm Kiếm Bằng Văn Bản (Text Search)

Hệ thống sử dụng cơ chế **Pure Multimodal Semantic Vector Search**: Câu truy vấn dạng tự nhiên của người dùng được mã hoá trực tiếp qua `FashionSigLIP` và so khớp Cosine Similarity với vector mô tả `fashion_text` của các sản phẩm trong Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/text`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "I am looking for a short black leather dress with a belt for women",
  "top_k": 5
}
```

### 💻 Cách test bằng cURL:
```bash
curl -X POST "http://localhost:8000/api/v1/search/text" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "I am looking for a short black leather dress with a belt for women",
    "top_k": 5
  }'
```

### Response mẫu (`200 OK`):
```json
{
  "query": "I am looking for a short black leather dress with a belt for women",
  "results": [
    {
      "product_id": "SP02999",
      "article_id": "942506001",
      "name": "Honey PU dress",
      "product_type": "Dress",
      "color": "Black",
      "target_group": "Women",
      "image_path": "anh_san_pham/SP02999.jpg",
      "score": 0.6302,
      "description": "Short dress in imitation leather with a round neckline, concealed press-studs down the front, short, wide sleeves and a seam with a detachable tie belt under the bust. Unlined."
    }
  ],
  "total": 1
}
```

---

## 🤖 4. API Tư Vấn Mua Sắm & Chat AI (End-to-End Chat Assistant)

Luồng xử lý một câu hỏi (LLM mặc định: `Qwen/Qwen3-1.7B`):

1. **Routing + Multi-Query**: một lần gọi Qwen trả về JSON gồm `route` (`product` | `policy` | `mixed` | `chitchat`) và các câu truy vấn viết lại: tiếng Anh cho catalog (FashionSigLIP chỉ hiểu tiếng Anh), tiếng Việt cho sổ tay chính sách. Nếu JSON lỗi, hệ thống chuyển sang routing bằng từ khóa.
2. **RAG-Fusion**: tìm kiếm với từng câu truy vấn (sản phẩm qua `FashionSigLIP`, chính sách qua knowledge base), rồi gộp các danh sách bằng RRF. Chỉ nhánh mà `route` yêu cầu mới chạy.
3. Qwen sinh câu trả lời chỉ dựa trên sản phẩm và đoạn chính sách tìm được, trích dẫn đoạn chính sách dạng `[n]` (tương ứng `sources[n-1]`).

Chọn cách lập plan bằng `RAG_QUERY_PLANNER`:
- `hybrid`: semantic router chọn route, Qwen chỉ viết câu truy vấn (Multi-Query) cho nhánh cần tìm; chitchat không gọi LLM. `plan.planner` = `"semantic+llm"`.
- `llm`: Qwen làm cả routing lẫn viết câu truy vấn (luồng mô tả ở trên).
- `semantic` / `rules`: chỉ routing, tìm bằng đúng câu khách gõ, không gọi LLM.

Giữ routing nhưng bỏ Multi-Query bằng `RAG_MULTI_QUERY_COUNT=0`.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/chat`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "Váy da đen ngắn có thắt lưng, mua online đổi trả được không?",
  "top_k": 3
}
```

### Response mẫu (`200 OK`):
```json
{
  "query": "Váy da đen ngắn có thắt lưng, mua online đổi trả được không?",
  "answer": "Honey PU dress (SP02999) là váy ngắn màu đen chất liệu da PU, có thắt lưng... Đơn mua online được đổi trả theo quy định ở mục 2.6 [1].",
  "plan": {
    "route": "mixed",
    "planner": "llm",
    "product_queries": ["short black leather dress with a belt", "black faux leather mini dress with belt"],
    "policy_queries": ["Váy da đen ngắn có thắt lưng, mua online đổi trả được không?", "Chính sách đổi trả đơn hàng online"]
  },
  "products": [
    {
      "product_id": "SP02999",
      "name": "Honey PU dress",
      "product_type": "Dress",
      "color": "Black",
      "material": null,
      "image_path": "anh_san_pham/SP02999.jpg",
      "score": 0.0325
    }
  ],
  "sources": [
    {
      "chunk_id": "moda-policy::2.6#0",
      "section_id": "2.6",
      "breadcrumb": "Sổ tay chính sách > 2. Chính sách đổi trả và hoàn tiền > 2.6 Đổi trả đơn hàng mua online",
      "content": "...",
      "score": 0.0331
    }
  ]
}
```

`score` của sản phẩm và của `sources` là điểm RRF khi có nhiều câu truy vấn được gộp (khoảng 0.01–0.05), không phải cosine.

---

## 🧪 5. API Sinh Câu Trả Lời LLM Độc Lập (Standalone LLM Generation)

Dành cho việc test/debug prompt và năng lực sinh câu trả lời của Qwen độc lập mà không bắt buộc phải gọi database vector Qdrant.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/chat/generate`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "I want a warm winter coat",
  "products": [
    {
      "sku": "SP00100",
      "name": "Puffer Winter Jacket",
      "product_type": "Jacket",
      "color": "Navy",
      "material": "Down & Polyester",
      "season": "Winter",
      "description": "Thick warm water-repellent winter jacket."
    }
  ]
}
```

---

## 🖼️ 6. API Tìm Kiếm Bằng Hình Ảnh (Image Search)

Cho phép người dùng tải lên 1 tấm ảnh trang phục bất kỳ để tìm các sản phẩm thời trang tương đồng về kiểu dáng, màu sắc, hoa văn trong database.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/image`
- **Content-Type:** `multipart/form-data`

---

## 🔀 7. API Tìm Kiếm Kết Hợp Ảnh + Văn Bản (Hybrid Search)

Cho phép truy vấn bằng **ảnh, văn bản, hoặc cả hai** — ví dụ "giống chiếc này nhưng màu đen".

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/multimodal`
- **Content-Type:** `multipart/form-data`

### Các tham số:

| Tham số | Kiểu | Mô tả |
| :--- | :--- | :--- |
| `file` | File | Ảnh truy vấn (tuỳ chọn) |
| `query` | Text | Câu truy vấn hoặc mệnh đề chỉnh sửa (tuỳ chọn) |
| `mode` | Text | `blend` (mặc định) / `auto` / `rrf` / `weighted` |
| `alpha` | Float | Trọng số ảnh (tuỳ chọn, 0..1). Để trống sẽ do LLM (Qwen) tự tính! |
| `color`, `product_type`, `gender` | Text | Bộ lọc payload chính xác |
| `top_k` | Int | 1..50 |

**LLM alpha trong `mode=auto` hoặc `mode=blend`:** Rule nhanh vẫn chọn `blend` hoặc `rrf`
khi dùng `auto`. Với mọi truy vấn ảnh + text có mode cuối là `blend`, Qwen sẽ trả về alpha
khi `MULTIMODAL_LLM_ALPHA_ENABLED=true` và client không truyền alpha. Giá trị bị giới hạn
trong `0.25..0.85`; lỗi/đầu ra sai sẽ quay về alpha mặc định `0.6`. Response có thêm
`alpha_source` là `llm`, `default`, hoặc `request` để giải thích kết quả.
Phải có ít nhất một trong `file` hoặc `query`, nếu không trả `400 empty_query`.

### 💻 Cách test bằng cURL:
```bash
curl -X POST "http://localhost:8000/api/v1/search/multimodal"   -F "file=@anh_san_pham/SP00009.jpg"   -F "query=but in black"   -F "mode=rrf" -F "top_k=5"
```

### Response mẫu (`200 OK`):
```json
{
  "query": "but in black",
  "has_image": true,
  "mode": "rrf",
  "filter_relaxed": false,
  "results": [ { "product_id": "SP00004", "name": "Spearmint shorts", "score": 0.0325 } ],
  "evidence": [
    { "product_id": "SP00004", "fused_score": 0.0325,
      "ranks": { "image": 2, "text": 7 }, "scores": { "image": 0.81, "text": 0.24 } }
  ],
  "total": 1
}
```

`evidence[]` cho biết mỗi sản phẩm đứng hạng mấy ở từng nhánh. **Không so sánh** `scores.image`
với `scores.text` — hai modality khác thang đo (chi tiết: `docs/architecture/multimodal_retrieval.md`).

---

## 📚 8. API Tra Cứu Chính Sách Cửa Hàng (Knowledge Base / RAG)

Tìm kiếm ngữ nghĩa trên **sổ tay chính sách & dịch vụ khách hàng** (đổi trả, bảo hành, giặt ủi, sửa đồ, bảo quản, chọn size, giao hàng, thành viên, FAQ) đã được chunk và index vào collection `knowledge_chunks`.

Khác với `/search/text` (dùng `FashionSigLIP` cho sản phẩm), endpoint này dùng text encoder đa ngữ `intfloat/multilingual-e5-base` vì nội dung là văn bản tiếng Việt dài và bảng biểu.

### Thông tin Endpoint:
- **Method:** `POST`
- **Path:** `/api/v1/search/knowledge`
- **Content-Type:** `application/json`

### Request Body:
```json
{
  "query": "Hàng giảm giá có được đổi trả không?",
  "top_k": 5
}
```

Tham số lọc tuỳ chọn: `doc_id`, `doc_type`, `section_id`, `content_types` (`text` | `table` | `list` | `faq`), `score_threshold`.

### Response mẫu (`200 OK`):
```json
{
  "query": "Hàng giảm giá có được đổi trả không?",
  "results": [
    {
      "chunk_id": "moda-policy-v1::2.1#0",
      "doc_id": "moda-policy-v1",
      "section_id": "2.1",
      "section_title": "Thời hạn đổi trả",
      "breadcrumb": "Sổ tay chính sách > 2. Chính sách đổi trả và hoàn tiền > 2.1 Thời hạn đổi trả",
      "content_type": "table",
      "content": "| Hàng giảm giá dưới 50% | 14 ngày | Chỉ đổi (size / màu / sản phẩm khác), không hoàn tiền |",
      "score": 0.8612,
      "char_count": 732
    }
  ],
  "total": 1,
  "collection": "knowledge_chunks"
}
```

### Nạp dữ liệu trước khi tra cứu:
```bash
python scripts/init_qdrant.py --knowledge
python scripts/index_knowledge.py
```

Chi tiết chiến lược chunking: `docs/architecture/rag_pipeline.md`.

---

## 🔬 9. API Kiểm Tra Vector AI (Diagnostics & Debug)

- **Vector Text:** `POST /api/v1/debug/embeddings/text`
- **Vector Ảnh:** `POST /api/v1/debug/embeddings/image`

---

## 🛠️ 10. Dữ Liệu Mẫu Để Test Nhanh

Trong thư mục gốc có sẵn file:
- `catalog_sample_10.csv`
