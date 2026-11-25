# 📊 Báo Cáo Hiệu Suất Product Retrieval (Đã áp dụng Image Augmentation Robustness)

Báo cáo kết quả đánh giá chất lượng tìm kiếm sản phẩm trên bộ dữ liệu **50 sản phẩm** cho 3 chiến lược tìm kiếm:
1. **`Text ➔ Image Vector`** (Query Text so khớp với Vector Ảnh - SigLIP Cross-Modal)
2. **`Text ➔ Text Vector`** (Query Text so khớp với Vector Mô tả Văn bản `fashion_text`)
3. **`Image ➔ Image Vector (Robustness Test)`** (150 Query ảnh được biến đổi thực tế: **Crop 10-15%, Thay đổi ánh sáng/độ tương phản, Nén JPEG 60% + Làm mờ nhẹ**) để chống hiện tượng Data Leakage (Self-match).

---

### 1. BẢNG 1: HIT RATE@K (Tỉ lệ tìm thấy ít nhất 1 sản phẩm đúng)
> **Ý nghĩa**: Đánh giá hệ thống có tìm được manh mối phù hợp trong Top $k$ hay không.

| Chiến lược Tìm kiếm (Search Strategy) | Hit Rate@1 | Hit Rate@3 | Hit Rate@5 |
| :--- | :---: | :---: | :---: |
| **`Text ➔ Image Vector`** *(Mặc định FashionSigLIP)* | **54.8%** | **77.4%** | **77.4%** |
| **`Text ➔ Text Vector`** *(Mô tả `fashion_text`)* | **41.9%** | **67.7%** | **71.0%** |
| **`Image ➔ Image Vector (Augmented Query)`** | **99.3%** | **99.3%** | **99.3%** |

---

### 2. BẢNG 2: PRECISION@K (Độ chính xác của danh sách trả về)
> **Ý nghĩa**: Tỉ lệ sản phẩm đúng trên tổng số $k$ sản phẩm được gợi ý ($\frac{\text{Số đúng trong top } k}{k}$).

| Chiến lược Tìm kiếm (Search Strategy) | Precision@1 | Precision@3 | Precision@5 |
| :--- | :---: | :---: | :---: |
| **`Text ➔ Image Vector`** *(Mặc định FashionSigLIP)* | **54.8%** | **41.9%** | **31.0%** |
| **`Text ➔ Text Vector`** *(Mô tả `fashion_text`)* | **41.9%** | **31.2%** | **24.5%** |
| **`Image ➔ Image Vector (Augmented Query)`** | **99.3%** | **33.1%** | **19.9%** |

---

### 3. BẢNG 3: RECALL@K (Độ bao phủ sản phẩm trong kho)
> **Ý nghĩa**: Tỉ lệ sản phẩm đúng tìm thấy so với **tổng số sản phẩm đúng tồn tại trong catalog** ($\frac{\text{Số đúng trong top } k}{\text{Tổng số đúng trong kho}}$).

| Chiến lược Tìm kiếm (Search Strategy) | Recall@1 | Recall@3 | Recall@5 |
| :--- | :---: | :---: | :---: |
| **`Text ➔ Image Vector`** *(Mặc định FashionSigLIP)* | **25.6%** | **54.5%** | **62.4%** |
| **`Text ➔ Text Vector`** *(Mô tả `fashion_text`)* | **23.4%** | **44.6%** | **51.7%** |
| **`Image ➔ Image Vector (Augmented Query)`** | **99.3%** | **99.3%** | **99.3%** |

---

### 4. BẢNG 4: MRR@K (Mean Reciprocal Rank - Điểm xếp hạng thứ hạng)
> **Ý nghĩa**: Đánh giá vị trí xuất hiện của sản phẩm đúng đầu tiên ($\frac{1}{\text{rank}}$). Điểm càng gần 1.0 nghĩa là kết quả đúng càng nằm sát vị trí số 1.

| Chiến lược Tìm kiếm (Search Strategy) | MRR@1 | MRR@3 | MRR@5 |
| :--- | :---: | :---: | :---: |
| **`Text ➔ Image Vector`** *(Mặc định FashionSigLIP)* | **0.5484** | **0.6505** | **0.6505** |
| **`Text ➔ Text Vector`** *(Mô tả `fashion_text`)* | **0.4194** | **0.5215** | **0.5296** |
| **`Image ➔ Image Vector (Augmented Query)`** | **0.9933** | **0.9933** | **0.9933** |

---

### ⚡ BẢNG BỔ TRỢ: ĐỘ TRỄ TÌM KIẾM (SEARCH LATENCY)

| Chiến lược Tìm kiếm (Search Strategy) | Độ trễ Trung bình (Avg Latency) |
| :--- | :---: |
| **`Text ➔ Image Vector`** | **~34.5 ms** |
| **`Text ➔ Text Vector`** | **~34.7 ms** |
| **`Image ➔ Image Vector`** | **~55.1 ms** |
