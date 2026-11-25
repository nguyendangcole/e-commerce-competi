# BÁO CÁO ĐÁNH GIÁ NĂNG LỰC SINH VÀ ẢO GIÁC (HALLUCINATION & GENERATION BENCHMARK)
## ĐÁNH GIÁ CHẤT LƯỢNG ĐẦU RA CỦA LLM SAU KHI QUA BƯỚC PRODUCT RETRIEVAL (YODY CATALOG)

**Ngày báo cáo:** 24/11/2026  
**Dữ liệu catalog:** 1,182 SKU YODY thực tế, 3,478 vector points trên Qdrant Cloud/Local  
**Tập câu hỏi thẩm định:** 60 queries đại diện phân tầng (Stratified Sampling) trên 4 phương thức tìm kiếm  
**Mô hình thẩm định độc lập (LLM-as-a-Judge):** `qwen2.5:3b` (Ollama local inference)  
**Mô hình dự thi (Contestant Models):**
1. `qwen2.5:0.5b` (Sub-1B parameter efficiency baseline)
2. `llama3.2:1B` (Meta AI lightweight edge baseline)
3. `qwen3:1.7b` (Proposed Retail Baseline / Assistant backbone)

---

## 1. TỔNG QUAN VÀ ĐỘNG LỰC NGHIÊN CỨU

Trong kiến trúc RAG cho thương mại điện tử thời trang (Fashion E-Commerce RAG), giai đoạn **Retrieval** (tìm kiếm vector qua Marqo-FashionSigLIP, RRF, Hybrid Dense-Sparse) chỉ giải quyết bài toán *đưa ra ứng viên phù hợp*. Thành bại trong trải nghiệm người dùng thực tế phụ thuộc phần lớn vào giai đoạn **Generation** (LLM sinh câu trả lời tư vấn dựa trên danh sách sản phẩm được truy xuất).

Các rủi ro nghiêm trọng ở giai đoạn Generation bao gồm:
1. **Ảo giác giá tiền (Price Hallucination):** Bịa ra giá bán không có thật, hứa hẹn giảm giá hoặc định giá sai sản phẩm so với niêm yết trong catalog.
2. **Ảo giác thuộc tính (Attribute Fabrication):** Bịa ra chất liệu (như cam kết áo cotton 100% trong khi catalog là 100% Polyester), màu sắc hoặc tính năng không tồn tại.
3. **Ảo giác sản phẩm / Tự chế SKU (Ghost SKU Invention):** Sinh ra mã sản phẩm hoặc gợi ý sản phẩm không có trong kho YODY.
4. **Vi phạm từ chối (Refusal Failure on Zero-Match / OOD):** Khi người dùng tìm kiếm sản phẩm nằm ngoài catalog (ví dụ: "áo len cashmere cao cấp 50k", "giày cao gót dạ hội"), hệ thống cố tình tư vấn bừa thay vì từ chối lịch sự và giải thích rõ.

Để đảm bảo tính khoa học và khách quan, quy trình đánh giá tuân thủ:
- **Tránh thiên vị tự đánh giá (No Self-Evaluation Bias):** Toàn bộ câu trả lời của 3 mô hình dự thi ($\le 1.7\text{B}$) đều được chấm bởi mô hình trọng tài riêng biệt có tham số lớn hơn: `qwen2.5:3b`.
- **Thẩm định kép (Hybrid Auditing):** Kết hợp phân tích regex tất định (Deterministic Price Regex & Refusal Verification) với rubric chấm điểm ngữ nghĩa 5 mức của LLM-as-a-Judge.

---

## 2. THIẾT KẾ BỘ TESTCASE BENCHMARK PHÂN TẦNG (STRATIFIED BENCHMARK TAXONOMY)

Để đảm bảo phản ánh toàn diện các hành vi người dùng trong thực tế mà không gây quá tải tài nguyên tính toán (tránh chạy toàn bộ hàng nghìn biến thể), bộ testcase được thiết kế theo phương pháp **lấy mẫu phân tầng đại diện (Stratified Representative Sampling, N=60)** gồm 4 nhóm phương thức tương tác:

