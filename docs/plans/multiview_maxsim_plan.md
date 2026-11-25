# Kế hoạch Triển khai: Multi-View Ingestion & MaxSim Retrieval (Week 8)

> **Mục tiêu nghiên cứu / Đồ án:**
> *"Liệu việc biểu diễn sản phẩm bằng nhiều góc ảnh studio (Multi-view Representation) kết hợp thuật toán Max Similarity (MaxSim) có vượt trội hơn hệ thống đơn ảnh (Single-view) truyền thống trong bài toán Consumer-to-Shop Retrieval (ảnh feedback người dùng tìm đồ studio) hay không?"*

---

## 🏛️ 1. Kiến trúc Tổng thể & Thiết kế Dữ liệu

### 1.1. Luồng hoạt động hệ thống

```
[Catalog Data (Sobie)]
├── metadata/catalog_sobie_enriched_en.csv (475 SKUs)
└── studio/ (1.4 GB, 477 SKU folders, mỗi SKU 3-6 ảnh studio)
       │
       ▼
[Ingestion Pipeline (API Swagger / CLI Script)]
  - Trích xuất toàn bộ ảnh theo SKU: {SKU: [s01.jpg, s02.jpg, s03.jpg, ...]}
  - Batch Encoding qua FashionSigLIP (768 chiều)
  - Lưu vào Qdrant: Mỗi ảnh là một Sub-point độc lập, gắn `sku` vào Payload
       │
       ▼
[Qdrant Collection: product_embeddings]
  ├── Point 1: vector(s01), payload: {sku: "10F1", view: "s01", is_primary: true}
  ├── Point 2: vector(s02), payload: {sku: "10F1", view: "s02", is_primary: false}
  └── Point 3: vector(s03), payload: {sku: "10F1", view: "s03", is_primary: false}
       │
       ▲
[Query: Ảnh Feedback khách hàng (hoặc Text mô tả)]
       │
       ▼
[MaxSim Engine: Qdrant Grouping Query]
  - client.query_points_groups(query=v_q, group_by="sku", group_size=1)
  - Qdrant quét tất cả ảnh, chọn ảnh có Cosine Similarity cao nhất cho từng SKU:
       S(q, P) = max_{i} cos(v_q, v_i)
  - Trả về Top-K sản phẩm kèm đúng góc ảnh đã chiến thắng (Winning View)!
```

---

## 📋 2. Kế hoạch Triển khai Chi tiết Từng Giai đoạn

### Giai đoạn 1: Nâng cấp Bộ Ingestion Hỗ trợ Đa ảnh (Cả Swagger UI & Script CLI)

- [x] **Task 1.1: Nâng cấp `backend/app/utils/file_extractor.py`**
  - **Hiện trạng lỗi**: Code cũ chỉ giữ ảnh đầu tiên `if sku not in image_map: image_map[sku] = saved_path` và ghi đè tên file thành `{sku}.jpg`.
  - **Nâng cấp**:
    - Nhận diện toàn bộ ảnh trong các thư mục con của ZIP: `studio/<SKU>/<SKU>_s01.jpg`.
    - Trả về mapping đa ảnh: `dict[str, list[str]]`: `{sku: [path_s01, path_s02, ...]}`.
    - Đặt tên file lưu trữ giữ nguyên góc chụp: `{sku}_{view_suffix}.jpg` để không ghi đè.

- [x] **Task 1.2: Nâng cấp Service Ingestion `backend/app/services/ingestion_service.py`**
  - Đọc và xử lý danh sách ảnh của từng sản phẩm.
  - Xử lý bộ nhớ an toàn (Memory-safe streaming): Không giữ toàn bộ file zip lớn trong RAM, giải nén theo chunk vào thư mục tạm.
  - Batching Encoder: Gom tất cả ảnh của các sản phẩm thành từng batch (ví dụ 32 ảnh) đưa qua `FashionSigLIP` để tối ưu GPU/CPU.
  - Tạo các sub-point trong Qdrant liên kết bằng `sku`.

- [x] **Task 1.3: Viết Script CLI Ingestion Nhanh `scripts/index_multiview_sobie.py`**
  - Chạy trực tiếp từ đường dẫn Desktop: `--catalog-dir /Users/nguyencolece/Desktop/sobie`.
  - Không cần zip lại, đọc trực tiếp CSV và folder `studio/`.
  - Hỗ trợ các cờ:
    - `--dry-run`: Kiểm tra cấu trúc file và số lượng ảnh hợp lệ trước khi nhúng.
    - `--limit N`: Chạy thử nghiệm trên $N$ sản phẩm đầu tiên.
    - `--recreate`: Tự động tạo mới collection sạch trong Qdrant.
  - Tích hợp thanh tiến trình `tqdm` và đo đạc thời gian nạp.

---

### Giai đoạn 2: Cài đặt Thuật toán MaxSim Retrieval

- [x] **Task 2.1: Bổ sung API MaxSim trong `database/vector/product_repository.py`**
  - Cài đặt hàm `search_maxsim()` sử dụng tính năng native của Qdrant:
    ```python
    def search_maxsim(
        self,
        query_vector: Sequence[float],
        *,
        vector_name: str | None = None,
        top_k: int = 10,
        product_filter: ProductFilter | None = None,
    ) -> list[ProductHit]:
        return self._client.query_points_groups(
            collection_name=self.collection_name,
            query=list(query_vector),
            using=vector_name or self._settings.qdrant_image_vector_name,
            query_filter=product_filter.to_qdrant() if product_filter else None,
            group_by="sku",
            group_size=1,
            limit=top_k,
            with_payload=True,
        )
    ```

