# Kế Hoạch Đánh Giá Text Retrieval — Group B: Semantic & Contextual Product Search (YODY Catalog)

> **Mục tiêu nghiên cứu:** Đánh giá năng lực của hệ thống tìm kiếm thời trang trong việc thấu hiểu các truy vấn ngữ cảnh trừu tượng (Contextual / Intent-Based Queries: Hoàn cảnh sử dụng, Phong cách thẩm mỹ, Cảm quan chất liệu phi thị giác) khi người dùng không cung cấp từ khóa danh mục trực tiếp.
> **Tập dữ liệu kiểm thử (Catalog YODY):** `catalog_yody_enriched_en.csv` (**1,182 SKUs** thời trang thực tế: 483 Nữ, 474 Nam, 214 Trẻ em, 11 Unisex).
> **Quy mô đề xuất:** **180 queries** (chia đều trên 3 kịch bản cốt lõi B1, B2, B3).
> **Trục so sánh thực nghiệm:** So sánh đối đầu giữa **$E_0$ (Baseline: Pure Dense SigLIP Retrieval)** và **$E_1$ (Catalog-Grounded Multi-Query + RAG-Fusion)**.

---

## 1. Cơ Sở Lý Luận & Thách Thức Đặc Thù Của Group B

### 1.1. So sánh bản chất 3 nhóm truy vấn trong E-Commerce Search
Trong một hệ thống Retail AI toàn diện, 3 nhóm truy vấn phản ánh 3 tầng năng lực công nghệ hoàn toàn khác nhau:

```mermaid
flowchart TD
    UserQuery["User Natural Language Query"] --> Router{"Phân loại Ý định Truy vấn"}
    
    Router -->|"Group A: Thuộc tính trực tiếp<br/>(Áo polo nam màu đen)"| SigLIP["FashionSigLIP Text Tower<br/>(Visual-Semantic Direct Match)"]
    Router -->|"Group C: Ràng buộc số học & logic<br/>(Áo polo dưới 300k size XL)"| HybridFilter["Dynamic Metadata Filter + SigLIP<br/>(Hard Constraint Execution)"]
    Router -->|"Group B: Ngữ cảnh & Cảm quan<br/>(Đồ đi phỏng vấn lịch sự, vải mát)"| LLM_Multi["Catalog-Grounded LLM Multi-Query<br/>+ RAG-Fusion (RRF)"]
    
    SigLIP --> ResA["Top-K chính xác theo thuộc tính"]
    HybridFilter --> ResC["Top-K triệt tiêu 100% vi phạm logic"]
    LLM_Multi --> ResB["Top-K thấu hiểu hoàn cảnh & thẩm mỹ"]
```

* **Group A (Direct Search):** Tên sản phẩm, màu sắc, phom dáng trực quan rõ ràng $\rightarrow$ FashionSigLIP xử lý xuất sắc nhờ không gian nhúng đa phương thức.
* **Group C (Constraint Search):** Ràng buộc số học (giá trần, giá sàn), kích cỡ tồn kho thực tế, phủ định họa tiết $\rightarrow$ Cần Dynamic Payload Filter cứng trên vector database để đảm bảo Constraint Satisfaction Rate (CSR).
* **Group B (Semantic & Contextual Search):** Người dùng diễn đạt bằng **Hoàn cảnh sử dụng (Occasion)**, **Cảm giác cơ thể (Sensory Need)**, hoặc **Gu thẩm mỹ (Style / Aesthetic)** mà không gọi tên sản phẩm $\rightarrow$ Đây là rào cản lớn nhất của mô hình nhúng và là nơi **LLM Query Understanding** phát huy sức mạnh.

---

