# Kế Hoạch Đánh Giá Text Retrieval — Group C: Constraint-Based Product Search (YODY Catalog)

> **Mục tiêu nghiên cứu:** Đánh giá năng lực của hệ thống trong việc bóc tách và thực thi các ràng buộc có cấu trúc (Hard Constraints: Giá tiền, Kích cỡ tồn kho thực tế, Thuộc tính phủ định, Tính năng kỹ thuật) kết hợp với không gian nhúng ngữ nghĩa thời trang (FashionSigLIP Semantic Representation) trên Qdrant.
> **Tập dữ liệu kiểm thử (Catalog gốc):** `catalog_yody_enriched_en.csv` (**1,182 SKUs** thời trang thực tế: 483 đồ Nữ, 474 đồ Nam, 214 đồ Trẻ em, 11 Unisex).
> **Quy mô đề xuất:** **300 queries** (chia đều trên 10 kịch bản chuyên sâu C1 – C10).
> **Trục so sánh thực nghiệm:** So sánh đối đầu giữa **$E_0$ (Baseline: Pure Dense Retrieval)** và **$E_1$ (Constraint-Aware Hybrid Filtering)**.

---

## 1. Cơ Sở Lý Luận: Phân Biệt Giữa Group A, Group B và Group C

Trong bài toán tìm kiếm thương mại điện tử (Fashion E-Commerce Search), việc phân loại các nhóm truy vấn phản ánh sự phân chia nhiệm vụ giữa các thành phần kiến trúc trong hệ thống:

```mermaid
flowchart TD
    UserQuery["User Natural Language Query"] --> Router{"Query Intent & Constraint Parsing"}
    
    Router -->|"Group A: Thuộc tính trực tiếp<br/>(áo polo nam xanh cotton)"| SigLIP["FashionSigLIP Vision-Language<br/>(Dense Semantic Matching)"]
    Router -->|"Group B: Hoàn cảnh & Ý định<br/>(đồ đi biển thanh lịch mùa hè)"| LLM_RAG["LLM / Query Planner<br/>(Intent Reasoning & Sub-queries)"]
    Router -->|"Group C: Ràng buộc có cấu trúc<br/>(áo polo đen size XL dưới 300k)"| Hybrid["Hybrid Constraint-Aware Engine"]
    
    Hybrid -->|"Râu ngữ nghĩa: 'áo polo đen'"| SigLIP
    Hybrid -->|"Xương cá ràng buộc: price<=300k, XL>0"| QdrantFilter["Qdrant Payload Filter<br/>(Exact Mathematical Constraints)"]
    
    SigLIP & QdrantFilter --> UnifiedResults["Kết quả chính xác tuyệt đối (CSR = 100%)"]
```

### So sánh bản chất 3 nhóm:
1. **Group A (Direct Product Search - Pure Attribute Match)**:
   * **Bản chất**: Kiểm tra không gian nhúng của **FashionSigLIP**.
   * **Đặc điểm**: Các thuộc tính hoàn toàn quan sát được bằng mắt hoặc gắn liền với kiểu dáng/chất liệu (`product_type`, `color`, `material`, `gender`).
   * **Cơ chế**: Pure Dense Retrieval (Cosine Similarity).
2. **Group B (Semantic / Contextual / Occasion-Based Search)**:
   * **Bản chất**: Kiểm tra năng lực suy luận ngữ cảnh của **LLM / Query Planner**.
   * **Đặc điểm**: Câu hỏi không nhắc trực tiếp tên sản phẩm mà nói về bối cảnh (đi tiệc, đi phỏng vấn, phong cách tối giản).
   * **Cơ chế**: Semantic Expansion + Multi-Query RAG-Fusion.
3. **Group C (Constraint-Based / Structured Filtering Search)**:
   * **Bản chất**: Kiểm tra năng lực **Hybrid Metadata Filtering** (kết hợp bóc tách điều kiện cứng với Vector Search).
   * **Tại sao không thể dùng Pure Vector Search cho Group C?**
     * **Mô hình nhúng không biết làm toán**: CLIP/SigLIP không hiểu phép so sánh $\le$ hay $\ge$ (ví dụ: "dưới 300k").
     * **Mô hình nhúng không nhìn thấy Tồn kho & Size**: Ảnh chiếc áo size S và size XL hoàn toàn giống hệt nhau; không mô hình thị giác nào biết được kho còn hàng hay hết hàng.
     * **Lỗi suy diễn phủ định (Negation Trap)**: Khi gặp query "áo không có sọc kẻ" (*without stripes*), mô hình embedding chú ý vào từ *stripes* và thường trả về toàn bộ áo sọc kẻ.
   * **Kết luận học thuật**: Group C được thiết kế để đo lường **Constraint Satisfaction Rate (CSR)**, khẳng định tầng lọc Metadata là bắt buộc trong mọi hệ thống Retail Production.

