# UI copy glossary (Vietnamese → English)

The storefront is in English (US spelling). Use these terms everywhere — UI
text, aria-labels, alt/title attributes, inline scripts, error messages — so
the same thing is never called two names. The store is called **MODA**.

| Vietnamese | English |
| --- | --- |
| Trang chủ | Home |
| Sản phẩm / Tất cả sản phẩm | Products / All products |
| Bộ sưu tập | Collections |
| Tin tức (blog) | Journal |
| Đọc tiếp | Read more |
| Bình luận | Comments (1 comment / N comments) |
| Liên hệ | Contact |
| Giới thiệu | About |
| Tìm kiếm | Search |
| Kết quả tìm kiếm cho “q” | Search results for “q” |
| Tài khoản (của tôi) | (My) account |
| Đăng nhập / Đăng xuất | Sign in / Sign out |
| Tạo tài khoản / Đăng ký (account) | Create account |
| Quên mật khẩu? | Forgot your password? |
| Đăng ký (newsletter) / Đăng ký nhận tin | Subscribe / Join our newsletter |
| Email của bạn | Your email |
| Giỏ hàng | Cart (heading: Your cart) |
| Thêm vào giỏ | Add to cart |
| Mua ngay | Buy now |
| Thanh toán | Checkout |
| Tiếp tục mua sắm | Continue shopping |
| Tạm tính | Subtotal |
| Phí vận chuyển | Shipping |
| Miễn phí vận chuyển | Free shipping |
| Mua thêm X để được miễn phí vận chuyển | Spend X more for free shipping |
| Ghi chú đơn hàng | Order note |
| Yêu thích / Sản phẩm yêu thích | Wishlist |
| Xem nhanh | Quick view |
| Chọn phân loại | Choose options |
| Hết hàng | Sold out |
| Còn hàng | In stock |
| Chỉ còn N sản phẩm | Only N left |
| Mới | New |
| Bán chạy | Best seller |
| Giảm 23% (badge text) | 23% off |
| Bộ lọc | Filter |
| Sắp xếp | Sort by |
| Nổi bật / Bán chạy / Mới nhất | Featured / Best selling / Newest |
| Giá: Thấp đến Cao / Cao đến Thấp | Price: low to high / Price: high to low |
| Xem thêm (load more) | Load more |
| Xem tất cả | View all |
| Kích cỡ / Màu sắc / Thương hiệu / Khác / Giá | Size / Color / Brand / Other / Price |
| Áp dụng / Đặt lại / Xóa tất cả | Apply / Reset / Clear all |
| N sản phẩm | N products (1 product) |
| Mô tả | Description |
| Chất liệu & Form dáng | Materials & fit |
| Hướng dẫn bảo quản | Care |
| Vận chuyển & Đổi trả | Shipping & returns |
| Hướng dẫn chọn size | Size guide |
| Chia sẻ | Share |
| Sao chép liên kết | Copy link |
| Có thể bạn sẽ thích | You may also like |
| Thường được mua cùng | Frequently bought together |
| Sản phẩm đã xem | Recently viewed |
| Báo khi có hàng | Notify me when available |
| Chính sách | Policies |
| Liên kết nhanh | Quick links |
| Kết nối với chúng tôi | Stay connected |
| Chấp nhận thanh toán | We accept |
| Bản quyền thuộc về MODA | © MODA. All rights reserved. |
| Chuyển đến nội dung chính | Skip to content |
| Lên đầu trang | Back to top |
| Đóng | Close |
| Sổ địa chỉ | Addresses |
| Đơn hàng | Order(s) |
| Họ và tên / Số điện thoại / Địa chỉ | Full name / Phone / Address |
| Phường/Xã, Quận/Huyện, Tỉnh/Thành phố | Ward, District, City/Province |
| Thanh toán khi nhận hàng (COD) | Cash on delivery (COD) |
| Chuyển khoản ngân hàng | Bank transfer |
| Hoàn tất đơn hàng | Complete order |
| Đặt hàng thành công | Thank you for your order |
| Không tìm thấy trang | Page not found |
| Trạng thái: Chờ xử lý / Đã thanh toán / Đã giao | Pending / Paid / Fulfilled |

Style: short, plain, friendly. Sentence case in the source text (the CSS
uppercases where the design wants caps). Prices stay in VND with comma
thousands separators: `459,000₫`. Dates: `Sep 20, 2026`.

Check that nothing Vietnamese is left in rendered HTML:

```bash
curl -s localhost:PORT/some/page | grep -noE '[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹĂÂĐÊÔƠƯ]' | head
```
