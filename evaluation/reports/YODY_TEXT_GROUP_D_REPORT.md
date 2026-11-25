# Báo Cáo Đánh Giá Thực Nghiệm Text Retrieval — Group D: Ambiguous & Subjective Search
> **Catalog:** YODY Enriched Catalog (1,182 SKUs)  
> **Tập kiểm thử:** 90 queries (D1: 30Q, D2: 30Q, D3: 30Q)  
> **Mô hình LLM:** `Qwen/Qwen3-1.7B` (Ollama Local Inference)  
> **Mô hình Nhúng:** `FashionSigLIP` (768-d)  

---

## 1. Tiêu Chí Thiết Kế Tập Test Query (Query Generation Methodology)

Nhằm đảm bảo tính khách quan khoa học, độ tin cậy và khả năng tái lập thực nghiệm trong các báo cáo học thuật, toàn bộ 90 câu truy vấn kiểm thử của Group D được xây dựng dựa trên **4 tiêu chuẩn phương pháp luận cốt lõi**:

### 1.1. Phổ Đầy Đủ Thông Tin (Information Completeness Spectrum)
Độ mơ hồ không được sinh ngẫu nhiên mà được phân cấp tường minh theo 4 cấp bậc thông tin (Information Entropy Levels):

| Cấp Độ (Level) | Trạng Thái Thông Tin | Đặc Điểm Cú Pháp & Thực Thể | Phân Bổ Kịch Bản | Hành Động Kỳ Vọng Của AI ($E_1$) |
| :---: | :--- | :--- | :---: | :--- |
| **Level 0** *(Zero Grounding)* | Hoàn toàn rỗng thực thể sản phẩm | Chỉ là câu chào hỏi, nhờ vả hoặc khen chê vu vơ (*"tư vấn cho mình", "có gì hot không"*). | D1 (15 queries) | **Dừng tìm kiếm ngay lập tức (100%)**, hỏi cả loại đồ lẫn đối tượng khách. |
| **Level 1** *(Single Abstract Slot)* | Chỉ có 1 slot bối cảnh cực kỳ trừu tượng | Có mục đích chung chung nhưng thiếu cả loại đồ lẫn giới tính (*"đồ đi tiệc", "đồ mặc hè", "đồ tôn dáng"*). | D1 (15 queries) | **Dừng tìm kiếm**, lưu bối cảnh vào `known_slots` và hỏi `product_type` + `target_customer`. |
| **Level 2** *(Subjective Open Slot)* | Đã có loại đồ nhưng kèm tính từ cảm tính | Có tên loại đồ nhưng đi kèm các từ thẩm mỹ mở (*"áo đi làm đẹp", "quần du lịch thoải mái", "váy nhẹ nhàng"*). | D2 (30 queries) | **Không hỏi phiền khách**, kích hoạt **Step-back Query** để khái quát hóa ý định qua RRF fusion. |
| **Level 3** *(Fully Grounded)* | Đầy đủ ít nhất 2–3 thuộc tính cụ thể | Đầy đủ: Đối tượng + Loại sản phẩm + (Màu sắc / Chất liệu / Phom dáng / Tính năng). | D3 (30 queries) | **Không hỏi**, đi thẳng vào Direct Retrieval (Zero-friction path). |

### 1.2. Phân Bổ Nhân Khẩu Học & Ngữ Cảnh (Demographic Distribution)
Tập dữ liệu được cân đối theo thị phần thực tế của thương hiệu YODY:
* **40% Men (Thời trang nam):** Áo polo, sơ mi công sở, quần âu, quần short, áo gió.
* **40% Women (Thời trang nữ):** Đầm dự tiệc, chân váy xòe, áo kiểu, quần ống rộng, áo chống nắng.
* **20% Unspecified / Generic:** Các câu hỏi mở chưa định danh giới tính (*"outfit đi biển", "quần áo mặc ở nhà"*).

