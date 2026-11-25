# 👗 Hướng Dẫn Đánh Giá Human Validation (Group B — Contextual Search)

Thư mục này chứa dữ liệu và công cụ đánh giá xác thực con người (Human-in-the-loop Validation) cho bài toán **Tìm kiếm sản phẩm theo ngữ cảnh thời trang (Group B)** trên catalog 1.182 sản phẩm của YODY.

---

## 1. Mục Đích & Quy Mô Đánh Giá

* **Mục đích:** Kiểm chứng bằng mắt thật và ảnh chụp sản phẩm xem các gợi ý từ hệ thống AI ($E_0$ SigLIP thuần và $E_1$ Multi-Query RRF) có thực sự phù hợp với ngữ cảnh của người dùng hay không, nhằm nâng cấp nhãn tự động (**Weak Labels**) thành nhãn chuẩn học thuật (**Validated Ground Truth**).
* **Quy mô mẫu:** **45 câu query đại diện** thuộc 3 kịch bản lớn:
  * **B1 (Occasion):** Đi làm/phỏng vấn, tập gym/chạy bộ, du lịch mùa đông, mặc nhà thư giãn.
  * **B2 (Style):** Minimalism (tối giản), Sporty năng động, Smart-casual, Bohemian/Vintage.
  * **B3 (Sensory):** Vải chống nhăn, thoáng mát thấm hút mồ hôi, mềm mại cho da, co giãn vận động.
* **Số lượng sản phẩm cần chấm:** **558 sản phẩm ứng viên** (được trích từ Top-10 của cả hai hệ thống theo phương pháp Candidate Pooling).

---

## 2. Cách Sử Dụng Giao Diện Chấm Điểm (`human_annotation_tool.html`)

Bạn **không cần cài đặt bất kỳ phần mềm hay dòng lệnh nào**:

1. **Mở file:** Nhấp đúp chuột vào file [`human_annotation_tool.html`](./human_annotation_tool.html) để mở bằng bất kỳ trình duyệt nào (Chrome, Safari, Edge, Cốc Cốc, Brave).
2. **Yêu cầu mạng:** Máy tính có kết nối Internet để tải ảnh sản phẩm trực tiếp từ CDN YODY.
3. **Thao tác chấm điểm:**
   * Dưới mỗi sản phẩm có 3 nút bấm tương ứng 3 mức điểm. Bạn chỉ cần click chuột vào nút tương ứng:
     * Nút được chọn sẽ sáng màu (Xanh lá = 2, Vàng = 1, Đỏ = 0).
     * Nếu muốn sửa hoặc bỏ chấm, click lại vào nút đó.
4. **Tự động lưu tiến độ:**
   * Trình duyệt tự động lưu dữ liệu đã chấm vào bộ nhớ máy (`localStorage`). Bạn có thể tắt tab, F5 làm mới trang mà **không bị mất điểm đã chấm**.
   * Thanh tiến độ ở góc trên bên phải hiển thị số lượng sản phẩm đã chấm (ví dụ: `120 / 558 (22%)`).
5. **Bộ lọc kịch bản:**
   * Có thanh tab chọn nhanh: `Tất cả (45 Queries)`, `B1: Occasion`, `B2: Style`, `B3: Sensory` để bạn dễ chia ca chấm theo từng chủ đề.

---

## 3. Tiêu Chí Chấm Điểm (ESCI 3-Grade Standard)

Hãy quan sát **ảnh chụp thực tế của sản phẩm** kết hợp với thông tin bên dưới (loại áo/quần, chất liệu, tính năng vải):

| Mức Điểm | Ý Nghĩa | Hướng Dẫn & Ví Dụ Minh Họa |
| :---: | :---: | :--- |
| **`2`**<br/>(Xanh lá) | **Rất hợp**<br/>*(Exact / Primary)* | Sản phẩm chuẩn chỉnh, xuất sắc cho ngữ cảnh của câu query.<br/>• *Ví dụ 1:* Query *"job interview"* $\rightarrow$ Áo sơ mi dài tay đứng phom, Quần âu/trousers tối màu.<br/>• *Ví dụ 2:* Query *"gym workout lifting"* $\rightarrow$ Áo phông/quần short thể thao co giãn, thoáng khí.<br/>• *Ví dụ 3:* Query *"wrinkle-resistant"* $\rightarrow$ Áo sơ mi/polo vải chống nhăn không cần là ủi. |
| **`1`**<br/>(Vàng cam) | **Tạm ổn**<br/>*(Versatile / Substitute)* | Sản phẩm mặc được linh hoạt trong bối cảnh dù không phải chuẩn tối ưu tuyệt đối.<br/>• *Ví dụ 1:* Query *"job interview"* $\rightarrow$ Áo Polo dệt trơn cổ bẻ lịch sự (smart-casual có thể chấp nhận).<br/>• *Ví dụ 2:* Query *"outdoor picnic"* $\rightarrow$ Quần short khaki hoặc áo polo cotton thông thường. |
| **`0`**<br/>(Đỏ) | **Lệch**<br/>*(Irrelevant)* | Hoàn toàn lạc quẻ, sai bối cảnh, sai công năng hoặc sai hoàn toàn phong cách.<br/>• *Ví dụ 1:* Query *"job interview"* $\rightarrow$ Bộ đồ ngủ pijama, quần nỉ mùa đông, áo ba lỗ.<br/>• *Ví dụ 2:* Query *"summer beach holiday"* $\rightarrow$ Áo phao lông vũ 3 lớp ấm áp. |

---

## 4. Cách Xuất & Nộp Lại Kết Quả

Khi đã chấm xong (hoặc hoàn thành một phần):

1. Nhìn lên thanh công cụ trên cùng góc phải, bấm nút **"📥 Xuất CSV"** (hoặc **"📥 Xuất JSON"**).
2. Trình duyệt sẽ tải về máy một file (ví dụ: `yody_group_b_human_annotations.csv`).
3. Đổi tên file theo tên của bạn (ví dụ: `yody_group_b_annotations_Nguyen.csv`) rồi gửi lại cho người phụ trách nhóm để tổng hợp chỉ số Kappa (độ đồng thuận) và tính lại nDCG chuẩn!

---

## 5. Cấu Trúc Các File Trong Thư Mục

* [`human_annotation_tool.html`](./human_annotation_tool.html): Công cụ web trực quan có ảnh thực tế và nút chấm điểm.
* [`human_pool_45q.csv`](./human_pool_45q.csv): File bảng tính danh sách 558 cặp (Query, SKU) có sẵn link ảnh CDN và thông tin metadata (dùng nếu muốn xem bằng Excel / Google Sheets).
* [`README.md`](./README.md): Bản hướng dẫn này.
