# 📖 HƯỚNG DẪN CHẠY HỆ THỐNG (RETAIL SYSTEM AI)

Tài liệu hướng dẫn khởi chạy nhanh hệ thống **Fashion Retail AI Assistant** bao gồm **FastAPI Backend**, **Swagger UI**, và **Qdrant Vector Database**.

---

## 🎯 1. Mục Đích & Thành Phần Hệ Thống

| Thành phần | Công nghệ | Mục đích |
| :--- | :--- | :--- |
| **Multimodal AI** | `Marqo/marqo-fashionSigLIP` | Trích xuất vector đặc trưng 768 chiều cho Text & Image, phục vụ tìm kiếm tương đồng (Cosine). |
| **Backend API** | FastAPI (Python) | Cung cấp RESTful API phục vụ tìm kiếm, gợi ý sản phẩm, RAG và chẩn đoán AI. |
| **Swagger UI** | OpenAPI / Swagger | Giao diện trực quan để xem tài liệu API và test trực tiếp các endpoint. |
| **Vector Database** | Qdrant | Lưu trữ và tìm kiếm vector đặc trưng đa phương thức (Multimodal Embeddings). |
| **Qdrant Dashboard** | Web UI Qdrant | Giao diện trực quan kiểm tra collections, vector points và payload. |

---

## 🚀 2. Cách Chạy Nhanh Bằng Docker (Khuyên Dùng Cho Cả Nhóm)

Chỉ với **1 lệnh duy nhất**, toàn bộ hệ thống gồm Backend API và Qdrant sẽ tự động được khởi chạy.

### Bước 1: Khởi động hệ thống
Mở terminal tại thư mục gốc của dự án và chạy:
```bash
docker compose up -d
```
*(Nếu vừa sửa code/dependencies hoặc lần đầu chạy, thêm cờ `--build`: `docker compose up --build -d`)*

> [!NOTE]
> **Cơ chế Hugging Face Cache:**
> Lần đầu khởi động, mô hình `Marqo/marqo-fashionSigLIP` (~860MB) sẽ được tải tự động từ Hugging Face Hub và lưu vào Docker volume `hf_cache`. Các lần khởi động sau sẽ nạp trực tiếp từ volume này trong vài giây mà không cần tải lại!

### Bước 2: Kiểm tra trạng thái containers
```bash
docker compose ps
```

### Bước 3: Xem log theo thời gian thực (Real-time logs)
```bash
docker compose logs -f
```

### Bước 4: Dừng hệ thống khi không sử dụng
```bash
docker compose down
```

---

## 🌐 3. Các Đường Dẫn Truy Cập Quan Trọng

Sau khi khởi động hệ thống, mở trình duyệt để truy cập:

| Trang / Giao diện | Địa chỉ URL | Chức năng |
| :--- | :--- | :--- |
| **Swagger UI** | [http://localhost:8000/docs](http://localhost:8000/docs) | Thử nghiệm các API Health, Search và Debug Embedding (Text & Image) |
| **ReDoc** | [http://localhost:8000/redoc](http://localhost:8000/redoc) | Xem tài liệu API chuẩn ReDoc |
| **Health Check API** | [http://localhost:8000/health](http://localhost:8000/health) | Kiểm tra nhanh trạng thái server (`{"status":"ok"}`) |
| **Qdrant Dashboard** | [http://localhost:6333/dashboard](http://localhost:6333/dashboard) | Giao diện quản lý Vector Collections của Qdrant |

---

## 🔎 4. Các API Tìm Kiếm (AI-16 → AI-18)

| Endpoint | Mô tả | Trạng thái |
| :--- | :--- | :--- |
| `POST /api/v1/query/understand` | Tách query thành `semantic_query / category / color / gender` | Hoạt động ngay (rule-based; tự chuyển sang LLM khi Person 1 cắm vào) |
| `POST /api/v1/search/text` | Text → hiểu query → filter + embedding → Qdrant `text_vector` | Đã kết nối với `MultimodalEmbeddingService` |
| `POST /api/v1/search/image` | Upload ảnh (JPEG/PNG/WebP ≤ 5MB) → embedding → Qdrant `image_vector` | Đã kết nối với `MultimodalEmbeddingService` |

Ví dụ gọi API bằng curl:
```bash
curl -X POST http://localhost:8000/api/v1/query/understand -H "content-type: application/json" -d '{"query":"red dress for women"}'
curl -X POST http://localhost:8000/api/v1/search/text -H "content-type: application/json" -d '{"query":"red dress for women","top_k":5}'
curl -X POST http://localhost:8000/api/v1/search/image -F "file=@sample.jpg" -F "top_k=5"
```

---

## 🧠 5. Thử Nghiệm Multimodal Embedding Service (AI Diagnostics)

### 🔹 Cách 1: Test qua Swagger UI
1. Mở [http://localhost:8000/docs](http://localhost:8000/docs).
2. Tìm nhóm **Debug / AI Diagnostics**:
   - `POST /api/v1/debug/embedding/text`: Nhập text (ví dụ: `"black leather jacket"`), bấm **Execute** để xem vector dimension (768), chuẩn hoá $L_2$ norm (~1.0), thiết bị tính toán.
   - `POST /api/v1/debug/embedding/image`: Chọn 1 file ảnh (JPG/PNG), bấm **Execute** để xem vector đặc trưng của ảnh.

### 🔹 Cách 2: Sử dụng trực tiếp trong Python Code
```python
from ai.multimodal.encoders import get_embedding_service
from PIL import Image

# Nạp service (Singleton)
service = get_embedding_service()

# 1. Trích xuất đặc trưng văn bản
text_vec = service.encode_text("black oversized cotton t-shirt")
print(f"Dimension: {service.dimension}, Vector length: {len(text_vec)}")

# 2. Trích xuất đặc trưng hình ảnh
img = Image.open("path/to/fashion_item.jpg")
img_vec = service.encode_image(img)

# 3. Tính độ tương đồng ngữ nghĩa (Cosine Similarity)
similarity = service.compute_similarity(text_vec, img_vec)
print(f"Cosine Similarity: {similarity:.4f}")
```

---

## 🛠️ 6. Các Script Tiện Ích Đã Thiết Lập Sẵn

### 🔹 Khởi tạo Collection trên Qdrant:
Tự động tạo collection `product_embeddings` với 2 named vectors (`image_vector`, `text_vector` - 768 chiều, Cosine distance):
```bash
python scripts/init_qdrant.py
```

### 🔹 Kiểm tra kết nối Qdrant:
```bash
python scripts/check_qdrant.py
```

### 🔹 Index sản phẩm vào Qdrant:
```bash
python scripts/index_products.py --csv <đường dẫn catalog_final.csv> --images-root <thư mục chứa anh_san_pham/>
```

### 🔹 Chạy toàn bộ Unit Tests & Smoke Tests:
```bash
pytest -v
```

---

## 💻 7. Cách Chạy Thủ Công Trên Máy (Native Local Development)

1. **Bật riêng Qdrant qua Docker:**
   ```bash
   docker compose up -d qdrant
   ```

2. **Cài đặt thư viện Python:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Chạy Backend với tính năng Auto-Reload:**
   ```bash
   ./scripts/run_dev.sh
   # Hoặc: python -m uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
   ```

> [!TIP]
> - **Apple Silicon (Mac M1/M2/M3/M4)**: Khi chạy Native, hệ thống tự động tận dụng **MPS** GPU backend để tăng tốc độ inference.
> - **Windows/Linux NVIDIA GPU**: Tự động nhận diện và chạy bằng **CUDA**.
> - **Docker Environment**: Tự động fallback an toàn về **CPU**.