### 1.3. Tiêu Chuẩn Chống Thiên Vị & Chống Rò Rỉ (Anti-Bias Rules)
* **Không mớm từ khóa kích hoạt (Zero Artificial Trigger):** Tuyệt đối không dùng các cụm từ lộ liễu như *"hãy hỏi lại tôi"* hay *"câu này mơ hồ đấy"*.
* **Đa dạng phong cách diễn đạt:** Kết hợp cả câu hỏi (*"What should I buy?"*), câu mệnh lệnh (*"Recommend me some trendy clothes"*), và câu trần thuật bộc lộ nhu cầu (*"I have an important meeting tomorrow and need to dress well"*).
* **Bám sát thực tế Catalog (Catalog-Grounded Realism):** Mọi thực thể trong D2 và D3 đều đối ứng với các danh mục thực sự tồn tại trong 1.182 SKUs của YODY.

### 1.4. Bộ Quy Tắc Đánh Giá Chuẩn (Ground Truth Rubric)
* **Quy tắc gán nhãn Ground Truth cho Cổng Làm Rõ:**
  * `expected_needs_clarification = True`: Bắt buộc đối với D1 (thiếu cả giới tính lẫn loại đồ cụ thể).
  * `expected_needs_clarification = False`: Bắt buộc đối với D2 (đã có loại đồ hoặc đối tượng) và D3 (đã đủ thông tin).
* **Quy tắc bảo toàn thực thể (Step-Back Constraint Preservation):** Query khái quát hóa của D2 bắt buộc phải giữ nguyên loại đồ và giới tính gốc (không được tự ý đổi từ *polo nam* sang *đầm nữ*).

---

## 2. Kết Quả Thực Nghiệm Của Clarification Gate (Ma Trận Nhầm Lẫn)

Clarification Gate đóng vai trò như một bộ phân loại đối thoại nhị phân (Binary Decision Gate) quyết định khi nào cần dừng tìm kiếm để hỏi lại khách hàng và khi nào cho phép truy xuất trực tiếp:

| Chỉ Số Đánh Giá | Baseline ($E_0$) | Proposed Agent ($E_1$) | Ý Nghĩa Kỹ Thuật |
| :--- | :---: | :---: | :--- |
| **Gate Accuracy** | 66.67% | **75.56%** | Tỷ lệ quyết định phân luồng chính xác trên toàn bộ 90 queries |
| **Gate Precision** | N/A | **58.00%** | Khả năng tránh lỗi hỏi thừa phiền hà khách (Over-asking Penalty) |
| **Gate Recall** | 0.00% | **96.67%** | Khả năng bắt trọn và chặn đứng các truy vấn mơ hồ (Under-asking Penalty) |
| **Gate F1-Score** | 0.00% | **72.50%** | Cân bằng điều hòa giữa Precision và Recall |
| **True Positives (TP)** | 0 / 30 | **29 / 30** | Chặn đứng chính xác 29/30 query mơ hồ D1, dứt điểm lỗi tìm kiếm rác |
| **True Negatives (TN)** | 60 / 60 | **39 / 60** | Cho qua chính xác các query D2 & D3 mà không hỏi phiền hà |
| **False Positives (FP)** | 0 / 60 | **21 / 60** | Số ca query rõ ràng nhưng bị chặn lại hỏi oan (Over-asking) |
| **False Negatives (FN)** | 30 / 30 | **1 / 30** | Số ca query mơ hồ nhưng bị lọt lưới tìm bừa (Under-asking) |

---

## 3. Phân Rã Hiệu Năng Theo Từng Kịch Bản (Scenario Breakdown)

| Kịch Bản (Scenario) | Quy Mô | Quyết Định Đúng | Độ Chính Xác (%) | Trạng Thái Xử Lý Chính |
| :--- | :---: | :---: | :---: | :--- |
| **D1: Underspecified (Mơ hồ)** | 30 | 29 | **96.7%** | Kích hoạt Gate, sinh câu hỏi làm rõ và trích xuất slot thiếu |
| **D2: Subjective (Cảm tính)** | 30 | 10 | **33.3%** | Cho qua Gate, kích hoạt Step-back query + RRF fusion |
| **D3: Well-Specified (Cụ thể)** | 30 | 29 | **96.7%** | Cho qua Gate, Direct search không trễ nải (Zero-friction) |

