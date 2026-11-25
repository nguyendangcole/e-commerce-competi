# BÁO CÁO TỔNG KẾT THỰC NGHIỆM: TỪ INGESTION ĐẾN `E0`, `E1a (Generic)`, `E1b (Guided)` & `E2b (SAM 2 Guided)` TRÊN BỘ DỮ LIỆU YODY (`ảnh model`)

Tài liệu này tổng hợp toàn bộ kết quả thực nghiệm đã chạy từ Bước 1 đến Bước 4 (`E0` $\rightarrow$ `E1a` $\rightarrow$ `E1b` $\rightarrow$ `E2b`) trên toàn bộ **7,295 ảnh model (815 SKUs)** tại nhánh `nguyen-week9`.

---

## 1. Tổng kết Bước 1: Ingest Kho Dữ liệu YODY Studio vào Qdrant

| Hạng mục | Thông số / Kết quả |
| :--- | :--- |
| **Nguồn dữ liệu Catalog** | `/Users/nguyencolece/Downloads/ảnh tải/catalog_yody_enriched_en.csv` |
| **Nguồn ảnh Gallery (Index)** | `/Users/nguyencolece/Downloads/ảnh tải/ảnh studio/` |
| **Collection Qdrant** | `product_embeddings` *(đã xóa sạch collection cũ và tạo mới)* |
| **Số lượng sản phẩm (SKUs)** | **1,182 / 1,182 SKUs** *(Tops: 621, Bottoms: 288, Accessories: 189, Full body: 84)* |
| **Tổng số Vector Ảnh Studio đã lưu** | **3,473 points** *(trung bình 2.94 ảnh biến thể màu/góc chụp trên mỗi SKU)* |
| **Cơ chế Truy vấn Đa ảnh** | **Multi-View MaxSim** (`query_points_groups(group_by="sku", group_size=1)`) |
| **Thời gian Ingest** | `205.2 giây` (`59.1 ms / ảnh` trên Apple Silicon MPS) |
| **Script thực thi** | [`scripts/index_yody_dataset.py`](../../scripts/index_yody_dataset.py) |

---

## 2. Sơ đồ Kiến trúc Tổng thể Pipeline (`E0` $\rightarrow$ `E1` $\rightarrow$ `E2`)

```mermaid
flowchart TD
    Q["Ảnh Truy vấn (ảnh model: 7,295 ảnh / 815 SKUs)"] --> E0_Node["E0 (Baseline):<br/>Full Image (100% diện tích)"]
    Q --> DINO["Stage 1: Grounding DINO (IDEA-Research/grounding-dino-tiny)<br/>Cache: yody_dino_boxes_model.json (Coverage: 100%)"]
    
    DINO --> E1A_Node["E1a (Blind / Generic):<br/>Chọn Box trung tâm lớn nhất (61.44% diện tích)"]
    DINO --> E1B_Node["E1b (Category-Guided):<br/>Chọn Box khớp Category/Product Type (38.31% diện tích)"]
    
    E1B_Node --> SAM2["Stage 2: SAM 2.1 Tiny (facebook/sam2.1-hiera-tiny, FP16)<br/>1. Multi-Mask Hierarchy Union (IoU tb = 0.9248)<br/>2. Lấp lỗ rỗng nội bộ (binary_fill_holes)<br/>3. Thay nền ngoại cảnh bằng Xám Studio #D9D9D9 RGB(217,217,217)"]
    
    SAM2 --> E2B_Node["E2b (SAM 2 Guided Mask Crop):<br/>Chỉ giữ 27.11% diện tích trang phục tinh khiết<br/>(Loại bỏ 72.89% nền & đồ phụ)"]
    
    E0_Node & E1A_Node & E1B_Node & E2B_Node --> SIGLIP["FashionSigLIP (Marqo/marqo-fashionSigLIP, 768-d)"]
    SIGLIP --> QDRANT["Qdrant Multi-View MaxSim (group_by='sku', Top-K=5)"]
```

---

