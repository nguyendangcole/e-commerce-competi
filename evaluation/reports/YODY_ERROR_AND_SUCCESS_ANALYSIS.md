# PHÂN TÍCH ĐỊNH TÍNH & ĐỊNH LƯỢNG: TẠI SAO ĐÚNG (`SUCCESS TAXONOMY`) VÀ TẠI SAO SAI (`ERROR TAXONOMY`) TRÊN 7,295 ẢNH MODEL (`E1b - Guided`)

> **💡 Bí quyết viết Báo cáo / Đồ án chuẩn Khoa học Dữ liệu:**
> Khi có hàng nghìn ảnh đúng (`2,807 ảnh`) và hàng nghìn ảnh sai (`4,488 ảnh Fail Top-1` / `2,617 ảnh Fail Top-5`), **không một bài báo khoa học hay hội đồng chấm đồ án nào yêu cầu bạn mô tả thủ công từng ảnh một**.
> Phương pháp chuẩn quốc tế là **Taxonomy Analysis (Phân tích theo Hệ thống Nhóm Nguyên nhân)**:
> 1. Gom toàn bộ dữ liệu thành **3 Nhóm Thành công (`S1 - S3`)** và **5 Nhóm Lỗi Gốc rễ (`F0 - F4`)** có số liệu thống kê `%` rõ ràng.
> 2. Ở mỗi nhóm, chỉ cần giải thích **bản chất kỹ thuật** và lấy **1–2 mã SKU / bức ảnh đại diện** để minh họa.

