# HƯỚNG DẪN KIỂM TRA CHẤT LƯỢNG CROP ẢNH (DINO CROP SANITY CHECK)

Tài liệu này hướng dẫn cách kiểm tra thủ công (manual review) chất lượng cắt ảnh của mô hình phát hiện thời trang (Grounding DINO) trong thư mục này.

---

## 1. Mục đích công việc
Hệ thống tìm kiếm sản phẩm thời trang YODY cần tự động phát hiện và cắt đúng món đồ mục tiêu từ ảnh chụp người mẫu (để loại bỏ phông nền và các món đồ không liên quan).

Nhiệm vụ của bạn là **xem 50 ảnh preview trực quan** và đánh giá xem mô hình có cắt **ĐÚNG** món đồ cần tìm hay **SAI** (cắt nhầm sang món khác, cắt cụt, hoặc cắt vào phông nền), sau đó điền kết quả vào file CSV.

---

## 2. Các file cần sử dụng trong thư mục này

1. **File dữ liệu cần điền**:
   `dino_sanity_check_model_e1_generic.csv`
   *(Mở bằng Microsoft Excel, Google Sheets, LibreOffice, hoặc trình xem CSV của VS Code)*.

2. **Thư mục ảnh xem trước (Preview)**:
   `dino_sanity_check_previews/`
   *(Gồm 50 file ảnh đánh số thứ tự từ `001_...jpg` đến `050_...jpg`, khớp 1-1 với 50 dòng trong file CSV)*.

---

## 3. Cách đọc ảnh trong thư mục `dino_sanity_check_previews/`

Mỗi bức ảnh preview là ảnh ghép đôi (**Side-by-Side**):

```
+------------------------------------+------------------------------------+
|         NỬA TRÁI: ẢNH GỐC          |         NỬA PHẢI: ẢNH CROP         |
|  [Khung đỏ: Vùng mô hình phát hiện]| [Vùng ảnh thực tế được cắt ra để  ]|
|  Target: <Món đồ mục tiêu cần tìm> | [đưa vào mô hình nhận diện        ]|
|  Pred:   <Nhãn mô hình nhận diện>  |                                    |
+------------------------------------+------------------------------------+
```

- **Nửa bên trái (Ảnh gốc)**:
  - Có khung chữ nhật viền đỏ bao quanh đối tượng mà mô hình DINO chọn.
  - Phía trên khung đỏ có nhãn màu đỏ hiển thị:
    - `Target`: Mã SKU và tên loại sản phẩm mong muốn tìm kiếm (ví dụ: `Sun protection jacket` - Áo khoác chống nắng, `Polo shirt` - Áo polo, `Trousers` - Quần dài...).
    - `Pred`: Nhãn mà mô hình DINO tự suy luận kèm độ tin cậy (confidence score từ `0.00` đến `1.00`).
- **Nửa bên phải (Ảnh Crop)**:
  - Phần ảnh được cắt ra từ khung đỏ. Đây chính là bức ảnh sẽ được đưa vào bộ tìm kiếm sản phẩm.

---

## 4. Quy ước đánh giá (Cột `correct_crop`)

Bạn mở file CSV `dino_sanity_check_model_e1_generic.csv` và điền vào cột cuối cùng: **`correct_crop`** với quy ước sau:

### ✅ Điền `1` (CROP ĐÚNG) khi:
- Khung đỏ bao trọn vẹn hoặc bao quát được phần lớn (từ 70-80% trở lên) món đồ mục tiêu (`Target`).
- Món đồ mục tiêu nhìn rõ ràng ở nửa bên phải, không bị cắt mất các chi tiết nhận diện cốt lõi (cổ áo, họa tiết, kiểu dáng).

### ❌ Điền `0` (CROP SAI) khi:
- **Cắt nhầm sang món đồ khác (Lỗi nghiêm trọng)**:
  - *Ví dụ*: Target yêu cầu tìm **Áo** (`Sun protection jacket` / `Tops`) nhưng khung đỏ lại bao quanh **Quần/Váy** (`Trousers` / `Bottoms`).
  - *Ví dụ*: Target là **Quần** nhưng lại crop cái **Áo**, hoặc crop **Túi xách/Giày dép**.
- **Cắt cụt quá nhiều**: Khung đỏ chỉ lấy được một góc nhỏ (dưới 50%) của món đồ, làm mất hình dáng nhận diện của trang phục.
- **Bắt sai đối tượng**: Khung chỉ bắt vào mặt người mẫu, phông nền tường/sàn, hoặc đồ trang trí nền.

*(Ghi chú: Nếu có ghi chú thêm lý do sai, bạn có thể tạo thêm 1 cột `note` ở bên cạnh để ghi như: "crop nhầm quần", "cắt mất nửa áo", v.v.)*

---

## 5. Các bước thực hiện chi tiết

1. **Bước 1**: Mở file `dino_sanity_check_model_e1_generic.csv`.
2. **Bước 2**: Mở thư mục `dino_sanity_check_previews/` song song trên màn hình.
3. **Bước 3**: 
   - Xem ảnh số `001_...jpg` ứng với dòng số 2 trong file CSV (dòng dữ liệu đầu tiên).
   - Đọc cột `target_product_type` (hoặc dòng chữ `Target:` trên khung đỏ).
   - Nhìn nửa bên phải ảnh preview xem có đúng là món đồ đó không.
4. **Bước 4**: Điền `1` hoặc `0` vào ô `correct_crop` của dòng đó.
5. **Bước 5**: Lặp lại lần lượt cho đủ 50 ảnh (từ `001_...` đến `050_...`).
6. **Bước 6**: Nhấn **Save (`Ctrl + S` / `Cmd + S`)** lưu lại file CSV (giữ nguyên định dạng CSV UTF-8).

---

## 6. Ví dụ thực tế từ bộ ảnh 50 mẫu này

| File Preview | Target mong muốn | Nhãn DINO bắt được | Đánh giá | Lý do |
| :--- | :--- | :--- | :---: | :--- |
| `001_ACN6002_ACN6002_GHI_01.jpg` | `Sun protection jacket` (Áo khoác) | `jacket coat vest dress tracksuit` | **`1`** | Bắt chuẩn form áo khoác chống nắng của mẫu. |
| `012_ACN6010_ACN6010_GXM_06.jpg` | `Sun protection jacket` (Áo khoác) | `trousers shorts skirt` | **`0`** | **SAI**: Target là áo khoác nhưng DINO lại đi crop cái quần dài (`trousers`)! |
| `022_ACN6010_ACN6010_XNH_06.jpg` | `Sun protection jacket` (Áo khoác) | `trousers jeans shorts skirt` | **`0`** | **SAI**: Target là áo khoác nhưng lại đi crop quần bò/váy. |

---

*Cảm ơn bạn rất nhiều vì đã hỗ trợ kiểm tra dữ liệu!* 🙏

