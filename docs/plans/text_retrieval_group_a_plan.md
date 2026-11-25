# Kế Hoạch Triển Khai & Bộ Chỉ Số Đánh Giá Text Retrieval — Group A (YODY Dataset)

> **Mục tiêu:** Đánh giá năng lực biểu diễn không gian nhúng thời trang (FashionSigLIP Text-to-Product representation) và độ chính xác tìm kiếm vector trên Qdrant cho 5 kịch bản tìm kiếm trực tiếp (**Group A: S1 – S5**).
> **Dữ liệu mục tiêu (Catalog gốc):** `catalog_yody_enriched_en.csv` (Tổng cộng **1,182 SKUs** thời trang thực tế: 483 đồ Nữ, 474 đồ Nam, 214 đồ Trẻ em, 11 Unisex).
> **Quy mô Benchmark:** **250 queries** (50 queries / scenario) — đạt tỷ lệ vàng tối ưu về mặt ý nghĩa thống kê và tốc độ thực thi.

---

## 1. Phân Bổ Kịch Bản & Thiết Kế Query (Taxonomy S1 – S5 trên Catalog YODY)

Dựa trên phân phối thực tế của 1,182 SKUs trong catalog YODY, 250 queries được phân bổ cân đối như sau:

| ID | Scenario | Số lượng | Trường Metadata đối chiếu (Ground Truth) | Ví dụ Query thực tế từ YODY |
| :--- | :--- | :---: | :--- | :--- |
| **S1** | **Category Search** | 50 | `gender` + `product_type` (`category`) | *"Men's polo shirt"*, *"Women's dress"*, *"Kids T-shirt"*, *"Men's jeans"* |
| **S2** | **Attribute Search** | 50 | `product_type` + (`sleeve` / `neckline` / `fit`) | *"Long sleeves shirt"*, *"Short sleeves polo"*, *"V-neck T-shirt"* |
| **S3** | **Multi-Attribute Search** | 50 | Kết hợp $\ge 3$ thuộc tính (`gender` + `color` + `material` / `fit` + `product_type`) | *"Men's blue cotton polo shirt"*, *"Women's black slim-fit trousers"* |
| **S4** | **Color Search** | 50 | `color_family` / `color` + `product_type` | *"Navy blue polo shirt"*, *"White shirt"*, *"Light pink T-shirt"* |
| **S5** | **Material Search** | 50 | `material` (`Cotton`, `Viscose`, `Polyester`, `Nylon`, `Coffee yarn`...) + `product_type` | *"Breathable cotton T-shirt"*, *"Coffee yarn shirt"*, *"Viscose lounge set"* |
| **Tổng** | **Group A** | **250** | **Đại diện toàn diện cho kho hàng 1,182 SKUs** | |

---

## 2. Cơ Chế Xác Định Ground Truth Multi-SKU (Deterministic Labeling)

Với kho hàng 1,182 SKUs, một câu query mô tả thuộc tính sẽ khớp với một tập hợp nhiều sản phẩm ($|GT(q)| \ge 1$):

### Nguyên tắc trích xuất Ground Truth tự động
Với mỗi query $q$, tập sản phẩm đúng $GT(q)$ được trích xuất bằng thuật toán kiểm tra ràng buộc logic trực tiếp từ các cột của `catalog_yody_enriched_en.csv`:
$$GT(q) = \{ p \in \text{YODY\_Catalog} \mid \forall c_i \in C(q), \text{Match}(p, c_i) = \text{True} \}$$

* **Quy tắc không rỗng (Non-empty):** Query chỉ được sinh từ các tổ hợp thuộc tính có sản phẩm tồn tại trong catalog YODY ($|GT(q)| \ge 1$).
* **Lưu trữ chuẩn JSON (`group_a_yody_250.json`):**
  ```json
  {
    "id": "A_YODY_S3_018",
    "scenario": "S3_multi_attribute",
    "query": "men blue cotton polo shirt",
    "constraints": {
      "gender": "Men",
      "color_family": "Blue",
      "material": "Cotton",
      "product_type": "Polo shirt"
    },
    "relevant_skus": ["APM3421", "APM3450", "APM3478", "APM3512"]
  }
  ```

---

## 3. Hệ Thống 5 Chỉ Số Đánh Giá (IR Metrics)

Đánh giá được chia làm 5 chỉ số cốt lõi trong Information Retrieval:

### 3.1. Hit@K (Tỷ lệ tìm thấy sản phẩm đúng)
Tỷ lệ query có ít nhất 1 sản phẩm đúng xuất hiện trong Top-$K$:
$$\text{Hit}@K = \frac{1}{|Q|} \sum_{q \in Q} \mathbb{I}\left( |\text{Top}_K(q) \cap GT(q)| > 0 \right), \quad K \in \{1, 5, 10\}$$

