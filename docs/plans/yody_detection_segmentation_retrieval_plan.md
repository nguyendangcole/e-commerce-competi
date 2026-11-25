# Kế hoạch Triển khai & Thực nghiệm: Cải thiện Visual Retrieval với Object Detection (Grounding DINO) & Segmentation (SAM 2) trên Bộ Dữ liệu YODY

> **Câu hỏi Nghiên cứu Trọng tâm (Research Questions):**
> 1. **RQ1 (Hiệu quả Tiền xử lý Vùng nhìn):** Việc loại bỏ nhiễu nền và tách biệt trang phục bằng **Grounding DINO (`E1 - Box Crop`)** và **SAM 2 (`E2 - Mask Crop`)** cải thiện bao nhiêu % độ chính xác tìm kiếm (`Hit@1`, `Hit@5`, `MRR`) so với đưa nguyên bức ảnh vào **FashionSigLIP (`E0 - Baseline`)**?
> 2. **RQ2 (Happy Case vs. Worst Case):** Mức độ cải thiện của `E1` và `E2` khác biệt như thế nào giữa tập **`ảnh model` (Happy Case — nền sạch, phối nhiều món đồ)** và tập **`ảnh feedback` (Worst Case — ảnh người dùng chụp thực tế, nền phòng khách bừa bộn)**?
> 3. **RQ3 (Blind vs. Category-Guided Detection):** Khi không biết trước loại trang phục khách tìm (`E1-Generic`) so với khi biết rõ loại trang phục mục tiêu (`E1-Guided`, ví dụ từ câu chat hoặc danh mục), hiệu năng thay đổi ra sao?
> 4. **RQ4 (Đánh đổi Chi phí Hệ thống — Trade-off):** Chi phí tăng thêm về độ trễ (`Latency ms/query`) và bộ nhớ (`GPU/MPS Memory`) của `E1` và `E2` có xứng đáng với mức tăng độ chính xác hay không?

---

## 1. Tổng quan Bộ Dữ liệu Thực nghiệm YODY (`~/Downloads/ảnh tải`)

Bộ dữ liệu YODY được chia làm **3 tập ảnh tách biệt**, đóng 3 vai trò rõ ràng trong hệ thống:

| Tập dữ liệu | Số lượng SKU | Tổng số ảnh | Trung bình ảnh / SKU | Vai trò trong Thực nghiệm | Đặc điểm Thị giác (Visual Characteristics) |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **1. `ảnh studio/`** + `catalog_yody_enriched_en.csv` | **1,182 SKUs** *(4 nhóm: Tops 621, Bottoms 288, Accessories 189, Full body 84)* | **3,473 ảnh** (`.webp`) | ~2.94 ảnh/SKU *(335 SKU có 1 ảnh; còn lại 2–20 ảnh)* | **Gallery / Index (Nạp vào Qdrant)** | Ảnh sản phẩm chuẩn studio trên **nền xám nhạt đồng nhất (`#D9D9D9`)**, không có người. Các ảnh trong cùng 1 SKU là các biến thể màu sắc/góc chụp $\rightarrow$ dùng cơ chế **Multi-View MaxSim (`group_by="sku"`)**. |
| **2. `ảnh model/`** | **815 SKUs** *(100% nằm trong Studio)* | **7,295 ảnh** (`.webp`) | ~8.95 ảnh/SKU | **Query Set 1 — Happy Case** | Người mẫu mặc đồ trong studio, ánh sáng chuẩn, nền sạch. **Thách thức:** Người mẫu mặc nguyên bộ (cả Áo + Quần + Mũ + Giày), dễ gây nhiễu nếu SKU cần tìm chỉ là chiếc Quần (`205 SKUs`) hoặc chiếc Áo (`524 SKUs`). |
| **3. `ảnh feedback/`** | **79 SKUs** *(100% nằm trong Studio)* | **1,987 ảnh** (`.jpg`) | ~25.15 ảnh/SKU | **Query Set 2 — Worst Case (In-the-wild)** | Ảnh khách hàng chụp thực tế. **Thách thức:** Nhiễu nền cực nặng (phòng khách, tranh treo tường, quạt máy, sàn gạch hoa, đồ chơi, người phụ đứng cạnh, hoặc áo treo tủ gỗ còn nguyên tem mác giấy). |

