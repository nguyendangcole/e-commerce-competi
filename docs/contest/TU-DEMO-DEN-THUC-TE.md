# Từ demo đến thực tế: dữ liệu và chính sách (nội dung cho slide)

Tài liệu cho người làm slide, viết ngày 30/11/2026. Mỗi mục dưới đây là nội dung cho **một slide**, tối đa 5 ý.

- Số liệu lấy từ [DANH-GIA-DU-LIEU-THAT.md](DANH-GIA-DU-LIEU-THAT.md). Khi đưa lên slide, phải giữ nguyên cách diễn đạt của mục 7 trong file đó.
- Phần pháp lý được tổng hợp từ bài phân tích của PwC, EY và Thư viện Pháp luật. Muốn trích điều khoản cụ thể thì cần đọc văn bản gốc.

---

## Slide A. Dữ liệu demo lấy từ đâu

- **Tin nhắn mẫu do nhóm tự soạn.** 29 tin mẫu, mỗi chiêu lừa có nguồn từ cảnh báo của MoMo, các ngân hàng, công an và báo chí (KICH-BAN-DEMO §6). Không có tin thật của ai.
- **Người, đơn hàng, số điện thoại, số tài khoản trong demo đều là giả:** đầu số 012x đã thu hồi, số tài khoản bắt đầu bằng 0000.
- **Đo thêm trên dữ liệu thật, công khai, giấy phép CC BY 4.0:**
  - 2.991 SMS thật (*Vietnamese SMS Dataset*, 2026);
  - 19.000 URL lấy từ Tín Nhiệm Mạng của Trung tâm Giám sát an toàn không gian mạng quốc gia (NCSC), trong bộ *PhishVN*.
- **Câu số liệu cho slide:** "Đo trên 597 SMS thật: chỉ 4 tin hợp lệ (0,9%) bị kết luận là lừa đảo" (mục 7 của DANH-GIA).

## Slide B. Dữ liệu được lưu ở đâu

- **Trong demo:** SQLite và một file JSON, đặt trên chính máy chủ (Docker volume), sao lưu hằng ngày bằng `infra/deploy/backup.sh`.
- **Thực tế ở quy mô fintech:** cơ sở dữ liệu có phân quyền theo dòng, mã hóa khi lưu, sao lưu tự động, có nhật ký truy cập.
- **Gửi dữ liệu ra nước ngoài phải đánh giá tác động** theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 (hiệu lực 01/01/2026) và Nghị định 356/2025/NĐ-CP. Điều này áp dụng cả cho máy chủ đặt ngoài Việt Nam lẫn dịch vụ AI ở nước ngoài.
- **Lưu có thời hạn:** hội thoại và bằng chứng cần có hạn lưu và cơ chế xóa. Bản demo chưa có, phải bổ sung khi chạy thật.

## Slide C. Áp dụng ở MoMo: đối chiếu với dữ liệu thật

- **Trong demo,** hệ thống đối chiếu tin nhắn với đơn hàng thật của cửa hàng.
- **Ở MoMo,** đối chiếu với:
  - giao dịch thật của chính người dùng;
  - danh sách merchant và tổng đài chính thức;
  - danh sách đen nội bộ;
  - hệ thống SIMO của Ngân hàng Nhà nước: hơn 149 đơn vị dùng chung, đã ghi nhận hơn 688.000 tài khoản, ví và thẻ nghi ngờ (báo chí, tháng 3/2026).
- **Danh bạ Tín Nhiệm Mạng** (7.840 tên miền được chứng nhận) đã nằm trong bản demo: link tới website được chứng nhận chỉ được ghi chú, không bị cảnh báo.
- **AI chỉ nhận những gì cần:** người này không xem được đơn của người khác, và API tra cứu tài khoản không trả về nội dung hội thoại.

## Slide D. Admin và nhân viên kiểm tra thế nào

- **Phân quyền theo vai trò:** nhân viên chỉ thấy hội thoại khi khách xin gặp người hoặc khi có cảnh báo.
- **Duyệt hai lớp:** bằng chứng từ mồi nhử chỉ vào danh sách cảnh báo khi đã có nhân viên duyệt. Khi chạy thật, nên có thêm một người thứ hai xác nhận.
- **Có nhật ký:** mỗi lần duyệt đều ghi ai duyệt và lúc nào (bảng `events`).
- **Rà nhãn AI theo mẫu ngẫu nhiên:** admin và nhân viên được ủy quyền rà mù một mẫu ngẫu nhiên, trang tự tính độ khớp kèm khoảng tin cậy 95%.
- **Có đường khiếu nại:** chủ tài khoản "nhận tiền lừa đảo" nhiều khi cũng là nạn nhân (tài khoản bị thuê hoặc bị mua). Cần trạng thái "đang xác minh", cách khiếu nại và hạn hết hiệu lực cho mỗi mục cảnh báo.