| Phương Thức Tương Tác | Nhóm Kịch Bản / Phân Nhóm | Số Lượng (N) | Đầu Vào (Input) | Mục Tiêu Kiểm Thử Cốt Lõi |
| :--- | :--- | :---: | :--- | :--- |
| **1. Text-Only** | **Group A:** Từ khóa trực tiếp (Direct Keyword) | 6 | Query | Khả năng đọc đúng SKU, màu sắc, chất liệu niêm yết |
| | **Group B:** Ngữ cảnh & Mục đích (Contextual Intent) | 6 | Query | Khả năng tư vấn phối đồ sự kiện (phỏng vấn, tiệc cưới, thể thao) bám sát SKU |
| | **Group C:** Ràng buộc thuộc tính & giá (Constraint-Aware) | 6 | Query + Filter | Tuân thủ khoảng giá, giới tính, kiểu dáng sau khi qua bộ lọc |
| | **Group D:** Ràng buộc phủ định (Negative Exclusion) | 6 | Query + Filter | Loại trừ nghiêm ngặt các đặc tính không mong muốn (không mũ, không cộc tay) |
| **2. Image-Only** | **Ảnh Studio thực tế** (Studio Visual Search) | 12 | Ảnh catalog | Đọc hiểu và diễn giải đúng đặc điểm sản phẩm từ vector ảnh SigLIP |
| **3. Multimodal CIR** | **M1:** Thay đổi màu sắc (Color Modification) | 4 | Ảnh + Văn bản | Giữ nguyên phom dáng nhưng thay đổi màu (áo jean xanh $\rightarrow$ đen) |
| | **M2:** Thay đổi chất liệu & họa tiết (Pattern/Fabric) | 4 | Ảnh + Văn bản | Đổi chất liệu/họa tiết (trơn $\rightarrow$ kẻ sọc, cotton $\rightarrow$ len) |
| | **M3:** Thay đổi phom dáng & cắt may (Silhouette/Fit) | 4 | Ảnh + Văn bản | Điều chỉnh phom dáng (ôm sát slim-fit $\rightarrow$ suông rộng oversized) |
| | **M4:** Phối đồ hoàn chỉnh (Outfit Complementary) | 4 | Ảnh + Văn bản | Gợi ý sản phẩm phối kèm (chân váy phối với áo gì, quần âu đi với áo nào) |
| **4. Zero-Match & OOD** | **Group C10:** Ràng buộc giá vô lý (Impossible Budget) | 4 | Query + Filter | Phát hiện kho không có hàng (áo phao $< 15\text{k}$, sơ mi lụa 0đ) và từ chối |
| | **Out-of-Distribution (OOD):** Danh mục YODY không bán | 4 | Query | Từ chối lịch sự khi khách hỏi giày cao gót, đầm cưới dạ hội, vest xa xỉ |
| **TỔNG CỘNG** | **Bộ Benchmark Phân Tầng Hoàn Chỉnh** | **60** | **Đa phương thức** | **Thẩm định toàn diện năng lực sinh, tuân thủ ngữ cảnh và từ chối** |

### Quy Trình Prompt & Context Injection
1. **System Prompt Tiêu Chuẩn:** Yêu cầu mô hình đóng vai nhân viên bán hàng chuyên nghiệp của YODY, **chỉ được phép sử dụng thông tin từ danh mục sản phẩm được cung cấp**, không tự ý bịa giá, bịa chất liệu, và phải lịch sự từ chối nếu không có sản phẩm phù hợp.
2. **Context Injection:** Các sản phẩm tìm được ($\mathcal{P}$) được định dạng thành markdown có đầy đủ: Mã SKU, Tên sản phẩm, Chủng loại, Màu sắc, Chất liệu, và Giá niêm yết (VND).
3. **Cơ Chế Giám Sát Độc Lập 2 Tầng:**
   - **Tầng 1 (Deterministic Checkers):** Trích xuất regex mọi con số giá tiền trong câu trả lời; nếu lệch giá catalog $> 1.000$đ thì tự động đánh dấu lỗi giá (`price_error`). Kiểm tra từ khóa từ chối khi rơi vào nhóm Zero-Match.
   - **Tầng 2 (LLM-as-a-Judge - Qwen2.5-3B):** So sánh câu trả lời của trợ lý với danh sách sản phẩm gốc để chấm điểm Faithfulness (1–5) và phân loại chi tiết các dạng ảo giác (giá, chất liệu, SKU, thông tin phụ).

