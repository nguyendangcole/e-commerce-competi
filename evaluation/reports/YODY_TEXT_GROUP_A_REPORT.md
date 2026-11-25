# YODY Text-only Retrieval Benchmark Report (Group A: S1–S5)

> **Tổng số truy vấn:** 250 queries (50 queries / scenario)
> **Kho dữ liệu mục tiêu:** `catalog_yody_enriched_en.csv` (1,182 SKUs)
> **Retrieval Mode:** FashionSigLIP Text-to-Image MaxSim (Top-10)

## 1. Kết Quả Tổng Quan (Overall Performance)

| Metric | Giá trị | Ý nghĩa |
| :--- | :---: | :--- |
| **Hit@1** | **58.40%** | Tỷ lệ tìm đúng sản phẩm ngay ở vị trí số 1 |
| **Hit@5** | **90.00%** | Tỷ lệ tìm thấy ít nhất 1 sản phẩm đúng trong Top-5 |
| **Hit@10** | **96.00%** | Tỷ lệ thành công tổng thể trong Top-10 |
| **MRR** | **0.7132** | Vị trí trung bình của sản phẩm đúng đầu tiên |
| **nDCG@10** | **0.5758** | Chất lượng sắp xếp thứ hạng |
| **Recall@10** | **30.82%** | Độ bao phủ sản phẩm liên quan trong kho |
| **Precision@10** | **55.28%** | Tỷ lệ sản phẩm đúng trên danh sách trả về |
| **Avg Latency** | **35.2 ms** | Thời gian embedding + vector search trung bình |

---

## 2. So Sánh Chi Tiết Theo Kịch Bản (Scenario Breakdown)

| Scenario | Mô tả | Số lượng | Hit@1 | Hit@5 | Hit@10 | MRR | nDCG@10 | Recall@10 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **S1_category** | Direct Category | 50 | 62.00% | 98.00% | 100.00% | 0.7520 | 0.6345 | 42.39% |
| **S2_attribute** | Structural Attribute | 50 | 54.00% | 82.00% | 94.00% | 0.6568 | 0.4710 | 32.97% |
| **S3_multi_attribute** | Multi-Attribute (>=3) | 50 | 44.00% | 88.00% | 96.00% | 0.6303 | 0.4555 | 29.56% |
| **S4_color** | Color Search | 50 | 88.00% | 100.00% | 100.00% | 0.9317 | 0.8449 | 26.84% |
| **S5_material** | Material Search | 50 | 44.00% | 82.00% | 90.00% | 0.5954 | 0.4728 | 22.36% |

---

## 3. Phân Tích Chuyên Sâu (Error & Insight Analysis)

* **Kịch bản mạnh nhất:** `S4_color` (MRR: 0.9317, Hit@5: 100.00%).
* **Kịch bản thách thức nhất:** `S5_material` (MRR: 0.5954, Hit@5: 82.00%).

### Danh sách 5 truy vấn có điểm nDCG thấp nhất (Hard Queries):

| ID | Scenario | Query | First Rank | nDCG@10 | Số SKU đúng |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `A_S2_032` | `S2_attribute` | *"round neck t-shirt"* | Miss | 0.0000 | 7 |
| `A_S2_042` | `S2_attribute` | *"fitted t-shirt"* | Miss | 0.0000 | 6 |
| `A_S2_045` | `S2_attribute` | *"straight jeans"* | Miss | 0.0000 | 6 |
| `A_S3_006` | `S3_multi_attribute` | *"kids' white short sleeves t-shirt"* | Miss | 0.0000 | 25 |
| `A_S3_026` | `S3_multi_attribute` | *"women's black cotton t-shirt"* | Miss | 0.0000 | 14 |
