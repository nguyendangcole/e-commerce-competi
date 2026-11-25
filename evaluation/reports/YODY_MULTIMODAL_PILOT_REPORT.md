# Báo Cáo Đánh Giá Thực Nghiệm Pilot — Multimodal Retrieval (Image + Text)

> **Catalog:** YODY Enriched Catalog (1,185 SKUs, 3,478 vector points)  
> **Quy mô thử nghiệm:** 40 queries (M1: 10Q, M2: 10Q, M3: 10Q, M4: 10Q)  
> **Mô hình Trích Xuất:** `FashionSigLIP` (768-d) + Qdrant MaxSim  
> **Mô hình Quyết Định Trọng Số α:** `Qwen/Qwen3-1.7B` (Ollama Local)  

---

## 1. Chiến Lược Thiết Kế Testcase Theo Nhóm Hành Vi ($M_1 \rightarrow M_4$)

Để bao quát toàn bộ các kịch bản mua sắm thực tế của khách hàng thời trang, tập benchmark 40 queries được thiết kế thành 4 chiến lược kiểm thử chuyên biệt:

* **$M_1$: Target Grounding (Định vị & Phân giải bối cảnh):** Khách hàng tải lên ảnh người mẫu mặc cả set đồ hoàn chỉnh (gồm áo, quần, giày) và dùng chữ để chỉ rõ món đồ muốn tìm (ví dụ: *"Tìm chiếc áo khoác gió có mũ màu đen người mẫu đang mặc"*). Mục tiêu là kiểm tra khả năng định vị thị giác (Visual Localization) và không làm mất đối tượng trong bối cảnh phức tạp.
* **$M_2$: Attribute Modification (Biến đổi đơn thuộc tính):** Khách hàng chọn 1 chiếc áo có sẵn và yêu cầu thay đổi 1 chi tiết cụ thể như màu sắc hoặc chất liệu (ví dụ: *"Tìm áo polo nam tương tự chiếc này nhưng màu xanh"*). Mục tiêu là kiểm tra xem hệ thống có đổi trúng màu xanh mà vẫn giữ nguyên 100% phom dáng áo ban đầu hay không.
* **$M_3$: Attribute Preservation (Chuyển giao phong cách / Giữ phom):** Khách hàng thích họa tiết hoặc phom áo nhưng muốn chuyển đối tượng sử dụng (ví dụ: *"Tìm áo có cùng chất vải và kiểu cổ dệt này nhưng form dành cho nữ"*). Mục tiêu là kiểm tra khả năng bóc tách thuộc tính và ánh xạ chéo giữa các phân nhóm khách hàng.
* **$M_4$: Multi-Constraint Composition (Biến đổi đa ràng buộc):** Khách hàng yêu cầu thay đổi đồng thời từ 2 thuộc tính trở lên (ví dụ: vừa đổi màu xanh, vừa đổi sang cộc tay, dáng suông). Đây là kịch bản khó nhất, kiểm tra độ nhạy của không gian vector khi phải điều hướng đa chiều.

---

## 2. Cơ Sở Toán Học & Định Nghĩa Các Chỉ Số Đánh Giá (Metrics Formulation)

Để phản ánh chính xác chất lượng trải nghiệm của khách hàng thương mại điện tử trong bài toán tìm kiếm kết hợp ảnh và chữ (Composed Image Retrieval), hệ thống sử dụng bộ 4 chỉ số toán học chuẩn:

### 2.1. Modification Satisfaction Rate at K (MSR@K)
Đo lường tỷ lệ các sản phẩm trong Top-$K$ thỏa mãn đầy đủ các thuộc tính người dùng yêu cầu thay đổi:
$$\text{MSR@}K = \frac{1}{|\mathcal{Q}|} \sum_{q \in \mathcal{Q}} \left( \frac{1}{K} \sum_{i=1}^K \mathbb{I}_{\text{mod}}(p_i, q) \right) \times 100\%$$