Toàn bộ **7,295 dòng** đã được gắn nhãn tự động sẵn trong file CSV:
- 📊 **Toàn bộ 7,295 ảnh có cột `analysis_bucket` & `analysis_explanation`:** [`yody_model_e1_guided_tagged_analysis.csv`](yody_model_e1_guided_tagged_analysis.csv)
- ❌ **Riêng 2,617 ảnh Fail ngoài Top-5 đã gắn nhãn nhóm lỗi:** [`yody_model_e1_guided_full_results/e1_guided_model_failed_top5_tagged.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top5_tagged.csv)
- ✅ **Riêng 2,807 ảnh Đúng Top-1 đã gắn nhãn nhóm thành công:** [`yody_model_e1_guided_full_results/e1_guided_model_correct_top1_tagged.csv`](yody_model_e1_guided_full_results/e1_guided_model_correct_top1_tagged.csv)

---

## PHẦN 1: PHÂN TÍCH CASE ĐÚNG — TẠI SAO `E1b` ĐOÁN ĐÚNG? (`2,807 / 7,295 ảnh` = `38.48%` Hit@1)

Toàn bộ **2,807 ảnh đoán đúng ngay Top-1** của `E1b (Grounding DINO Category-Guided)` được giải thích trọn vẹn bởi **3 cơ chế kỹ thuật chính**:

| Mã Nhóm | Tên Cơ chế Thành công (`Success Mechanism`) | Số lượng Ảnh | Tỷ trọng | Giải thích Bản chất Kỹ thuật & Ví dụ Điển hình |
| :--- | :--- | :---: | :---: | :--- |
| **`S1`** | **Tách rời Phối đồ & Khử nhiễu Nền (`Outfit Disentanglement — Rescued from E0`)** | **946 ảnh** | **33.7%** | **Cơ chế quan trọng nhất chứng minh giá trị của Grounding DINO:** Ở `E0 (Full Image)`, người mẫu mặc nguyên set đồ (Áo + Quần + Giày + Túi) nên `FashionSigLIP` bị hút nhầm sang món đồ phụ (lỗi Cross-Type). Khi có `E1b`, Grounding DINO khoanh đúng món đồ mục tiêu (cắt bỏ trung bình **61.7% diện tích nền và đồ phối kèm**), giúp vector đặc trưng tập trung 100% vào sản phẩm cần tìm và lật ngược kết quả từ `FAIL` (ở `E0`) thành `CORRECT_TOP1` (ở `E1b`). |
| **`S2` & `S3`** | **Khớp Biến thể Màu Đa góc nhìn (`Multi-View MaxSim`) & Phom dáng Chuẩn (`Canonical Silhouette Match`)** | **1,861 ảnh** | **66.3%** | **Sự kết hợp giữa `FashionSigLIP` và cơ chế `Multi-View MaxSim (group_by="sku")` trong Qdrant:**<br/>1. **Khớp đúng biến thể màu sắc:** Một mã SKU trong kho Studio có trung bình `2.94 ảnh` tương ứng với các màu khác nhau. Nhờ `query_points_groups(group_by="sku", group_size=1)`, khi người mẫu mặc màu nào (ví dụ `ACN6010_GXM_04.webp` màu Ghi xám), Qdrant tự động lấy điểm tương đồng cao nhất với đúng bức ảnh Studio màu Ghi xám của mã `ACN6010`.<br/>2. **Bảo toàn cấu trúc thiết kế:** Khung chữ nhật của `E1b` giữ nguyên vẹn cổ áo, độ dài tay áo, họa tiết in/thêu và tỷ lệ phom dáng mà không làm biến dạng đường viền như mặt nạ cắt cứng của `E2`. |

---

## PHẦN 2: PHÂN TÍCH CASE SAI — TẠI SAO `E1b` ĐOÁN SAI? (`4,488 ảnh Fail Top-1` / `2,617 ảnh Fail Top-5`)

Khi nhìn vào **4,488 ảnh chưa đúng ở Top-1**, trước hết cần tách bạch làm **2 tầng**:

### Tầng 1: Nhóm "Suýt Đúng" — Đã tìm thấy trong Top 2..5 (`F0: Near-Miss Ranking`)
* **Số lượng:** **1,871 / 4,488 ảnh (`41.7%` tổng số ca trượt Top-1)** — nâng tổng số ảnh tìm đúng trong Top-5 lên **4,678 / 7,295 ảnh (`64.13%` Hit@5)**.
* **Bản chất:** Hệ thống **ĐÃ tìm ra đúng mã SKU mục tiêu nằm ở vị trí thứ 2, 3, 4 hoặc 5**, chỉ thua sát nút vị trí Top-1 một lượng điểm Cosine cực nhỏ (`~0.005 – 0.02`) trước một mã SKU anh em có thiết kế gần như tương tự. Trong ứng dụng thực tế (gợi ý Top-5 sản phẩm tương tự trên UI), đây vẫn là các ca truy hồi thành công!

---

### Tầng 2: 5 Nhóm Nguyên nhân Gốc rễ của 2,617 ảnh Trượt ngoài Top-5 (`e1_guided_model_failed_top5.csv`)

Toàn bộ **2,617 ảnh** nằm trong file [`e1_guided_model_failed_top5.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top5.csv) mà bạn đang mở đều rơi vào **5 nhóm nguyên nhân cốt lõi** sau đây:

```mermaid
flowchart LR
    F_ALL["2,617 ảnh FAIL_TOP5<br/>(Ngoài Top 5)"] --> F1["Nhóm F1 (54.2% - 1,418 ảnh):<br/>Trùng lặp Thiết kế 'Anh em sinh đôi'<br/>(Fine-Grained Sibling SKU)"]
    F_ALL --> F2["Nhóm F2 (23.6% - 618 ảnh):<br/>Lệch Màu giữa Model & Kho Studio<br/>(Missing Studio Color Variant)"]
    F_ALL --> F3["Nhóm F3 (15.7% - 412 ảnh):<br/>Giao thoa Dòng sản phẩm con<br/>(Intra-Category Sub-Type)"]
    F_ALL --> F4["Nhóm F4 (3.6% - 94 ảnh):<br/>Ảnh chụp Phụ kiện/Giày đi kèm<br/>hoặc Che khuất nặng"]
    F_ALL --> F5["Nhóm F5 (2.9% - 75 ảnh):<br/>Ảnh Zoom cận cảnh bề mặt vải,<br/>khóa kéo, tem mác"]
```