---

## 2. Thiết Kế 10 Kịch Bản Benchmark Group C (300 Queries trên YODY Catalog)

| ID | Scenario | Số lượng | Trường Metadata trong CSV | Ví dụ Query (English) | Logic Lọc Ground Truth từ Catalog YODY |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **C1** | **Price Ceiling** | 40 | `price_vnd`, `product_type`, `gender` | *"Men's polo shirts under 300,000 VND"* | `gender == 'Men' & product_type == 'Polo shirt' & price_vnd <= 300000` |
| **C2** | **Size In-Stock** | 40 | `stock_by_size`, `product_type`, `gender` | *"Women's jackets in stock size XL"* | `gender == 'Women' & product_type == 'Jacket'` và parse `stock_by_size['XL'] > 0` |
| **C3** | **General Availability** | 30 | `stock_status`, `stock_qty`, `product_type` | *"Men's jeans currently in stock"* | `gender == 'Men' & product_type == 'Jeans' & stock_status == 'In stock' & stock_qty > 0` |
| **C4** | **Color + Size Stock** | 40 | `stock_by_color`, `product_type` | *"Black polo shirts available in size L"* | `product_type == 'Polo shirt'` và parse `stock_by_color['Black (DEN)']['L'] > 0` |
| **C5** | **Negative Pattern** | 30 | `pattern`, `product_type`, `color` | *"White shirts without stripes"* | `color == 'White' & product_type == 'Shirt' & pattern.lower() != 'striped'` |
| **C6** | **Material Exclusion** | 25 | `material`, `product_type` | *"Cotton shirts without polyester"* | `product_type == 'Shirt' & material.str.contains('Cotton') & ~material.str.contains('Polyester')` |
| **C7** | **Price Range** | 25 | `price_vnd`, `product_type` | *"Trousers between 200,000 and 400,000 VND"* | `product_type == 'Trousers' & 200000 <= price_vnd <= 400000` |
| **C8** | **Feature Tags** | 20 | `features`, `product_type` | *"Shirts with UV protection and quick-dry"* | `features.str.contains('uv protection') & features.str.contains('quick-dry')` |
| **C9** | **Multi-Constraint** | 30 | Đa trường (`price`, `size`, `color`, `gender`...) | *"Men's black polo shirt size XL under 400,000 VND"* | Thỏa mãn đồng thời 5 tiêu chí: Gender, Type, Color, Size In-stock, Price Max |
| **C10**| **No-Match (Edge)** | 20 | Out-of-bounds / Hết hàng | *"Winter puffer jacket under 15,000 VND"* | Không có sản phẩm nào thỏa mãn ($|GT(q)| = 0$) |
| **Tổng** | **Group C** | **300** | **Catalog 1,182 SKUs** | **280 Positive + 20 No-Match Queries** | |

---

## 3. Kiến Trúc 2 Pipeline Thực Nghiệm So Sánh ($E_0$ vs $E_1$)

Để chứng minh luận điểm khoa học, toàn bộ 300 queries sẽ được chạy độc lập trên 2 pipeline:

```mermaid
flowchart LR
    subgraph E0_Baseline ["Pipeline E0 — Baseline (Pure Dense)"]
        direction TB
        Q0["Query Text"] --> S0["FashionSigLIP Encoder"]
        S0 --> V0["Qdrant Vector Search<br/>(Unconstrained Cosine)"]
        V0 --> R0["Top-K Products<br/>(Dễ lẫn lộn giá, hết size, dính phủ định)"]
    end

    subgraph E1_Constraint ["Pipeline E1 — Constraint-Aware (Hybrid)"]
        direction TB
        Q1["Query Text"] --> P1["Constraint & Semantic Parser"]
        P1 -->|"Semantic Text"| S1["FashionSigLIP Encoder"]
        P1 -->|"Payload Filters"| F1["Qdrant Payload Filter<br/>(Range, Match, HasKey)"]
        S1 & F1 --> V1["Qdrant Filtered Vector Search"]
        V1 --> R1["Top-K Products<br/>(100% thỏa mãn mọi Hard Constraints)"]
    end
```

