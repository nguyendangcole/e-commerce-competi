# Báo cáo Thực nghiệm `E1_generic` trên Tập `model` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **7295** | Trên **815** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **2295** | Tương đương **Hit@1 = 31.46%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **5000** | Trong đó nhầm chéo loại trang phục: **2003** ảnh |
| **Micro Hit@1 (Top-1 Accuracy)** | **31.46%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **47.13%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **54.61%** | Đúng trong Top 5 (3984 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **32.48%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **55.34%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.4** | Thang điểm 0..1 |
| **nDCG@5** | **0.4364** | Thang điểm 0..1 |
| **Detection Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Background Removed Ratio** | **38.56%** | Diện tích hộp giữ lại: 61.44% |
| **Latency trung bình** | **285.94 ms/ảnh** | Tổng thời gian xử lý |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 4868 | 1545 | 3323 | **31.74%** | 54.4% | 0.402 |
| **Bottoms** | 1788 | 467 | 1321 | **26.12%** | 50.95% | 0.3476 |
| **Full body** | 581 | 258 | 323 | **44.41%** | 64.37% | 0.5224 |
| **Accessories** | 58 | 25 | 33 | **43.1%** | 87.93% | 0.6256 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`7295` ảnh): `e1_generic_model_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`2295` ảnh): `e1_generic_model_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`5000` ảnh): `e1_generic_model_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`3984` ảnh): `e1_generic_model_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`3311` ảnh): `e1_generic_model_failed_top5.csv`