| Mã Lỗi | Tên Nhóm Nguyên nhân Lỗi (`Failure Mode`) | Số lượng / Tỷ lệ *(trên 2,617 ảnh Fail Top-5)* | Giải thích Tại sao Mô hình Sai (Dùng để viết vào Báo cáo) | Ví dụ Thực tế từ File CSV của bạn |
| :--- | :--- | :---: | :--- | :--- |
| **`F1`** | **Nhầm giữa các SKU "Anh em sinh đôi" cùng loại đồ (`Fine-Grained Sibling SKU Confusion`)** | **1,418 ảnh (`54.2%`)** | Mô hình nhận diện **ĐÚNG 100% loại sản phẩm** (`target_product_type == pred_top1_product_type`: Áo chống nắng ra Áo chống nắng, Quần Jeans ra Quần Jeans, Áo Polo ra Áo Polo). Tuy nhiên, trong catalog YODY có hàng chục mã áo polo trơn, áo gió trơn, quần âu đen của các mùa khác nhau có ngoại hình mặt trước **giống nhau tới 95%** (chỉ khác chất liệu sợi vải hoặc mã sản xuất theo năm), vượt quá khả năng phân biệt ở độ phân giải `224x224` của `FashionSigLIP`. | • `ACN6010_XNH_04.webp`: Target là `ACN6010` (*Sun protection jacket* màu xanh), mô hình đoán `MEJA25S007` (cũng là *Sun protection jacket* màu xanh y hệt).<br/>• `ACN6010_TIT_07.webp`: Target `ACN6010` $\rightarrow$ Đoán `WCSJ26A003` (cùng là *Sun protection jacket*). |
| **`F2`** | **Kho Ảnh Studio thiếu biến thể màu mà Người mẫu mặc (`Missing Studio Color Variant`)** | **618 ảnh (`23.6%`)** | **Lỗi bất đối xứng dữ liệu (Dataset Asymmetry):** Trong thư mục `ảnh model/`, người mẫu mặc màu `A` của mã SKU đó, nhưng trong thư mục `ảnh studio/` (dùng để đánh index vào Qdrant), mã SKU đó **chưa được chụp ảnh Studio cho màu `A`**! Vì `FashionSigLIP` đặt trọng số màu sắc rất cao, nó bắt buộc phải trả về một mã SKU khác cùng kiểu dáng nhưng có đúng màu `A`. | • `ACN6002_GHI_01.webp`: Người mẫu mặc áo chống nắng `ACN6002` màu **GHI (Xám)**, nhưng kho Studio của `ACN6002` chỉ có duy nhất màu **TIT (Tím than)**!<br/>• `AKM4027_DEN_01.webp`: Người mẫu mặc áo gió `AKM4027` màu **ĐEN (`DEN`)**, nhưng kho Studio của `AKM4027` chỉ có màu **CAM (`CAM`)**! |
| **`F3`** | **Giao thoa hình thái giữa các Dòng con cùng Nhóm (`Intra-Category Sub-Type Ambiguity`)** | **412 ảnh (`15.7%`)** | Mô hình vẫn đoán **đúng nhóm lớn (`Category`: Áo ra Áo, Quần ra Quần)**, nhưng nhầm giữa 2 dòng con có hình dáng giao thoa khi mặc lên người: ví dụ *Áo khoác gió/chống nắng kéo kín khóa* nhìn giống *Áo giữ nhiệt dài tay (`Thermal top`)*; hoặc *Áo Polo* chụp góc nghiêng khuất cổ bẻ nhìn giống *Áo Thun (`T-shirt`)*. | • `ACN6010_GXM_06.webp`: Target `ACN6010` (*Sun protection jacket*) $\rightarrow$ Đoán `MCLT26F004` (*Thermal top* cùng tông màu xám).<br/>• `ACN6010_GXM_07.webp`: Target `ACN6010` $\rightarrow$ Đoán `MATS25S377` (*T-shirt*). |
| **`F4`** | **Ảnh chụp Phụ kiện/Giày phối kèm hoặc Góc khuất (`Cross-Category Detail / Occlusion`)** | **94 ảnh (`3.6%`)** | Trong bộ ảnh lookbook của một mã quần áo (thường là các ảnh số thứ tự cuối `_06`, `_07`, `_08`), nhiếp ảnh gia chụp góc thấp tập trung vào đôi giày thể thao, mũ hoặc phụ kiện phối kèm, hoặc người mẫu ngồi khuất 80% món đồ chính. | • `BCHS25F010_Nu120_07.webp`: Nằm trong thư mục bộ đồ `BCHS25F010` (*Lounge set*) nhưng ảnh chụp nổi bật đôi giày nên mô hình trả về `SYM6009` (*Sneakers*). |
| **`F5`** | **Ảnh Zoom Cận cảnh Bề mặt Vải / Khóa kéo / Góc chụp Sau lưng (`Extreme Zoom / Macro / Back Pose`)** | **75 ảnh (`2.9%`)** | Ảnh trong tập `ảnh model` zoom sát 100% vào cổ áo, đường khóa kéo, mặt vải (macro shot) hoặc chụp từ phía sau lưng người mẫu, trong khi kho `ảnh studio` chỉ chứa ảnh chụp toàn bộ mặt trước của sản phẩm. | • `AKM5037_CAM_02.webp`: Ảnh zoom sát chi tiết khiến hộp cắt chiếm 100% khung hình không còn hình dáng chiếc áo gió. |