## 3. Bảng Đối chiếu Toàn diện `E0` vs `E1a` vs `E1b` vs `E2b` (Trên Toàn bộ 7,295 `ảnh model`)

### 3.1. Bảng Chỉ số Tổng hợp (Overall Metrics trên 7,295 ảnh)

| Chỉ số Đánh giá (Metric) | `E0` — Baseline (`Full Image`) | `E1a` — DINO Blind (`E1_generic`) | `E1b` — DINO Guided (`E1_guided`) | `E2b` — DINO + SAM 2 Guided (`E2_guided`) | Chênh lệch `E2b` vs `E0` | Chênh lệch `E2b` vs `E1b` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tổng số ảnh truy vấn (Queries)** | 7,295 | 7,295 | 7,295 | 7,295 | — | — |
| **Số lượng SKUs** | 815 | 815 | 815 | 815 | — | — |
| **Số ảnh ĐÚNG ngay Top-1 (`CORRECT_TOP1`)** | **2,130** | **2,295** | **2,807** | **2,418** | **`+288 ảnh`** | `-389 ảnh` *(nhưng cứu mới **305 ảnh**)* |
| **Số ảnh SAI ở Top-1 (`FAIL_TOP1`)** | 5,165 | 5,000 | 4,488 | 4,877 | **`-288 ảnh`** | `+389 ảnh` |
| **Số ảnh ĐÚNG trong Top-5 (`CORRECT_TOP5`)** | 3,868 | 3,984 | **4,678** | **4,192** | **`+324 ảnh`** | `-486 ảnh` |
| **Số ảnh SAI ngoài Top-5 (`FAIL_TOP5`)** | 3,427 | 3,311 | 2,617 | 3,103 | **`-324 ảnh`** | `+486 ảnh` |
| **Lỗi nhầm chéo loại đồ (`Cross-Type Confusion`)** | 2,002 | 2,003 | **1,142** | **1,401** | **`-601 ảnh (-30.0%)`** | `+259 ảnh` |
| **Micro Hit@1 (Top-1 Accuracy)** | **`29.20%`** | **`31.46%`** | **`38.48%`** | **`33.15%`** | **`+3.95% (+13.5% rel)`** | `-5.33%` |
| **Micro Hit@3 (Recall@3)** | `45.21%` | `47.13%` | **`56.56%`** | **`50.09%`** | **`+4.88%`** | `-6.47%` |
| **Micro Hit@5 (Recall@5)** | `53.02%` | `54.61%` | **`64.13%`** | **`57.46%`** | **`+4.44%`** | `-6.67%` |
| **Macro Hit@1 (Balanced per SKU)** | `29.77%` | `32.48%` | **`40.18%`** | **`33.88%`** | **`+4.11%`** | `-6.30%` |
| **Macro Hit@5 (Balanced per SKU)** | `53.65%` | `55.34%` | **`65.13%`** | **`57.76%`** | **`+4.11%`** | `-7.37%` |
| **MRR@5 (Mean Reciprocal Rank)** | `0.3797` | `0.4000` | **`0.4812`** | **`0.4228`** | **`+0.0431 (+11.4% rel)`** | `-0.0584` |
| **nDCG@5** | `0.4171` | `0.4364` | **`0.5212`** | **`0.4607`** | **`+0.0436`** | `-0.0605` |
| **Detection/Segmentation Coverage Rate** | `100.0%` | **`100.0%`** | **`100.0%`** | **`100.0%`** | `0% Fallback` | `SAM 2 IoU tb = 0.9248` |
| **Tỷ lệ diện tích giữ lại (`Area Ratio`)** | `100.0%` | `61.44%` | `38.31%` | **`27.11%`** | **Loại bỏ `72.89%` nền** | Loại bỏ thêm `31.92%` nền trong Box |
| **Latency trung bình (`ms / ảnh`)** | **`48.70 ms`** | `285.94 ms` | `284.16 ms` | `589.50 ms` | `+540.8 ms` | `+305.3 ms` *(SAM 2.1 Tiny FP16)* |

---