---

## 2. Kiến trúc 3 Pipeline Thực nghiệm (`E0`, `E1`, `E2`)

```
====================================================================================================
[E0 — BASELINE: Full Image Retrieval]
====================================================================================================
Ảnh Query gốc (Model / Feedback)
   │  (Giữ nguyên toàn bộ nền + người + phụ kiện)
   ▼
[FashionSigLIP Image Encoder (Resize 224x224)] ──► Vector v_E0 (768-d) ──► Qdrant MaxSim (group_by="sku")


====================================================================================================
[E1 — DETECTION: Grounding DINO -> Box Crop -> SigLIP]
====================================================================================================
Ảnh Query gốc + Text Prompt ──► [Grounding DINO] ──► Tọa độ Bounding Box (x1, y1, x2, y2)
                                                           │
                                                           ├── (Nếu 0 box: Fallback về Ảnh gốc E0)
                                                           ▼
                                              [CẮT ẢNH (Box Crop + 5% padding)]
                                              (Loại bỏ toàn bộ cảnh vật ngoài hộp)
                                                           │
                                                           ▼
                                    [FashionSigLIP Image Encoder] ──► Vector v_E1 ──► Qdrant MaxSim


====================================================================================================
[E2 — SEGMENTATION: Grounding DINO -> SAM 2 -> Mask Crop -> SigLIP]
====================================================================================================
Ảnh Query gốc + Box từ E1 ──► [SAM 2 (Segment Anything 2)] ──► Mặt nạ nhị phân (Pixel-level Mask)
                                                                       │
                                                                       ▼
                                              [TÁCH NỀN + CẮT ẢNH (Mask Crop)]
                                              1. Tô vùng ngoài Mask bằng màu xám Studio (#D9D9D9)
                                              2. Cắt gọn theo khung Bounding Box (x1, y1, x2, y2)
                                                                       │
                                                                       ▼
                                    [FashionSigLIP Image Encoder] ──► Vector v_E2 ──► Qdrant MaxSim
```

### Chi tiết các biến thể của `E1` và `E2` (Giải quyết câu hỏi: *"Làm sao DINO biết cần tìm món đồ nào?"*)

Vì Grounding DINO cần **Text Prompt** để biết phải đóng khung vật thể nào, trong thực nghiệm ta chia làm **2 chế độ rõ ràng**:

1. **Chế độ `Generic` (`E1-Generic` / `E2-Generic` — Giả lập khách CHỈ gửi ảnh, không gõ chữ):**
   * **Prompt cố định:** `"shirt . t-shirt . polo shirt . jacket . coat . trousers . jeans . shorts . skirt . dress . clothing ."`
   * **Quy tắc chọn Box (Dominant Box Selection):** Nếu DINO phát hiện nhiều box trong ảnh, chọn box có điểm tổng hợp cao nhất theo **Độ tự tin $\times$ Diện tích $\times$ Độ gần tâm ảnh** (ưu tiên món đồ chính chiếm khung hình trung tâm).
   * **Mục đích:** Đo xem chỉ riêng việc **cắt bỏ nền phòng khách bừa bộn** trong `ảnh feedback` đã giúp cải thiện bao nhiêu %.

2. **Chế độ `Category-Guided` (`E1-Guided` / `E2-Guided` — Giả lập biết loại sản phẩm cần tìm từ câu chat hoặc bộ lọc):**
   * **Prompt động theo danh mục:** Lấy `product_type` (hoặc `category`) của sản phẩm làm prompt cho Grounding DINO (ví dụ: `"jeans"`, `"polo shirt"`, `"windbreaker jacket"`).
   * **Mục đích:** Khi người mẫu trong `ảnh model` mặc cả Áo lẫn Quần, chế độ này giúp DINO **chỉ cắt đúng chiếc Quần (hoặc chiếc Áo)** đang cần tìm, loại bỏ hoàn toàn sự gây nhiễu của món đồ còn lại.

---

## 3. Làm sao Kiểm tra Grounding DINO & SAM 2 đã Box/Mask Đúng chưa mà KHÔNG CẦN Ngồi Vẽ Nhãn Tay?

Bạn **không cần** ngồi vẽ Ground Truth Bounding Box thủ công cho hàng nghìn bức ảnh. Chúng ta sử dụng **3 phương pháp kiểm chứng không tốn sức (Zero / Minimal Manual Effort)** sau đây:

### Phương pháp 1: Đánh giá Tự động 100% trên Toàn bộ Tập ảnh (Stage-1 Telemetry)
Khi chạy Grounding DINO trên toàn bộ `1,987 ảnh feedback` và `7,295 ảnh model`, ta biết chắc chắn **100% ảnh đều có chứa sản phẩm thật**. Do đó, máy tự động đo được ngay:
* **Detection Coverage Rate (%) (Tỷ lệ bắt được vật thể):**
  $$\text{Coverage Rate} = \frac{\text{Số ảnh DINO tìm được } \ge 1 \text{ box (với confidence } \ge \tau)}{\text{Tổng số ảnh truy vấn}} \times 100\%$$
* **Fallback Rate (%) (Tỷ lệ bỏ sót):** Tỷ lệ ảnh DINO không tìm ra box nào (phải quay về dùng ảnh gốc `E0`).
* **Mean Box Confidence & Box Area Ratio:** Điểm tự tin trung bình của DINO và tỷ lệ diện tích hộp cắt ra so với diện tích ảnh gốc (ví dụ: trên `ảnh feedback`, hộp cắt ra trung bình chiếm `38%` diện tích ảnh gốc $\rightarrow$ chứng tỏ đã lọc bỏ được `62%` diện tích nền nhiễu!).

### Phương pháp 2: Detection Sanity Check / Manual Crop Validation (Trên 100–200 ảnh mẫu, KHÔNG cần vẽ Box)
Đây là phương pháp kiểm tra nhanh chất lượng vùng cắt (**Manual Crop Validation**, thay vì đo mAP hay IoU tốn công vẽ tọa độ):

1. **Cách thực hiện:**
   * Lấy khoảng **100–200 ảnh đại diện** (ví dụ: 50–100 `ảnh model` + 50–100 `ảnh feedback`), chạy Grounding DINO và xuất ảnh ghép `[Ảnh gốc + Box] → [Ảnh DINO Crop]` kèm thông tin `Target SKU` & `Target Product Type`.
   * Kiểm tra thủ công từng ảnh và chỉ cần đánh dấu nhị phân **`Success (Yes)`** hoặc **`Failure (No)`**.

2. **Định nghĩa Tiêu chí `Success` / `Failure` rõ ràng (để kết quả có tính tái lập — Reproducible):**
   Một ảnh được tính là **`Success (Yes)`** khi thỏa mãn đồng thời **3 điều kiện**:
   * **Đúng mục tiêu (Target Match):** Box bao quanh đúng sản phẩm mục tiêu (ví dụ Target là `Jeans` thì phải khoanh vào quần jeans, không phải khoanh nhầm sang áo sơ mi).
   * **Độ phủ đầy đủ (Completeness):** Box không cắt cụt mất phần lớn sản phẩm (phải giữ được $\ge 70\%$ diện tích món đồ mục tiêu, không bị cắt mất nửa thân váy/áo).
   * **Độ tinh khiết (Purity / Tightness):** Box không chứa quá nhiều món đồ khác hoặc cảnh nền thừa (không lấy cả người từ đầu đến chân khi mục tiêu chỉ là chiếc áo hoặc chiếc quần).

3. **Ví dụ Bảng Đánh giá (Annotation Log):**

| Image | Target SKU (`product_type`) | DINO Crop thực tế | Correct? (`Success/Failure`) | Lý do (nếu Failure) |
| :--- | :--- | :--- | :---: | :--- |
| `img_001` | `QJN5012` (`Jeans`) | Quần jeans | **Yes** | Bao trọn quần, tách khỏi áo |
| `img_002` | `APM3041` (`Polo shirt`) | Áo polo | **Yes** | Cắt gọn áo, bỏ nền phòng khách |
| `img_003` | `QJN5012` (`Jeans`) | Áo sơ mi | **No** | Khoanh nhầm sang áo của người mẫu |
| `img_004` | `WDR2010` (`Dress`) | Váy bị cắt mất nửa dưới | **No** | Cắt cụt $>50\%$ sản phẩm |

4. **Công thức Chỉ số Báo cáo:**
   $$\text{Crop Success Rate} = \frac{\text{Số ảnh crop đúng target (Success)}}{\text{Tổng số ảnh kiểm tra}} \times 100\%$$