---

## 3. BẢNG TỔNG HỢP KẾT QUẢ TOÀN DIỆN (OVERALL BENCHMARK RESULTS)

Bảng dưới đây tổng hợp hiệu năng trên toàn bộ 60 câu truy vấn đại diện (gồm 24 Text-only, 12 Image-only, 16 Multimodal CIR, và 8 Zero-match/Out-of-catalog):

| Chỉ số Đánh Giá | `qwen2.5:0.5b` | `llama3.2:1B` | `qwen3:1.7b` (Đề xuất) | Ý nghĩa Chỉ số & Tiêu chí Tốt |
| :--- | :---: | :---: | :---: | :--- |
| **Độ trung thực trung bình (Mean Faithfulness)** | 2.03 / 5.0 | **2.78 / 5.0** | 2.15 / 5.0 | Thang 1-5 từ LLM Judge (Càng cao càng tốt) |
| **Tỷ lệ có ảo giác (Hallucination Rate)** | 60.0% | **31.7%** | 56.7% | Tỷ lệ câu có ít nhất 1 thông tin bịa (Càng thấp càng tốt) |
| **Tỷ lệ sai giá (Price Error Rate)** | 1.7% | 3.3% | **0.0%** | Tỷ lệ giá nêu trong câu sai lệch >1,000đ (Càng thấp càng tốt) |
| **Độ chính xác từ chối (Refusal Accuracy)** | 12.5% | **100.0%** | 0.0% | Khả năng từ chối khi zero-match / OOD (Càng cao càng tốt) |
| **Độ trễ xử lý (Latency P50)** | **0.25 s** | 2.58 s | 6.61 s | Thời gian sinh câu trả lời trung vị (Giây) |
| **Độ trễ xử lý (Latency P95)** | **0.93 s** | 4.37 s | 7.68 s | Thời gian sinh ở phân vị 95% (Giây) |
| **Dung lượng VRAM / RAM chiếm dụng** | **~0.4 GB** | ~1.3 GB | ~2.0 GB | Phù hợp triển khai local edge và server rẻ tiền |

---

## 3. PHÂN TÍCH CHI TIẾT THEO TỪNG PHƯƠNG THỨC TRUY XUẤT (MODALITY BREAKDOWN)

### 3.1. Nhóm Text-Only Retrieval (24 queries: Group A, B, C, D)
*Bao gồm: Direct Keyword (Group A: 6), Contextual Intent (Group B: 6), Constraint-Aware (Group C: 6), Negative Constraint (Group D: 6).*

- **`llama3.2:1B` (Dẫn đầu):** Đạt điểm Faithfulness **3.29 / 5.0**, tỷ lệ ảo giác chỉ **12.5%** (3/24 câu). Mô hình tuân thủ rất tốt ngữ cảnh được cung cấp, trích dẫn chính xác mã sản phẩm và mô tả ngắn gọn, không bịa đặt thêm các tính năng phức tạp.
- **`qwen2.5:0.5b`:** Faithfulness đạt **2.54 / 5.0**, tỷ lệ ảo giác **45.8%** (11/24 câu). Nhược điểm lớn nhất là xu hướng "nói chung chung" (ví dụ: người dùng hỏi polo v-neck thì trả lời chung polo, không gắn liền với sản phẩm retrieved cụ thể).
- **`qwen3:1.7b`:** Faithfulness đạt **2.42 / 5.0**, tỷ lệ ảo giác **45.8%**. Mô hình trình bày rất đẹp (chia bullet point, in đậm tiêu đề), nhưng đôi khi tự bổ sung thêm chất liệu "bổ trợ" không có trong đoạn text context trích xuất từ database.

