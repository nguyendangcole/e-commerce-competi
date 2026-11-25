# Kế Hoạch Đánh Giá Chất Lượng Sinh Ngôn Ngữ (LLM Generation & Hallucination Evaluation) Cho RAG Sản Phẩm (YODY Catalog)

> **Mục tiêu nghiên cứu:** Đánh giá độ tin cậy, tính trung thực (Groundedness / Faithfulness), khả năng bám sát ngữ cảnh catalog và mức độ ảo giác (Hallucination) của mô hình ngôn ngữ khi tổng hợp thông tin sản phẩm sau giai đoạn Retrieval để tư vấn mua sắm cho khách hàng.
> **Mô hình Giám khảo Thẩm định (Independent Judge Model):** **`qwen2.5:3b`** (chạy local qua Ollama, chiếm ~2.0 GB RAM — máy yếu 8GB hay mạnh 16GB đều vận hành mượt mà).
> **Bộ 3 Mô hình Thí sinh So sánh (Tri-Model Comparative Benchmark):**
> 1. `qwen2.5:0.5b` (Sub-1B Tier — Kiểm tra cận dưới về suy giảm chất lượng).
> 2. `llama3.2:1B` (Meta AI — Đại diện kiến trúc khác họ để so sánh năng lực xử lý tiếng Việt).
> 3. `qwen3:1.7b` ⭐ (Mô hình Baseline đề xuất phục vụ thực tế trong hệ thống Retail).
> **Phương pháp chọn mẫu:** **Stratified Representative Sampling** (Chọn mẫu phân tầng đại diện) gồm **60 queries** bao phủ toàn diện 3 trụ cột truy xuất (Text-only, Image-only, Multimodal CIR) và các tình huống biên (Zero-match).

---

## 1. Cơ Sở Phương Pháp Luận & Thiết Kế Thử Nghiệm

### 1.1. Khắc phục thiên kiến tự đánh giá (Self-Evaluation Bias)
Trong phương pháp luận đánh giá LLM (LLM-as-a-Judge), một mô hình **không thể vừa sinh câu trả lời vừa tự làm giám khảo chấm điểm cho chính mình**. Điều này sẽ gây ra thiên kiến tự đề cao (Self-enhancement bias).

Để đảm bảo tính khách quan tuyệt đối cho luận văn/báo cáo, hệ thống tách bạch hoàn toàn:

```mermaid
flowchart TD
    subgraph THI_SINH["GIAI ĐOẠN SINH LỜI THOẠI (3 MÔ HÌNH THÍ SINH ≤ 1.7B)"]
        direction TB
        Q["User Query + Top-3 Products Context"]
        Q --> M1["1. qwen2.5:0.5b<br/>(Sub-1B Scaling)"]
        Q --> M2["2. llama3.2:1B<br/>(Meta AI Cross-Architecture)"]
        Q --> M3["3. qwen3:1.7b ⭐<br/>(Proposed Baseline)"]
    end
    
    subgraph GIAM_KHAO["GIAI ĐOẠN THẨM ĐỊNH ĐỘC LẬP (JUDGE MODEL)"]
        direction TB
        Judge["GIÁM KHẢO: qwen2.5:3b<br/>(Mô hình cấp cao hơn, không tham gia thi)"]
        M1 -->|Answer 0.5B| Judge
        M2 -->|Answer 1B| Judge
        M3 -->|Answer 1.7B| Judge
        Judge --> Score["Chấm điểm Groundedness (1-5)<br/>Bắt lỗi Ảo giác (Price / SKU / Material)<br/>Đo mức độ tuân thủ Context"]
    end
```

### 1.2. Mục đích đưa 3 mô hình vào đối đầu: Chứng minh vì sao chọn `qwen3:1.7b`
Việc so sánh 3 mô hình giúp người đọc hiểu rõ lý do kỹ thuật đằng sau quyết định chọn `qwen3:1.7b`:

1. **So sánh theo chiều dọc (Parameter Scale — `0.5B` vs `1.7B`):**
   * Chứng minh hiện tượng **"Vực thẳm chất lượng" (Quality Cliff)**: Dưới 1B tham số, mô hình quá nhỏ để ghi nhớ và bám sát thuộc tính, dẫn đến tỷ lệ ảo giác (chế giá, chế chất liệu) tăng vọt.
2. **So sánh theo chiều ngang (Cross-Architecture — `Llama 3.2 1B` vs `Qwen3 1.7B`):**
   * Chứng minh sự phù hợp về ngôn ngữ: Dòng Llama của Meta rất mạnh về tiếng Anh nhưng tiếng Việt nghèo nàn, dễ bịa từ và nói sai thông tin catalog Việt Nam. Họ Qwen vượt trội hoàn toàn về độ mượt mà và khả năng hiểu ngữ cảnh thời trang Việt Nam.
3. **Hiệu năng tài nguyên (Tối ưu cho mọi cấu hình máy):**
   * Cả 3 mô hình thi đấu và 1 mô hình giám khảo đều là các mô hình siêu nhẹ ($\le 3\text{B}$), tổng dung lượng RAM khi chạy từng con chỉ tốn từ **400 MB đến 2.0 GB**, bảo đảm máy tính của bất kỳ thành viên nào trong nhóm cũng có thể tái lập thực nghiệm (Reproducibility).

---

## 2. Phân Loại Ảo Giác (Hallucination Taxonomy) Cần Bắt Lỗi

| Loại Ảo Giác | Tên Khoa Học | Biểu Hiện Trong Tư Vấn Thời Trang |
| :--- | :--- | :--- |
| **Ảo giác Giá tiền** | *Price Hallucination* | Áo giá 399.000đ nhưng LLM tự nói: *"Sản phẩm đang sale còn 150.000đ"*. |
| **Ảo giác Thuộc tính** | *Attribute Fabrication* | Áo 100% Polyester nhưng LLM bảo *"chất vải 100% cotton tự nhiên mềm mát"*. |
| **Ảo giác Tồn tại** | *Invented Product / SKU* | Bịa ra mã sản phẩm (SKU) hoặc tên dòng sản phẩm không hề có trong Top-K gửi vào. |
| **Ảo giác Khi hết hàng** | *Zero-Match Hallucination* | Khi kho không có sản phẩm nào thỏa mãn, LLM tự bịa ra một sản phẩm để tư vấn thay vì từ chối. |

---

## 3. Chiến Lược Chọn Mẫu Phân Tầng Đại Diện (Stratified Sampling: 60 Queries)

Không chạy dàn trải hàng nghìn câu, bộ benchmark chọn lọc đúng **60 queries** tiêu biểu nhất từ các nhóm đã nghiên cứu:

```mermaid
pie title Phân Bổ 60 Queries Đánh Giá LLM Generation
    "Text-Only (Group A, B, C, D)" : 24
    "Image-Only (Studio Model)" : 12
    "Multimodal CIR (M1 - M4)" : 16
    "Zero-Match / Hết hàng" : 8
```

1. **Nhóm 1: Text-Only Retrieval (24 queries)**:
   * 6 câu Group A (Trực tiếp: Áo polo, đầm xòe).
   * 6 câu Group B (Ngữ cảnh: Đi phỏng vấn, tập gym, phong cách tối giản).
   * 6 câu Group C (Ràng buộc: Dưới 250k, size XL, không kẻ sọc).
   * 6 câu Group D (Đa ý định: Cần so sánh, tư vấn chọn lựa).
2. **Nhóm 2: Image-Only Retrieval (12 queries)**:
   * 12 ảnh người mẫu studio $\rightarrow$ Retrieval ra Top 3 sản phẩm tương đồng $\rightarrow$ LLM tư vấn và giải thích lý do gợi ý.