### Phương pháp 3: Tính `Box IoU` và `Mask IoU / Dice` Tự động 100% trên Tập `ảnh studio` (Auto Ground-Truth)
Nếu báo cáo của bạn bắt buộc phải có con số **`Box IoU`** và **`Mask IoU / Dice Score`** chuẩn toán học mà không muốn vẽ tay:
* Toàn bộ **3,473 `ảnh studio`** của YODY đều được chụp trên **nền xám phẳng đồng nhất (`RGB ≈ 217, 217, 217`)**.
* Bằng thuật toán tách ngưỡng màu nền tự động (`|pixel - bg_color| > threshold`), code có thể **sinh tự động 100% Ground-Truth Mask và Ground-Truth Bounding Box chuẩn từng pixel** trên một tập con của `ảnh studio` (hoặc ghép sản phẩm Studio lên nền phòng khách bất kỳ — kỹ thuật *Synthetic Background Compositing*).
* Từ đó máy tự động tính chính xác tuyệt đối:
  * **Box IoU** của Grounding DINO.
  * **Mask IoU & Dice Coefficient** của SAM 2.

---

## 4. Hệ thống Các Chỉ số Đánh giá (Evaluation Metrics)

Mọi thí nghiệm (`E0`, `E1-Generic`, `E1-Guided`, `E2-Generic`, `E2-Guided`) đều được chấm trên **3 nhóm chỉ số**:

### 4.1. Nhóm 1 — Chỉ số Chất lượng Tìm kiếm (Retrieval Metrics — Quan trọng nhất)
Đánh giá dựa trên nhãn thư mục `SKU` có sẵn của từng ảnh truy vấn:
* **Micro Hit@1 (Top-1 Accuracy):** Tỷ lệ % tổng số ảnh truy vấn tìm trúng đúng `SKU` ngay ở vị trí đầu tiên (Top 1).
* **Hit@5 / Recall@5:** Tỷ lệ % ảnh truy vấn có `SKU` đúng nằm trong Top 5 kết quả trả về.
* **Macro Hit@1 (Per-SKU Balanced Accuracy):** Trung bình `Hit@1` của từng `SKU` (tránh việc một vài SKU có tới 200 ảnh feedback làm lệch kết quả chung).
* **MRR@5 (Mean Reciprocal Rank):**
  $$\text{MRR@5} = \frac{1}{N} \sum_{i=1}^{N} \frac{1}{\text{rank}_i}$$
  *(Nếu đúng ở Top 1 được 1.0 điểm, Top 2 được 0.5 điểm, Top 3 được 0.33 điểm...)*

### 4.2. Nhóm 2 — Chỉ số Tầng Phát hiện & Tách nền (Detection & Segmentation Metrics)
* **Detection Coverage Rate (%):** Tỷ lệ % ảnh DINO phát hiện được trang phục (không bị fallback).
* **Background Removal Ratio (%):** Tỷ lệ % diện tích pixel nền nhiễu đã được loại bỏ khỏi khung hình trước khi đưa vào SigLIP.
* **Localization Accuracy (Visual Audit @ 50 mẫu) / Auto-GT IoU & Dice:** Độ chính xác của hộp giới hạn DINO và mặt nạ SAM 2.

### 4.3. Nhóm 3 — Chỉ số Hiệu năng Hệ thống (System & Resource Metrics)
* **End-to-End Latency (`ms/query`):** Thời gian trung bình xử lý 1 ảnh truy vấn, tách bạch từng khâu:
  $$T_{\text{total}} = T_{\text{DINO}} + T_{\text{SAM2}} + T_{\text{SigLIP}} + T_{\text{Qdrant}}$$
* **Peak Memory Usage (`MB` / `GB`):** Lượng RAM / GPU / Apple Silicon MPS Memory tiêu thụ tối đa khi nạp thêm Grounding DINO và SAM 2.

---

## 5. Bảng So sánh Kết quả Dự kiến (Template Báo cáo Thực nghiệm)

Khi chạy xong bộ script đánh giá, báo cáo tự động sẽ xuất ra bảng tổng hợp theo cấu trúc sau (riêng cho tập **Happy Case - `ảnh model`** và tập **Worst Case - `ảnh feedback`**):

