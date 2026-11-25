# Báo cáo Thực nghiệm `E0` trên Tập `model` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **7295** | Trên **815** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **2130** | Tương đương **Hit@1 = 29.2%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **5165** | 70.8% ảnh bị nhầm sang SKU khác ở Top-1 |
| **Micro Hit@1 (Top-1 Accuracy)** | **29.2%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **45.21%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **53.02%** | Đúng trong Top 5 (3868 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **29.77%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **53.65%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.3797** | Thang điểm 0..1 |
| **nDCG@5** | **0.4171** | Thang điểm 0..1 |
| **Detection Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Latency trung bình** | **48.7 ms/ảnh** | Encode + Qdrant MaxSim |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 4868 | 1404 | 3464 | **28.84%** | 52.44% | 0.376 |
| **Bottoms** | 1788 | 467 | 1321 | **26.12%** | 50.11% | 0.3443 |
| **Full body** | 581 | 232 | 349 | **39.93%** | 63.17% | 0.4919 |
| **Accessories** | 58 | 27 | 31 | **46.55%** | 89.66% | 0.6557 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`7295` ảnh): `e0_model_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`2130` ảnh): `e0_model_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`5165` ảnh): `e0_model_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`3868` ảnh): `e0_model_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`3427` ảnh): `e0_model_failed_top5.csv`