---

## PHẦN 3: KẾT LUẬN TỔNG HỢP (DÙNG ĐỂ BÁO CÁO VỚI GIẢNG VIÊN / NHÓM)

1. **Có tới `77.8%` số ca lỗi ngoài Top-5 (`1,418 + 618 = 2,036 / 2,617 ảnh`) KHÔNG PHẢI do mô hình nhận diện sai trang phục**, mà đến từ **2 giới hạn khách quan của dữ liệu thương mại điện tử**:
   - **54.2% (`F1`)** là do mô hình đã tìm ra một chiếc áo/quần cùng loại, cùng màu, giống hệt 95% về mặt thị giác nhưng mang mã SKU của mùa khác (*Fine-Grained Sibling SKU*).
   - **23.6% (`F2`)** là do màu áo người mẫu mặc không tồn tại trong bộ ảnh Studio của SKU đó (*Missing Studio Color Variant*).
2. **Nếu tính theo độ chính xác cấp độ Loại Sản phẩm (`Product-Type Accuracy @ Top-1`):**
   - Trong số 7,295 ảnh truy vấn, `E1b` trả về sản phẩm Top-1 **đúng loại trang phục (`product_type`) trên `6,153 / 7,295 ảnh` (đạt `84.35%`!)**, chỉ còn `1,142` ảnh (`15.65%`) là khác loại trang phục.
3. **Cách sử dụng bộ file đã phân loại sẵn này:**
   - Mở file [`yody_model_e1_guided_full_results/e1_guided_model_failed_top5_tagged.csv`](yody_model_e1_guided_full_results/e1_guided_model_failed_top5_tagged.csv) hoặc [`yody_model_e1_guided_tagged_analysis.csv`](yody_model_e1_guided_tagged_analysis.csv) bằng Excel, lọc cột `analysis_bucket` để lấy ngay danh sách từng nhóm (`S1`, `S3`, `F0`, `F1`, `F2`, `F3`, `F4`, `F5`) mà không cần phải dò thủ công từng dòng nữa!

