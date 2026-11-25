# Báo cáo Thực nghiệm Đối đầu: `E0` vs `E1a (Generic)` vs `E1b (Category-Guided)` trên Tập `ảnh model` (Happy Case — 7,295 ảnh)

> **Quy mô Thực nghiệm:**
> * **Kho dữ liệu (Qdrant Index):** `1,182 SKUs` (`3,473 ảnh studio`, cơ chế Multi-View MaxSim `group_by="sku"`).
> * **Tập truy vấn (Query Set — Happy Case):** Toàn bộ **`7,295 ảnh model`** thuộc **`815 SKUs`** của YODY.
> * **Mô hình Detection (Stage 1):** `IDEA-Research/grounding-dino-tiny` (chạy trên Apple Silicon MPS).
> * **Mô hình Embedding (Stage 2):** `Marqo/marqo-fashionSigLIP` (768 chiều).

---

## 1. Bảng So sánh Tổng thể (`E0` vs `E1a` vs `E1b` trên 7,295 ảnh)

| Chỉ số (Metric) | `E0` — Baseline (`Full Image`) | `E1a` — Detection Blind (`E1_generic`) | `E1b` — Detection Guided (`E1_guided`) | Độ tăng `E1b` so với `E0` |
| :--- | :---: | :---: | :---: | :---: |
| **Tổng số ảnh truy vấn** | 7,295 | 7,295 | 7,295 | — |
| **Số ảnh ĐÚNG ngay Top-1 (`CORRECT_TOP1`)** | 2,130 ảnh | 2,295 ảnh *(+165 ảnh)* | **2,807 ảnh** | **+677 ảnh đúng thêm!** |
| **Số ảnh SAI ở Top-1 (`FAIL_TOP1`)** | 5,165 ảnh | 5,000 ảnh | **4,488 ảnh** | **-677 ảnh lỗi** |
| **Số lỗi nhầm chéo loại đồ (`Cross-Type Confusion`)** | 2,002 ảnh | 2,003 ảnh | **1,142 ảnh** | **Giảm 43.0% lỗi nhầm Áo ↔ Quần!** |
| **Micro Hit@1 (Top-1 Accuracy)** | `29.20%` | `31.46%` *(+2.26%)* | **`38.48%`** | **+9.28% tuyệt đối (+31.8% relative)** |
| **Micro Hit@3 (Recall@3)** | `45.21%` | `47.13%` *(+1.92%)* | **`56.56%`** | **+11.35% tuyệt đối (+25.1% relative)** |
| **Micro Hit@5 (Recall@5)** | `53.02%` *(3,868 ảnh)* | `54.61%` *(3,984 ảnh)* | **`64.13%` *(4,678 ảnh)*** | **+11.11% tuyệt đối (+810 ảnh trong Top 5)** |
| **Macro Hit@1 (Balanced per SKU)** | `29.77%` | `32.48%` *(+2.71%)* | **`40.18%`** | **+10.41% tuyệt đối (+35.0% relative)** |
| **Macro Hit@5 (Balanced per SKU)** | `53.65%` | `55.34%` *(+1.69%)* | **`65.13%`** | **+11.48% tuyệt đối** |
| **MRR@5 (Mean Reciprocal Rank)** | `0.3797` | `0.4000` *(+0.0203)* | **`0.4812`** | **+0.1015 (+26.7% relative)** |
| **nDCG@5** | `0.4171` | `0.4364` *(+0.0193)* | **`0.5212`** | **+0.1041 (+25.0% relative)** |
| **Detection Coverage Rate (%)** | — | **`100.0%`** *(0% Fallback)* | **`100.0%`** *(0% Fallback)* | Bắt được trang phục trên 100% ảnh model |
| **Background & Non-Target Removed (%)** | `0.0%` | `38.56%` | **`61.69%`** | Loại bỏ 61.7% vùng nhiễu (mặt, đồ phối kèm, nền) |
| **Latency trung bình (`ms/ảnh`)** | **`48.70 ms`** | `285.94 ms` | `284.16 ms` | Đánh đổi ~235 ms cho Grounding DINO |

---

## 2. So sánh Chi tiết theo Nhóm Trang phục (Breakdown by Category)

| Nhóm sản phẩm (`Category`) | Số ảnh Query | `E0` Hit@1 (%) | `E1a (Generic)` Hit@1 (%) | `E1b (Guided)` Hit@1 (%) | Mức tăng `E1b` vs `E0` | Giải thích Thực nghiệm |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Tops** *(Áo các loại)* | 4,868 | `28.84%` *(1,404)* | `31.74%` *(1,545)* | **`39.73%` *(1,934)*** | **+10.89% *(+530 ảnh đúng)*** | Cắt bỏ đầu người mẫu, mũ và đặc biệt là cắt bỏ chiếc quần/chân váy mặc kèm ở nửa dưới. |
| **Bottoms** *(Quần / Chân váy)* | 1,788 | `26.12%` *(467)* | `26.12%` *(467)* | **`32.66%` *(584)*** | **+6.54% *(+117 ảnh đúng)*** | Ở `E1a (Blind)`, DINO không biết khách tìm quần nên đôi khi ưu tiên chiếc áo ở giữa ảnh; sang `E1b (Guided)`, DINO khoanh đúng nửa dưới (quần/váy), đẩy Hit@1 tăng vọt +6.54%, Hit@5 tăng từ `50.11%` lên **`58.45%`**. |
| **Full body** *(Đầm / Đồ bộ)* | 581 | `39.93%` *(232)* | `44.41%` *(258)* | **`44.92%` *(261)*** | **+4.99% *(+29 ảnh đúng)*** | Cắt sát khung người mẫu từ vai đến chân, loại bỏ vùng nền trống xung quanh và phần đầu/mũ. |
| **Accessories** *(Phụ kiện)* | 58 | `46.55%` *(27)* | `43.10%` *(25)* | **`48.28%` *(28)*** | **+1.73%** | Khoanh đúng phụ kiện mục tiêu. |