### 3.2. Recall@K (Độ bao phủ sản phẩm)
Tỷ lệ sản phẩm đúng trong kho được tìm thấy trong Top-$K$:
$$\text{Recall}@K = \frac{1}{|Q|} \sum_{q \in Q} \frac{|\text{Top}_K(q) \cap GT(q)|}{|GT(q)|}, \quad K \in \{5, 10, 20\}$$

### 3.3. Precision@K (Độ chính xác danh sách)
Tỷ lệ sản phẩm đúng trên tổng số $K$ sản phẩm trả về:
$$\text{Precision}@K = \frac{1}{|Q|} \sum_{q \in Q} \frac{|\text{Top}_K(q) \cap GT(q)|}{K}, \quad K \in \{1, 5, 10\}$$

### 3.4. MRR (Mean Reciprocal Rank)
Nghịch đảo thứ hạng của sản phẩm đúng đầu tiên xuất hiện:
$$\text{MRR} = \frac{1}{|Q|} \sum_{q \in Q} \frac{1}{\text{rank}_1(q)}$$

### 3.5. nDCG@K (Normalized Discounted Cumulative Gain)
Chất lượng xếp hạng có tính đến vị trí của toàn bộ các sản phẩm đúng trong Top-$K$:
$$\text{DCG}@K = \sum_{i=1}^K \frac{rel_i}{\log_2(i + 1)}, \quad \text{nDCG}@K = \frac{\text{DCG}@K}{\text{IDCG}@K}$$

---

## 4. Kiến Trúc Pipeline Thực Thi Độc Lập

Bài test chạy trực tiếp vào không gian nhúng của FashionSigLIP và vector database Qdrant, hoàn toàn độc lập với các LLM components:

```
[catalog_yody_enriched_en.csv] (1,182 SKUs)
       │
       ▼ (Step 1: Auto Generator)
[data/evaluation/retrieval/group_a_yody_250.json] (250 Queries + Multi-SKU GT)
       │
       ▼ (Step 2: Batch Encoding)
[Text Query] ──▶ [FashionSigLIP Text Tower] ──▶ 768-d Vector
                                                       │
                                                       ▼ (Step 3: Vector Search)
[Qdrant Collection: yody_studio / products] ◀──────────┘
       │
       ▼ (Step 4: Ranking Top-20)
[evaluation/multimodal/eval_text_group_a.py]
       │
       ▼ (Step 5: Output Report)
[reports/YODY_TEXT_RETRIEVAL_GROUP_A_REPORT.md & .json]
```

---

## 5. Kế Hoạch Triển Khai & Thời Gian Dự Kiến

| Bước | Nội dung công việc | File mã nguồn / Đầu ra | Thời gian |
| :--- | :--- | :--- | :---: |
| **Bước 1** | Viết script sinh 250 queries từ `catalog_yody_enriched_en.csv` kèm Multi-SKU ground truth | `scripts/generate_yody_group_a_benchmark.py`<br>`data/evaluation/retrieval/group_a_yody_250.json` | 1 – 2 giờ |
| **Bước 2** | Viết script benchmark tính 5 chỉ số (Hit, Recall, Precision, MRR, nDCG) theo từng scenario S1–S5 | `evaluation/multimodal/eval_text_group_a.py` | 1 – 2 giờ |
| **Bước 3** | Chạy inference trên Qdrant (250 queries x Top-20 vector search) | `evaluation/reports/yody_text_group_a_results.json` | ~1 – 2 phút |
| **Bước 4** | Xuất báo cáo Markdown phân tích điểm mạnh / yếu của model giữa các scenario | `evaluation/reports/YODY_TEXT_GROUP_A_REPORT.md` | 1 giờ |

---

## 6. Các Phân Tích Chuyên Sâu (Error Analysis) Sẽ Có Trong Báo Cáo

1. **Hiệu năng theo Scenario:** Bảng đối đầu chi tiết điểm số giữa S1, S2, S3, S4, S5 để xem FashionSigLIP mạnh ở đâu (thường là S1, S4) và gặp khó khăn ở đâu (S3 - Attribute binding, S5 - Nhận diện chất liệu qua ảnh).
2. **Tác động của Distractors:** Đánh giá khi kho có 1,182 sản phẩm (rất nhiều áo polo, áo thun tương tự nhau), model có giữ được $MRR > 0.7$ hay không.
3. **Phân tích Top-5 Failed Queries:** Trích xuất 5 câu query có điểm $nDCG$ thấp nhất để tìm nguyên nhân (do thiếu thông tin ảnh hay do từ khóa chất liệu).