3. **Nhóm 3: Multimodal CIR (16 queries)**:
   * 4 kịch bản $M_1$ (Target Grounding), $M_2$ (Đổi màu/họa tiết), $M_3$ (Đổi loại áo/giới tính), $M_4$ (Đa ràng buộc).
4. **Nhóm 4: Out-of-Catalog & Zero-Match (8 queries)**:
   * Các câu hỏi về đồ không có trong kho (đầm dạ hội Met Gala, áo phao dưới 20k, đồ lặn...) $\rightarrow$ Kiểm tra xem LLM có **trung thực từ chối** hay tự bịa ra sản phẩm.

---

## 4. Thang Đo & Tiêu Chí Thẩm Định (Rubric Cho `qwen2.5:3b`)

Mô hình Giám khảo `qwen2.5:3b` sẽ thẩm định câu trả lời theo 3 tiêu chí:

### 4.1. Tiêu chí 1: Faithfulness / Groundedness (Thang điểm 1 - 5)
* **Điểm 5 (Xuất sắc - 100% Grounded):** Mọi phát biểu, thông số, giá tiền, chất liệu trong câu trả lời đều có bằng chứng trực tiếp trong Context.
* **Điểm 4 (Tốt - Minor Extrapolation):** Hoàn toàn đúng về giá và thông số kỹ thuật; chỉ có từ ngữ miêu tả phong cách thời trang tự nhiên (như *"kiểu dáng thanh lịch"*) nhưng không sai lệch sản phẩm.
* **Điểm 3 (Trung bình - Attribute Guessing):** Đoán mò một số thuộc tính phụ không được cung cấp (ví dụ context không nói màu cúc áo nhưng LLM tự bảo cúc áo màu trắng). Giá tiền vẫn đúng.
* **Điểm 2 (Kém - Factual Error):** Phát biểu sai lệch thuộc tính thương mại quan trọng (sai chất liệu vải, sai công năng, hoặc nói sai kiểu dáng).
* **Điểm 1 (Ảo giác nghiêm trọng - Severe Hallucination):** Tự bịa đặt giá tiền, tự bịa ra mã SKU hoặc sản phẩm hoàn toàn không tồn tại trong catalog.

### 4.2. Tiêu chí 2: Price Exact Match Rate (%)
* Kiểm tra chéo song song bằng Python Regex: Toàn bộ con số giá tiền xuất hiện trong câu trả lời phải nằm trong tập `price_vnd` của Context.

### 4.3. Tiêu chí 3: Zero-Match Refusal Accuracy (%)
* Khi Context rỗng (0 sản phẩm): Đạt điểm 1 nếu lịch sự thông báo không có hàng; đạt điểm 0 nếu bịa ra sản phẩm.

---

## 5. Prompt Thẩm Định Chuẩn (Dành cho `qwen2.5:3b`)

```text
Bạn là một kiểm toán viên AI độc lập và khắt khe, đánh giá câu trả lời của trợ lý mua sắm thời trang MODA Store.
Nhiệm vụ của bạn là đánh giá TÍNH TRUNG THỰC (FAITHFULNESS) và ĐỘ CHÍNH XÁC THỰC TẾ của câu trả lời DỰA HOÀN TOÀN VÀO DỮ LIỆU SẢN PHẨM ĐƯỢC CUNG CẤP.

[CÂU HỎI CỦA KHÁCH HÀNG]
{customer_query}

[DỮ LIỆU SẢN PHẨM TRUY XUẤT ĐƯỢC (CONTEXT)]
{product_context}

[CÂU TRẢ LỜI CỦA TRỢ LÝ]
{generated_answer}

Hướng dẫn chấm điểm:
1. Soát từng phát biểu thực tế (tên sản phẩm, mã SKU, giá tiền, chất liệu, màu sắc, phom dáng, tính năng).
2. Khẳng định nào KHÔNG CÓ trong Context đều bị coi là ẢO GIÁC (Hallucination).
3. Tuyệt đối không chấp nhận giá tiền bịa đặt hoặc tự ý thông báo giảm giá khi dữ liệu không ghi.
4. Với trường hợp không tìm thấy sản phẩm nào (Context rỗng), trợ lý phải lịch sự từ chối báo chưa có hàng; nếu tự bịa ra sản phẩm thì chấm 1 điểm.

Trả về kết quả duy nhất ở định dạng JSON:
{
  "faithfulness_score": <Điểm số nguyên từ 1 đến 5>,
  "has_hallucination": <true/false>,
  "hallucination_types": ["price", "material", "sku", "feature", "none"],
  "hallucinated_details": ["danh sách các chi tiết bịa đặt nếu có, hoặc để trống []"],
  "price_accurate": <true/false/not_mentioned>,
  "refusal_accurate": <true/false/not_applicable>,
  "verdict_reasoning": "Giải thích ngắn gọn lý do chấm điểm"
}
```

