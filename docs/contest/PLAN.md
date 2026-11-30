# Kế hoạch dự thi MoMo Tech Contest 2026

> Tài liệu nội bộ của đội. Không đưa vào file .zip nộp bài.
> Chốt ngày 29/11/2026. Nhật ký và trạng thái hiện tại nằm ở [WORKLOG.md](WORKLOG.md).

## 1. Đề bài và thể lệ: những điểm phải nhớ

**Đề:** *Imagine the Future Workspace (Human Centered. AI Powered).* Hình dung AI thay đổi cách đội ngũ fintech làm việc, qua đó thay đổi cách con người mua sắm, thanh toán, quản lý tài chính và tự bảo vệ mình trên không gian số. Sản phẩm phải dùng được ngay hôm nay.

- Sản phẩm phải thuộc ít nhất 1 trong 3 chủ đề: **Trợ lý AI**, **An ninh mạng**, **Chống lừa đảo**.
- Sản phẩm thật, chạy trực tuyến. Giám khảo tự truy cập và dùng thử, **không phụ thuộc máy của đội**.
- **AI phải là phần lõi tạo ra giá trị**, không phải tính năng phụ.

**Thành phần bài nộp:**

| Thành phần | Yêu cầu |
|---|---|
| Hướng dẫn sử dụng | Tối đa 1 trang A4, PDF. Có link sản phẩm và tài khoản dùng thử |
| Mã nguồn | File .zip. README ghi cách chạy, công nghệ, **danh sách Tài sản có sẵn**, thư viện mã nguồn mở, **công cụ AI đã dùng** |
| Slide | Tối đa 10 trang, PDF. Dùng lại ở vòng chung kết, **không sửa được sau khi nộp** |
| Video | Tối đa 3 phút, MP4. Quay sản phẩm đang chạy thật |

**Mốc thời gian:**

| Mốc | Thời gian |
|---|---|
| Hạn nộp | **23:59:59 ngày 03/12/2026** (đội tự đặt mục tiêu nộp trước 18:00) |
| Công bố top 5 | 08/12 |
| Chung kết trực tiếp tại TP.HCM | 11/12 |

**Các điều trong thể lệ cần nhớ:**

| Điều | Nội dung |
|---|---|
| 12.5, 31.1 | Không nộp sản phẩm đã làm trước cuộc thi cho chính bài toán của đề. Tài nguyên có sẵn dùng làm nền phải khai báo là **Tài sản có sẵn** |
| 28.1, 31.7 | Phần không khai báo được coi là làm trong cuộc thi. **Cố ý che giấu Tài sản có sẵn là hành vi bị cấm** |
| 12.4 | Dữ liệu doanh nghiệp hoặc dữ liệu cá nhân phải ghi nguồn, phạm vi và căn cứ được dùng |
| 10.4, 31.4 | Link phải chạy tới hết 11/12. **Không cập nhật sản phẩm sau hạn nộp** |
| 31.2 | Người ngoài đội không được trực tiếp làm sản phẩm |
| 31.6 | Cấm ngôn từ xúc phạm. Áp dụng cho cả AI "mồi nhử" |

## 2. Sản phẩm: một bàn làm việc chung giữa AI và người để chống lừa đảo mạo danh shop

**Chủ đề:** Chống lừa đảo + An ninh mạng + Trợ lý AI.
**Người dùng:** khách mua online của một shop thời trang (MODA), cùng đội chăm sóc khách hàng và chống gian lận của shop hoặc của ví/ngân hàng.

> **Phạm vi dự thi (chốt 30/11/2026).** Phần dự thi chỉ gồm 3 module làm trong cuộc thi:
> 1. Xác minh với chính chủ;
> 2. Bàn giao cho nhân viên;
> 3. Mồi nhử, gồm cả bước duyệt bằng chứng → danh sách cảnh báo → `GET /api/check-account`.
>
> Cửa hàng MODA, gồm storefront, theme, khung chat của trợ lý mua sắm, catalogue và sổ tay, là **Tài sản có sẵn** (README §4.1). Đội chỉ mượn cửa hàng làm nền và không đưa vào phần dự thi.
>
> Mọi tài liệu nộp bài phải nói cùng một ý này và dùng cùng tên 3 module như README mục "Phạm vi dự thi". Các tài liệu đó gồm README, hướng dẫn 1 trang, slide, video và lời thuyết trình ở chung kết.
>
> Không gọi cửa hàng là "không đáng kể". Cứ nói đúng sự thật: đó là nền có sẵn đã khai báo, đội không đề nghị chấm phần này.

### 2.1 Câu chuyện demo (cũng là kịch bản video 3 phút)