## 4. Phân tích Chuyên sâu theo Nhóm Sản phẩm (Category Breakdown)

### 4.1. So sánh `Hit@1 (%)` và Số ảnh Đúng Top-1 theo từng Category

| Category | Số ảnh Query | `E0` Hit@1 *(Correct)* | `E1a (Blind)` Hit@1 *(Correct)* | `E1b (Guided)` Hit@1 *(Correct)* | `E2b (SAM 2 Guided)` Hit@1 *(Correct)* | Điểm nhấn |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Tops** *(Áo)* | 4,868 | `28.84%` *(1,404)* | `31.74%` *(1,545)* | **`39.73%` *(1,934)*** | `34.10%` *(1,660)* | `E2b` tăng **+5.26% (+256 ảnh)** so với `E0`; `E1b` đạt đỉnh **39.73%** |
| **Bottoms** *(Quần / Váy)* | 1,788 | `26.12%` *(467)* | `26.12%` *(467)* | **`32.66%` *(584)*** | `27.46%` *(491)* | `E2b` tăng **+1.34% (+24 ảnh)** so với `E0`; `E1b` đạt đỉnh **32.66%** |
| **Full body** *(Đầm / Bộ)* | 581 | `39.93%` *(232)* | `44.41%` *(258)* | **`44.92%` *(261)*** | `40.96%` *(238)* | `E2b` tăng **+1.03%** so với `E0`; `E1b` đạt đỉnh **44.92%** |
| **Accessories** *(Phụ kiện)* | 58 | `46.55%` *(27)* | `43.10%` *(25)* | `48.28%` *(28)* | **`50.00%` *(29)*** | 🏆 **`E2b (SAM 2)` đạt đỉnh cao nhất (`50.00%` Hit@1, `0.6629` MRR@5)** vì phụ kiện (mũ, túi, thắt lưng) không bị tay người mẫu che khuất! |

### 4.2. So sánh `Hit@5 (%)` và `MRR@5` theo từng Category

| Category | `E0` Hit@5 | `E1a` Hit@5 | `E1b` Hit@5 | `E2b` Hit@5 | `E0` MRR@5 | `E1a` MRR@5 | `E1b` MRR@5 | `E2b` MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** *(4,868 ảnh)* | `52.44%` | `54.40%` | **`65.84%`** | `58.85%` | `0.3760` | `0.4020` | **`0.4956`** | `0.4349` |
| **Bottoms** *(1,788 ảnh)* | `50.11%` | `50.95%` | **`58.45%`** | `50.73%` | `0.3443` | `0.3476` | **`0.4211`** | `0.3571` |
| **Full body** *(581 ảnh)* | `63.17%` | `64.37%` | **`64.89%`** | `63.51%` | `0.4919` | `0.5224` | **`0.5280`** | `0.5004` |
| **Accessories** *(58 ảnh)* | **`89.66%`** | `87.93%` | `87.93%` | `87.93%` | `0.6557` | `0.6256` | `0.6586` | **`0.6629`** 🏆 |

---

## 5. Phân tích Dịch chuyển Trạng thái & Giải thích Khoa học (`E0` vs `E1b` vs `E2b`)

### 5.1. Ma trận Dịch chuyển (`Transition Matrix` trên 7,295 ảnh)

