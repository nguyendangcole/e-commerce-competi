# HƯỚNG DẪN KIỂM TRA CHẤT LƯỢNG CROP ẢNH (DINO GUIDED CROP SANITY CHECK)

Tài liệu này hướng dẫn cách kiểm tra thủ công (manual review) chất lượng cắt ảnh của mô hình phát hiện thời trang có hướng dẫn danh mục (Grounding DINO Category-Guided) trong thư mục này.

---

## 1. Mục đích công việc
Ở phiên bản **E1_guided**, mô hình DINO được cung cấp trước thông tin loại sản phẩm (ví dụ: biết trước đang tìm Áo khoác / Áo polo / Quần dài) để tự động ưu tiên cắt đúng món đồ mục tiêu và loại bỏ phông nền hoặc các trang phục khác trên người mẫu.

Nhiệm vụ của bạn là **xem 50 ảnh preview trực quan** trong thư mục này và đánh giá xem việc crop có **ĐÚNG** món đồ mục tiêu hay không, sau đó điền kết quả vào file CSV.

---

## 2. Các file cần sử dụng trong thư mục này

1. **File dữ liệu cần điền**:
   `dino_sanity_check_model_e1_guided.csv`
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
  - Phía trên khung đỏ có dòng nhãn ghi rõ:
    - `Target`: Mã SKU và tên loại trang phục cần tìm kiếm (ví dụ: `Sun protection jacket`, `T-shirt`, `Polo shirt`, `Trousers`...).
    - `Pred`: Nhãn đối tượng được mô hình bắt trúng và độ tin cậy (`0.00` - `1.00`).
- **Nửa bên phải (Ảnh Crop)**:
  - Vùng ảnh thực tế được cắt ra và đưa vào hệ thống trích xuất đặc trưng thời trang.

---

## 4. Quy ước đánh giá (Cột `correct_crop`)

Bạn mở file CSV `dino_sanity_check_model_e1_guided.csv` và điền vào cột cuối cùng: **`correct_crop`**:

### ✅ Điền `1` (CROP ĐÚNG) khi:
- Khung đỏ bao trọn vẹn hoặc bao quát được phần lớn (từ 70-80% trở lên) món đồ mục tiêu (`Target`).
- Món đồ mục tiêu nhìn rõ ràng ở nửa bên phải, không bị cắt mất các chi tiết nhận diện cốt lõi (cổ áo, họa tiết, dáng áo/quần).

### ❌ Điền `0` (CROP SAI) khi:
- **Cắt nhầm sang món đồ khác**:
  - Target là Áo nhưng lại crop Quần/Váy/Giày dép/Túi xách (hoặc ngược lại).
- **Cắt cụt quá nhiều**: Khung đỏ chỉ lấy được một phần nhỏ (dưới 50%) của sản phẩm.
- **Bắt sai đối tượng**: Khung chỉ bao phông nền, mặt mẫu, hoặc khoảng trống.

---

## 5. Các bước thực hiện

1. **Bước 1**: Mở file `dino_sanity_check_model_e1_guided.csv`.
2. **Bước 2**: Mở thư mục `dino_sanity_check_previews/` song song trên màn hình.
3. **Bước 3**: Đối chiếu từng ảnh preview với dòng tương ứng trong file CSV (từ dòng 2 đến dòng 51).
4. **Bước 4**: Điền giá trị `1` (Đúng) hoặc `0` (Sai) vào cột `correct_crop`.
5. **Bước 5**: Lưu lại file CSV (`Ctrl + S` / `Cmd + S`) dưới định dạng UTF-8 CSV.

---

*Cảm ơn bạn rất nhiều vì đã hỗ trợ kiểm tra dữ liệu!* 🙏

