# Báo cáo Thực nghiệm `E0` trên Tập `feedback` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **1987** | Trên **79** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **125** | Tương đương **Hit@1 = 6.29%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **1862** | Trong đó nhầm chéo loại trang phục: **313** ảnh |
| **Micro Hit@1 (Top-1 Accuracy)** | **6.29%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **18.82%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **26.93%** | Đúng trong Top 5 (535 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **18.02%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **39.9%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.1333** | Thang điểm 0..1 |
| **nDCG@5** | **0.1668** | Thang điểm 0..1 |
| **Detection Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Background Removed Ratio** | **0.0%** | Diện tích hộp giữ lại: 100.0% |
| **Latency trung bình** | **42.85 ms/ảnh** | Tổng thời gian xử lý |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 1466 | 115 | 1351 | **7.84%** | 22.65% | 0.1275 |
| **Bottoms** | 518 | 10 | 508 | **1.93%** | 39.0% | 0.1495 |
| **Full body** | 3 | 0 | 3 | **0.0%** | 33.33% | 0.1667 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`1987` ảnh): `e0_feedback_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`125` ảnh): `e0_feedback_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`1862` ảnh): `e0_feedback_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`535` ảnh): `e0_feedback_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`1452` ảnh): `e0_feedback_failed_top5.csv`