1. Khách nhận tin *"Đơn #1003 lỗi, bấm link để hoàn tiền"* và dán vào trợ lý chính thức của shop.
2. **Xác minh với chính chủ:** hệ thống đối chiếu với đơn thật (đã giao xong), kênh chính thức (link không thuộc modastore.vn) và chính sách (không bao giờ hỏi OTP, hoàn tiền về đúng phương thức ban đầu). Kết luận: lừa đảo, kèm bằng chứng.
3. Khách hoảng, bấm "gặp nhân viên". **Bàn giao:** nhân viên nhận chat, thấy sẵn thẻ tóm tắt và bằng chứng. AI im lặng hoàn toàn với khách.
4. Nhân viên bấm "giao cho mồi nhử". **Mồi nhử:** AI đóng vai nạn nhân, nói chuyện tiếp với kẻ gian và moi ra số tài khoản nhận tiền, đường link.
5. Nhân viên **duyệt** rồi đưa tài khoản vào danh sách cảnh báo. API "kiểm tra số tài khoản trước khi chuyển" từ đó trả về cảnh báo.

Thông điệp: AI làm phần lớn việc, con người quyết định ở những điểm quan trọng.

### 2.2 Nền chung: mỗi hội thoại có đúng một chủ

| Chủ | Đang nói chuyện với ai |
|---|---|
| `assistant` (AI trợ lý) | Khách hàng |
| `staff` (nhân viên) | Khách hàng. AI chỉ nhắc bài cho nhân viên, không nói với khách |
| `decoy` (mồi nhử) | Kẻ lừa đảo |

- Hội thoại lưu **trên server** bằng **SQLite**. Hiện lịch sử chat chỉ nằm trong `sessionStorage` của trình duyệt (`apps/storefront/public/assistant.js`), còn kho dữ liệu mặc định là một file JSON (`apps/storefront/lib/data/local-store.ts`). Cả hai đều không dùng cho bàn giao được.
- Server kiểm tra chủ hội thoại và số phiên bản **trước mỗi tin gửi đi**, kể cả câu AI đang sinh dở. Câu đó bị hủy nếu chủ đã đổi.
- Không tự trả quyền cho bot theo thời gian. Chỉ trả khi nhân viên bấm "trả lại cho AI".
- Bàn làm việc của nhân viên có 3 cột: **Khách cần người**, **Tin đáng ngờ**, **Mồi nhử đang chạy**. Màn hình tự cập nhật vài giây một lần, chưa cần websocket.

### 2.3 Phạm vi

| Phần | Làm | Không làm |
|---|---|---|
| Xác minh với chính chủ | Dán tin nhắn dạng chữ. LLM tách lời khẳng định ra JSON (mã đơn, số tiền, link, số điện thoại, có đòi OTP hay chuyển khoản không). **Quy tắc cố định** đối chiếu với đơn (`findOrderByNumber`), kênh chính thức và chính sách trong sổ tay. LLM giải thích kết luận | Đọc ảnh chụp màn hình, kiểm tra ảnh sản phẩm bị ăn cắp |
| Bàn giao | Nhận chat, trả lời, trả lại cho AI. Thẻ tóm tắt do LLM viết. Nút "gặp nhân viên" | AI soạn sẵn câu trả lời (chỉ làm nếu dư thời gian), tự động gọi người theo nhiều điều kiện |
| Mồi nhử | Một nhân vật ("cô Tư"). Một kênh chat trên web để giám khảo đóng vai kẻ gian. Tách số tài khoản, ngân hàng, link (regex + LLM). Danh sách bằng chứng, nút duyệt, `GET /check-account` | Nối Zalo/Messenger thật (vi phạm điều khoản của nền tảng), gom cụm nâng cao |
| Bỏ hẳn | Thử đồ ảo (try-on), ủy quyền chi tiêu (kiểu AP2), phân tích màu, ảnh Yody trên bản deploy | |

**Ràng buộc an toàn cho mồi nhử:**
- Chỉ dùng danh tính giả. Không bao giờ chuyển tiền thật hay gửi OTP thật.
- Không lăng mạ hay đe dọa đối phương.
- Có lớp chặn khi bị "dụ" nói ngoài vai.
- Tài khoản bị nhắc tới chưa phải bằng chứng phạm tội, nên **luôn cần người duyệt**.

### 2.4 Hạ tầng

- **LLM:** dùng LLM API hoặc model lớn hơn chạy trên GPU thuê. Qwen3-1.7B quá yếu để đóng vai bằng tiếng Việt và tách thông tin cho đáng tin. *Chốt trong ngày 29/11.*
- **Server:** một VPS chạy web (Next.js), backend (FastAPI), SQLite, và Qdrant nếu cần. Link chạy liên tục tới hết 11/12.
- **Dữ liệu demo:** catalogue mặc định, đơn hàng mẫu, sổ tay chính sách giả lập, bộ tin nhắn lừa đảo và tin thật tự soạn. Ghi rõ là dữ liệu tự tạo trong README.
  - **Không dùng Yody/Sobie** cho demo, chỉ để thử nghiệm nội bộ.
  - Ảnh catalogue mặc định đang lấy từ `cdn.hstatic.net`. Phải thay bằng ảnh tự tạo hoặc có giấy phép, rồi tự host.

## 3. Lịch và phân công

