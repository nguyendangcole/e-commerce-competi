# Kế Hoạch Triển Khai E1b (Grounding DINO Category-Guided) Lên Swagger UI / FastAPI

> **Mục tiêu:** Đưa pipeline **E1b (Category-Guided Detection & Crop)** — phương pháp đã được chứng minh hiệu năng cao nhất trong thực nghiệm (+9.28% Top-1, +11.11% Hit@5) — lên trực tiếp các API endpoints của Swagger UI (`/search/image` và `/search/multimodal`).
> **Quyết định phạm vi (Scope Decision):** Loại bỏ E2 (SAM 2.1 Segmentation) khỏi production API do chi phí tính toán cao và giữ lại kết quả của E2 ở mức báo cáo thực nghiệm. Tập trung tối ưu hóa E1b gọn nhẹ, độ trễ thấp và có fallback an toàn.

---

## 1. Thiết Kế Luồng Xử Lý (Architectural Flow)

```
[Khách tải ảnh lên /search/image]
  + file: UploadFile (Ảnh người mẫu/feedback)
  + category (tùy chọn): "Tops" / "Bottoms" / "Full body"
  + product_type (tùy chọn): "Polo shirt" / "Jeans" / "Dress"
  + use_detection: bool = True (mặc định bật E1b)
       │
       ▼
[Backend: GroundingDINODetector]
  ├── Nếu use_detection == True:
  │     1. Prompt = build_category_prompt(product_type, category)
  │     2. Chạy Grounding DINO Tiny trên MPS / GPU / CPU
  │     3. Chọn Candidate Box tối ưu theo Category Guidance (E1b)
  │     4. Thêm đệm (Padding 10%) và Crop ảnh vật phẩm
  │     5. Encode Cropped Image ──▶ FashionSigLIP (768-d Vector)
  │
  └── Nếu use_detection == False hoặc không detect được box:
        Fallback về E0 (Encode ảnh gốc nguyên bản)
       │
       ▼
[Qdrant Search: Multi-Variant MaxSim]
  ├── search_maxsim(vector, top_k=top_k)
  └── Trả về danh sách sản phẩm Top-K + Metadata Detection (Box, Label, Score)
```

---

## 2. Chi Tiết Các File Cần Chỉnh Sửa / Bổ Sung

### 2.1. Cấu hình hệ thống (`backend/app/core/config.py`)
Thêm các biến môi trường cấu hình Grounding DINO:
```python
grounding_dino_model_id: str = "IDEA-Research/grounding-dino-tiny"
enable_image_detection: bool = True
default_detection_mode: str = "guided"  # "guided" | "generic"
detection_box_padding: float = 0.10     # 10% padding
```

### 2.2. Schema phản hồi API (`backend/app/schemas/search.py`)
Thêm thông tin detection vào `ImageSearchResponse` để hiển thị trên Swagger UI:
```python
class DetectionInfo(BaseModel):
    applied: bool = False
    mode: str = "guided"
    label: str | None = None
    confidence: float | None = None
    box: list[int] | None = None          # [x1, y1, x2, y2]
    area_ratio: float | None = None       # tỷ lệ diện tích crop / ảnh gốc
    latency_ms: float | None = None

class ImageSearchResponse(BaseModel):
    filename: str
    content_type: str
    results: list[ProductResult]
    total: int
    detection: DetectionInfo | None = None  # Thông tin E1b trả về
```

### 2.3. Quản lý phụ thuộc (`backend/app/api/dependencies.py`)
Thêm singleton lazy-loader cho Grounding DINO để không làm chậm lúc khởi động server:
```python
@lru_cache
def get_grounding_dino_detector() -> GroundingDINODetector | None:
    settings = get_settings()
    if not settings.enable_image_detection:
        return None
    from ai.multimodal.detection.grounding_dino import GroundingDINODetector
    return GroundingDINODetector(model_id=settings.grounding_dino_model_id)
```

### 2.4. Tầng dịch vụ tìm kiếm (`backend/app/services/retrieval_service.py`)
Nâng cấp hàm `search_image` và `search_multimodal`:
* Tiếp nhận tham số: `category`, `product_type`, `use_detection`.
* Nếu `use_detection=True`: chạy `detector.detect_and_crop(..., mode="guided")`.
* Encode ảnh crop và gọi `repo.search_maxsim(vector, top_k=top_k)`.
* Đóng gói `DetectionInfo` gửi về client.

### 2.5. Tầng Route Swagger UI (`backend/app/api/routes/search.py`)
Cập nhật endpoint `POST /search/image` với các trường Form rõ ràng trên Swagger UI:
* `file`: UploadFile (bắt buộc)
* `top_k`: int = 10 (1 - 50)
* `category`: Form(None, description="Target category: Tops, Bottoms, Full body, Accessories (Guides E1b crop)")
* `product_type`: Form(None, description="Specific product type: Shirt, Polo shirt, Jeans, Dress...")
* `use_detection`: bool = Form(True, description="Enable E1b Category-Guided Crop (+9% Top-1 Accuracy)")

---

## 3. Các Bước Thực Thi (Step-by-Step Implementation)

| Bước | Mô tả công việc | File liên quan |
| :--- | :--- | :--- |
| **Bước 1** | Cập nhật cấu hình và Schema API (thêm `DetectionInfo`) | `config.py`, `schemas/search.py` |
| **Bước 2** | Thêm Dependency `get_grounding_dino_detector` (Lazy singleton) | `dependencies.py` |
| **Bước 3** | Cập nhật logic `SearchService.search_image` tích hợp E1b | `retrieval_service.py` |
| **Bước 4** | Cập nhật router endpoint `POST /search/image` trên FastAPI | `routes/search.py` |
| **Bước 5** | Viết Unit Test & Test thử nghiệm thực tế qua Swagger UI | `tests/unit/test_guided_search_api.py` |

---

## 4. Kế Hoạch Sau Khi Triển Khai Xong E1b

Ngay sau khi bước 5 hoàn tất và kiểm tra Swagger UI thành công:
1. Commit toàn bộ tính năng E1b + Group A Text Benchmark trên nhánh `nguyen-week9`.
2. Chạy lệnh merge nhánh `origin/Phat-week9` (chứa Clarification Gate và Step-back của Phát) vào `nguyen-week9`.
3. Kiểm tra unit tests toàn diện và hoàn tất tuần 9!
