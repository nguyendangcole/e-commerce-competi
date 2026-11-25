# Báo cáo Thực nghiệm `E1_guided` trên Tập `model` (YODY Dataset)

## 1. Tổng quan Kết quả (Overall Retrieval Metrics)

| Chỉ số (Metric) | Giá trị | Ghi chú |
| :--- | :---: | :--- |
| **Tổng số ảnh truy vấn (Total Queries)** | **7295** | Trên **815** SKUs |
| **Số ảnh Đúng ngay Top-1 (`CORRECT_TOP1`)** | **2807** | Tương đương **Hit@1 = 38.48%** |
| **Số ảnh Sai ở Top-1 (`FAIL_TOP1`)** | **4488** | Trong đó nhầm chéo loại trang phục: **1142** ảnh |
| **Micro Hit@1 (Top-1 Accuracy)** | **38.48%** | Đúng ngay vị trí đầu tiên |
| **Micro Hit@3 (Recall@3)** | **56.56%** | Đúng trong Top 3 |
| **Micro Hit@5 (Recall@5)** | **64.13%** | Đúng trong Top 5 (4678 ảnh) |
| **Macro Hit@1 (Balanced per SKU)** | **40.18%** | Trung bình đều giữa các SKU |
| **Macro Hit@5 (Balanced per SKU)** | **65.13%** | Trung bình đều giữa các SKU |
| **MRR@5 (Mean Reciprocal Rank)** | **0.4812** | Thang điểm 0..1 |
| **nDCG@5** | **0.5212** | Thang điểm 0..1 |
| **Detection Coverage Rate** | **100.0%** | Fallback: 0.0% |
| **Background Removed Ratio** | **61.69%** | Diện tích hộp giữ lại: 38.31% |
| **Latency trung bình** | **284.16 ms/ảnh** | Tổng thời gian xử lý |

## 2. Phân tích theo Nhóm Sản phẩm (Breakdown by Category)

| Category | Số ảnh Query | Correct Top-1 | Fail Top-1 | Hit@1 (%) | Hit@5 (%) | MRR@5 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tops** | 4868 | 1934 | 2934 | **39.73%** | 65.84% | 0.4956 |
| **Bottoms** | 1788 | 584 | 1204 | **32.66%** | 58.45% | 0.4211 |
| **Full body** | 581 | 261 | 320 | **44.92%** | 64.89% | 0.528 |
| **Accessories** | 58 | 28 | 30 | **48.28%** | 87.93% | 0.6586 |

## 3. Danh sách File CSV Phân loại Ảnh Correct / Fail

- Toàn bộ kết quả (`7295` ảnh): `e1_guided_model_all.csv`
- Ảnh dự đoán **ĐÚNG Top-1** (`2807` ảnh): `e1_guided_model_correct_top1.csv`
- Ảnh dự đoán **SAI Top-1** (`4488` ảnh): `e1_guided_model_failed_top1.csv`
- Ảnh dự đoán **ĐÚNG trong Top-5** (`4678` ảnh): `e1_guided_model_correct_top5.csv`
- Ảnh dự đoán **SAI ngoài Top-5** (`2617` ảnh): `e1_guided_model_failed_top5.csv`
