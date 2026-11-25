# Báo Cáo Đánh Giá Thực Nghiệm Text Retrieval — Group C (Constraint-Based Search)

> **Catalog:** `catalog_yody_enriched_en.csv` (1,182 SKUs)

> **Tổng số queries:** 300 queries (280 Positive + 20 No-Match)

> **So sánh:** $E_0$ Baseline (Dense Only) vs $E_1$ Constraint-Aware (Hybrid Metadata Filtering)


## 1. Bảng So Sánh Tổng Thể: $E_0$ vs $E_1$

| Metric | $E_0$ (Baseline Dense) | $E_1$ (Constraint-Aware) | Chênh lệch ($\Delta$) |
| :--- | :---: | :---: | :---: |
| **Constraint Satisfaction Rate (CSR@1)** | 47.5% | **89.3%** | **+41.8%** |
| **Constraint Satisfaction Rate (CSR@5)** | 45.6% | **89.3%** | **+43.8%** |
| **Constraint Satisfaction Rate (CSR@10)** | 41.1% | **88.4%** | **+47.2%** |
| **Hit@1** | 47.5% | **89.3%** | **+41.8%** |
| **Hit@5** | 86.8% | **100.0%** | **+13.2%** |
| **Hit@10** | 93.2% | **100.0%** | **+6.8%** |
| **Recall@10** | 30.7% | **61.3%** | **+30.6%** |
| **No-Match Accuracy (C10)** | 0.0% | **100.0%** | **+100.0%** |
| **Latency P50** | 34.96 ms | 34.17 ms | +-0.8 ms |

---

## 2. Chi Tiết Từng Kịch Bản (C1 – C10)

| Kịch Bản | Số Queries | $E_0$ CSR@10 | $E_1$ CSR@10 | $E_0$ Hit@10 | $E_1$ Hit@10 | Phân Tích Lỗi của $E_0$ |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **C10_no_match** | 20 | NMA: 0.0% | **NMA: 100.0%** | N/A | **N/A** | Ảo giác gợi ý: kho không có nhưng vẫn trả về 10 sản phẩm sai. |
| **C1_price_ceiling** | 40 | 42.8% | **100.0%** | 100.0% | **100.0%** | SigLIP kéo về sản phẩm giá cao (>300k, >500k) do không hiểu số học. |
| **C2_size_in_stock** | 40 | 45.8% | **81.6%** | 95.0% | **100.0%** | Không kiểm tra được tồn kho size, trả về mẫu đã hết sạch size. |
| **C3_availability** | 30 | 55.7% | **100.0%** | 100.0% | **100.0%** | Kéo về sản phẩm hết hàng trong catalog. |
| **C4_color_size_stock** | 40 | 38.8% | **64.7%** | 92.5% | **100.0%** | Thất bại kép khi ghép màu sắc và kích cỡ tồn kho thực tế. |
| **C5_negative_pattern** | 30 | 57.0% | **100.0%** | 100.0% | **100.0%** | Bẫy phủ định: chữ 'stripes' khiến model ưu tiên lôi áo kẻ sọc ra. |
| **C6_material_exclusion** | 25 | 29.6% | **100.0%** | 88.0% | **100.0%** | Không loại trừ được chất liệu pha nilon/polyester. |
| **C7_price_range** | 25 | 34.4% | **100.0%** | 88.0% | **100.0%** | Vi phạm cả biên giá sàn và giá trần. |
| **C8_features** | 20 | 28.0% | **100.0%** | 85.0% | **100.0%** | Chỉ khớp 1 tính năng hoặc bỏ qua tính năng kỹ thuật. |
| **C9_multi_constraint** | 30 | 29.7% | **63.2%** | 83.3% | **100.0%** | Xác suất ngẫu nhiên thỏa mãn 5 điều kiện là cực thấp. |