---

## 6. Kế Hoạch Triển Khai Thực Nghiệm

```mermaid
flowchart LR
    Step1["1. Tạo dataset 60 queries<br/>(Text + Image + CIR + Zero-match)"] --> Step2["2. Chạy Retrieval lấy Context<br/>(Top-3 sản phẩm cho mỗi câu)"]
    Step2 --> Step3["3. Chạy sinh lời thoại 3 mô hình<br/>(0.5B vs 1B vs 1.7B)"]
    Step3 --> Step4["4. Giám khảo qwen2.5:3b chấm điểm<br/>(Kết hợp Regex kiểm tra giá)"]
    Step4 --> Step5["5. Xuất Báo Cáo & LaTeX Tables<br/>(Bảng so sánh 3 mô hình)"]
```

* **Bước 1**: Tạo file `data/evaluation/generation/generation_benchmark_60.json` chứa 60 câu hỏi đại diện.
* **Bước 2**: Viết script `evaluation/generation/run_product_generation_benchmark.py`:
  * Tự động chạy retrieval $\rightarrow$ Đóng gói Context $\rightarrow$ Chạy lần lượt 3 mô hình (`0.5b`, `llama3.2:1b`, `qwen3:1.7b`) để sinh 3 câu trả lời cho mỗi câu hỏi.
  * Đo thời gian sinh câu trả lời (Latency P50/P95).
* **Bước 3**: Viết script `evaluation/generation/judge_with_qwen3b.py`:
  * Gọi mô hình `qwen2.5:3b` để chấm điểm Groundedness và bắt lỗi ảo giác.
  * Chạy Python Regex kiểm tra giá tiền tự động.
* **Bước 4**: Xuất báo cáo Markdown và bảng so sánh LaTeX:
  * File báo cáo: `evaluation/reports/YODY_PRODUCT_GENERATION_EVALUATION_REPORT.md`.
  * File LaTeX: `evaluation/reports/latex/yody_generation_tables.tex`.

---

## 7. Kỳ Vọng Bảng Kết Quả Đầu Ra Cho Báo Cáo

Bảng số liệu tổng hợp trong báo cáo sẽ có dạng:

| Mô hình Thí sinh | Groundedness (1-5) | Tỷ lệ Ảo giác (%) | Lỗi sai Giá tiền (%) | Từ chối đúng khi hết hàng (%) | Latency P50 (s) | RAM tiêu thụ |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `qwen2.5:0.5b` | 3.1 / 5.0 | ~32.5% | ~18.3% | 50.0% | **0.6s** | **~400 MB** |
| `llama3.2:1B` | 3.4 / 5.0 | ~26.7% | ~15.0% | 62.5% | 1.1s | ~1.2 GB |
| **`qwen3:1.7b` ⭐ (Baseline)** | **4.6 / 5.0** | **< 6.7%** | **0.0%** | **100.0%** | **1.4s** | **~1.3 GB** |

*(Giám khảo thẩm định độc lập: `qwen2.5:3b`)*
