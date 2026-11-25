# Báo cáo Thực nghiệm `E1_guided` trên Tập `feedback` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **1987** | Trên **79** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **128** | Tương đương **Hit@1 = 6.44%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **1859** | Trong đó nhầm chéo loại trang phục: **298** ảnh |
| **Micro Hit@1 (Top-1 Accuracy)** | **6.44%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **19.48%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **27.53%** | Đúng trong Top 5 (547 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **18.29%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **38.11%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.1369** | Thang điểm 0..1 |
| **nDCG@5** | **0.1711** | Thang điểm 0..1 |
| **Detection Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Background Removed Ratio** | **36.37%** | Diện tích hộp giữ lại: 63.63% |
| **Latency trung bình** | **358.48 ms/ảnh** | Tổng thời gian xử lý |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 1466 | 116 | 1350 | **7.91%** | 22.58% | 0.1278 |
| **Bottoms** | 518 | 12 | 506 | **2.32%** | 41.31% | 0.1622 |
| **Full body** | 3 | 0 | 3 | **0.0%** | 66.67% | 0.2333 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`1987` ảnh): `e1_guided_feedback_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`128` ảnh): `e1_guided_feedback_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`1859` ảnh): `e1_guided_feedback_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`547` ảnh): `e1_guided_feedback_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`1440` ảnh): `e1_guided_feedback_failed_top5.csv`
