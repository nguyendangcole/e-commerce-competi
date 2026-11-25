# Báo cáo Thực nghiệm `E2_guided` trên Tập `model` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **7295** | Trên **815** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **2418** | Tương đương **Hit@1 = 33.15%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **4877** | Trong đó nhầm chéo loại trang phục: **1401** ảnh |
| **Micro Hit@1 (Top-1 Accuracy)** | **33.15%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **50.09%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **57.46%** | Đúng trong Top 5 (4192 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **33.88%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **57.76%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.4228** | Thang điểm 0..1 |
| **nDCG@5** | **0.4607** | Thang điểm 0..1 |
| **Detection/Segmentation Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Background Removed Ratio** | **72.89%** | Diện tích giữ lại: 27.11% (In-box Mask Fill: 68.08%) |
| **Latency trung bình** | **589.5 ms/ảnh** | Tổng thời gian xử lý |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 4868 | 1660 | 3208 | **34.1%** | 58.85% | 0.4349 |
| **Bottoms** | 1788 | 491 | 1297 | **27.46%** | 50.73% | 0.3571 |
| **Full body** | 581 | 238 | 343 | **40.96%** | 63.51% | 0.5004 |
| **Accessories** | 58 | 29 | 29 | **50.0%** | 87.93% | 0.6629 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`7295` ảnh): `e2_guided_model_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`2418` ảnh): `e2_guided_model_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`4877` ảnh): `e2_guided_model_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`4192` ảnh): `e2_guided_model_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`3103` ảnh): `e2_guided_model_failed_top5.csv`