## Slide E. Bằng chứng từ mồi nhử đi đâu

- **Lưu:** mỗi tài khoản, link hay số điện thoại kẻ gian đưa ra được lưu kèm câu nguyên văn và trạng thái chờ duyệt, đã duyệt hoặc từ chối.
- **Dùng:** chỉ bằng chứng **đã duyệt** mới vào danh sách cảnh báo. Danh sách này dùng cho phần "Xác minh với chính chủ" và cho `GET /api/check-account`; API chỉ trả về cờ cảnh báo, không trả tên.
- **Chia sẻ khi chạy thật:** báo cáo qua kênh chính thức, gồm tinnhiemmang.vn, SIMO (MoMo là trung gian thanh toán) và cơ quan công an. Cách này khớp với đề xuất "mạng lưới cảnh báo đa ngành" mà MoMo đưa ra ngày 17/11/2026.
- **Tên và số của tài khoản bị thuê vẫn là dữ liệu cá nhân:** chỉ chia sẻ cờ cảnh báo, không công khai tên.

## Slide F. AI và dữ liệu người dùng

- **Có thông báo trên giao diện:** "Tin bạn gõ hoặc dán vào khung chat được gửi tới AI (Google Gemini) để xử lý. Đừng gửi OTP, mật khẩu hay số thẻ." Thông báo có ở khung chat, ở ô kiểm tra tin nhắn và ở trang mồi nhử.
- **AI không tự quyết kết luận:** LLM chỉ đọc tin và diễn đạt lại; kết luận do các quy tắc cố định đưa ra, và mỗi giá trị LLM trả về phải có thật trong tin.
- **Khi chạy thật:** dùng gói trả phí có hợp đồng xử lý dữ liệu, hoặc mô hình tự chạy, thay cho gói miễn phí. Gói miễn phí có thể dùng dữ liệu đầu vào để cải thiện sản phẩm của Google.
- **Khi AI lỗi hoặc hết quota:** hệ thống vẫn chạy bằng quy tắc, chỉ chậm và kém chi tiết hơn.

---

## Nguồn

- [Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15, Thư viện Pháp luật](https://thuvienphapluat.vn/van-ban/Bo-may-hanh-chinh/Luat-Bao-ve-du-lieu-ca-nhan-2025-so-91-2025-QH15-625628.aspx)
- [Nghị định 356/2025/NĐ-CP, Thư viện Pháp luật](https://thuvienphapluat.vn/phap-luat-nha-dat/toan-van-nghi-dinh-3562025ndcp-huong-dan-luat-bao-ve-du-lieu-ca-nhan-13670.html)
- [PwC: Quy định mới về bảo vệ dữ liệu cá nhân](https://www.pwc.com/vn/vn/publications/legal-news-brief/20260128-new-rules-personal-data-protection.html)
- [SIMO 149 đơn vị, Thương hiệu & Công luận](https://thuonghieucongluan.com.vn/thanh-toan-khong-dung-tien-mat-tang-truong-manh-bao-mat-duoc-siet-chat-tren-toan-he-thong-a311991.html)
- [Tra cứu tài khoản trên Tín Nhiệm Mạng, VnEconomy](https://vneconomy.vn/nguoi-dung-da-co-cach-tra-cuu-nhan-biet-so-tai-khoan-ngan-hang-lua-dao.htm)
- [MoMo đề xuất mạng lưới cảnh báo đa ngành, Thị trường Tài chính Tiền tệ, 17/11/2026](https://thitruongtaichinhtiente.vn/momo-de-xuat-mang-luoi-canh-bao-rui-ro-truc-tuyen-da-nganh-87111.html)
- Bộ dữ liệu: *Vietnamese SMS Dataset with Quality Assurance* (CC BY 4.0) và *PhishVN v3.1.0* (DOI 10.17632/b97hxbxtpd.4, CC BY 4.0). Chi tiết ở README §4.3.