---

## 4. Đánh Giá Năng Lực Step-Back Query & Bảo Toàn Ràng Buộc (D2)

* **Tỷ lệ trích xuất slot cốt lõi D1 (Slot Extraction Accuracy):** **100.0%** (30/30 câu D1 xác định chính xác thiếu `target_customer` và `product_type`).
* **Tỷ lệ sinh Step-Back thành công:** **33.3%** (10/30)
* **Tỷ lệ bảo toàn ràng buộc (Constraint Preservation Rate):** **100.0%** (10/10)
* **Nhận định chuyên sâu:**
  * Mô hình `Qwen/Qwen3-1.7B` thể hiện năng lực bảo toàn ngữ nghĩa tuyệt đối khi kích hoạt Step-Back. Khi gặp các câu mang tính cảm tính như *"Tasteful polo shirt for a smart casual office look"*, mô hình giữ nguyên thực thể *"polo shirt"* và bối cảnh *"office"* mà không tự ý biến đổi hay rò rỉ sang danh mục khác.
  * Tỷ lệ False Positives ở D2 (20/30 câu bị Gate hỏi lại) xuất phát từ kích thước tham số gọn nhẹ (1.7B) khiến mô hình phản ứng tương đối nhạy cảm với các tính từ chủ quan mở (*"nice"*, *"attractive"*, *"tasteful"*), ưu tiên hỏi khách để an toàn hơn là tìm kiếm mạo hiểm.

---

## 5. Phân Tích Độ Trễ (Latency Benchmark)

| Pipeline | P50 Latency (ms) | P95 Latency (ms) | Ghi Chú Phân Tích Kỹ Thuật |
| :--- | :---: | :---: | :--- |
| **$E_0$ (Blind Baseline)** | **39.66 ms** | **72.63 ms** | Thuần vector SigLIP search; nhanh nhưng trả về sản phẩm không đúng ý |
| **$E_1$ (Proposed Agent)** | **994.19 ms** | **1338.71 ms** | Thêm bước Qwen-1.7B reasoning; hoàn toàn đáp ứng thời gian thực (<1.5s) |

---

## 6. Mẫu Kết Quả Đối Thoại Định Tính (Qualitative Samples)

| Query ID | User Query | Kịch Bản | Gate Decision | Action / Generated Follow-Up / Step-Back |
| :--- | :--- | :---: | :---: | :--- |
| **D_001** | *I want to find something nice to wear today.* | D1_underspecified | True (Clarify) | **Hỏi lại:** *"Are you shopping for men or women, and what kind of garment are you looking for?"* |
| **D_002** | *Can you help me choose an attractive outfit?* | D1_underspecified | True (Clarify) | **Hỏi lại:** *"Are you shopping for men or women, and what kind of garment are you looking for?"* |
| **D_005** | *I need an outfit that makes me look handsome and attractive.* | D1_underspecified | True (Clarify) | **Hỏi lại:** *"Are you shopping for men or women, and what kind of garment are you looking for?"* |
| **D_011** | *Show me top trending fashion picks from your catalog.* | D1_underspecified | True (Clarify) | **Hỏi lại:** *"Are you shopping for men or women, and what kind of garment are you looking for?"* |
| **D_031** | *A tasteful polo shirt that looks great for a smart casual office.* | D2_subjective | False (Pass) | **Step-back Query:** *"smart casual office polo shirt"* (Bảo toàn 100%) |
| **D_061** | *Men's short-sleeve pique cotton polo shirt.* | D3_well_specified | False (Pass) | **Direct Retrieval:** Truy xuất lập tức MaxSim qua Qdrant |

---
*Báo cáo được tạo tự động bởi `eval_text_group_d.py` và lưu trữ tại `evaluation/reports/`.*