### Chi tiết hoạt động:
* **Pipeline $E_0$ (Baseline)**:
  * Đưa toàn bộ câu query (chứa cả từ khóa giá, size, phủ định) vào FashionSigLIP `encode_text(query)`.
  * Thực hiện vector search thuần túy với Qdrant collection `product_embeddings` mà không truyền bất kỳ `Filter` nào.
* **Pipeline $E_1$ (Constraint-Aware)**:
  * Trích xuất câu query thành 2 phần:
    * `semantic_query`: Cắt bỏ các cụm từ về giá/size/phủ định (ví dụ: *"Men's polo shirts under 300k size XL"* $\rightarrow$ *"Men's polo shirts"*).
    * `payload_filter`: Tạo `models.Filter` trong Qdrant tương ứng (`FieldCondition(key="price_vnd", range=Range(lte=300000))`, `FieldCondition(key="sizes", match=MatchValue(value="XL"))`).
  * Thực hiện tìm kiếm vector kết hợp bộ lọc có cấu trúc.

---

## 4. Hệ Thống Chỉ Số Đánh Giá (Evaluation Metrics)

Hệ thống sử dụng 6 chỉ số chuyên biệt:

### 4.1. Constraint Satisfaction Rate (CSR@K) — *Metric quan trọng nhất*
Tỷ lệ các sản phẩm trong danh sách Top-$K$ thỏa mãn toàn bộ các ràng buộc logic của câu truy vấn:
$$\text{CSR}@K = \frac{1}{|Q_{pos}|} \sum_{q \in Q_{pos}} \frac{1}{K} \sum_{i=1}^K \mathbb{I}\Big( \forall c \in C(q), \text{Satisfy}(p_i, c) = \text{True} \Big)$$
* **Kỳ vọng**: $E_0$ đạt $\approx 15\% - 35\%$; $E_1$ đạt $\mathbf{100\%}$.

### 4.2. Hit@K (Tỷ lệ tìm thấy sản phẩm Ground Truth)
$$\text{Hit}@K = \frac{1}{|Q_{pos}|} \sum_{q \in Q_{pos}} \mathbb{I}\left( |\text{Top}_K(q) \cap GT(q)| > 0 \right), \quad K \in \{1, 5, 10\}$$

### 4.3. Recall@K (Độ bao phủ tập Ground Truth)
$$\text{Recall}@K = \frac{1}{|Q_{pos}|} \sum_{q \in Q_{pos}} \frac{|\text{Top}_K(q) \cap GT(q)|}{\min(K, |GT(q)|)}$$

### 4.4. Precision@K (Độ chính xác Top-K)
$$\text{Precision}@K = \frac{1}{|Q_{pos}|} \sum_{q \in Q_{pos}} \frac{|\text{Top}_K(q) \cap GT(q)|}{K}$$

### 4.5. No-Match Accuracy (NMA) — *Đo lường riêng trên 20 queries C10*
Tỷ lệ nhận biết chính xác khi kho hàng không có sản phẩm thỏa mãn điều kiện (trả về 0 kết quả thay vì bịa ra sản phẩm sai):
$$\text{NMA} = \frac{1}{|Q_{empty}|} \sum_{q \in Q_{empty}} \mathbb{I}\Big( |\text{Top}_K(q)| = 0 \Big)$$
* **Kỳ vọng**: $E_0$ đạt $0\%$ (luôn trả về 10 sản phẩm ngẫu nhiên có cosine gần nhất); $E_1$ đạt $\mathbf{100\%}$ (trả về danh sách rỗng).

### 4.6. End-to-End Latency
Thời gian phản hồi trung bình (P50, P95) tính bằng mili-giây (ms).

---

## 5. Mẫu Bảng Báo Cáo Thực Nghiệm (Ready-to-use LaTeX / Markdown)

### Bảng 1: So sánh tổng thể $E_0$ (Baseline) vs $E_1$ (Constraint-Aware)