- [x] **Task 2.2: Nâng cấp Schema Response `backend/app/schemas/search.py`**
  - Mở rộng model `ProductResult`:
    - `matched_image_path`: Đường dẫn góc ảnh studio thực tế đã đạt điểm cao nhất.
    - `matched_view`: Tên góc chụp khớp nhất (ví dụ: `s02`, `back`, `side`).
    - `score`: Điểm MaxSim Cosine đạt được.

- [x] **Task 2.3: Nâng cấp `RetrievalService` & Router `POST /search/image` & `/search/multimodal`**
  - Tích hợp `search_maxsim()` phòng vệ (`hasattr(repo, "search_maxsim")`).
  - Tích hợp kết quả trả về hiển thị đúng góc ảnh chiến thắng cho giao diện.

---

### Giai đoạn 3: Thiết kế Thực nghiệm Benchmark Consumer-to-Shop (C2S)

- [x] **Task 3.1: Xây dựng Bộ Dữ liệu Đánh giá từ Folder `feedback/`**
  - Quét 210 thư mục SKU trong `/Users/nguyencolece/Desktop/sobie/feedback/`.
  - Tích hợp pipeline thu thập queries tự động trong `evaluation/multimodal/eval_maxsim_vs_single.py`.

- [x] **Task 3.2: Viết Script Benchmark Đối Đầu `evaluation/multimodal/eval_maxsim_vs_single.py`**
  - **Phương án A (Baseline)**: Hệ thống đơn ảnh (chỉ lấy ảnh `s01` / `is_primary=True` làm đại diện).
  - **Phương án B (Proposed - MaxSim)**: Hệ thống đa ảnh studio (dùng toàn bộ góc ảnh + MaxSim).
  - Đo đạc các chỉ số bắt buộc:
    - **Hit@1 (Micro Recall@1)**: Ảnh feedback có tìm trúng ngay sản phẩm ở Top 1?
    - **Recall@3, Recall@5**: Tỷ lệ tìm thấy sản phẩm trong Top 3, Top 5.
    - **Macro Recall@K**: Đo độ đồng đều trên các SKU test.
    - **MRR@5 (Mean Reciprocal Rank)**: Điểm xếp hạng trung bình.
    - **Latency (ms/query)**: So sánh thời gian truy vấn giữa Single-view và MaxSim.

- [x] **Task 3.3: Xuất Báo cáo Thực nghiệm Tự động**
  - Xuất bảng Markdown và JSON lưu tại: `evaluation/reports/maxsim_c2s_benchmark_report.md` và `.json`.
  - Phân tích chi tiết các case MaxSim vượt trội và phân bổ góc ảnh chiến thắng (Winning Views).

---

## 📊 3. Báo cáo Kết quả Thực nghiệm Thực tế (C2S Benchmark trên Sobie Dataset)

*Thực nghiệm đối đầu trên 527 ảnh feedback khách hàng đối chiếu 475 sản phẩm (3,224 ảnh studio)*:

| Tiêu chí | Baseline: Single-view (`s01` duy nhất) | Proposed: Multi-view MaxSim | Kết quả Thực nghiệm & Ý nghĩa |
| :--- | :---: | :---: | :--- |
| **Số ảnh catalog trung bình / SKU** | 1 ảnh | 6.79 ảnh (3 – 18 ảnh) | Đạt độ phủ toàn diện mọi góc chụp |
| **Micro Hit@1 (Top 1 Accuracy)** | 30.93% | **34.91%** | **+3.98% tuyệt đối (+12.9% relative)** |
| **Macro Hit@1 (Coverage per SKU)** | 46.19% | **55.24%** | **+9.05% tuyệt đối (+19.6% relative)** |
| **MRR@5** | 0.4048 | **0.4191** | **+0.0143 (+3.5% relative)** |
| **nDCG@5** | 0.4427 | **0.4481** | **+0.0054** |
| **Độ trễ trung bình (Latency)** | 14.26 ms | **10.15 ms** | Cực nhanh nhờ Qdrant C++ grouping |
| **Tỷ lệ góc phụ chiến thắng** | 0% (chỉ có s01) | **81.7%** (`s02..s09`) | **Minh chứng rõ ràng cho giá trị của đa ảnh** |
| **Khả năng giải thích (Explainability)** | Chỉ trả về ảnh chính | **Báo rõ góc ảnh khớp nhất** | `matched_image_path` & `matched_view` |

---

## 🎯 4. Lộ trình Thực hiện theo Thứ tự Ưu tiên (Action Order)

```
Bước 1: Viết script `scripts/index_multiview_sobie.py` & Ingest toàn bộ dataset Sobie vào Qdrant.
Bước 2: Cài đặt thuật toán MaxSim (`search_maxsim` với Qdrant `group_by="sku"`).
Bước 3: Nâng cấp nút Bulk Ingest trên API / Swagger UI để tương thích với ZIP nhiều ảnh.
Bước 4: Viết script benchmark `eval_maxsim_vs_single.py` và chạy trên 212 folder feedback.
Bước 5: Xuất báo cáo số liệu hoàn chỉnh cho Week 8.
```