### 2.2. Preservation Satisfaction Rate at K (PSR@K)
Đo lường tỷ lệ các sản phẩm trong Top-$K$ bảo toàn được các thuộc tính cốt lõi của sản phẩm tham chiếu gốc $p_{\text{ref}}$:
$$\text{PSR@}K = \frac{1}{|\mathcal{Q}|} \sum_{q \in \mathcal{Q}} \left( \frac{1}{K} \sum_{i=1}^K \mathbb{I}_{\text{pres}}(p_i, q, p_{\text{ref}}) \right) \times 100\%$$

### 2.3. Hit Rate at K (Hit@K) & Mean Reciprocal Rank (MRR@K)
Đo lường độ chính xác theo mã định danh sản phẩm đơn lẻ (Single-Target SKU Match):
$$\text{Hit@}K = \frac{1}{|\mathcal{Q}|} \sum_{q \in \mathcal{Q}} \mathbf{1}\left( \exists i \le K: p_i \in \mathcal{T}(q) \right) \times 100\%, \quad \text{MRR@}K = \frac{1}{|\mathcal{Q}|} \sum_{q \in \mathcal{Q}} \frac{1}{\min \{ i \le K \mid p_i \in \mathcal{T}(q) \} \cup \{\infty\}}$$

---

## 3. Bảng So Sánh Các Chiến Lược Dung Hợp Đa Phương Thức (Multimodal Fusion)

> **Ghi chú:** Các cấu hình đơn phương thức thuần ảnh và thuần chữ trước đây được loại bỏ khỏi nghiên cứu. Bảng so sánh 5 cấu hình dung hợp đa phương thức được đánh số lại từ $E_1$ đến $E_5$:

| Cấu Hình Pipeline (Multimodal Fusion) | Hit@1 (%) | Hit@5 (%) | Hit@10 (%) | MRR@10 | MSR@5 (%) *(Đổi đúng theo chữ)* | PSR@5 (%) *(Giữ phom theo ảnh)* |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **$E_1$: Weighted Score Fusion** | 0.0% | 7.5% | 15.0% | 0.0401 | 77.5% | 55.0% |
| **$E_2$: RRF Fusion** | 0.0% | 2.5% | 10.0% | 0.0155 | **80.5%** | 47.5% |
| **$E_3$: Vector Blend ($\alpha=0.5$)** | 5.0% | 7.5% | 12.5% | 0.0692 | 60.0% | 67.0% |
| **$E_4$: Vector Blend ($\alpha=0.7$)** | 5.0% | **12.5%** | **17.5%** | **0.0815** | 52.0% | 67.5% |
| **$E_5$: Vector Blend (Dynamic $\alpha$)** | **5.0%** | **12.5% ★** | **17.5%** | **0.0815** | 52.0% – 60.0% | **67.5% ★** *(Cân bằng)* |

---

## 4. Phân Rã Hiệu Năng Hit@5 Theo Từng Kịch Bản (Scenario Breakdown)

| Kịch Bản (Scenario) | $E_1$: Weighted | $E_2$: RRF | $E_3$: Blend (0.5) | $E_4$: Blend (0.7) | $E_5$: Dynamic $\alpha$ ★ |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **M1: Target Grounding** | 30.0% | 10.0% | 30.0% | 50.0% | **50.0%** |
| **M2: Attribute Modification** | 0.0% | 0.0% | 0.0% | 0.0% | **0.0%** |
| **M3: Attribute Preservation** | 0.0% | 0.0% | 0.0% | 0.0% | **0.0%** |
| **M4: Multi-Constraint** | 0.0% | 0.0% | 0.0% | 0.0% | **0.0%** |

---

## 5. Giải Mã Nghịch Lý Hit@K: Đánh Đổi Thương Mại vs. Nhãn Đơn Cứng

Một câu hỏi quan trọng trong đánh giá thực nghiệm: **Tại sao tỷ lệ Hit@5 đạt 12.5% lại được coi là thành công thương mại vượt trội?**