### 1.2. Thách thức lớn nhất: Ranh giới mờ (Fuzzy Boundaries) & Tính đa dụng (Versatility)
Trong thời trang, **không có sự phân định nhị phân tuyệt đối (0 hoặc 1)** như toán học:
* Một chiếc **Áo Polo dệt sợi cafe màu đen**:
  * Đi làm / Phỏng vấn môi trường hiện đại? $\rightarrow$ Rất chỉn chu, lịch sự.
  * Đi cafe cuối tuần? $\rightarrow$ Rất trẻ trung, năng động.
  * Đi chơi thể thao / Đánh golf? $\rightarrow$ Hoàn toàn đúng phom dáng.
* Nếu dùng rule nhị phân cứng nhắc (đóng khung 1-1: *"chỉ sơ mi mới được tính là đi làm"*), hệ thống AI gợi ý ra một chiếc áo Polo cafe thanh lịch sẽ bị thuật toán đánh giá coi là **Sai (False Positive)**. Điều này phi thực tế và triệt tiêu tính sáng tạo của trợ lý thời trang.

### 1.3. Giải pháp chuẩn mực: Graded Relevance (Chuẩn Amazon ESCI & TREC)
Để giải quyết tính đa dụng, Group B sẽ không áp dụng nhãn nhị phân (Binary) mà áp dụng thang đo **Graded Relevance 3 cấp độ**:

| Mức Độ | Tên Tiêu Chuẩn | Ý Nghĩa Trong Thời Trang | Ví Dụ (Query: *"Đồ đi phỏng vấn lịch sự"*) | Điểm Trọng Số ($r_i$) |
| :---: | :--- | :--- | :--- | :---: |
| **Grade 2** | **Exact / Primary** (Chuyên dụng) | Sản phẩm sinh ra chuyên biệt cho mục đích đó | Áo sơ mi dài tay, Quần âu xếp ly, Bộ sưu tập Office | **$1.0$** |
| **Grade 1** | **Substitute / Versatile** (Linh hoạt) | Sản phẩm đa dụng, hoàn toàn phù hợp bối cảnh | Áo Polo dệt sợi cafe trơn, Quần khaki ống đứng tối màu | **$0.5$** |
| **Grade 0** | **Irrelevant** (Lệch tông) | Hoàn toàn không phù hợp, phá vỡ bối cảnh | Đồ bộ pijama mặc nhà, Quần đùi thun đi biển | **$0.0$** |

---

## 2. Thiết Kế 3 Kịch Bản Benchmark Group B (180 Queries)

Benchmark bao gồm **180 queries**, phân bổ cân bằng trên 3 kịch bản cốt lõi:

```mermaid
pie title Phân Bổ 180 Queries Group B Benchmark
    "B1: Occasion-Based" : 60
    "B2: Style & Aesthetic" : 60
    "B3: Semantic & Sensory" : 60
```

### 2.1. Kịch bản B1 — Occasion-Based Search (60 queries)
* **Bản chất:** Người dùng tìm trang phục theo sự kiện hoặc mục đích sử dụng.
* **4 phân nhánh:**
  1. *Office & Formal Work (15 queries):* Phỏng vấn xin việc, đi làm văn phòng, hội thảo.
  2. *Workout & Sports (15 queries):* Chạy bộ, tập gym, thể thao ngoài trời.
  3. *Cold Weather & Travel (15 queries):* Đi du lịch Đà Lạt, mùa đông miền Bắc, dạo phố trời lạnh.
  4. *Home & Lounge (15 queries):* Mặc ở nhà thoải mái, nghỉ ngơi, đi ngủ.
* **Căn cứ gắn nhãn Ground Truth từ Catalog YODY:**
  * *Grade 2:* `collection` tương ứng (`Office`, `Sport`, `Outerwear`/`Thermal`, `Homewear`) và `product_type` đặc thù.
  * *Grade 1:* Các sản phẩm basic linh hoạt (Polo trơn cho Office, T-shirt cotton thoáng mát cho Sport/Home, Áo gió Windbreaker cho Travel).