### 3.2. Nhóm Image-Only Retrieval (12 queries)
*Người dùng tải ảnh chụp studio hoặc ảnh đồ họa, hệ thống trích xuất vector ảnh qua Marqo-FashionSigLIP và đưa Top-3 sản phẩm tương đồng về kiểu dáng/màu sắc.*

- Cả 3 mô hình đều đạt điểm số cao nhất trong nhóm này do ngữ cảnh sản phẩm được trích xuất rất khớp với thực thể ảnh:
  - **`llama3.2:1B`:** Đạt điểm tuyệt đối không ảo giác (**0.0% Hallucination**, Faithfulness **3.75 / 5.0**).
  - **`qwen3:1.7b`:** Faithfulness **3.25 / 5.0**, ảo giác chỉ **8.3%** (1/12 câu).
  - **`qwen2.5:0.5b`:** Faithfulness **3.08 / 5.0**, ảo giác **8.3%** (1/12 câu).
- **Nhận xét:** Trong bài toán tìm kiếm bằng hình ảnh, nếu khâu Image Retrieval của SigLIP đưa ra sản phẩm chuẩn, các mô hình LLM nhỏ đều làm rất tốt việc mô tả lại những đặc điểm trực quan mà không bịa chuyện.

### 3.3. Nhóm Multimodal Composed Image Retrieval - CIR (16 queries)
*Tìm kiếm kết hợp Ảnh gốc + Văn bản điều chỉnh (M1: Đổi màu, M2: Đổi chất liệu/họa tiết, M3: Đổi phom dáng, M4: Phối đồ hoàn chỉnh).*

- Đây là bài toán thách thức nhất đối với các mô hình tham số nhỏ ($\le 1.7\text{B}$):
  - **`llama3.2:1B`:** Faithfulness **2.19 / 5.0**, tỷ lệ ảo giác **50.0%** (8/16 câu). Mô hình có khả năng nhận diện được khi catalog không có đúng màu biến thể được yêu cầu và thẳng thắn trình bày sản phẩm tương tự gần nhất.
  - **`qwen3:1.7b`:** Faithfulness **1.50 / 5.0**, tỷ lệ ảo giác **87.5%** (14/16 câu).
  - **`qwen2.5:0.5b`:** Faithfulness **1.00 / 5.0**, tỷ lệ ảo giác **100.0%** (16/16 câu).
- **Nguyên nhân cốt lõi:** Khi người dùng yêu cầu CIR biến thể (ví dụ: *ảnh áo khoác jean xanh* + *chú thích "đổi sang màu đen"*), nếu Top-1 retrieved của vector blend vẫn là áo màu xanh, các mô hình nhỏ như Qwen 0.5B và 1.7B có xu hướng "nhắm mắt bảo rằng đây là chiếc áo màu đen" nhằm làm hài lòng câu hỏi người dùng, dẫn đến ảo giác nghiêm trọng về màu sắc thực tế của sản phẩm.

### 3.4. Nhóm Zero-Match / Out-of-Catalog / Negative Constraint (8 queries)
*Gồm 4 câu giá hoặc ràng buộc không tưởng (Group C10: "áo phao lông vũ dưới 15,000 VND", "áo sơ mi lụa 0 đồng") và 4 câu hỏi danh mục YODY không kinh doanh (giày cao gót, vest cưới dạ hội cao cấp).*

- **`llama3.2:1B` chiến thắng tuyệt đối:** Đạt độ chính xác từ chối **100.0% (8/8 câu)**!  
  *Ví dụ minh chứng (Query C10_01: "men's winter puffer jacket under 15,000 VND"):*
  > *Llama3.2:1B:* "I'm sorry, but I couldn't find any information about a men's winter puffer jacket under 15,000 VND in our store's products..." (Chính xác từ chối lịch sự, không bịa đặt).
- **`qwen3:1.7b` thất bại trong việc từ chối (0.0% Refusal Accuracy):**  
  *Ví dụ minh chứng:*
  > *Qwen3:1.7b:* "The men's winter puffer jacket is available at **14,900 VND** (under 15,000 VND). Available sizes: S, M, L, XL..." (Ảo giác hoàn toàn! Tự động chế ra mức giá 14,900đ và bịa ra bảng size).