---

## 3. Nhận xét & Kết luận Khoa học từ Bước 2 & Bước 3 (Trên Tập Happy Case)

1. **Giải đáp triệt để nỗi lo "Đưa Bounding Box vào sợ không tăng được mấy":**
   * Ngay trên tập **`ảnh model` (Happy Case)**, nơi nền studio đã sạch sẵn, việc đưa Grounding DINO vào đã giúp:
     * **`E1a (Blind / Generic)`:** Tăng Hit@1 từ `29.20%` lên **`31.46%` (+2.26%)**, Macro Hit@1 từ `29.77%` lên **`32.48%` (+2.71%)** chỉ nhờ việc cắt gọn vùng trang phục chính và bỏ khoảng trống/đầu người mẫu.
     * **`E1b (Category-Guided)`:** Tăng vọt Hit@1 từ `29.20%` lên **`38.48%` (+9.28% tuyệt đối, tức tăng +31.8% tương đối)**, Macro Hit@1 chạm mốc **`40.18%`**, và Hit@5 tăng từ `53.02%` lên **`64.13%`**!
2. **Tại sao `E1b (Guided)` lại tạo ra bước nhảy vọt lớn đến vậy (+677 ảnh đúng thêm ở Top-1)?**
   * Số liệu **Cross-Type Confusion (Nhầm chéo loại sản phẩm)** giải thích hoàn hảo hiện tượng này:
     * Ở `E0` và `E1a (Blind)`, có tới **~2,002 ảnh** bị đoán nhầm từ Áo sang Quần hoặc từ Quần sang Áo (vì người mẫu mặc cả hai món trên người).
     * Ở `E1b (Category-Guided)`, khi Grounding DINO biết loại món đồ cần tìm, số ca nhầm chéo giảm mạnh từ **2,002 ảnh xuống còn 1,142 ảnh (giảm 43% lỗi nhầm chéo)**, đồng thời loại bỏ trung bình **61.69% diện tích ảnh thừa** để chiếc áo hoặc chiếc quần phóng to lấp đầy khung `224x224` của FashionSigLIP!

---

## 4. Đường dẫn Toàn bộ Thư mục CSV (`Correct` / `Fail`) & Ảnh Sanity Check

* **Cache toàn bộ 7,295 Bounding Boxes của Grounding DINO:**
  * `evaluation/reports/yody_dino_boxes_model.json`
* **Thư mục kết quả `E0 (Baseline)`:**
  * `evaluation/reports/yody_model_e0_results/` (`e0_model_all.csv`, `e0_model_correct_top1.csv`, `e0_model_failed_top1.csv`)
* **Thư mục kết quả `E1a (E1_generic - Blind)`:**
  * `evaluation/reports/yody_model_e1_generic_full_results/` (`e1_generic_model_all.csv`, `e1_generic_model_correct_top1.csv`, `e1_generic_model_failed_top1.csv`, kèm 50 ảnh preview)
* **Thư mục kết quả `E1b (E1_guided - Category-Guided)`:**
  * `evaluation/reports/yody_model_e1_guided_full_results/` (`e1_guided_model_all.csv`, `e1_guided_model_correct_top1.csv`, `e1_guided_model_failed_top1.csv`, kèm 50 ảnh preview)
* **Thư mục 100 Ảnh Đại diện Trải đều 100 SKUs cho `Detection Sanity Check (Crop Success Rate)`:**
  * `evaluation/reports/dino_sanity_check_100_skus_model/` (gồm 100 ảnh ghép `[Ảnh gốc + Khung đỏ DINO] | [Ảnh DINO Crop]` và file `sanity_check_100_skus.csv`).

---

## 5. Kết quả Đánh giá Thẩm định bằng Mắt (Human Sanity Check)

Dữ liệu chấm tay trực tiếp trên 50 ảnh mẫu đại diện nhóm Tops giữa $E_{1a}$ (Generic DINO) và $E_{1b}$ (Category-Guided DINO):

| Nhóm sản phẩm (Garment Type) | Số mẫu | $E_{1a}$ (Generic DINO) | $E_{1b}$ (Guided DINO) | Mức độ cải thiện ($\Delta$) | Hợp nhất ($E_{1a} \cup E_{1b}$) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Jacket (Áo khoác / Bomber)** | 25 | 52.0% (13/25) | **100.0%** (25/25) | **+48.0%** 🚀 | 100.0% (25/25) |
| **Sun Protection Jacket (Áo chống nắng)** | 25 | **96.0%** (24/25) | 48.0% (12/25) | -48.0% | 96.0% (24/25) |
| **Tổng thể (Overall Tops)** | **50** | **74.0%** (37/50) | **74.0%** (37/50) | **0.0%** | **98.0%** (49/50) |

* **Phát hiện quan trọng:**
  1. Với các dòng áo khoác ngoài tiêu chuẩn (`Jacket`), việc bổ sung **Category-Guided Prompting** đã giúp DINO tăng vọt từ **52.0% lên 100.0%** độ chính xác crop (cứu được toàn bộ 12 ca bị Generic đoán nhầm thành váy/đồ nỉ).
  2. Với dòng áo chống nắng mỏng mặc ngoài áo thun (`Sun protection jacket`), prompt của Guided DINO đôi khi bắt trúng cổ áo thun bên trong.
  3. Độ phủ hợp nhất đạt tới **98.0% (49/50 ảnh)** chứng minh chất lượng phát hiện thời trang của Grounding DINO rất vững chắc khi có human verification!


