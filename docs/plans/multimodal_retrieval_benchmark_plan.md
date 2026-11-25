# Kế Hoạch Thực Nghiệm Toàn Diện Multimodal Retrieval (160 Queries Scale-Up)

> **Mục tiêu nghiên cứu:** Mở rộng quy mô đánh giá năng lực của hệ thống tìm kiếm đa phương thức (Composed Image Retrieval — CIR) khi khách hàng kết hợp **Ảnh tham chiếu (Reference Image)** và **Văn bản tiếng Anh (English Text Query)** trên toàn bộ catalog thời trang YODY (**1.185 SKUs**, 3.478 vector points).  
> **Kế thừa từ Pilot:** Sau khi hoàn thành kiểm chứng kỹ thuật trên 40 queries Pilot, kế hoạch này chính thức mở rộng quy mô lên **160 queries (40 queries/scenario)**, chuẩn hóa toàn bộ các phát hiện về đánh đổi $MSR/PSR$, loại bỏ các baseline đơn phương thức ($E_0, E_1$) khỏi bảng so sánh chính, và xử lý giới hạn phi tuyến tính (*non-linear manifold*).

---

## 1. Lưu Trữ & Nơi Tạo Query (Dataset Storage & Generation)

Toàn bộ truy vấn, nhãn mục tiêu và ảnh phục vụ thực nghiệm được sinh bằng script tự động và lưu trữ cố định tại:

* **Script sinh dữ liệu:** `scripts/generate_yody_multimodal_benchmark_160.py`
* **File JSON chuẩn cấu trúc:** `data/evaluation/retrieval/multimodal_benchmark_yody_160.json`
* **File CSV phục vụ rà soát:** `data/evaluation/retrieval/multimodal_benchmark_yody_160.csv`
* **Thư mục lưu trữ ảnh tham chiếu:** `data/evaluation/retrieval/multimodal_benchmark_images_160/`

### Quy chuẩn Query tiếng Anh (100% English Natural Language)
* Toàn bộ câu truy vấn văn bản đều dùng **tiếng Anh tự nhiên (English customer shopping queries)**.
* **Tuân thủ Zero Lexical Leakage:** Tuyệt đối không chứa mã SKU (như `APM7440`), không chứa `article_id`, không chứa tên file hệ thống hay các từ khóa mã hóa nội bộ.

---

## 2. Thiết Kế 4 Kịch Bản Đánh Giá (40 Queries x 4 = 160 Queries)

Benchmark phân tách rạch ròi loại ảnh đầu vào và mục đích kiểm thử cho 4 kịch bản:

```mermaid
flowchart TD
    UserQuery["User Input: Reference Image + English Text"] --> Router{"Scenario Classifier"}
    
    Router -->|"M1: Target Grounding (40Q)<br/>[Ảnh Model Full Outfit]"| M1_Pipe["Grounding DINO Object Crop<br/>+ FashionSigLIP Image Search"]
    Router -->|"M2: Attribute Modification (40Q)<br/>[Ảnh Studio 1 Sản Phẩm]"| M2_Pipe["Vector Blend: α = 0.70 - 0.85<br/>(Color, Pattern, Material Shift)"]
    Router -->|"M3: Attribute Preservation (40Q)<br/>[Ảnh Studio 1 Sản Phẩm]"| M3_Pipe["Vector Blend: α = 0.50 - 0.70<br/>(Cross-category / Gender Transfer)"]
    Router -->|"M4: Multi-Constraint (40Q)<br/>[Ảnh Studio 1 Sản Phẩm]"| M4_Pipe["Vector Blend (α = 0.35 - 0.50)<br/>+ Payload Metadata Filter"]
```

### Bảng Phân Bổ 160 Queries Chi Tiết

