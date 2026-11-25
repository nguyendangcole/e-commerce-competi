# BÁO CÁO TỔNG KẾT THỰC NGHIỆM: `E0` vs `E1a (Generic)` vs `E1b (Guided)` TRÊN TẬP `ảnh feedback` (WORST CASE — 1,987 ẢNH)

Tài liệu này tổng hợp toàn bộ kết quả thực nghiệm đánh giá trên tập **`ảnh feedback` (Worst Case / In-the-wild Customer Reviews)** thuộc bộ dữ liệu YODY trên nhánh `nguyen-week9`.

---

## 1. Quy mô & Đặc trưng Tập `ảnh feedback` (Worst Case)

| Hạng mục | Thông số / Kết quả |
| :--- | :--- |
| **Nguồn dữ liệu Query** | `/Users/nguyencolece/Downloads/ảnh tải/ảnh feedback/` |
| **Tổng số ảnh truy vấn** | **1,987 ảnh** (`.jpg`) |
| **Số lượng SKUs** | **79 SKUs** *(Tops: 61 SKUs / 1,466 ảnh; Bottoms: 16 SKUs / 518 ảnh; Full body: 2 SKUs / 3 ảnh)* |
| **Phân bố số ảnh / SKU** | Rất lệch: trung bình `25.15 ảnh/SKU`, nhưng có một số SKU phổ thông (quần jeans trơn, áo polo cơ bản, áo giữ nhiệt) chiếm tới **100 – 325 ảnh/SKU**, trong khi 15 SKU chỉ có **1 ảnh/SKU**. Do đó chỉ số **`Macro Hit@1` / `Macro Hit@5`** phản ánh công bằng độ phủ trên 79 SKU hơn `Micro Hit@1`. |
| **Đặc điểm nhiễu thực tế** | Ảnh người dùng chụp đánh giá sản phẩm thực tế: nền phòng khách bừa bộn, quần áo gấp trong túi nilon, chụp cận cảnh bề mặt vải/tem mác, sai lệch cân bằng trắng (ánh đèn vàng trong nhà) và có cả các ảnh không liên quan. |

---

## 2. Bảng Đối chiếu Toàn diện `E0` vs `E1a (Generic)` vs `E1b (Guided)` (Trên 1,987 `ảnh feedback`)

### 2.1. Bảng Chỉ số Tổng hợp (Overall Metrics trên 1,987 ảnh)