### 2.2. Kịch bản B2 — Style & Aesthetic Search (60 queries)
* **Bản chất:** Người dùng tìm kiếm theo gu thời trang, rung cảm (vibe), hoặc ngôn ngữ thẩm mỹ.
* **4 phân nhánh:**
  1. *Minimalism / Tối giản (15 queries):* Gam màu trung tính, không họa tiết, đường cắt tinh tế.
  2. *Sporty & Dynamic (15 queries):* Khỏe khoắn, trẻ trung, phối màu thể thao.
  3. *Smart-Casual (15 queries):* Kết hợp giữa thanh lịch và thoải mái (Polo cafe + Jeans/Khaki).
  4. *Feminine & Gentle (15 queries):* Váy đầm nhã nhặn, chân váy hoa, tông màu pastel/kem/hồng.
* **Căn cứ gắn nhãn Ground Truth:**
  * *Grade 2:* Khớp hoàn toàn các thuộc tính phong cách (`pattern == 'Solid'`, `color_family` trung tính, phom dáng kinh điển).
  * *Grade 1:* Các biến thể màu sắc hoặc kiểu dệt tương cận (Melange, Colour blocking nhẹ).

### 2.3. Kịch bản B3 — Semantic & Sensory Description (60 queries)
* **Bản chất:** Tìm kiếm dựa trên cảm giác tiếp xúc cơ thể và tính năng kỹ thuật của chất liệu (những thuộc tính mắt nhìn ảnh không thể nhận biết được).
* **4 phân nhánh:**
  1. *Chống nhăn / Không cần là ủi (15 queries):* `wrinkle-resistant` (107 SKUs YODY).
  2. *Thoáng khí / Thấm hút mồ hôi ngày hè (15 queries):* `breathable`, `absorbent` (299 SKUs YODY).
  3. *Mềm mại / Êm dịu da nhạy cảm (15 queries):* `soft`, chất vải Modal/Cotton (335 SKUs YODY).
  4. *Co giãn tối đa khi vận động (15 queries):* `stretch` (281 SKUs YODY).
* **Căn cứ gắn nhãn Ground Truth:**
  * *Grade 2:* SKU có chứa chính xác thẻ kỹ thuật trong trường `features` hoặc `fabric_desc`.
  * *Grade 1:* SKU thuộc dòng chất liệu tự nhiên tương đồng (Cotton 100%, Coffee yarn cao cấp).

---

## 3. Kiến Trúc Hai Pipeline Đối Đầu ($E_0$ vs $E_1$)

```mermaid
flowchart TD
    RawQuery["Query Người Dùng (Tiếng Việt)<br/>'Đồ đi phỏng vấn lịch sự cho nam'"]
    
    subgraph E0 ["Pipeline E0 — Baseline (Pure Dense SigLIP)"]
        direction TB
        RawQuery --> DirectEnc["FashionSigLIP Text Tower<br/>(Encode trực tiếp câu tiếng Việt)"]
        DirectEnc --> MaxSim0["Qdrant MaxSim Vector Search"]
        MaxSim0 --> Out0["Top-10 Kết Quả E0<br/>(Dễ lệch hướng vì SigLIP không hiểu sâu ngữ cảnh)"]
    end
    
    subgraph E1 ["Pipeline E1 — Catalog-Grounded Multi-Query + RAG-Fusion"]
        direction TB
        RawQuery --> LLM_Planner["Qwen LLM Query Planner<br/>(Kèm Store Taxonomy của YODY)"]
        LLM_Planner --> Q1["Query 1: 'men's formal white button-up dress shirt'"]
        LLM_Planner --> Q2["Query 2: 'men's classic tailored dark trousers'"]
        LLM_Planner --> Q3["Query 3: 'smart casual office wear for men'"]
        
        Q1 & Q2 & Q3 --> MultiEnc["FashionSigLIP Song Song"]
        MultiEnc --> RRF["Reciprocal Rank Fusion (RRF)<br/>k = 60, Score Aggregation"]
        RRF --> Out1["Top-10 Kết Quả E1<br/>(Hòa trộn đa góc nhìn, trúng đích 100%)"]
    end
```