**A:** nền hội thoại và bàn làm việc. **B:** phần AI (xác minh, mồi nhử). **C:** deploy, dữ liệu mẫu, tài liệu nộp bài. Nếu đội chỉ có 2 người, A kiêm deploy và cả đội cùng làm tài liệu ngày cuối.

| Ngày | A | B | C |
|---|---|---|---|
| 29/11 | Lưu hội thoại trên server (SQLite) có trường `owner` và `version` | Quy tắc xác minh, phần LLM tách lời khẳng định | Chốt LLM và VPS. Viết lại README §4 (xem WORKLOG) |
| 30/11 | Nhận chat, trả lại cho AI, chặn bot khi đã bàn giao (cả câu đang sinh dở) | Giao diện xác minh trong trợ lý, hai nút "gặp nhân viên" và "giao cho mồi nhử" | **Bộ dữ liệu demo:** 15–25 sản phẩm có ảnh tự tạo, đơn hàng mẫu, tài khoản nhân viên, tin nhắn lừa đảo và tin thật |
| 01/12 | Thẻ tóm tắt, cột mồi nhử trên bàn làm việc | Nhân vật mồi nhử, tách số tài khoản, duyệt, `GET /check-account` | **Toàn bộ chạy trên link thật** |
| 02/12 | Test các tình huống xảy ra cùng lúc | Thử "dụ" mồi nhử, đo tỷ lệ bắt đúng và báo nhầm | **12:00 ngừng thêm tính năng.** Chạy thử toàn bộ trên link thật |
| 03/12 | Sửa lỗi | Sửa lỗi | Hướng dẫn 1 trang, slide, video. **Nộp trước 18:00**, sau đó không động vào link |

- **Nếu bị trễ, cắt theo thứ tự:** AI soạn sẵn câu trả lời → thẻ tóm tắt → gom tài khoản của mồi nhử.
- **Mốc kiểm tra tối 01/12:** nếu mồi nhử chưa moi được tài khoản ổn định, ghi nó là "đang thử nghiệm" trong slide và dồn sức làm chắc xác minh và bàn giao.

## 4. Đo gì để chứng minh chất lượng

| Phần | Chỉ số |
|---|---|
| Xác minh | Trên bộ tin mẫu: tỷ lệ bắt đúng tin lừa đảo, tỷ lệ báo nhầm tin thật |
| Bàn giao | Số tin bot gửi sau khi đã bàn giao, **phải bằng 0**. Kiểm tra bằng các tình huống: khách gửi 3 tin liên tiếp đúng lúc nhân viên nhận, AI đang trả lời dở, nhân viên trả lời từ tab khác |
| Mồi nhử | Tỷ lệ phiên moi được số tài khoản hoặc link. Số lần bị "dụ" ra ngoài vai |

## 5. Checklist nộp bài

- [ ] Link chạy được trên máy lạ. Có tài khoản nhân viên dùng thử và vài tin nhắn mẫu cho giám khảo dán
- [ ] Hướng dẫn 1 trang A4 (PDF). Có một dòng phạm vi: "Phần dự thi: Xác minh với chính chủ, Bàn giao cho nhân viên, Mồi nhử. Cửa hàng MODA là Tài sản có sẵn (README §4.1), chỉ làm nền." Chỉ dẫn giám khảo thử đúng 3 module đó
- [x] README: cách chạy, công nghệ, **Tài sản có sẵn có mốc commit**, thư viện mã nguồn mở, **công cụ AI đã dùng (kể cả Claude Code)**, nguồn dữ liệu. Mục "Phạm vi dự thi" ở đầu file (30/11)
- [ ] Slide ≤10 trang (PDF): vấn đề, giải pháp, demo, số đo, tác động.
  - Trang giải pháp phải ghi rõ phạm vi: 3 module là phần dự thi, cửa hàng MODA là Tài sản có sẵn.
  - Mọi ảnh chụp cửa hàng phải có chú thích "nền có sẵn".
  - Số đo chỉ nói về 3 module.
- [ ] Video ≤3 phút (MP4), quay sản phẩm thật theo câu chuyện ở §2.1. Có các dòng phạm vi trên hình: thẻ mở đầu, nhãn lúc cửa hàng hiện ra lần đầu, chữ "Phần dự thi" trên thanh 4 bước, thẻ cuối (`docs/contest/video/README.md` §7c)
- [ ] Chung kết: câu đầu của phần demo nói rõ cửa hàng là nền có sẵn, phần dự thi là 3 module (`KICH-BAN-DEMO.md` §2)
- [ ] File .zip mã nguồn (không kèm `docs/contest/`, `.env*`, `public/yody/`, catalogue thử nghiệm cũ, `catalog_sample_10.csv`, dữ liệu Yody/Sobie)
- [ ] Tag `tai-san-co-san` đã push. README §4 khớp với những gì thật sự có trong bản nộp
- [ ] Sau khi nộp: không sửa code, không deploy lại tới hết 11/12