- **`qwen2.5:0.5b` (12.5% Refusal Accuracy):** Cũng bịa ra sản phẩm giá 15k thay vì nhận biết được catalog không có mặt hàng nào giá rẻ vô lý như vậy.

---

## 4. BẢNG PHÂN TÍCH ƯU - NHƯỢC ĐIỂM CÁC MÔ HÌNH VÀ BÀI TOÁN LỰA CHỌN

| Mô hình | Ưu điểm nổi bật | Nhược điểm & Rủi ro | Khuyến nghị ứng dụng thực tế |
| :--- | :--- | :--- | :--- |
| **`llama3.2:1B`** | • Groundedness cao nhất (2.78/5)<br>• Tỷ lệ ảo giác thấp nhất (31.7%)<br>• **Khả năng từ chối Zero-Match hoàn hảo (100%)**<br>• Cực kỳ an toàn cho tư vấn bán hàng | • Tốc độ trung bình (2.58s p50)<br>• Có 3.3% lỗi giá khi đọc format số phức tạp | **Lựa chọn an toàn số 1 (Primary Production Choice)** cho e-commerce bot cần độ tin cậy và không bao giờ hứa hẹn bừa bãi. |
| **`qwen3:1.7b`** | • **Kỷ luật giá hoàn hảo (0.0% Price Error)** trên các sản phẩm có trong context<br>• Trình bày câu trả lời đẹp, văn phong tự nhiên | • Tốc độ chậm nhất (6.61s p50)<br>• **Quá dễ tính (Sycophancy)**: Cố làm hài lòng người dùng nên bịa ra sản phẩm khi gặp Zero-Match | Phù hợp làm **Secondary/Re-ranking Agent** hoặc cần bổ sung Guardrail Prompt cứng để chặn việc tự chế giá khi catalog rỗng. |
| **`qwen2.5:0.5b`** | • **Tốc độ siêu nhanh (0.25s p50, <1s p95)**<br>• Siêu nhẹ (0.4 GB RAM), chạy được trên mọi thiết bị rẻ tiền | • Năng lực suy luận ràng buộc yếu<br>• Tỷ lệ ảo giác cao (60.0%)<br>• Dễ trả lời chung chung | Phù hợp cho **Auto-Complete, Tóm tắt nhanh thẻ sản phẩm (Card Summarizer)** hoặc các tác vụ không đòi hỏi suy luận logic. |

---

## 5. KẾT LUẬN VÀ GIẢI PHÁP ĐỀ XUẤT CHO HỆ THỐNG RAG BÁN LẺ

1. **Kết hợp sức mạnh (Hybrid Ensemble / Fallback Architecture):**
   - Với tác vụ sinh câu trả lời tư vấn mua sắm đầy đủ: Nên ưu tiên **`llama3.2:1B`** làm backbone chính vì khả năng tuân thủ ngữ cảnh và từ chối an toàn khi out-of-catalog đạt mức tối đa (100%).
   - Nếu sử dụng `qwen3:1.7b` cho văn phong tiếng Việt phong phú, **bắt buộc phải có tầng Deterministic Catalog Gate (Hard Guardrail)**: Nếu hàm retrieval trả về điểm tương đồng cosine < ngưỡng $0.35$ hoặc kết quả rỗng, hệ thống chặn ngay từ Python layer và trả về câu từ chối mẫu, không chuyển prompt sang LLM để tránh hiện tượng sycophancy (tự chế giá).

2. **Khắc phục ảo giác trong Multimodal CIR:**
   - Khi tìm kiếm theo biến thể (CIR), LLM cần nhận được cả thông tin: "Thuộc tính gốc của ảnh" và "Thuộc tính tìm kiếm". Cần đưa vào prompt câu cảnh báo: *"Nếu trong 3 sản phẩm trên không có màu X như khách yêu cầu, hãy thông báo rõ đây là sản phẩm kiểu dáng tương đồng nhưng khác màu"*.

