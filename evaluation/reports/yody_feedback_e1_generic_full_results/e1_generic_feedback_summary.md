# Báo cáo Thực nghiệm `E1_generic` trên Tập `feedback` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **1987** | Trên **79** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **124** | Tương đương **Hit@1 = 6.24%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **1863** | Trong đó nhầm chéo loại trang phục: **282** ảnh |
| **Micro Hit@1 (Top-1 Accuracy)** | **6.24%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **20.08%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **27.63%** | Đúng trong Top 5 (549 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **18.79%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **40.42%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.1371** | Thang điểm 0..1 |
| **nDCG@5** | **0.1716** | Thang điểm 0..1 |
| **Detection Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Background Removed Ratio** | **23.75%** | Diện tích hộp giữ lại: 76.25% |
| **Latency trung bình** | **359.8 ms/ảnh** | Tổng thời gian xử lý |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 1466 | 111 | 1355 | **7.57%** | 23.06% | 0.1282 |
| **Bottoms** | 518 | 12 | 506 | **2.32%** | 40.35% | 0.1608 |
| **Full body** | 3 | 1 | 2 | **33.33%** | 66.67% | 0.4 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`1987` ảnh): `e1_generic_feedback_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`124` ảnh): `e1_generic_feedback_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`1863` ảnh): `e1_generic_feedback_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`549` ảnh): `e1_generic_feedback_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`1438` ảnh): `e1_generic_feedback_failed_top5.csv`