| Kịch Bản | Số Lượng | Loại Ảnh Đầu Vào | Bản Chất Yêu Cầu Text (English) | Tiêu Chí Đo Lường Chính |
| :---: | :---: | :--- | :--- | :--- |
| **$M_1$: Target Grounding** | **40 Queries** | **Ảnh người mẫu (Model photo)** mặc set đồ hoàn chỉnh (áo, quần, phụ kiện). | Định vị vật phẩm muốn tìm mà không thay đổi thuộc tính: *"Find the black hooded windbreaker jacket the model is wearing"*. | Khả năng tách lọc vật thể của DINO + MaxSim image matching. |
| **$M_2$: Attribute Modification** | **40 Queries** | **Ảnh studio sản phẩm (Garment shot)** cô lập trên nền trung tính. | Biến đổi 1 thuộc tính cục bộ (màu sắc, họa tiết): *"Find a similar men's polo shirt but in blue color"*. | **MSR@5** (đổi đúng màu) & **PSR@5** (giữ phom áo polo). |
| **$M_3$: Attribute Preservation** | **40 Queries** | **Ảnh studio sản phẩm (Garment shot)** cô lập trên nền trung tính. | Bảo toàn họa tiết/chất liệu nhưng đổi kiểu dáng hoặc giới tính: *"Same fabric and collar style but for women"*. | Độ cân bằng giữa giữ nét đặc trưng gốc và chuyển dịch phom mới. |
| **$M_4$: Multi-Constraint** | **40 Queries** | **Ảnh studio sản phẩm (Garment shot)** cô lập trên nền trung tính. | Biến đổi đồng thời 2-3 thuộc tính: *"Make it navy blue, short sleeve, relaxed fit, without hood"*. | Năng lực điều hướng đa chiều trong không gian vector. |

---

## 3. Ma Trận Các Chiến Lược Dung Hợp So Sánh ($E_1 \rightarrow E_5$)

> [!NOTE]
> **Quyết định kế thừa từ Pilot:** Loại bỏ hoàn toàn các baseline đơn phương thức ($E_0$ Image-only và $E_1$ Text-only cũ). Đánh số lại 5 pipeline thực nghiệm từ $E_1$ đến $E_5$ tập trung hoàn toàn vào các chiến lược dung hợp đa phương thức (*Multimodal Fusion Strategies*):

```
                                  MULTIMODAL FUSION ARCHITECTURES
                                                 │
            ┌────────────────────────────────────┴────────────────────────────────────┐
            ▼                                                                         ▼
     [LATE FUSION]                                                             [EARLY / VECTOR FUSION]
   (Score / Rank Level)                                                       (Representation Level)
            │                                                                         │
    ┌───────┴───────┐                                                         ┌───────┴───────┐
    ▼               ▼                                                         ▼               ▼
   E1: Weighted    E2: RRF                                                   E3: Fixed α=0.5 E4: Fixed α=0.7
   (Min-Max Norm)  (Scale-invariant)                                                         │
                                                                                             ▼
                                                                                      E5: Dynamic α
                                                                                      (LLM Qwen Guided)
```

1. **$E_1$: Weighted Score Fusion:** Chạy 2 nhánh riêng biệt (Image search & Text search), chuẩn hóa Min-Max score rồi cộng có trọng số.
2. **$E_2$: RRF (Reciprocal Rank Fusion):** Dung hợp ở mức thứ hạng, triệt tiêu khoảng cách thang điểm giữa Text và Image.
3. **$E_3$: Vector Blend Cố Định ($\alpha = 0.5$):** Cộng vector truy vấn theo tỷ lệ cân bằng 50% ảnh : 50% chữ.
4. **$E_4$: Vector Blend Cố Định ($\alpha = 0.7$):** Cộng vector thiên về giữ phom ảnh gốc (70% ảnh : 30% chữ).
5. **$E_5$: Vector Blend Dynamic $\alpha$ (Mô hình Đề xuất cốt lõi):**
   * Sử dụng LLM (`Qwen-1.7B`) phân tích ngữ nghĩa của câu lệnh tiếng Anh.
   * Tự động điều chỉnh $\alpha \in [0.25, 0.85]$ tùy theo mức độ can thiệp vào ảnh gốc.

---

## 4. Hệ Thống Metrics & Xử Lý "Nghịch Lý Hit@K"