| Chỉ số Đánh giá (Metric) | `E0` — Baseline (`Full Image`) | `E1a` — Detection Blind (`E1_generic`) | `E1b` — Detection Guided (`E1_guided`) | Chênh lệch `E1a` vs `E0` | Chênh lệch `E1b` vs `E0` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tổng số ảnh truy vấn (Queries)** | 1,987 | 1,987 | 1,987 | — | — |
| **Số lượng SKUs** | 79 | 79 | 79 | — | — |
| **Số ảnh ĐÚNG ngay Top-1 (`CORRECT_TOP1`)** | 125 | 124 | **128** | `-1 ảnh` | **`+3 ảnh`** |
| **Số ảnh SAI ở Top-1 (`FAIL_TOP1`)** | 1,862 | 1,863 | **1,859** | `+1 ảnh` | **`-3 ảnh`** |
| **Số ảnh ĐÚNG trong Top-5 (`CORRECT_TOP5`)** | 535 | **549** | **547** | **`+14 ảnh`** | **`+12 ảnh`** |
| **Số ảnh SAI ngoài Top-5 (`FAIL_TOP5`)** | 1,452 | **1,438** | 1,440 | **`-14 ảnh`** | **`-12 ảnh`** |
| **Lỗi nhầm chéo loại đồ (`Cross-Type Confusion`)** | 313 | **282** | 298 | **`-31 ảnh (-9.9%)`** | **`-15 ảnh (-4.8%)`** |
| **Micro Hit@1 (Top-1 Accuracy)** | `6.29%` | `6.24%` | **`6.44%`** | `-0.05%` | **`+0.15%`** |
| **Micro Hit@3 (Recall@3)** | `18.82%` | **`20.08%`** | `19.48%` | **`+1.26% (+6.7% rel)`** | **`+0.66%`** |
| **Micro Hit@5 (Recall@5)** | `26.93%` | **`27.63%`** | `27.53%` | **`+0.70%`** | **`+0.60%`** |
| **Macro Hit@1 (Balanced per SKU)** | `18.02%` | **`18.79%`** | `18.29%` | **`+0.77% (+4.3% rel)`** | **`+0.27%`** |
| **Macro Hit@5 (Balanced per SKU)** | `39.90%` | **`40.42%`** | `38.11%` | **`+0.52%`** | `-1.79%` |
| **MRR@5 (Mean Reciprocal Rank)** | `0.1333` | **`0.1371`** | `0.1369` | **`+0.0038 (+2.9% rel)`** | **`+0.0036 (+2.7% rel)`** |
| **nDCG@5** | `0.1668` | **`0.1716`** | `0.1711` | **`+0.0048 (+2.9% rel)`** | **`+0.0043 (+2.6% rel)`** |
| **Detection Coverage Rate (%)** | `100.0%` | **`100.0%`** | **`100.0%`** | `0% Fallback` | `0% Fallback` |
| **Tỷ lệ diện tích hộp giữ lại (`Box Area Ratio`)** | `100.0%` | `76.25%` | **`63.63%`** | Cắt bỏ `23.75%` nền | **Cắt bỏ `36.37%` nền** |
| **Latency trung bình (`ms / ảnh`)** | **`42.85 ms`** | `359.80 ms` | `358.48 ms` | `+316.9 ms` | `+315.6 ms` |

---

## 3. Phân tích Chuyên sâu theo Nhóm Sản phẩm (Category Breakdown)

### 3.1. So sánh `Hit@1 (%)` và Số ảnh Đúng Top-1 theo từng Category

| Category | Số ảnh Query | `E0` Hit@1 *(Correct/Fail)* | `E1a (Blind)` Hit@1 *(Correct/Fail)* | `E1b (Guided)` Hit@1 *(Correct/Fail)* | Mức tăng so với `E0` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tops** *(Áo — 61 SKUs)* | 1,466 | `7.84%` *(115 / 1,351)* | `7.57%` *(111 / 1,355)* | **`7.91%` *(116 / 1,350)*** | **`+0.07%` *(E1b)*** |
| **Bottoms** *(Quần — 16 SKUs)* | 518 | `1.93%` *(10 / 508)* | **`2.32%` *(12 / 506)*** | **`2.32%` *(12 / 506)*** | **`+0.39% (+20.2% rel)`** |
| **Full body** *(Bộ đồ — 2 SKUs)* | 3 | `0.00%` *(0 / 3)* | **`33.33%` *(1 / 2)*** | `0.00%` *(0 / 3)* | **`+33.33%` *(E1a)*** |

### 3.2. So sánh `Hit@5 (%)` và `MRR@5` theo từng Category

| Category | `E0` Hit@5 | `E1a (Blind)` Hit@5 | `E1b (Guided)` Hit@5 | `E0` MRR@5 | `E1a (Blind)` MRR@5 | `E1b (Guided)` MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** *(1,466 ảnh)* | `22.65%` | **`23.06%`** *(+0.41%)* | `22.58%` | `0.1275` | **`0.1282`** | `0.1278` |
| **Bottoms** *(518 ảnh)* | `39.00%` | `40.35%` | **`41.31%`** *(+2.31%)* | `0.1495` | `0.1608` | **`0.1622`** |
| **Full body** *(3 ảnh)* | `33.33%` | **`66.67%`** *(+33.34%)* | **`66.67%`** *(+33.34%)* | `0.1667` | **`0.4000`** | `0.2333` |

---