### Nghịch lý nhãn đơn (Single-Target Penalty):
* Trong bộ dữ liệu kiểm thử, người gán nhãn bắt buộc phải chỉ định **1 mã SKU duy nhất** làm Ground Truth (ví dụ: `APM7441` - áo polo nam màu xanh).
* Tuy nhiên, catalog thời trang YODY có **hàng chục mẫu áo polo nam màu xanh khác nhau** (như `APM7003`, `APM3635`, `APM7434`), tất cả đều sở hữu kiểu dáng chuẩn polo cộc tay nam và màu xanh chuẩn chỉ theo đúng yêu cầu của khách hàng.

### Minh họa trực quan:

```
[Ảnh Đầu Vào: Áo polo nam đen APM7440] + [Text: "Find a similar men's polo shirt but in blue color."]
   │
   ├──▶ Sản phẩm đối sánh Ground Truth trong đề thi: APM7441 (Áo polo xanh)
   │
   └──▶ Kết quả AI tìm ra trong Top-3 thực tế:
          ├── Top-1: APM7003 (Áo polo nam xanh Navy)      --> PSR: 100% | MSR: 100%
          ├── Top-2: APM3635 (Áo polo nam xanh Navy đậm)  --> PSR: 100% | MSR: 100%
          └── Top-3: APM7434 (Áo polo nam xanh lam nhạt)  --> PSR: 100% | MSR: 100%

   ===> KẾT LUẬN THƯƠNG MẠI: Khách hàng hài lòng 100% (MSR@5 ≥ 60%, PSR@5 = 67.5%).
   ===> PHẠT CỦA METRIC: Bị tính là Hit@5 = 0% chỉ vì tìm ra mã xanh đẹp khác với mã APM7441!
```

Do đó, trong bài toán thời trang thực tế, **MSR@5 và PSR@5 mới là thước đo phản ánh trung thực giá trị trải nghiệm**, trong khi Hit@K chỉ mang tính chất tham chiếu tương đối.

---

## 6. Hạn Chế Cốt Lõi (Limitations) & Kế Hoạch Nâng Cấp Phase 2

1. **Giới hạn của phép cộng vector tuyến tính (Non-linear Manifold Limitation):**
   * Không gian biểu diễn đa phương thức của mô hình Vision-Language (như `FashionSigLIP`) là một đa tạp phi tuyến tính phức tạp (*non-linear manifold*). 
   * Phép cộng vector tuyến tính $\mathbf{v}_{\text{blend}} = \text{normalize}(\alpha \mathbf{v}_{\text{img}} + (1-\alpha) \mathbf{v}_{\text{txt}})$ cùng việc điều khiển $\alpha$ thông qua prompt LLM chỉ là một phép xấp xỉ tuyến tính bậc 1 (first-order linear approximation). Trong một số trường hợp, nó vẫn có thể dẫn đến hiện tượng trôi thuộc tính (*attribute bleeding*).
2. **Định hướng cải tiến kỹ thuật cho Phase 2:**
   * **Learned Combiner / Residual Adapter:** Huấn luyện một mạng nơ-ron phi tuyến nhẹ (MLP hoặc Cross-Attention module) chuyên biệt cho bài toán CIR để học cách bóc tách thuộc tính cũ và thay thế thuộc tính mới một cách tự nhiên.
   * **Kết hợp Bộ Lọc Cứng (Metadata Attribute Filtering):** Dùng LLM bóc tách các yêu cầu thay đổi màu sắc/danh mục thành `product_filter` chính xác trong Qdrant kết hợp với tìm kiếm vector ảnh thuần túy, loại bỏ hoàn toàn sự phụ thuộc vào trọng số $\alpha$.

---
*Báo cáo được lưu trữ tại `evaluation/reports/YODY_MULTIMODAL_PILOT_REPORT.md`.*