### 4.1. Bộ Chỉ Số Đánh Giá Chuẩn
* **Chỉ số trải nghiệm thương mại (Primary Commercial Metrics):**
  * $\text{MSR@5}$ (Modification Satisfaction Rate): Tỷ lệ sản phẩm Top-5 đổi đúng màu/thuộc tính khách yêu cầu.
  * $\text{PSR@5}$ (Preservation Satisfaction Rate): Tỷ lệ sản phẩm Top-5 giữ đúng phom dáng/danh mục ảnh gốc.
* **Chỉ số truy xuất định danh (Secondary Strict Metrics):**
  * $\text{Hit@1, Hit@5, Hit@10}$: Tỷ lệ xuất hiện mã target ấn định trong đề thi.
  * $\text{MRR@10}$: Vị trí xuất hiện trung bình của target SKU.

### 4.2. Khung Giải Thích Nghịch Lý Hit@K (Single-Target Penalty vs. Catalog Variety)
* Trong catalog YODY có hàng chục mẫu áo cùng màu/cùng phom thay thế hoàn hảo cho nhau (ví dụ: `APM7003`, `APM3635`, `APM7434` đều là áo polo nam cộc tay màu xanh).
* Khi benchmark chỉ ấn định 1 mã duy nhất (`APM7441`), AI tìm ra 3 mã xanh cực đẹp khác sẽ bị tính là trượt $\text{Hit@5} = 0\%$.
* **Quy chuẩn đánh giá:** Báo cáo sẽ đặt trọng tâm vào $\text{MSR@5} \ge 60\%$ và $\text{PSR@5} \ge 67.5\%$ làm thước đo độ hài lòng thực tế của khách hàng, giải thích rõ Hit@K bị phạt bởi tính chất *One-to-Many Substitutability*.

---

## 5. Giới Hạn Toán Học & Kế Hoạch Nâng Cấp Phase 2

1. **Hạn chế Non-linear Manifold của SigLIP:** Phép cộng tuyến tính $\alpha \mathbf{v}_{\text{img}} + (1-\alpha) \mathbf{v}_{\text{txt}}$ chỉ là xấp xỉ bậc 1.
2. **Kế hoạch mở rộng kỹ thuật (Phase 2 Roadmap):**
   * **$E_6$ Hybrid Dynamic Vector Blend + Hard Payload Filter:** Kết hợp LLM bóc tách `product_filter` (color='blue', category='polo') để lọc cứng trên Qdrant kết hợp Vector Search.
   * **Learned Combiner MLP:** Huấn luyện mạng nơ-ron nhỏ để học phép hoán đổi thuộc tính phi tuyến tính.

---

## 6. Lộ Trình Thực Thi 4 Bước (Execution Roadmap)

```mermaid
gantt
    title Kế Hoạch Thực Nghiệm 160 Queries
    dateFormat  YYYY-MM-DD
    section Dữ Liệu
    Sinh 160 queries JSON & Copy ảnh (English)      :done, d1, 2026-11-19, 1d
    Audit Zero-Data-Leakage & Disjoint SKUs        :active, d2, after d1, 1d
    section Thực Nghiệm
    Chạy Benchmark 5 Pipelines (E1 -> E5)          :d3, after d2, 1d
    section Phân Tích & Báo Cáo
    Tính toán MSR@5, PSR@5, Hit@5                  :d4, after d3, 1d
    Render Bảng LaTeX & Xuất Báo Cáo Markdown/TeX  :d5, after d4, 1d
```

1. **Bước 1 — Sinh tập 160 queries:** Chạy script tạo `multimodal_benchmark_yody_160.json` (40 M1, 40 M2, 40 M3, 40 M4) kèm câu text tiếng Anh tự nhiên.
2. **Bước 2 — Chạy Runner thực nghiệm:** Gọi `eval_multimodal_pilot.py` (nâng cấp thành `eval_multimodal_160.py`) lần lượt qua 5 pipelines $E_2 \rightarrow E_6$.
3. **Bước 3 — Tổng hợp số liệu:** Xuất kết quả chi tiết từng kịch bản và phân tích Trade-off.
4. **Bước 4 — Hoàn thiện Báo cáo & Bundle LaTeX:** Cập nhật bảng số liệu, xuất ảnh Grid minh họa tiếng Anh và tạo file bundle ZIP phục vụ compile.