## 4. Phân tích Dịch chuyển Trạng thái Từng Ảnh (`Transition Matrix`: `E0` $\rightarrow$ `E1`)

### 4.1. Dịch chuyển ở Top-1 (`is_correct_top1`)

| Trạng thái dịch chuyển (`E0` $\rightarrow$ `E1`) | `E0` $\rightarrow$ `E1a (Generic - Blind)` | `E0` $\rightarrow$ `E1b (Category-Guided)` | Ý nghĩa |
| :--- | :---: | :---: | :--- |
| **`FAIL` $\rightarrow$ `CORRECT` *(Được cứu sống ở Top-1)*** | **26 ảnh** | **35 ảnh** | Ảnh feedback bị nhiễu nền ở `E0`, sau khi DINO cắt nền đã lên thẳng Top-1. |
| **`CORRECT` $\rightarrow$ `CORRECT` *(Giữ vững Top-1)*** | **98 ảnh** | **93 ảnh** | Cả `E0` và `E1` đều đoán trúng ngay Top-1. |
| **`CORRECT` $\rightarrow$ `FAIL` *(Rơi khỏi Top-1)*** | 27 ảnh | 32 ảnh | Một số ảnh chụp quá sát hoặc gấp quần áo, khi cắt sâu hơn làm mất ngữ cảnh form dáng. |
| **`FAIL` $\rightarrow$ `FAIL` *(Cả hai cùng sai Top-1)*** | 1,836 ảnh | 1,827 ảnh | Ảnh chụp cận cảnh chất vải, gói hàng, tem mác, hoặc áo/quần trơn cơ bản trùng kiểu với hàng chục SKU khác trong kho 1,182 SKUs. |

### 4.2. Dịch chuyển ở Top-5 (`is_correct_top5`)

| Trạng thái dịch chuyển (`E0` $\rightarrow$ `E1`) | `E0` $\rightarrow$ `E1a (Generic - Blind)` | `E0` $\rightarrow$ `E1b (Category-Guided)` | Ý nghĩa |
| :--- | :---: | :---: | :--- |
| **`FAIL` $\rightarrow$ `CORRECT` *(Được cứu vào Top-5)*** | **66 ảnh** | **87 ảnh** | Có tới **87 ảnh** nằm ngoài Top-5 ở `E0` đã lọt vào Top-5 nhờ `E1b`! |
| **`CORRECT` $\rightarrow$ `CORRECT` *(Giữ vững Top-5)*** | **483 ảnh** | **460 ảnh** | Giữ vững trong Top-5. |
| **`CORRECT` $\rightarrow$ `FAIL` *(Rơi khỏi Top-5)*** | 52 ảnh | 75 ảnh | Rơi khỏi Top-5. |
| **Tổng cộng tăng ròng ở Top-5 (`Net Gain @ Top-5`)** | **`+14 ảnh` *(535 $\rightarrow$ 549)*** | **`+12 ảnh` *(535 $\rightarrow$ 547)*** | Cả `E1a` và `E1b` đều cải thiện rõ rệt `Hit@3`, `Hit@5`, `MRR@5` và `nDCG@5`. |

---

## 5. Giải thích Khoa học: Tại sao Độ chênh lệch giữa `ảnh model` (Happy Case) và `ảnh feedback` (Worst Case) lại Rất Thú vị?

Khi đặt hai bảng kết quả cạnh nhau (`YODY_MODEL_E0_E1_SUMMARY.md` và `YODY_FEEDBACK_E0_E1_SUMMARY.md`), bạn có **3 kết luận thực nghiệm cực kỳ sâu sắc** cho báo cáo:

1. **Trên `ảnh model` (Happy Case — Người mẫu mặc nguyên bộ đồ hoàn chỉnh):**
   * Nguyên nhân gây lỗi chính là **Multi-item Distraction (Nhiễu đa trang phục trên cùng 1 người)**: người mẫu mặc cả Áo lẫn Quần nên `E0` bị nhầm chéo Áo $\leftrightarrow$ Quần tới 2,002 ảnh.
   * Do đó, **`E1b (Category-Guided)`** tạo ra cú nhảy vọt ngoạn mục **`+9.28%` Hit@1** (`29.20%` $\rightarrow$ `38.48%`, cứu sống 946 ảnh!).