| Thí nghiệm (Experiment) | Pipeline Xử lý | Detection Coverage (%) | Hit@1 (%) | Hit@5 (%) | Macro Hit@1 (%) | MRR@5 | Latency (ms/img) | Peak Memory (GB) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`E0` (Baseline)** | `Full Image → SigLIP` | — | `...` | `...` | `...` | `...` | `...` | `...` |
| **`E1a` (Detection - Blind)** | `Grounding DINO (Generic) → Box Crop → SigLIP` | `...` | `...` | `...` | `...` | `...` | `...` | `...` |
| **`E1b` (Detection - Guided)** | `Grounding DINO (Category) → Box Crop → SigLIP` | `...` | `...` | `...` | `...` | `...` | `...` | `...` |
| **`E2a` (Segmentation - Blind)** | `DINO (Generic) → SAM 2 → Mask Crop (#D9D9D9) → SigLIP` | `...` | `...` | `...` | `...` | `...` | `...` | `...` |
| **`E2b` (Segmentation - Guided)** | `DINO (Category) → SAM 2 → Mask Crop (#D9D9D9) → SigLIP` | `...` | `...` | `...` | `...` | `...` | `...` | `...` |

> **Lưu ý Kỹ thuật Quan trọng ở `E2` (Tránh tụt điểm khi dùng SAM 2):**
> * Ảnh Studio YODY có nền màu xám nhạt (`#D9D9D9` / `RGB(217, 217, 217)`). Khi dùng SAM 2 xóa nền ảnh Query, **bắt buộc tô nền ngoài mask bằng màu `#D9D9D9`** (hoặc màu trung bình viền ảnh Studio) thay vì màu đen (`#000000`) để đồng nhất miền phân phối (domain alignment) với ảnh trong Qdrant.
> * Sau khi áp mask, vẫn phải **cắt khung hình chữ nhật (`crop` theo bounding box của mask)** để sản phẩm phóng to lấp đầy khung `224x224` của SigLIP.

---

## 6. Lộ trình Triển khai Từng Bước (Implementation Roadmap)

- [ ] **Bước 1 — Ingest Bộ Dữ liệu YODY vào Qdrant (`scripts/index_yody_dataset.py`):**
  - Đọc `catalog_yody_enriched_en.csv` (1,182 SKUs) và toàn bộ 3,473 ảnh trong `ảnh studio/`.
  - Encode bằng `FashionSigLIP` và lưu vào Qdrant (giữ cơ chế Multi-View MaxSim `group_by="sku"`, hoàn toàn tương thích cho cả các SKU có 1 ảnh lẫn các SKU có nhiều ảnh màu sắc).
- [ ] **Bước 2 — Chạy Benchmark `E0 (Baseline)` (`evaluation/multimodal/eval_yody_experiments.py`):**
  - Đánh giá trực tiếp `Full Image → SigLIP` trên tập `ảnh feedback` (Worst Case) và tập mẫu đại diện của `ảnh model` (Happy Case) để lấy mốc chuẩn (`Hit@1`, `Hit@5`, `MRR`, `Latency`).
- [ ] **Bước 3 — Tích hợp Module Grounding DINO & Pre-compute/Cache Bounding Boxes (`ai/multimodal/detection/`):**
  - Cài đặt Grounding DINO (qua `transformers` `AutoModelForZeroShotObjectDetection` của HuggingFace — nhẹ, chuẩn, chạy tốt trên cả Mac MPS / CPU / CUDA mà không cần biên dịch C++ phức tạp).
  - Chạy bước kiểm tra DINO, xuất **Detection Coverage Rate**, lưu cache tọa độ Box và xuất **50 ảnh Visual Audit** ra thư mục preview để kiểm tra trực quan.
- [ ] **Bước 4 — Chạy Benchmark `E1 (Box Crop)` & `E2 (SAM 2 Mask Crop)`:**
  - Cài đặt SAM 2 (`transformers` `Sam2Model` / `SamModel`), áp dụng kỹ thuật tô nền xám Studio `#D9D9D9` + Box Crop.
  - Chạy đánh giá so sánh toàn diện `E0` vs `E1` vs `E2` và xuất báo cáo Markdown + JSON tại `evaluation/reports/yody_e0_e1_e2_benchmark.md`.