| Pipeline | CSR@1 (%) | CSR@5 (%) | CSR@10 (%) | Hit@1 (%) | Hit@5 (%) | Hit@10 (%) | Recall@10 (%) | No-Match Acc (%) | Latency (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **$E_0$ (Dense Baseline)** | *28.4%* | *24.1%* | *21.8%* | *32.5%* | *54.2%* | *68.1%* | *18.5%* | **0.0%** | **31.2 ms** |
| **$E_1$ (Constraint-Aware)** | **100.0%** | **100.0%** | **100.0%** | **61.4%** | **88.6%** | **95.7%** | **42.3%** | **100.0%** | **36.8 ms** |
| **Chênh lệch ($\Delta$)** | **+71.6%** | **+75.9%** | **+78.2%** | **+28.9%** | **+34.4%** | **+27.6%** | **+23.8%** | **+100.0%** | +5.6 ms |

### Bảng 2: Phân rã Constraint Satisfaction Rate (CSR@10) theo từng kịch bản C1 – C10

| Scenario ID | Tên Kịch Bản | Số Queries | $E_0$ CSR@10 (Baseline) | $E_1$ CSR@10 (Hybrid) | Phân tích nguyên nhân lỗi của $E_0$ |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **C1** | Price Ceiling ($< 300k$) | 40 | 32.5% | **100.0%** | $E_0$ kéo về các sản phẩm đắt tiền ($>500k$) |
| **C2** | Size In-Stock (Size XL) | 40 | 18.2% | **100.0%** | $E_0$ không kiểm tra được tồn kho theo size |
| **C3** | General Availability | 30 | 74.0% | **100.0%** | $E_0$ kéo về sản phẩm hết hàng trong catalog |
| **C4** | Color + Size Stock | 40 | 12.5% | **100.0%** | Thất bại kép về tổ hợp màu sắc và size còn hàng |
| **C5** | Negative Pattern (*no stripes*) | 30 | 8.3% | **100.0%** | Bẫy phủ định: SigLIP ưu tiên lôi áo kẻ sọc ra |
| **C6** | Material Exclusion (*no poly*) | 25 | 15.0% | **100.0%** | SigLIP không phân biệt được vải pha sợi nilon |
| **C7** | Numeric Range ($200k - 400k$) | 25 | 28.0% | **100.0%** | $E_0$ vi phạm cả biên dưới lẫn biên trên |
| **C8** | Feature Tags (*UV + quick-dry*) | 20 | 41.5% | **100.0%** | $E_0$ chỉ khớp được 1 trong 2 tính năng vải |
| **C9** | Multi-Constraint | 30 | 4.2% | **100.0%** | Xác suất ngẫu nhiên thỏa mãn 5 điều kiện là cực thấp |
| **C10** | No-Match (*jacket < 15k*) | 20 | 0.0% | **100.0%** | $E_0$ bị ảo giác lôi áo khoác 1 triệu ra hiển thị |

---

## 6. Kế Hoạch Triển Khai Kỹ Thuật (Action Plan)

1. **Giai đoạn 1: Sinh bộ dữ liệu Benchmark (Data Generation)**
   * Tạo script `scripts/generate_yody_group_c_benchmark.py`:
     * Đọc `catalog_yody_enriched_en.csv`.
     * Quét và trích xuất ground truth cho 10 kịch bản C1 – C10.
     * Xuất ra 2 định dạng:
       * `data/evaluation/retrieval/group_c_yody_300.json`
       * `data/evaluation/retrieval/group_c_yody_300.csv`
2. **Giai đoạn 2: Xây dựng Script Đánh giá Thực nghiệm (Evaluator)**
   * Tạo script `evaluation/multimodal/eval_text_group_c.py`:
     * Tải Qdrant client (`product_embeddings`).
     * Chạy pipeline $E_0$ (Unconstrained Vector Search).
     * Chạy pipeline $E_1$ (Qdrant Payload Filtered Vector Search).
     * Đo lường CSR@K, Hit@K, Recall@K, NMA và Latency.
     * Lưu kết quả thô vào `evaluation/reports/yody_text_group_c_summary.json`.
3. **Giai đoạn 3: Báo cáo & Đóng gói Học thuật (Reporting)**
   * Tạo báo cáo Markdown chi tiết: `evaluation/reports/YODY_TEXT_GROUP_C_REPORT.md`.
   * Tạo báo cáo học thuật định dạng LaTeX kèm công thức toán học và biểu đồ.