2. **Trên `ảnh feedback` (Worst Case — Khách tự chụp đánh giá):**
   * Khách hàng hiếm khi chụp nguyên người phối nhiều đồ; thay vào đó họ chụp **1 món đồ duy nhất** (chiếm trung bình `64%–76%` khung hình), nên **`E1a (Generic - Blind)` đã đủ sức đạt đỉnh** (`Macro Hit@1 = 18.79%`, `Macro Hit@5 = 40.42%`, `Micro Hit@3 = 20.08%`, tăng `+1.26%` so với `E0`).
   * **Tại sao cả `E0` và `E1` đều khó vượt qua ngưỡng ~6.5% Micro Hit@1 (~18.8% Macro Hit@1) trên `ảnh feedback` chưa lọc?**
     * Đúng như nhận định của bạn: trong 1,987 ảnh feedback thô có rất nhiều ảnh **chụp gói hàng nilon, chụp tem mác cổ áo, chụp zoom sát sạt sợi vải, hoặc áo polo/quần jeans trơn gấp gọn trên giường** — lúc này ngay cả mắt người cũng không thể phân biệt chiếc áo thun/polo trơn đang gấp đó thuộc mã nào trong số hơn 300 mã áo thun/polo của YODY!
     * **Gợi ý cho bước lọc dữ liệu của bạn:** Trong file CSV [`yody_feedback_e0_vs_e1_side_by_side_all_1987.csv`](yody_feedback_e0_vs_e1_side_by_side_all_1987.csv), bạn và bạn của bạn có thể lọc theo cột `E1a_generic_det_score` (điểm tự tin của DINO) và `E1a_generic_area_ratio` để tách các ảnh rác/chụp cận cảnh tem vải ra khỏi các ảnh chụp dáng áo/quần thực sự!

---

## 6. Bản đồ Toàn bộ Các File Output & CSV Đã Xuất cho Tập `feedback`

### 6.1. File Tổng hợp Ngang hàng 1,987 Ảnh (`E0` vs `E1a` vs `E1b` trên cùng 1 dòng)
* 📊 **[`yody_feedback_e0_vs_e1_side_by_side_all_1987.csv`](yody_feedback_e0_vs_e1_side_by_side_all_1987.csv)**: Mỗi dòng là 1 bức ảnh trong 1,987 ảnh feedback, đặt cạnh nhau kết quả của `E0`, `E1a_generic`, `E1b_guided` kèm cột `transition_top1_E0_to_E1b` và `transition_top5_E0_to_E1b`.

### 6.2. Thư mục Phân loại `Correct / Fail` của Từng Thí nghiệm (Tập `feedback`)

1. **Thư mục `E0 (Baseline)` — [`evaluation/reports/yody_feedback_e0_full_results/`](yody_feedback_e0_full_results/):**
   * [`e0_feedback_summary.md`](yody_feedback_e0_full_results/e0_feedback_summary.md) & [`e0_feedback_summary.json`](yody_feedback_e0_full_results/e0_feedback_summary.json)
   * [`e0_feedback_all.csv`](yody_feedback_e0_full_results/e0_feedback_all.csv) *(1,987 ảnh)*
   * [`e0_feedback_correct_top1.csv`](yody_feedback_e0_full_results/e0_feedback_correct_top1.csv) *(125 ảnh ĐÚNG Top-1)*
   * [`e0_feedback_failed_top1.csv`](yody_feedback_e0_full_results/e0_feedback_failed_top1.csv) *(1,862 ảnh SAI Top-1)*
   * [`e0_feedback_correct_top5.csv`](yody_feedback_e0_full_results/e0_feedback_correct_top5.csv) *(535 ảnh ĐÚNG Top-5)*
   * [`e0_feedback_failed_top5.csv`](yody_feedback_e0_full_results/e0_feedback_failed_top5.csv) *(1,452 ảnh SAI ngoài Top-5)*