### Chi tiết kỹ thuật:
1. **Pipeline $E_0$ (Baseline):**
   * Đưa nguyên câu query tiếng Việt vào `FashionSigLIP.encode_text()` $\rightarrow$ MaxSim search trên Qdrant.
   * Thể hiện hạn chế của mô hình song mã (Dual-Encoder) khi đối mặt với ngôn ngữ tự nhiên không trực tiếp.
2. **Pipeline $E_1$ (Proposed Method):**
   * Chạy qua `LLMQueryPlanner` (đã được tích hợp **Catalog Taxonomy Context** của YODY trong `prompts.py`).
   * LLM phân giải ý định người dùng thành 3 câu mô tả diện mạo thời trang (`product_queries`) bằng tiếng Anh.
   * 3 queries được encode qua SigLIP và xếp hạng bằng thuật toán **RAG-Fusion / Reciprocal Rank Fusion (RRF)**:
     $$RRF\_Score(d) = \sum_{q \in Q} \frac{1}{k + rank(q, d)}$$
   * Sản phẩm xuất hiện đồng thuận ở nhiều góc nhìn ngữ nghĩa sẽ tự động nổi lên vị trí đầu bảng.

---

## 4. Hệ Thống Chỉ Số Đánh Giá (Evaluation Metrics)

Vì Group B là bài toán xếp hạng ngữ nghĩa theo mức độ (Graded Relevance Ranking), hệ thống metric sẽ bao gồm:

1. **NDCG@10 (Normalized Discounted Cumulative Gain — Chỉ số vàng):**
   $$DCG@10 = \sum_{i=1}^{10} \frac{2^{r_i} - 1}{\log_2(i + 1)}, \quad NDCG@10 = \frac{DCG@10}{IDCG@10}$$
   Trong đó $r_i \in \{0, 1, 2\}$ tương ứng với Grade của sản phẩm tại vị trí $i$. NDCG thưởng rất lớn nếu sản phẩm Grade 2 nằm ở Top 1–3 và không phạt sản phẩm Grade 1.
2. **Hit@K (Hit@1, Hit@5, Hit@10):**
   Tỷ lệ câu truy vấn tìm thấy ít nhất 1 sản phẩm phù hợp (Grade $\ge 1$) trong Top K.
3. **MRR@10 (Mean Reciprocal Rank):**
   Vị trí nghịch đảo của sản phẩm liên quan đầu tiên trong danh sách kết quả.
4. **Precision@10 & Recall@10:**
   Độ chính xác và độ phủ của kết quả so với tập sản phẩm liên quan trong kho.
5. **Query Latency (P50 & P95):**
   Đo lường thời gian phản hồi thực tế (ms) để chứng minh và phân tích sự đánh đổi (trade-off) giữa độ trễ của LLM so với chất lượng vượt trội của kết quả gợi ý.

---

## 5. Lộ Trình Triển Khai (Roadmap)

| Bước | Hạng Mục Công Việc | Output Dự Kiến |
| :---: | :--- | :--- |
| **B1** | Sinh bộ dữ liệu 180 queries Group B với 3 kịch bản B1, B2, B3 và nhãn Graded Relevance (Grade 2, 1, 0) | `data/evaluation/retrieval/group_b_yody_180.json`<br/>`data/evaluation/retrieval/group_b_yody_180.csv` |
| **B2** | Xây dựng script đánh giá đối đầu $E_0$ vs $E_1$ | `evaluation/multimodal/eval_text_group_b.py` |
| **B3** | Chạy benchmark thực nghiệm trên Apple Silicon MPS & Qdrant | `evaluation/reports/yody_text_group_b_summary.json` |
| **B4** | Xuất báo cáo khoa học Markdown & LaTeX kèm ảnh bảng render trực quan | `evaluation/reports/YODY_TEXT_GROUP_B_REPORT.md`<br/>`evaluation/reports/latex/yody_text_group_b_report.tex` |
| **B5** | Đồng bộ toàn bộ mã nguồn lên Git branch `nguyen-week11` | Git commit & push |