| Cặp Đối chiếu | `FAIL` $\rightarrow$ `CORRECT` *(Cứu sống)* | `CORRECT` $\rightarrow$ `CORRECT` *(Giữ vững)* | `CORRECT` $\rightarrow$ `FAIL` *(Tụt hạng)* | `FAIL` $\rightarrow$ `FAIL` *(Cùng sai)* | Tăng ròng (`Net Gain @ Top-1`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`E0` $\rightarrow$ `E1a (DINO Blind)`** | **409 ảnh** | 1,886 ảnh | 244 ảnh | 4,756 ảnh | **`+165 ảnh`** *(2,130 $\rightarrow$ 2,295)* |
| **`E0` $\rightarrow$ `E1b (DINO Guided)`** | **946 ảnh** | 1,861 ảnh | 269 ảnh | 4,219 ảnh | **`+677 ảnh`** *(2,130 $\rightarrow$ 2,807)* |
| **`E0` $\rightarrow$ `E2b (SAM 2 Guided)`** | **853 ảnh** | 1,565 ảnh | 565 ảnh | 4,312 ảnh | **`+288 ảnh`** *(2,130 $\rightarrow$ 2,418)* |
| **`E1b (Box)` $\rightarrow$ `E2b (SAM 2 Mask)`** | **305 ảnh** *(trong đó **255 ảnh** cả E0 & E1b đều sai!)* | **2,113 ảnh** | 694 ảnh | 4,183 ảnh | **Gộp `E1b ∪ E2b` đạt `3,112 ảnh đúng` (`42.66%` Hit@1, `67.11%` Hit@5)!** |

### 5.2. Giải thích Khoa học từ Ảnh Thực tế (Vì sao `E2b` cứu được `305 ảnh` của `E1b`, nhưng đứng độc lập lại thấp hơn `E1b`?)

Qua kiểm tra trực quan bộ 100 ảnh Sanity Check 3 cột tại [`evaluation/reports/sam2_sanity_check_100_skus_model/previews/`](sam2_sanity_check_100_skus_model/previews/), chúng ta rút ra **2 hiện tượng thị giác máy tính cực kỳ rõ ràng**:

1. **Khi nào `E2b (SAM 2 Mask Crop)` chiến thắng `E1b (Box Crop)` (`305 ảnh` được cứu sống + nhóm `Accessories` đạt đỉnh `50.0%`):**
   * **Minh họa thực tế:** Xem file [`010_AKM7015_AKM7015_DEN_01.jpg`](sam2_sanity_check_100_skus_model/previews/010_AKM7015_AKM7015_DEN_01.jpg) *(Áo khoác gió đen `AKM7015`)*.
   * Ở cột 2 (`E1b Box Crop`), khung chữ nhật bao quanh áo khoác gió màu đen vẫn bị dính một dải **quần jeans màu xanh sáng** ở phía dưới gấu áo và phần cằm/cổ người mẫu ở phía trên $\rightarrow$ làm lệch vector màu của `FashionSigLIP` (`E1b` đoán sai Top-1).
   * Ở cột 3 (`E2b SAM 2 Mask Crop`), SAM 2 cắt bỏ hoàn toàn phần quần jeans xanh và cổ người mẫu, tô nền xám studio `#D9D9D9` đồng nhất với ảnh catalog $\rightarrow$ **`E2b` đoán ĐÚNG ngay Top-1 (`AKM7015`)**!
2. **Khi nào `E1b (Box Crop)` tốt hơn `E2b` độc lập (`694 ảnh`):**
   * **Minh họa thực tế:** Xem file [`009_AKM7011_AKM7011_DEN_01.jpg`](sam2_sanity_check_100_skus_model/previews/009_AKM7011_AKM7011_DEN_01.jpg) *(Áo khoác Bomber đen `AKM7011`)*.
   * **Hiện tượng 1 — Che khuất bởi cổ áo trong / bàn tay / tóc (`Self-Occlusion Silhouette Artifact`):** Khi người mẫu mặc áo sơ mi xanh bên trong áo bomber đen hoặc khoanh tay trước ngực, mặt nạ SAM 2 khoét một hình chữ V màu xám `#D9D9D9` ngay cổ áo (nơi có cổ sơ mi lót trong). Đối với `FashionSigLIP`, vết khoét chữ V màu xám này biến chiếc áo cổ trụ (`Bomber collar`) thành hình dáng của một chiếc áo cổ tim (`V-neck cardigan`).
   * **Hiện tượng 2 — Trang phục trùng màu (`Same-Color Garment Bleeding`):** Khi người mẫu mặc áo khoác đen đi kèm quần âu đen cùng tông màu (`009_AKM7011`), mặt nạ SAM 2 ở rìa dưới gấu áo dễ bị tràn nhẹ xuống phần cạp quần đen, tạo đường viền răng cưa ở đáy ảnh.

> **💡 Kết luận Kiến trúc Quan trọng cho Báo cáo Nghiên cứu:**
> - Nếu chỉ chọn **1 pipeline duy nhất** vừa nhanh (`284 ms/ảnh`) vừa có độ chính xác độc lập cao nhất: **`E1b (Grounding DINO Category-Guided Box Crop)`** là nhà vô địch tuyệt đối (**`38.48%` Hit@1, `64.13%` Hit@5, `0.4812` MRR@5**).
> - Tuy nhiên, **`E2b (SAM 2 Mask Crop)` mang lại giá trị bổ trợ độc lập rất lớn**: thắng tuyệt đối trên nhóm **Accessories (`50.00%` Hit@1)** và cứu sống **305 ảnh** mà `E1b` bó tay (nâng tổng số ảnh giải được của `E1b ∪ E2b` lên **`3,112 ảnh` = `42.66%` Hit@1** và **`4,896 ảnh` = `67.11%` Hit@5**).

---

## 6. Bản đồ Toàn bộ Các File Output, CSV & Sanity Check Đã Xuất

### 6.1. File Tổng hợp Ngang hàng Toàn bộ 7,295 Ảnh (`E0` vs `E1a` vs `E1b` vs `E2b` trên cùng 1 dòng)
* 📊 **[`yody_model_e0_e1_e2_side_by_side_all_7295.csv`](yody_model_e0_e1_e2_side_by_side_all_7295.csv)**: Chứa kết quả của cả 4 thí nghiệm (`E0`, `E1a`, `E1b`, `E2b`), các cột dịch chuyển trạng thái (`transition_E0_to_E1b`, `transition_E0_to_E2b`, `transition_E1b_to_E2b`) và chỉ số mặt nạ SAM 2 (`E2b_mask_iou`, `E2b_in_box_mask_ratio`).

### 6.2. Thư mục Phân loại `Correct / Fail` của Từng Thí nghiệm

1. **Thư mục `E0 (Baseline)` — [`evaluation/reports/yody_model_e0_results/`](yody_model_e0_results/):**
   * [`e0_model_summary.md`](yody_model_e0_results/e0_model_summary.md) & [`e0_model_summary.json`](yody_model_e0_results/e0_model_summary.json)
   * [`e0_model_all.csv`](yody_model_e0_results/e0_model_all.csv) *(7,295 ảnh)*
   * [`e0_model_correct_top1.csv`](yody_model_e0_results/e0_model_correct_top1.csv) *(2,130 ảnh ĐÚNG Top-1)*
   * [`e0_model_failed_top1.csv`](yody_model_e0_results/e0_model_failed_top1.csv) *(5,165 ảnh SAI Top-1)*
   * [`e0_model_correct_top5.csv`](yody_model_e0_results/e0_model_correct_top5.csv) *(3,868 ảnh ĐÚNG Top-5)*
   * [`e0_model_failed_top5.csv`](yody_model_e0_results/e0_model_failed_top5.csv) *(3,427 ảnh SAI ngoài Top-5)*

2. **Thư mục `E1a (E1_generic - Blind)` — [`evaluation/reports/yody_model_e1_generic_full_results/`](yody_model_e1_generic_full_results/):**
   * [`e1_generic_model_summary.md`](yody_model_e1_generic_full_results/e1_generic_model_summary.md) & [`e1_generic_model_summary.json`](yody_model_e1_generic_full_results/e1_generic_model_summary.json)
   * [`e1_generic_model_all.csv`](yody_model_e1_generic_full_results/e1_generic_model_all.csv) *(7,295 ảnh)*
   * [`e1_generic_model_correct_top1.csv`](yody_model_e1_generic_full_results/e1_generic_model_correct_top1.csv) *(2,295 ảnh ĐÚNG Top-1)*
   * [`e1_generic_model_failed_top1.csv`](yody_model_e1_generic_full_results/e1_generic_model_failed_top1.csv) *(5,000 ảnh SAI Top-1)*
   * [`e1_generic_model_correct_top5.csv`](yody_model_e1_generic_full_results/e1_generic_model_correct_top5.csv) *(3,984 ảnh ĐÚNG Top-5)*
   * [`e1_generic_model_failed_top5.csv`](yody_model_e1_generic_full_results/e1_generic_model_failed_top5.csv) *(3,311 ảnh SAI ngoài Top-5)*

3. **Thư mục `E1b (E1_guided - Category-Guided)` — [`evaluation/reports/yody_model_e1_guided_full_results/`](yody_model_e1_guided_full_results/):**
   * [`e1_guided_model_summary.md`](yody_model_e1_guided_full_results/e1_guided_model_summary.md) & [`e1_guided_model_summary.json`](yody_model_e1_guided_full_results/e1_guided_model_summary.json)
   * [`e1_guided_model_all.csv`](yody_model_e1_guided_full_results/e1_guided_model_all.csv) *(7,295 ảnh)*
   * [`e1_guided_model_correct_top1.csv`](yody_model_e1_guided_full_results/e1_guided_model_correct_top1.csv) *(2,807 ảnh ĐÚNG Top-1)*
   * [`e1_guided_model_failed_top1.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top1.csv) *(4,488 ảnh SAI Top-1)*
   * [`e1_guided_model_correct_top5.csv`](yody_model_e1_guided_full_results/e1_guided_model_correct_top5.csv) *(4,678 ảnh ĐÚNG Top-5)*
   * [`e1_guided_model_failed_top5.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top5.csv) *(2,617 ảnh SAI ngoài Top-5)*

4. **Thư mục `E2b (E2_guided - DINO + SAM 2.1 Tiny Mask Crop)` — [`evaluation/reports/yody_model_e2_guided_full_results/`](yody_model_e2_guided_full_results/):**
   * [`e2_guided_model_summary.md`](yody_model_e2_guided_full_results/e2_guided_model_summary.md) & [`e2_guided_model_summary.json`](yody_model_e2_guided_full_results/e2_guided_model_summary.json)
   * [`e2_guided_model_all.csv`](yody_model_e2_guided_full_results/e2_guided_model_all.csv) *(7,295 ảnh)*
   * [`e2_guided_model_correct_top1.csv`](yody_model_e2_guided_full_results/e2_guided_model_correct_top1.csv) *(2,418 ảnh ĐÚNG Top-1)*
   * [`e2_guided_model_failed_top1.csv`](yody_model_e2_guided_full_results/e2_guided_model_failed_top1.csv) *(4,877 ảnh SAI Top-1)*
   * [`e2_guided_model_correct_top5.csv`](yody_model_e2_guided_full_results/e2_guided_model_correct_top5.csv) *(4,192 ảnh ĐÚNG Top-5)*
   * [`e2_guided_model_failed_top5.csv`](yody_model_e2_guided_full_results/e2_guided_model_failed_top5.csv) *(3,103 ảnh SAI ngoài Top-5)*

### 6.3. Bộ Kiểm tra Trực quan `Sanity Check` (100 SKUs) cho cả `E1 (DINO)` và `E2 (SAM 2)`
* 📂 **Grounding DINO (`E1b`) 2 cột:** [`evaluation/reports/dino_sanity_check_100_skus_model/`](dino_sanity_check_100_skus_model/) + [`sanity_check_100_skus.csv`](dino_sanity_check_100_skus_model/sanity_check_100_skus.csv).
* 📂 **SAM 2.1 Tiny (`E2b`) 3 cột (`[Ảnh gốc + Box + Mask] | [Ảnh cắt E1] | [Ảnh tách nền E2 #D9D9D9]`):** [`evaluation/reports/sam2_sanity_check_100_skus_model/previews/`](sam2_sanity_check_100_skus_model/previews/) + [`sam2_sanity_check_100_skus_model.csv`](sam2_sanity_check_100_skus_model/sam2_sanity_check_100_skus_model.csv).