2. **Thư mục `E1a (E1_generic - Blind)` — [`evaluation/reports/yody_feedback_e1_generic_full_results/`](yody_feedback_e1_generic_full_results/):**
   * [`e1_generic_feedback_summary.md`](yody_feedback_e1_generic_full_results/e1_generic_feedback_summary.md) & [`e1_generic_feedback_summary.json`](yody_feedback_e1_generic_full_results/e1_generic_feedback_summary.json)
   * [`e1_generic_feedback_all.csv`](yody_feedback_e1_generic_full_results/e1_generic_feedback_all.csv) *(1,987 ảnh)*
   * [`e1_generic_feedback_correct_top1.csv`](yody_feedback_e1_generic_full_results/e1_generic_feedback_correct_top1.csv) *(124 ảnh ĐÚNG Top-1)*
   * [`e1_generic_feedback_failed_top1.csv`](yody_feedback_e1_generic_full_results/e1_generic_feedback_failed_top1.csv) *(1,863 ảnh SAI Top-1)*
   * [`e1_generic_feedback_correct_top5.csv`](yody_feedback_e1_generic_full_results/e1_generic_feedback_correct_top5.csv) *(549 ảnh ĐÚNG Top-5)*
   * [`e1_generic_feedback_failed_top5.csv`](yody_feedback_e1_generic_full_results/e1_generic_feedback_failed_top5.csv) *(1,438 ảnh SAI ngoài Top-5)*

3. **Thư mục `E1b (E1_guided - Category-Guided)` — [`evaluation/reports/yody_feedback_e1_guided_full_results/`](yody_feedback_e1_guided_full_results/):**
   * [`e1_guided_feedback_summary.md`](yody_feedback_e1_guided_full_results/e1_guided_feedback_summary.md) & [`e1_guided_feedback_summary.json`](yody_feedback_e1_guided_full_results/e1_guided_feedback_summary.json)
   * [`e1_guided_feedback_all.csv`](yody_feedback_e1_guided_full_results/e1_guided_feedback_all.csv) *(1,987 ảnh)*
   * [`e1_guided_feedback_correct_top1.csv`](yody_feedback_e1_guided_full_results/e1_guided_feedback_correct_top1.csv) *(128 ảnh ĐÚNG Top-1)*
   * [`e1_guided_feedback_failed_top1.csv`](yody_feedback_e1_guided_full_results/e1_guided_feedback_failed_top1.csv) *(1,859 ảnh SAI Top-1)*
   * [`e1_guided_feedback_correct_top5.csv`](yody_feedback_e1_guided_full_results/e1_guided_feedback_correct_top5.csv) *(547 ảnh ĐÚNG Top-5)*
   * [`e1_guided_feedback_failed_top5.csv`](yody_feedback_e1_guided_full_results/e1_guided_feedback_failed_top5.csv) *(1,440 ảnh SAI ngoài Top-5)*

### 6.3. Bộ Kiểm tra Trực quan `Detection Sanity Check` (Toàn bộ 79 SKUs) & File Cache Box
* 📂 **[`evaluation/reports/dino_sanity_check_79_skus_feedback/`](dino_sanity_check_79_skus_feedback/)**: Chứa 79 ảnh ghép `[Ảnh gốc + Khung đỏ DINO] | [Ảnh DINO Crop]` đại diện cho toàn bộ 79 SKUs trong tập `feedback` và file [`sanity_check_79_skus_feedback.csv`](dino_sanity_check_79_skus_feedback/sanity_check_79_skus_feedback.csv).
* 💾 **[`evaluation/reports/yody_dino_boxes_feedback.json`](yody_dino_boxes_feedback.json)**: Lưu toàn bộ tọa độ Bounding Box của 1,987 ảnh feedback.

