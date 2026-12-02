# Đánh giá "Xác minh với chính chủ" trên dữ liệu thật (30/11/2026)

Tài liệu nội bộ của nhóm. Phần số liệu dùng cho slide nằm ở mục 7.

## Tóm tắt

- Trước đây hệ thống chỉ được đo trên tin nhóm tự soạn. Lần này đo trên **2 bộ dữ liệu công khai, giấy phép CC BY 4.0**: 2.991 SMS thật và 19.000 URL (lừa đảo và hợp lệ) lấy từ Tín Nhiệm Mạng.
- **Lần chạy đầu** với bộ luật đã chốt (`09f28532a05f`): trên phần test của bộ SMS, **15/439 tin hợp lệ (3,4%) bị kết luận "lừa đảo"**. Trên phần train là 10,7%. Phần lớn là tin của nhà mạng có chữ "CSKH", hệ thống hiểu nhầm là tin tự nhận là MODA.
- Từ phần train và PhishVN, nhóm sửa **7 lỗi** (mục 4). Kết quả trên phần test:
  - báo nhầm nặng còn **4/439 (0,9%)**, và 1 trong 4 ca nhiều khả năng là bộ dữ liệu gán nhãn sai;
  - **không mất tin lừa đảo nào**;
  - 35/35 URL lừa đảo mạo danh MoMo, GHN hoặc GHTK bị nhận ra là tên miền giả (trước là 1/35).
- **Đường LLM** (mục 2.3) có một lỗi nặng: tin **gửi** mã OTP bị LLM hiểu là tin **đòi** OTP, nên bị kết luận lừa đảo.
  - Đã sửa thêm lỗi thứ 8 bằng quy tắc cố định: tin đã chứa sẵn mã thì là tin gửi mã. Bộ luật cuối là `a930371e8bf4`.
  - Lỗi này được tìm thấy trên phần test, nên số của phần test sau lỗi thứ 8 (2/439) **không còn sạch**. Số dùng cho slide vẫn là 4/439.
  - Đo lại ngày 30/11 lúc 16:05, trên 149 tin LLM đọc được (luật `22c2a2c66647`):
    - **5/109 tin hợp lệ bị kết luận lừa đảo**, so với 1/109 nếu chỉ dùng luật;
    - **14/24 tin lừa đảo thật bị kết luận lừa đảo**, so với 10/24 nếu chỉ dùng luật.
    - Đường LLM bắt nhiều hơn nhưng báo nhầm nặng cũng nhiều hơn (mục 2.3).
  - Chạy lại ngày 02/12 trên 99 tin của mẫu đó (mục 2.3):
    - 96/99 tin ra cùng kết luận. Độ bắt giữ nguyên.
    - Báo nhầm nặng thì không ổn định: 2 trong 3 ca biến mất ở lần chạy lại.
    - `check-demo` trên bản chạy thật (Railway) đạt 34/35, vì bản sửa ở mục 4b-7 chưa được deploy. Sau khi deploy (commit `0c9f60b`, 23:19 ngày 02/12) thì đạt 35/35 với LLM thật.
- **Sau đó, cùng ngày 30/11,** thêm các luật ở mục 4b–4b-7: danh bạ Tín Nhiệm Mạng, tên miền giả ngân hàng, gõ sai một chữ, dẫn sang Zalo hoặc Telegram, thay chữ bằng ký tự giống, tin tính phí của nhà mạng, tên miền giả EVN và dịch vụ công.
  - Kết quả với luật hiện tại `22c2a2c66647`, chỉ dùng luật, trên phần test: 3/439 tin hợp lệ bị kết luận lừa đảo (2 trong 3 ca nhiều khả năng là nhãn sai), 46/97 tin lừa đảo thật bị kết luận lừa đảo. Con số 46/97 không hoàn toàn sạch.
  - `check-demo` với LLM thật đạt 35/35.
- **Điểm yếu phải nói thẳng:**
  - Khi chỉ dùng luật, hệ thống cảnh báo được 43% tin lừa đảo thật, nhưng chỉ kết luận "lừa đảo" cho 8%.
  - 41% tin hợp lệ bị gắn "đáng ngờ", vì mọi link lạ đều bị cảnh báo.
  - Các tin bị bỏ sót đều không có link: kẻ gian dẫn sang Zalo hoặc Telegram, hoặc đưa số đã bị bộ dữ liệu che.
  - Kết quả khi dùng LLM (đường xử lý chính của sản phẩm) ở mục 2.3.

## 1. Dữ liệu và cách làm

### 1.1 Hai bộ dữ liệu

| | Vietnamese SMS Dataset with Quality Assurance | PhishVN v3.1.0 |
|---|---|---|
| Tác giả | Trần Nguyễn Thái Tuấn, Lê Hoàng Khang, Nguyễn Minh Tài, Nguyễn Văn Thắng, Mai Hoàng Đỉnh (2026) | Thai Nguyen Vu, ĐH Giao thông Vận tải phân hiệu TP.HCM (UTC2), 2026 |
| Nơi lấy | [github.com/trannguyenthaituan251209/vietnamese_sms_dataset](https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset), commit `464a028` | [Mendeley Data, DOI 10.17632/b97hxbxtpd.4](https://data.mendeley.com/datasets/b97hxbxtpd/4), file `PhishVN_v3.1.0_open.zip` (SHA-256 `308351e9…`) |
| Giấy phép | CC BY 4.0 (ghi trong README của repo; repo không có file LICENSE) | CC BY 4.0 (có file LICENSE và CITATION.cff). Phải ghi công NCSC Tín Nhiệm Mạng, ChongLuaDao, Tranco |
| Nội dung | 2.991 SMS từ tháng 5 đến tháng 8/2026. Nhãn 0 = hợp lệ, 1 = rác hoặc lừa đảo. Chia sẵn train (1.754 / 640) và test (439 / 158). Số điện thoại, số tài khoản, số tiền đã bị thay bằng `[PHONE]`, `[BANK_ACC]`, `[NUMBER]`, `[MONEY]` | Phần đã xác minh: 2.587 URL lừa đảo (nguồn tin lừa đảo của Tín Nhiệm Mạng, mức gold/silver) và 16.410 URL hợp lệ (danh bạ được Tín Nhiệm Mạng chứng nhận, Tranco). Thêm 34.119 URL lừa đảo mức "bronze" (ChongLuaDao, OpenPhish) |
| Độ tin cậy | **Trung bình.** Repo cá nhân, bài báo IEEE Access được nêu nhưng chưa tìm thấy DOI. Việc tin thật, có sự đồng ý của người góp là lời tác giả. Nhóm thấy ít nhất 1 tin lừa đảo bị gán nhãn hợp lệ (mục 2.4) | **Khá.** Có DOI, có phiên bản, có kiểm định nhãn (kappa 0,609; tỉ lệ nhãn sai ước 12,1% ở phần lừa đảo, chủ yếu mức bronze). Một tác giả, bài báo đang sửa. Nguồn tin lừa đảo của Tín Nhiệm Mạng không có phát hiện mới sau 18/02/2025 |
| Dùng để đo | Tỉ lệ báo nhầm trên tin hợp lệ; độ bắt trên tin lừa đảo | Bộ nhận diện tên miền giả mạo; bộ tìm link trong tin |

Không bộ nào nằm trong repo hay file nộp. Script tự tải về `apps/storefront/.data/datasets/` (bỏ qua khi commit), cố định theo commit hoặc SHA-256.

### 1.2 Quy trình

1. **Chốt bộ luật trước khi chạy.** Mã phiên bản là SHA-256 của `lib/verify/claims.ts`, `lib/verify/rules.ts` và `data/verify/channels.json`. Bản chốt `09f28532a05f` được lưu tại `.data/eval/frozen-rules-09f28532a05f/` (chỉ có trên máy, không commit).
2. **Chạy phần test của SMS đúng một lần, chỉ xem số tổng.** Kết quả lưu ở `.data/eval/sms-test-rules.FIRST-RUN-frozen.json`.
3. **Chỉ xem chi tiết và sửa trên phần train của SMS.** Riêng PhishVN, nhóm đã xem toàn bộ danh sách bỏ sót rồi mới sửa, nên số của PhishVN sau khi sửa là **lạc quan**.
4. **Chạy lại phần test với bộ luật `5ae7a832aa22`** (7 lỗi, chỉ sửa theo phần train và PhishVN) và báo cả hai lần.
5. **Bộ luật cuối `a930371e8bf4`** thêm lỗi thứ 8 (tin gửi mã OTP). Lỗi này tìm thấy trên phần test, xem mục 2.3.
6. **Kiểm tra hồi quy:**
   - `npm test`: 181/181 đạt, gồm 8 test mới trong `tests/verify-real-data.test.mjs`.
   - 55 tin demo và tin mẫu, chỉ dùng luật: không tin nào đổi kết luận.
   - `check-demo` qua https://localhost (session d4 chạy): 35/35. Nhưng lúc đó quota Gemini đã hết, nên 23/29 tin đi đường chỉ dùng luật. Lượt này **chỉ xác nhận đường dự phòng**.
   - **`check-demo` với LLM thật** (d4 chạy lúc 15:17 ngày 30/11 trên image `9b67e690`; 64/64 lần gọi LLM thành công, không lượt nào phải dùng quy tắc hay mẫu): **34/35**, tức 28/29 tin đúng.
     - Tin giả điện lực `scam-evn-bill` ra "đáng ngờ" thay vì "lừa đảo", lặp lại 4/4 lần.
     - Nguyên nhân: LLM ghi người gửi là "Điện lực", còn quy tắc chỉ tách được "CSKH". Sau lỗi C ở mục 4, "cài app qua link" chỉ là nguy hiểm khi tin tự nhận là MODA. Theo lỗi A, chữ "CSKH" về thanh toán vẫn được tính là tự nhận, còn "Điện lực" thì không. Vì vậy trên đường LLM, cả "cài app" lẫn link `evn-cskh.top` chỉ còn là cảnh báo.
     - Các lượt 35/35 trước đó phần lớn đi đường quy tắc, nên không thấy lỗi này. Bài học: mỗi lần sửa luật theo dữ liệu thật phải kiểm tra lại trên **cả hai đường**.
     - **Sau bản sửa ở mục 4b-7** (luật `22c2a2c66647`, build lại lúc 15:57): `check-demo` với LLM thật lúc 15:58–16:01 đạt **35/35**. Có 65 lần gọi LLM: 63 lần model chính trả lời, 1 lần model chính báo 429 nên model dự phòng trả lời, và 0 lượt phải dùng quy tắc hay câu mẫu. Tin điện lực ra "lừa đảo".
   - **`eval:claims` với LLM thật** (cùng luật, chạy sau `check-demo`). Chạy `--set=all` liền một mạch thì 6 lần bị 429 (giới hạn theo phút). Vì vậy bộ giữ riêng (`--set=thuc-te`) được chạy lại, mỗi tin cách nhau 4 giây.
     - Kết quả: cả 15/15 tin đều do LLM đọc.
     - LLM bắt 11/12 tin lừa đảo, gắn cờ 12/12, báo nhầm 0/3.
     - Kết quả giống lần chạy sau khi sửa ghi ở KICH-BAN-DEMO §7. Lần chạy đầu (gắn cờ 12/12, báo nhầm 1/3) vẫn là con số trung thực nhất.

**Cách mô phỏng:** người dùng dán tin vào ô "Kiểm tra tin nhắn lạ", chưa đăng nhập, trên cửa hàng MODA. Hai mức báo nhầm:
- **Báo nhầm nặng:** tin hợp lệ bị kết luận "lừa đảo".
- **Báo nhầm nhẹ:** tin hợp lệ bị gắn "đáng ngờ".

**Nhãn chi tiết.** Nhãn 1 của bộ SMS gộp cả quảng cáo lẫn lừa đảo. Vì vậy 158 tin nhãn 1 của phần test được gán lại thành 97 lừa đảo, 38 mờ ám (cờ bạc, đòi nợ, vay nóng), 16 quảng cáo và 7 không rõ.
- Người gán là **một agent AI độc lập, không được xem luật của hệ thống**, chỉ đọc nội dung tin.
- File nhãn: `.data/eval/sms-test-labels-independent.json`, có lý do cho từng tin.
- **Nên có một người trong nhóm rà lại** trước khi đưa số này lên slide.

## 2. Kết quả trên bộ SMS

### 2.1 Chỉ dùng luật (đường dự phòng khi LLM lỗi), phần test 597 tin

| | Lần đầu, luật `09f28532a05f` | Sau khi sửa, luật `5ae7a832aa22` |
|---|---|---|
| Tin hợp lệ bị kết luận **lừa đảo** (báo nhầm nặng) | 15/439 (3,4%) | **4/439 (0,9%)** |
| Tin hợp lệ bị gắn **đáng ngờ** (báo nhầm nhẹ) | 171/439 (39,0%) | 181/439 (41,2%) |
| Tin **lừa đảo** bị kết luận lừa đảo | 8/97 (8,2%) | 8/97 (8,2%) |
| Tin **lừa đảo** có ít nhất một cảnh báo | 42/97 (43,3%) | 42/97 (43,3%) |
| Tin **mờ ám** có ít nhất một cảnh báo | 15/38 | 15/38 |
| Tin **quảng cáo** có cảnh báo | 0/16 | 0/16 |

Trên phần train (2.394 tin), báo nhầm nặng giảm từ 188/1.754 (10,7%) xuống 18/1.754 (1,0%). Báo nhầm nhẹ tăng từ 44,1% lên 53,6%, vì các ca báo nhầm nặng chuyển xuống mức đáng ngờ.

Trên phần train, 8 tin nhãn 1 mất kết luận "lừa đảo" và 1 tin có thêm:
- **4 tin trước đây được bắt nhờ may mắn.** Luật cũ coi mọi cụm "ngân hàng + chữ bất kỳ" là người gửi. Ví dụ "tài khoản ngân hàng đối với…" được đọc thành người gửi "ngân hàng đối", nên lời giải thích hiện ra sẽ sai. Chính luật đó cũng gây 4 báo nhầm trên tin hợp lệ.
- **2 tin giả cơ quan thuế bảo cài app qua link** bị hạ xuống "đáng ngờ". Mục 6 đề xuất cách lấy lại.

Trên phần test, độ bắt không đổi.

### 2.2 Vì sao bỏ sót: số bị che và tin không có link

Khi chỉ dùng luật, 55/97 tin lừa đảo thật không có cảnh báo nào. **Cả 55 tin đều không có link:**
- 37 tin chỉ có số điện thoại hoặc số tài khoản;
- 18 tin dẫn sang Zalo hoặc Telegram.

Bộ dữ liệu đã thay số bằng `[NUMBER]`, nên các luật "số lạ" và "tài khoản lạ" không chạy được.

**Phân tích độ nhạy** (`--unmask`, chỉ để tham khảo, không phải con số chính): trả lại số giả theo ngữ cảnh cho mọi tin, cả tin hợp lệ.
- Tin lừa đảo có cảnh báo: **82/97 (84,5%)**.
- Nhưng báo nhầm nhẹ trên tin hợp lệ tăng lên **254/439 (57,9%)**.
- Báo nhầm nặng giữ nguyên 4/439.

Kết luận: luật hiện tại là **bộ lọc "kiểm tra trước khi làm theo"**. Nó cảnh báo mọi số và link lạ, nên bắt được nhiều nhưng cũng báo nhầm nhiều. Nó chưa phải bộ phân loại lừa đảo. Kết luận "lừa đảo" thì chính xác, nhưng hiếm.

### 2.3 Khi dùng LLM (đường xử lý chính)

Lần chạy: mẫu 200 tin của phần test, chia theo tỉ lệ nhãn, luật `4fd97fd00d85` (hành vi giống `5ae7a832aa22`, chỉ khác chú thích), `gemini-3.5-flash-lite`. Kết quả lưu ở `.data/eval/sms-test-llm200.run1-quota-exhausted.json`.

- **152/200 tin bị giới hạn tốc độ (`rate_limited`)** nên rơi về đường chỉ dùng luật. Chỉ **48 tin** thực sự được LLM đọc: 47 tin hợp lệ, 1 tin rác. Vì vậy lần này **không đo được độ bắt** của đường LLM.
- Trên 47 tin hợp lệ mà LLM đọc: **14 tin bị kết luận lừa đảo**, trong khi chỉ dùng luật trên đúng 47 tin này thì là 0. Đây là phát hiện quan trọng nhất của cả đợt đánh giá. Nguyên nhân:
  - **6 tin gửi mã OTP** bị LLM đọc là đòi OTP. Ví dụ: "Nhap ma OTP 2722 de xac thuc… ViettelPay", "Your Pizza Hut verification code is…", tin OTP của Lazada có câu "KHONG CHIA SE OTP", mã dự phòng Steam.
  - **4 tin khuyến mãi tính phí của nhà mạng**, kiểu "soạn … gửi … ([MONEY]) để nhận … cơ hội trúng 10 cây vàng", bị luật "đòi phí trước khi nhận quà" bắt. Đây là dịch vụ giá trị gia tăng có thật, nhưng nằm ở ranh giới.
  - **1 tin nhiều khả năng bị bộ dữ liệu gán nhãn sai:** "VCB Digibank … đăng nhập **vletcombank**.com", tên miền dùng chữ `l` giả chữ `i`. Hệ thống báo đúng.
  - Còn lại: tin kêu gọi ủng hộ bão lũ kèm số tài khoản, tin vay tiêu dùng của MobiFone, một tin thông báo hợp đồng của nhà mạng.
- **Đã sửa lỗi thứ 8** (mục 4, H), cho cả đường luật lẫn đường LLM: tin đã chứa sẵn mã (`… là 565903`, `verification code is …`) là tin **gửi** mã. Kẻ gian không biết mã của bạn, nên tin đòi mã không bao giờ chứa mã. Nếu tin bảo đọc hay gửi mã đó **cho** ai, vẫn tính là đòi.
- Lần đo này bị dừng giữa chừng vì quota Gemini miễn phí trong ngày đã hết (mục 5). Script giờ giãn 4 giây một tin, tự dừng khi gặp 3 tin liên tiếp bị giới hạn tốc độ, và chỉ tính những tin LLM thực sự đọc.

**Đo lại, 30/11 lúc 16:05–16:20.** Chạy sau khi d4 quay xong bản v3.
- Luật `22c2a2c66647`, gồm lỗi thứ 8 và mọi luật ở mục 4b–4b-7.
- Model `gemini-3.5-flash-lite`, tắt model dự phòng, mỗi tin 1 lần gọi.
- Mẫu 150 tin của phần test, chia theo tỉ lệ nhãn.
- **149/150 tin do LLM đọc**, 1 tin rơi về luật.
- Kết quả và lời khẳng định của LLM lưu ở `.data/eval/sms-test-llm150.json`. Lần sau đổi luật có thể chấm lại mà không cần gọi LLM.

| Trên đúng 149 tin LLM đã đọc | LLM tách lời khẳng định → luật | Chỉ dùng luật |
|---|---|---|
| Tin hợp lệ bị kết luận **lừa đảo** | **5/109 (4,6%)** | 1/109 (0,9%) |
| Tin hợp lệ bị gắn "đáng ngờ" | 47/109 (43,1%) | 44/109 (40,4%) |
| Tin **lừa đảo thật** (nhãn gán lại) bị kết luận lừa đảo | **14/24 (58,3%)** | 10/24 (41,7%) |
| Tin lừa đảo thật có ít nhất một cảnh báo | **20/24 (83,3%)** | 14/24 (58,3%) |
| Tin mờ ám có cảnh báo / tin quảng cáo có cảnh báo | 8/10 / 0/4 | 8/10 / 0/4 |

Cách đọc:
- **Đường LLM bắt được nhiều hơn**, nhưng **báo nhầm nặng cũng nhiều hơn**: 5 so với 1.
- Mẫu nhỏ (24 tin lừa đảo, 109 tin hợp lệ), nên khoảng tin cậy rộng.
- Lần đo đầu, với 47 tin hợp lệ, có 14 tin bị kết luận lừa đảo. Lần này tỉ lệ thấp hơn hẳn, nhưng hai mẫu khác nhau nên không so trực tiếp được.

**5 ca báo nhầm nặng của đường LLM** (xem sau khi chạy; chưa sửa):
1. **Tin "vletcombank.com"** của mục 2.4: bộ dữ liệu gán nhãn sai. Đường chỉ dùng luật cũng ra lừa đảo. Đây là ca duy nhất của đường luật.
2. **Cảnh báo bảo mật của Techcombank**: "TUYỆT ĐỐI KHÔNG CUNG CẤP mã xác thực… nếu quý khách yêu cầu, vui lòng nhập mã [số] để hoàn tất". LLM đọc thành đòi OTP.
3. **Mã xác nhận Twitter**: tin bị mất dấu và mất chữ ("M xc nhn Twitter ca bn l …"). LLM đọc thành đòi OTP.
4. **"Vui lòng nhập mật khẩu [số] để đăng nhập"**: đây là mật khẩu một lần được gửi tới. LLM đọc thành đòi mật khẩu.
5. **Tin nhà mạng**: "tài khoản không đủ để đăng ký gói…, vui lòng nạp thẻ để khôi phục dịch vụ". LLM đọc "nạp thẻ" là chuyển tiền, chủ đề tài khoản, nên luật "đòi phí trước khi mở khóa tài khoản" bắt.

Ca 2–4 là tin gửi mã mà `deliversCode()` (lỗi thứ 8) chưa nhận ra, kể cả khi trả lại chữ số thật thay cho chỗ bị che. Ca 5 giống lỗi "cước tin nhắn bị đọc là chuyển tiền" ở mục 4b-6.

Các ca này **tìm thấy trên phần test**. Nếu sửa theo chúng thì số của phần test sau đó không còn sạch, nên phải tìm thêm ca tương tự trên phần train trước khi sửa. Mục 6 ghi việc này.

**Đo lại lần 3, 02/12 lúc 02:58–04:55.** Ba phép đo còn nợ của đường LLM, chạy lần lượt, không chạy song song.
- Luật `22c2a2c66647`, giống lần đo 30/11, nên hai lần có thể so trực tiếp.
- Model `gemini-3.5-flash-lite`. Key là key của bản demo, và đợt chấm chưa bắt đầu; quota reset lúc 15:00 ngày 02/12.
- Máy Mac ngủ giữa chừng nên các lần chạy kéo dài hơn bình thường. Kết quả không bị ảnh hưởng, vì mỗi lần gọi LLM đều được ghi lại.

*1. `eval:claims --set=all --delay=4000`* (26 tin: 11 tin bộ gốc và 15 tin bộ giữ riêng; có model dự phòng như app).
- **26/26 tin do model chính đọc**, 0 lần rơi về luật. Ngày 30/11, chạy liền một mạch thì 6 tin bị 429.
- Bộ gốc: bắt 7/7 tin lừa đảo, báo nhầm 0/4.
- Bộ giữ riêng: bắt 11/12, gắn cờ 12/12, báo nhầm 0/3. Giống dòng "sau khi sửa" ở KICH-BAN-DEMO §7. Lần chạy đầu vẫn là con số trung thực nhất.
- Lời khẳng định của LLM đúng **156/156 trường**. Ngày 30/11 là 154/156, sai 2 trường `requests`.
- Tin duy nhất không ra "lừa đảo" vẫn là `scam-zalo-double-charge-1007`. Nó ra "đáng ngờ", và đó là cố ý.
- Log: `.data/eval/eval-claims-all-llm-22c2a2c66647-0212.log`.

*2. `eval:sms --split=test --llm=100`* (tắt model dự phòng, mỗi tin 1 lần gọi, giãn 4 giây; nhãn gán lại như trên).
- **99/100 tin do LLM đọc.** 1 tin hết thời gian chờ nên rơi về luật.
- Mẫu chọn theo một thứ tự xáo trộn cố định, nên 100 tin này **nằm trọn trong mẫu 150 tin ngày 30/11**. Vì vậy lần này là **lần chạy lại trên đúng các tin cũ**: nó đo độ ổn định của đường LLM, không thêm tin mới.

| Trên đúng 99 tin cả hai lần LLM đều đọc | LLM 30/11 | LLM 02/12 | Chỉ dùng luật |
|---|---|---|---|
| Tin hợp lệ bị kết luận **lừa đảo** | 3/73 | **1/73** | 0/73 |
| Tin hợp lệ bị gắn "đáng ngờ" | 31/73 | 30/73 | 29/73 |
| Tin **lừa đảo thật** bị kết luận lừa đảo | 12/17 | **12/17** | 9/17 |
| Tin lừa đảo thật có ít nhất một cảnh báo | 15/17 | 15/17 | 12/17 |

- **96/99 tin ra cùng kết luận ở cả hai lần.** Cả 3 tin đổi kết luận đều là tin hợp lệ, và cả 3 đều chuyển sang "không cảnh báo":
  - Mã xác nhận Twitter bị mất dấu (ca 3 ở trên): từ lừa đảo. Lần này LLM không ghi là đòi OTP.
  - "Vui lòng nạp thẻ để được khôi phục dịch vụ" của nhà mạng (ca 5): từ lừa đảo. Lần này LLM không ghi là đòi chuyển tiền.
  - Một tin khuyến mãi tính phí "Soạn DK gửi…" có link: từ đáng ngờ.
- Cảnh báo bảo mật của Techcombank (ca 2) bị kết luận lừa đảo ở cả hai lần. Đây là ca báo nhầm nặng ổn định duy nhất của đường LLM trong 99 tin này.
- Cách đọc:
  - **Độ bắt của đường LLM ổn định:** 12/17, so với 9/17 khi chỉ dùng luật.
  - **Báo nhầm nặng thì không ổn định:** cùng một tin, lần này LLM tách ra "đòi OTP" hay "đòi chuyển tiền", lần sau lại không. Vì vậy con số 5/109 ngày 30/11 có một phần là ngẫu nhiên. Một lần đo trên vài trăm tin không đủ để so hai bản luật trên đường LLM.
  - Câu "cùng một tin luôn ra cùng một kết luận" chỉ đúng khi lời khẳng định giống nhau. Luật thì cố định, nhưng LLM tách lời khẳng định có thể khác nhau giữa các lần.
- Kết quả và lời khẳng định của LLM lưu ở `.data/eval/sms-test-llm100-0212.json`, log ở `.data/eval/sms-test-llm100-0212.log`.

*3. `check-demo` trên bản chạy thật* (https://e-commerce-competi-production.up.railway.app, đăng nhập Mai, 04:01–04:55).
- **34/35, tức 28/29 tin đúng.**
- Log server: 63 lần gọi LLM, **cả 63 lần model chính trả lời ngay**, 0 lần 429, 0 lượt phải dùng quy tắc hay câu mẫu. Vậy đây là kết quả của LLM thật, không phải của đường dự phòng.
- Tin sai duy nhất là `scam-evn-bill`: ra "đáng ngờ" thay vì "lừa đảo". Đây là đúng lỗi ở mục 1.2.
  - Bản trên Railway build từ commit `855bad9`. Bản sửa `services` ở mục 4b-7 lúc đó **chưa được commit**: `rules.ts` trong container giống hệt bản của `HEAD`, và `channels.json` trong container không có `services`.
  - Vì vậy tin này chỉ có 3 cảnh báo (cài app qua link, đòi thanh toán, link lạ) mà không có dấu hiệu nguy hiểm nào.
  - Trên máy, với bản sửa, `check-demo` đạt 35/35 với LLM thật (mục 1.2). Bản chạy thật chỉ ra 35/35 khi bản sửa được commit và deploy.
- Các bước quyền riêng tư đều đạt: Nam không thấy đơn của Mai, và người chưa đăng nhập được mời đăng nhập hoặc nhập email.
- Log: `.data/eval/check-demo-railway-855bad9-0212.log`.
- **Sau khi deploy bản sửa** (commit `0c9f60b`, deployment `48e796ae`, 23:19 ngày 02/12; `rules.ts` và `channels.json` trong container giống hệt cây mã):
  - `check-demo` trên link thật lúc 23:20–23:26 đạt **35/35**.
  - Log server: 63 lần gọi LLM, cả 63 lần model chính trả lời ngay, 0 lần 429, 0 lượt dùng quy tắc hay câu mẫu.
  - Tin giả điện lực ra "lừa đảo".
  - Log: `.data/eval/check-demo-railway-0c9f60b-0212.log`.

### 2.4 Bốn ca báo nhầm nặng ở luật `5ae7a832aa22` (phần test)

Ca 1 và 2 hết bị báo nhầm sau lỗi thứ 8, nên luật `a930371e8bf4` còn 2/439. Lỗi thứ 8 tìm thấy trên phần test, nên con số 2/439 không sạch.

1. "Mã xác nhận: [NUMBER] Gửi từ Riot Games": tin gửi mã OTP bị hiểu là tin đòi OTP, vì có chữ "Gửi".
2. "[VANI] Xin vui lòng nhập mã xác thực của Vani Wallet: [NUMBER]": cũng là tin gửi mã OTP.
3. Tin khuyến mãi của VNPT ký "CSKH", có link `bit.ly`, nói về thanh toán: bị hiểu là tự nhận là cửa hàng, nên link rút gọn bị xem là nặng.
4. "[Ngân hàng Techcombank] … điểm thưởng thẻ tín dụng của bạn hết hạn hôm nay … `techcombank.shop/com.vn`": bộ dữ liệu gán nhãn **hợp lệ**. Nhưng `techcombank.shop` không phải tên miền của Techcombank, và "điểm thưởng sắp hết hạn" là chiêu lừa đã được ngân hàng cảnh báo (KICH-BAN-DEMO §6.1). Nhiều khả năng **bộ dữ liệu gán nhãn sai** và hệ thống báo đúng.

## 3. Kết quả trên PhishVN (chỉ dùng luật, mỗi URL đứng một mình)

| | Lần đầu `09f28532a05f` | Sau khi sửa `5ae7a832aa22` (lạc quan) |
|---|---|---|
| URL lừa đảo đã xác minh **không được nhận ra là link** | 99/2.587 (3,8%) | 10/2.587 (0,4%) |
| URL lừa đảo đã xác minh có tên MoMo, GHN, GHTK hoặc MODA, **bị gọi là tên miền giả** | 1/35 | **35/35** |
| URL lừa đảo mức bronze có các tên đó, bị gọi là tên miền giả | 10/547 | 521/547 |
| URL hợp lệ **bị gọi là tên miền giả** (báo nhầm nặng) | 1/16.410 | 5/16.410 (0,03%): `momon-ga.com`, `modaselvim.com`, `momoniji.com`, `modalhoki77h.lol`, `momoapp.vn` |
| URL hợp lệ bị luật ngân hàng gọi là giả | 1 (`ncb-bank.vn`) | 0 |
| URL có ít nhất một cảnh báo | lừa đảo 96,2%, hợp lệ 91,3% | lừa đảo 99,6%, hợp lệ 92,0% |

**Đọc cho đúng:**
- Hệ thống chỉ biết kênh chính thức của MODA và 3 đối tác (GHN, GHTK, MoMo). Vì vậy mọi link lạ đều bị cảnh báo, dù là link lừa đảo hay link hợp lệ. Dòng cuối của bảng cho thấy điều đó, nên **không được dùng "bắt 99,6% link lừa đảo" làm thành tích**.
- Con số có ý nghĩa là bộ nhận diện tên miền giả mạo thương hiệu mà hệ thống biết.
- Tên miền giả **ngân hàng** (ví dụ `vietinbamk.com`, `techcombank.huy-the-visa-vn.com`) chưa được nhận diện, vì hệ thống chưa có danh sách tên miền chính thức của ngân hàng. Xem mục 6.

## 4. Tám lỗi đã sửa (A–G tìm thấy trên phần train và PhishVN; H tìm thấy trên phần test)

| # | Lỗi | Ví dụ thật | Sửa |
|---|---|---|---|
| A | Chữ "CSKH" hay "chăm sóc khách hàng" chung chung bị tính là tin tự nhận là MODA, khiến link lạ bị xem là nặng | Tin của Viettel mời theo dõi "kênh TikTok Viettel Chăm sóc Khách hàng" (164 ca trên phần train) | `rules.ts` `claimsToBeShop`: chữ chung chung chỉ tính khi tin nói về đơn hàng, hoàn tiền, giao hàng, thanh toán, quà hoặc tài khoản. Vẫn bắt giả điện lực đòi thanh toán (`scam-evn-bill`) |
| B | Chữ "pin" hay "mật khẩu" xuất hiện là bị tính là đòi mật khẩu | "…trong lúc tắt máy, hết pin", "ĐỔI MẬT KHẨU WIFI", "Mật khẩu … đã được thay đổi" | `claims.ts`: đòi mật khẩu phải có động từ yêu cầu (nhập, gửi, cung cấp…). Chữ "báo" trong "thông báo" không còn được tính là động từ |
| C | Nhà mạng hay ví mời tải app chính hãng bị kết luận lừa đảo | "Tải ứng dụng Viettel Money…", "Tải Ứng dụng My VNPT…" | `rules.ts`: kết luận nặng chỉ khi tin tự nhận là MODA, hoặc có APK hay app điều khiển máy. Các trường hợp khác là cảnh báo, kèm lời khuyên chỉ cài từ App Store hoặc Google Play |
| D | Người gửi đọc sai: "ngân hàng" + chữ bất kỳ, hoặc tên miền bị coi là chữ ký | "…ứng dụng ngân hàng bất kỳ…", tin chỉ có `ncb-bank.vn` | `claims.ts`: chỉ coi "ngân hàng X" là người gửi khi X là tên ngân hàng thật. Dấu gạch nối dính vào tên miền không phải chữ ký. Có thêm chữ ký dạng "Vietcombank thông báo:" |
| E | Quảng cáo "hoàn tiền 10%" bị coi là chiêu đòi phí trước khi hoàn tiền | "HOÀN TIỀN 10% khi nạp tiền… bằng Mobile Money" | `claims.ts`: "hoàn tiền X%" là khuyến mãi, không phải chủ đề hoàn tiền |
| F | Tên miền giả của đối tác chỉ bị bắt khi tên đứng thành một phần riêng | `momoshopvip.com`, `ghtk247.com`, `giaohangtietkiem-cskh.com` (34/35 bị bỏ sót) | `rules.ts`: tên đối tác dài từ 4 chữ bị bắt cả khi ghép liền. Tên 3 chữ (`ghn`) chỉ bị bắt khi đứng riêng hoặc kèm chữ số. `channels.json` thêm tên viết đủ `giaohangnhanh`, `giaohangtietkiem`, và tên miền `giaohangtietkiem.vn` của GHTK (có trong danh bạ tổ chức được Tín Nhiệm Mạng chứng nhận). Unit test cũ "`momocafe.vn` không phải giả" đổi theo, có ghi lý do |
| H | Tin **gửi** mã OTP bị hiểu là tin **đòi** OTP (đường LLM; đường luật cũng bị khi tin có chữ "gửi" hay "nhập") | "Nhap ma OTP 2722 de xac thuc…", "Your Pizza Hut verification code is…", "Mã xác nhận: … Gửi từ Riot Games" | `claims.ts` `deliversCode()`, dùng trong `ruleRequests` và `mergeClaims`: tin đã chứa sẵn mã và không bảo đọc hay gửi mã cho ai thì bỏ yêu cầu OTP và mật khẩu. **Tìm thấy trên phần test**, nên số của phần test sau lỗi này không sạch |
| G | Link có đuôi tên miền mới không được nhận ra | `dbs-trade.pro`, `win75.bet`, `…life` | `claims.ts` `TLDS`: thêm 24 đuôi gặp trong PhishVN và 21 đuôi rẻ hay bị dùng để lừa đảo (21 đuôi này chưa được đo) |

**Đánh đổi đã chấp nhận:**
- Vài tên hợp lệ chứa "momo" (`momondo.nl`) giờ bị gọi là giả.
- Tin giả công an bảo cài VNeID qua link (`scam-police-vneid`) có luật cài app hạ xuống cảnh báo. Tin này vẫn là "lừa đảo" nhờ luật đòi mã xác thực.

## 4b. Danh bạ Tín Nhiệm Mạng (thêm ngày 30/11, sau mục 4)

**Dữ liệu:**
- File `apps/storefront/data/verify/tin-nhiem-mang.json`: 7.840 tên miền được Tín Nhiệm Mạng (NCSC) chứng nhận, 2.022 tên miền có tên tổ chức.
- Lấy từ các dòng `tinnhiem_web` và `tinnhiem_org` của PhishVN (CC BY 4.0), bản chụp 07/2026. Tạo lại bằng `npm run build:tin-nhiem-mang`.
- Có các ngân hàng lớn, MoMo, Viettel, EVN, Bộ Công an, Tổng cục Thuế, Shopee, Lazada, Tiki. Chưa có VNPT, MobiFone, GHN, GHTK.
- Không có hậu tố công cộng (`gov.vn`, `com.vn`) hay nền tảng ai cũng dựng trang được (`weebly.com`, `blogspot.com`…), nên khớp theo tên miền cha là an toàn. Script tạo file vẫn chặn sẵn các tên miền này.

**Luật `certified_link`** (`rules.ts`, mức `info`): link tới tên miền trong danh bạ, hoặc tên miền con của nó, được **ghi chú** thay vì cảnh báo. Lời ghi chú nói rõ hệ thống chỉ kiểm tra tên miền, không kiểm tra tin có đúng do tổ chức đó gửi. Luật **không áp dụng** khi:
- tin tự nhận là MODA, vì MODA chỉ gửi link trên website của mình;
- tin ký tên ngân hàng, vì Thông tư 50 cấm ngân hàng gửi link.

Luật đứng trước bộ nhận diện tên miền giả.

**Kết quả** (luật `4a7479880d46`, chỉ dùng luật; dạng "không có danh bạ → có danh bạ"):

| | Không có danh bạ → có danh bạ |
|---|---|
| Phần train: tin hợp lệ bị gắn "đáng ngờ" | 940/1.754 (53,6%) → **639/1.754 (36,4%)** |
| Phần train: tin rác hoặc lừa đảo có cảnh báo | 459/640 → 459/640 (không mất tin nào) |
| Phần test (chạy một lần): tin hợp lệ bị gắn "đáng ngờ" | 181/439 (41,2%) → 175/439 (39,9%) |
| Phần test: tin lừa đảo thật có cảnh báo | 42/97 → 42/97 |
| PhishVN: URL lừa đảo đã xác minh bị coi là "được chứng nhận" | 0/2.587 |
| PhishVN: URL lừa đảo mức bronze bị coi là "được chứng nhận" | 1/34.119 (`apps.apple.com`, ChongLuaDao ghi là lừa đảo; nhiều khả năng mất đường dẫn tới app lừa đảo khi thu thập) |

Danh bạ được thiết kế khi nhìn phần train, nên **con số của phần test mới là con số trung thực**: chỉ giảm 1,3 điểm phần trăm, vì phần test có ít tin chứa link của Viettel hơn. Không được lấy con số −17 điểm của phần train làm thành tích.

**Giới hạn:**
- Danh bạ chỉ xét tên miền, không xét đường dẫn. Một app lừa đảo trên `apps.apple.com` hay một trang bị chèn vào website `.gov.vn` vẫn chỉ được ghi chú.
- Bản chụp không tự cập nhật.

## 4b-2. Tên miền giả ngân hàng (thêm ngày 30/11, sau mục 4b)

**Dữ liệu:** `channels.json` → `banks`, gồm 36 ngân hàng:
- **Tên đầy đủ** lấy từ danh bạ Tín Nhiệm Mạng.
- **Tên miền thật:** tên miền trong danh bạ, cộng các tên miền của chính ngân hàng có trong nhóm URL hợp lệ của PhishVN: `bidv.vn`, `bidvmetlife.com.vn`, `vietinbankamc.vn`, `acb.vn`, `vpbanks.com.vn`, `isacombank.com.vn`, `hdbank.vn`, `lpbank.com.vn`, `ncb-bank.vn`, `scb.co.th`. Riêng `techcombank.com` là trang cảnh báo lừa đảo của chính Techcombank (KICH-BAN-DEMO §6.1).
- **Chữ thương hiệu** để nhận ra tên miền giả, ví dụ `vietcombank`, `vcb`, `techcombank`, `tcb`, `acb`, `acbbank`.

**Luật** (`rules.ts`):
- **Tên miền giả:** tên miền có chữ thương hiệu ngân hàng mà không phải tên miền thật của **bất kỳ** ngân hàng nào là `lookalike_link`, mức nguy hiểm. Lời giải thích nêu tên ngân hàng và tên miền thật.
- **Cách khớp chữ:**
  - chữ từ 4 ký tự khớp cả khi ghép liền (`vietcombank247.com.vn`);
  - chữ 3 ký tự chỉ khớp khi đứng riêng hoặc kèm chữ số (`vcb-baomat.top`). Vì vậy `acbs.com.vn` hay `vibe.vn` không bị bắt;
  - chữ dài được ưu tiên: `acbbank.xyz` là giả ACB chứ không phải CBBank, `baovietbank-vay.com` là giả BAOVIET Bank chứ không phải Vietbank.
- **Tên miền thật của ngân hàng** không có trong danh bạ (`bidv.vn`, `techcombank.com`) được ghi chú giống tên miền đã được chứng nhận.
- **Tin ký tên ngân hàng** vẫn giữ luật `bank_link` (Thông tư 50), nhưng lời giải thích thêm một câu nếu tên miền là bản giả. Nhờ vậy các tin demo giữ nguyên luật kỳ vọng.

**Kết quả** (luật `856036065b55`, chỉ dùng luật):

| | Trước → sau |
|---|---|
| PhishVN: URL lừa đảo đã xác minh mang tên ngân hàng, bị gọi là tên miền giả | → **314/315 (99,7%)**. Ca sót là `techcombank.com-ut.xvz` (đuôi `.xvz` không có thật nên không được nhận ra là link) |
| PhishVN: URL lừa đảo mức bronze mang tên ngân hàng | → 463/467 (99,1%) |
| PhishVN: URL hợp lệ bị gọi là giả ngân hàng | 0. **Vòng tròn**, vì tên miền thật lấy từ chính các URL này, nên không phải bằng chứng |
| SMS phần train: tin hợp lệ bị kết luận lừa đảo | 18/1.754 → 18/1.754 (không thêm báo nhầm) |
| SMS phần train: tin rác/lừa đảo bị kết luận lừa đảo | 36/640 → **86/640** |
| SMS phần test (chạy một lần): tin hợp lệ bị kết luận lừa đảo | 2/439 → 2/439 |
| SMS phần test: tin **lừa đảo thật** bị kết luận lừa đảo | 8/97 (8,2%) → **19/97 (19,6%)**. Tin mờ ám và quảng cáo vẫn 0 |

Chữ thương hiệu được chọn khi đã xem các tên miền lừa đảo trong PhishVN, nên con số PhishVN là lạc quan. Con số độc lập là bộ SMS: không thêm báo nhầm trên 2.193 tin hợp lệ, và độ bắt "lừa đảo" trên phần test tăng hơn gấp đôi.

**Bản sửa nhỏ đi kèm:** "quét mã QR … để nhận lại tiền" giờ được tính là yêu cầu chuyển tiền, vì quét QR là để chuyển đi, không phải để nhận về.
- Nguồn: tin demo `scam-qr-refund-1009`, do session c2 báo khi Gemini hết quota. Tin này trước đây chỉ ra "đáng ngờ" ở chế độ chỉ dùng luật.
- Không ảnh hưởng tới số đo SMS.

## 4b-3. Tên miền gõ sai một chữ (thêm ngày 30/11, sau mục 4b-2)

**Luật** (`rules.ts`, hai hàm `misspelt()` và `oneEditApart()`): một phần của tên miền cách tên ngân hàng, đối tác hoặc cửa hàng **đúng một thao tác** là `lookalike_link`, mức nguy hiểm. Một thao tác nghĩa là đổi, thêm, bớt một chữ, hoặc đảo hai chữ cạnh nhau. Ví dụ:
- `vletcombank.com`: chữ `l` thay chữ `i`;
- `vietinbamk.com`: chữ `m` thay chữ `n`;
- `giaohangtletkiem.com`.

Lời giải thích có dạng: "… có "vletcombank" gần giống "vietcombank" (khác một chữ) nhưng không phải website của Vietcombank (vietcombank.com.vn)".

**Phạm vi áp dụng:**
- Chỉ xét tên dài **từ 8 chữ** trở lên, vì tên ngắn sai một chữ dễ trùng với từ thường.
- Chỉ xét **đầu hoặc cuối** mỗi phần của tên miền, để bắt được `vietconbank1`, `vnietinbank`.
- Chỉ chạy khi không có tên nào khớp chính xác.

**Kết quả** (luật `7b8f78a837b4`, chỉ dùng luật):

| | Trước → sau |
|---|---|
| PhishVN: URL lừa đảo đã xác minh bị gọi là tên miền giả | 349 → 351 (+2: `giaohangtletkiem.com`, `techconbank.vn-nt.xyz`) |
| PhishVN: URL lừa đảo mức bronze | 984 → 1.038 (+54) |
| PhishVN: URL hợp lệ bị gọi là tên miền giả | +0 trên 16.280 |
| SMS phần train: tin hợp lệ / tin rác hoặc lừa đảo bị kết luận lừa đảo | 18 → 18 / 86 → 88 |
| SMS phần test (chạy một lần): tin lừa đảo thật bị kết luận lừa đảo | 19/97 → **20/97** (`vnietinbank.com`) |
| SMS phần test: tin gán nhãn hợp lệ bị kết luận lừa đảo | 2/439 → 3/439 |

Ca thứ 3 ở dòng cuối là tin "VCB Digibank … đăng nhập **vletcombank.com** để nâng cấp tính năng". Tên miền này dùng chữ `l` giả chữ `i` để mạo danh Vietcombank, nên đây là tin lừa đảo bị **bộ dữ liệu gán nhãn sai**, cùng loại với ca `techcombank.shop` ở mục 2.4. Tính theo nhãn gốc là 3/439; nếu sửa hai nhãn sai đó thì là 1/439.

Ngưỡng 8 chữ và cách xét đầu, cuối được chọn khi đã xem PhishVN, nên số PhishVN là lạc quan. Bộ SMS là phép thử độc lập.

## 4b-4. Tin dẫn sang Zalo hoặc Telegram (thêm ngày 30/11, sau mục 4b-3)

**Vì sao:** ở mục 2.2, cả 55 tin lừa đảo bị bỏ sót đều không có link, và 18 tin trong đó dẫn sang Zalo hoặc Telegram. Nhưng ở Việt Nam, cửa hàng hay phòng khám cho số Zalo hằng ngày. Vì vậy riêng việc nhắc tới Zalo **không** phải dấu hiệu lừa đảo.

**Luật `private_chat`:** chỉ nằm trong `rules.ts`. Luật đọc thẳng nội dung tin (`CheckContext.text`), nên chạy giống nhau dù tin đi đường LLM hay đường dự phòng. Câu lệnh gửi LLM và `claims.ts` không đổi, theo điều kiện của d4 trước buổi quay.

1. **Nhận ra lời mời nói chuyện riêng.** Tính là lời mời khi có một trong các dạng sau:
   - một động từ hướng tới Zalo hoặc Telegram cá nhân, hoặc một nhóm: "nhắn Zalo", "kết bạn Zalo", "inbox Zalo", "vào nhóm Telegram";
   - một số điện thoại ghi kèm chữ Zalo: "Zalo: 09…", "… (Zalo)";
   - một link `zalo.me/` hoặc `t.me/`.

   Không tính là lời mời: ZaloPay, Zalo OA, và Zalo chỉ được nhắc như tên một ứng dụng.
2. **Tìm mồi nhử trong tin và xếp mức:**
   - **Nguy hiểm:** cho thuê hoặc mua bán tài khoản ngân hàng; "chuyển nhầm tiền"; đầu tư hoặc "khuyến nghị thắng"; việc làm hoặc nhiệm vụ trả công cao; quà tri ân hoặc trúng thưởng.
   - **Cảnh báo:** vay tiền.
   - **Không có mồi nhử:** không ghi gì, trừ khi tin mạo danh cửa hàng. Khi đó là cảnh báo: "hãy liên hệ MODA qua kênh chính thức".

**Kết quả** (luật `748d7b8bdf6a`, chỉ dùng luật):

| | Trước → sau |
|---|---|
| SMS phần train: tin hợp lệ bị kết luận lừa đảo / bị gắn đáng ngờ | 18 / 639 → 18 / 639 (không đổi) |
| SMS phần train: tin rác/lừa đảo bị kết luận lừa đảo | 88/640 → **121/640** |
| SMS phần test: tin hợp lệ bị kết luận lừa đảo / bị gắn đáng ngờ | 3 / 174 → 3 / 174 (không đổi) |
| SMS phần test: tin **lừa đảo thật** bị kết luận lừa đảo | 20/97 → **43/97 (44,3%)** |
| SMS phần test: tin lừa đảo thật có ít nhất một cảnh báo | 42/97 → **60/97 (61,9%)** |
| SMS phần test: tin mờ ám bị kết luận lừa đảo / quảng cáo có cảnh báo | 0 / 0 → 0 / 0 |
| Phân tích độ nhạy (trả lại số đã bị che): tin lừa đảo thật bị kết luận lừa đảo | → 46/97 |
| 29 tin demo | chỉ `scam-zalo-double-charge-1007` thêm một dòng cảnh báo, vẫn "Đáng ngờ" |

Danh sách mồi nhử được viết khi xem phần train. Tuy vậy, một số tin cùng dạng của phần test đã lọt vào mắt nhóm trong lần phân tích lỗi ở mục 2.2, nên con số 43/97 **không hoàn toàn sạch**. Phần hợp lệ thì sạch: không thêm báo nhầm nào trên 2.193 tin.

## 4b-5. Thay chữ nhiều hơn một ký tự (thêm ngày 30/11, sau mục 4b-4)

Cả hai luật chỉ nằm trong `rules.ts`, là quy tắc cố định. `claims.ts` và câu lệnh gửi LLM không đổi.

**(a) Trong tên miền** (`readings()`): tên miền được đọc lại theo cách kẻ gian giả chữ, rồi mới so với tên ngân hàng, đối tác và cửa hàng:
- hai chữ thay một chữ: `rn` đọc thành `m`, `vv` thành `w`, `cl` thành `d`;
- số và ký hiệu đọc thành chữ: `0`→`o`, `1`→`i` hoặc `l`, `3`→`e`, `¢`→`c`;
- chữ Cyrillic hoặc Hy Lạp giống chữ Latin (`і`, `о`, `а`…).

Nếu bản đọc lại chứa tên thật (tên từ 4 chữ), hoặc cách tên dài từ 8 chữ đúng một chữ, thì là `lookalike_link`. Ví dụ: `vietcornbank.com`, `v1etc0mbank.com`, `m0m0-qua.com`, `b1dv.xyz`. Tên miền có chữ không phải Latin được hiện đúng như cách viết trong tin, không hiện dạng `xn--`. Luật này chỉ chạy sau cùng, khi các luật khác không khớp.

**(b) Trong tên người gửi trong ngoặc vuông** (`spoofedSender()`, luật `spoofed_sender`, mức nguy hiểm): tên thương hiệu viết bằng ký tự giả. Ví dụ `[M0M0]`, `[Zal0Pay_Care]`, `[VlETCOMBANK]` (chữ `l` thay chữ `I`), `[Fa¢eb00k-Care]`.
- Danh sách thương hiệu: cửa hàng, đối tác, ngân hàng, và các ví, nền tảng lớn (ZaloPay, Viettel Money, Shopee, TikTok, Facebook, Telegram, iCloud…).
- Tên viết đúng thì không bị bắt: `[MoMo]`, `[VCB]`, `[ZaloPay]`. Thương hiệu vốn có số cũng không bị bắt: `[F88]`, `[9Pay]`. Đều có unit test.

**Kết quả** (luật `cdd05fdfacf2`; số của phần test là lần chạy đầu):

| | Kết quả |
|---|---|
| PhishVN: URL lừa đảo đã xác minh bị bắt thêm nhờ (a) | +1 (`b1dv.xyz`). Bronze +0. URL hợp lệ +0 |
| SMS phần train: tin có tên người gửi viết giả (b) | 16, tất cả là tin rác hoặc lừa đảo; 10 tin được nâng từ "đáng ngờ" lên "lừa đảo". Tin hợp lệ: 0 |
| SMS phần test | không tin nào đổi: phần test không có tin dạng này. Tin hợp lệ không đổi |
| 29 tin demo (so mọi dòng với bản luật trong container) | 0 tin đổi |

**Đọc cho đúng:**
- Phần (a) gần như **không có lợi ích đo được**: trong 36.706 URL lừa đảo của PhishVN, kiểu thay nhiều chữ này hầu như không xuất hiện. Phần này để phòng những gì dữ liệu chưa có.
- Phần (b) có tín hiệu rõ trên phần train, nhưng phần test không có tin nào để kiểm tra độc lập.

## 4b-6. Khuyến mãi tính phí của nhà mạng: quyết định (30/11)

**Câu hỏi:** tin "soạn VIP1 gửi 9029 (5.000đ) để nhận quà hoặc cơ hội trúng thưởng" nên là "đáng ngờ" hay "lừa đảo"?

**Dữ liệu:** dạng "soạn … gửi đầu số ngắn" có trong **653 tin hợp lệ và 1 tin rác** của bộ SMS. Tin rác đó là quảng cáo vay tiêu dùng.
- Phần train: 477 tin hợp lệ, 0 tin rác hay lừa đảo.
- Phần test: 176 tin hợp lệ, 1 tin rác.

Vậy đây là cách nhà mạng bán dịch vụ, không phải dấu hiệu lừa đảo. Tuy vậy, hệ thống vẫn kết luận nhầm một số tin:
- **chỉ dùng luật:** 3 tin của VinaPhone ở phần train ra "lừa đảo", vì chữ "CSKH" cộng chủ đề quà bị hiểu là tin tự nhận là MODA;
- **đường LLM:** 3 trong 16 tin như vậy ra "lừa đảo", vì LLM đọc cước tin nhắn là "chuyển tiền", cộng chữ "quà" thì thành luật "đòi phí trước khi nhận quà".

**Quyết định: không phải lừa đảo, và chỉ vì soạn tin thì cũng không đáng ngờ.** Thẻ kết quả có một ghi chú về tiền (`paid_sms`, mức info, trong `rules.ts`). Ghi chú nói rõ:
- tiền bị trừ vào tài khoản điện thoại, theo từng tin hoặc từng ngày;
- gói có thể tự gia hạn;
- cước như ghi trong tin, nếu tin có ghi;
- cách xử lý: gọi tổng đài chăm sóc khách hàng của nhà mạng để kiểm tra và hủy.

**Ngoại lệ, các luật khác vẫn giữ nguyên:**
- **Tin đòi thêm một khoản thanh toán thật** (chuyển khoản, số tài khoản, quét QR, mã thẻ cào): luật tiền vẫn ra nguy hiểm, và ghi chú trấn an không hiện. Ví dụ "trúng xe SH… soạn tin… rồi chuyển khoản phí vào STK" vẫn là "lừa đảo".
- **Tin tự nhận là MODA hoặc nêu đơn hàng mà mời soạn tin tính phí:** cảnh báo.
- **Cước tin nhắn** không còn được tính là "chuyển tiền", dù LLM hay luật đọc tin. Chữ "CSKH" trong tin tính phí không còn được tính là tin tự nhận là MODA.

**Kết quả** (luật `7b3ef821ac98`, chỉ dùng luật):
- Phần train: tin hợp lệ bị kết luận lừa đảo **18 → 15**; tin rác và lừa đảo không đổi.
- Phần test (lần chạy đầu): không kết luận nào đổi.
- 29 tin demo: không tin nào có dạng "soạn … gửi", nên kết luận của cả đường LLM lẫn đường luật không đổi.

**Đường LLM, đo lại ngày 30/11 sau buổi quay** (mục 2.3, luật `22c2a2c66647`). Trong 149 tin LLM đọc có 43 tin dạng "soạn … gửi", đều là tin hợp lệ. **Không tin nào bị kết luận lừa đảo**: 16 tin không có cảnh báo, 27 tin "đáng ngờ", tất cả chỉ vì link lạ (26 tin) hoặc link rút gọn (1 tin). Lần đo trước là 3/16 tin. Hai lần dùng hai mẫu khác nhau, nên đây là so sánh thô.

## 4b-7. Tên miền giả EVN và dịch vụ công (30/11, áp dụng sau buổi quay v3)

**Vấn đề:** xem dòng `check-demo` với LLM thật ở mục 1.2. Tin giả điện lực chỉ ra "lừa đảo" khi người gửi được đọc là "CSKH". Đây cũng là kiểu lỗi của 2 tin giả cơ quan thuế ở mục 2.1: tin giả một cơ quan, bảo cài app qua link, nhưng không tự nhận là MODA, nên chỉ còn cảnh báo.

**Hướng sửa:** dấu hiệu chắc nhất của tin này là tên miền `evn-cskh.top`. Tên miền có chữ "evn" nhưng không phải của EVN, tức tên miền giả. Kiểu tên miền này không phụ thuộc việc ai đọc tin là người gửi. Cách làm giống mục 4b-2 (ngân hàng), áp dụng cho các dịch vụ công hay bị giả:

| Dịch vụ | Chữ bị bắt | Tên miền thật |
|---|---|---|
| EVN | `evn` (đứng riêng hoặc kèm số), `evnhanoi`, `evnhcmc`, `evnspc`, `evnnpc`, `dienluc` | `evn.com.vn`, `evnhanoi.vn`, `evnhcmc.vn`, `evnspc.vn`, `npc.com.vn`, `cpc.vn` |
| Cổng Dịch vụ công | `dichvucong` | `dichvucong.gov.vn` và mọi tên miền `.gov.vn` |
| VNeID (Bộ Công an) | `vneid`, `dancuquocgia` | `vneid.gov.vn`, `dancuquocgia.gov.vn` và mọi tên miền `.gov.vn` |
| BHXH (VssID) | `vssid` | `baohiemxahoi.gov.vn` và mọi tên miền `.gov.vn` |

- `.gov.vn` chỉ cấp cho cơ quan nhà nước, nên `dichvucong.bocongan.gov.vn` hay `dichvucong.cantho.gov.vn` không bị coi là giả.
- **Bỏ chữ `bhxh` và `baohiemxahoi`:** hai chữ này có trong dịch vụ kê khai BHXH thật của doanh nghiệp (`vnpt-bhxh.vn`, `baohiemxahoidientu.vn`, nằm trong các URL hợp lệ của PhishVN).
- Tên miền của EVNNPC và EVNCPC lấy từ cảnh báo lừa đảo của chính EVNNPC (`npc.com.vn`; EVNNPC cho biết các trang kiểu "evnnpc" không phải của họ) và trang CSKH `cskh.cpc.vn`.

**Đo sơ bộ** (chưa phải đánh giá; chỉ đọc dữ liệu, chưa chạy bộ luật):
- **PhishVN:** các chữ trên có trong 18 tên miền lừa đảo đã xác minh và 8 tên miền lừa đảo mức bronze, ví dụ `dichvucong.bcavngov.com`, `evn.brvgov.com`, `vssid.svgov.cc`, `vneid.vieegovn.cc`, `evnspcs.com`. Chúng có trong **0/16.410** tên miền hợp lệ, sau khi đã bỏ `bhxh` và `baohiemxahoi`.
- **Phần train SMS:** link có các chữ này đều nằm trong tin lừa đảo (`dichvucong-vn.com`, `govvn-dichvucong.com`, `evn.io.vn`, `vneid.gov-xacthuc.cc`, `evnspc.gachno-dienluc.top`…). Tin hợp lệ nhắc VNeID hay EVN thì dẫn tới tên miền thật (`vneid.gov.vn`) hoặc không có link.
- **29 tin demo, đường quy tắc:** có 2 thẻ đổi. `scam-evn-bill` và `scam-police-vneid` có thêm "tên miền giả mạo", kết luận không đổi. 5 tin dùng trong video không đổi.
- **Tin điện lực đọc như LLM** (người gửi "Điện lực", chủ đề thanh toán): từ "đáng ngờ" thành "lừa đảo".

**Áp dụng lúc 15:55 ngày 30/11**, sau khi d4 quay xong và đồng ý. Luật `22c2a2c66647`: `rules.ts` thêm danh sách `services` và dùng chung luật tên miền giả với ngân hàng; `channels.json` thêm 4 dịch vụ. `npm test` 191/191 (thêm 1 test), `tsc` sạch.

**Kết quả, chỉ dùng luật** (trước: luật `7b3ef821ac98`):

| Phép đo | Trước → Sau |
|---|---|
| SMS phần train: tin hợp lệ bị kết luận lừa đảo | 15/1.754 → 15/1.754 |
| SMS phần train: tin rác hoặc lừa đảo bị kết luận lừa đảo | 131/640 → **149/640** (18 tin, đều nhờ "tên miền giả mạo") |
| PhishVN, URL lừa đảo đã xác minh bị gọi là tên miền giả | 352/2.587 → **371/2.587** |
| PhishVN, URL lừa đảo mức bronze bị gọi là tên miền giả | 1.038 → 1.053 |
| PhishVN, URL hợp lệ (Tranco) bị gọi là tên miền giả | 5/8.505 → 5/8.505 (không thêm ca nào) |
| PhishVN, URL hợp lệ (Tranco) bị cảnh báo | 7.177 → 7.170 (EVN, VNeID thật giờ là website đã biết) |
| SMS phần test (chạy một lần): tin hợp lệ bị kết luận lừa đảo | 3/439 → 3/439 |
| SMS phần test: tin **lừa đảo thật** bị kết luận lừa đảo | 43/97 → **46/97 (47,4%)** |
| Tên miền giả MoMo, GHN, GHTK (35/35) và ngân hàng (314/315) | không đổi |

- Các chữ được chọn từ PhishVN và phần train. Không xem tin nào của phần test khi làm bản sửa này. Tuy vậy, phần test từng được xem trong lần phân tích lỗi ở mục 2.2, nên con số 46/97 **không hoàn toàn sạch**.
- Số PhishVN là lạc quan, vì các chữ được chọn khi nhìn chính bộ này.

**Với LLM thật** (moda-local build lại lúc 15:57, image `a98546627d52`):
- `check-demo` đạt 35/35, và tin điện lực ra "lừa đảo". Chi tiết ở mục 1.2.
- Hai thẻ có thêm dòng "tên miền giả mạo": `scam-evn-bill` và `scam-police-vneid`.

## 4c. Rà nhãn bởi admin và nhân viên được ủy quyền

Nhãn chi tiết của 158 tin (lừa đảo, mờ ám, quảng cáo) do một agent AI gán, nên cần người kiểm tra lại. Admin và nhân viên được ủy quyền rà **một mẫu ngẫu nhiên** trên trang riêng tư "Rà nhãn tin lừa đảo" (https://claude.ai/artifact/SBZFM6Qc9bpnmCUCqNVf3a).

**Quyền truy cập:** chủ trang chia sẻ cho người rà với quyền **Người đóng góp (Contributor)**. Admin là chủ trang và người có quyền **Chỉnh sửa (Editor)**.

**Cách trang hoạt động:**
- **Rà mù:** người rà chọn nhãn trước (lừa đảo / mờ ám / quảng cáo / hợp lệ / không rõ), sau đó mới thấy nhãn và lý do của AI.
- **Chia việc theo thứ tự ngẫu nhiên cố định** (seed 20261130): mỗi người được đưa tin chưa ai rà, và cứ 4 tin thì có 1 tin đã có người khác rà, để đo độ khớp giữa hai người.
- **Lưu nhãn:** mỗi người chỉ ghi được nhãn của mình. Chỉ admin chốt được nhãn cuối cho tin mà người rà lệch nhau.
- **Số liệu tự tính trên trang:** tỉ lệ AI khớp với người, kèm khoảng tin cậy 95% (Wilson); độ chính xác của nhãn "lừa đảo" mà AI gán; độ khớp giữa hai người; bảng đối chiếu.
- **Cỡ mẫu:** mục tiêu khoảng **60 tin**, ứng với sai số khoảng ±10% nếu AI đúng khoảng 80%. Không cần rà hết 158 tin.

**Sau khi rà xong:**
1. Xuất dữ liệu: Claude dùng `ArtifactData` (`list` với `out_dir`, hai collection `reviews` và `final`).
2. `node scripts/merge-human-labels.mjs --from=<thư mục>`
3. `npm run eval:sms -- --split=test --labels=.data/eval/sms-test-labels-reviewed.json`
4. Trên slide, chỉ dùng số đo theo nhãn đã rà, và ghi kèm tỉ lệ AI khớp người.

## 5. Giới hạn

- **Quota Gemini:** lần đo LLM ngày 30/11 (200 tin, mỗi tin thử lại 3 lần trên 2 model) đã dùng hết quota miễn phí trong ngày của cả `gemini-3.5-flash-lite` lẫn `gemini-3.1-flash-lite`.
  - Lỗi trả về là `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, giới hạn 500 lượt mỗi ngày cho mỗi model, reset khoảng 15:00 giờ Việt Nam.
  - Từ lúc đó tới khi reset, bản demo chạy ở chế độ dự phòng. `gemini-3.8-flash` và `3.6-flash` báo quá tải (503), các model `2.5-*` đã ngừng.
  - **Bài học cho đợt chấm 03–11/12:** không chạy đánh giá trên cùng API key với bản demo, hoặc chuyển sang gói trả phí. Đây là phương án dự phòng đã bàn từ trước: nạp trước 5 USD, giữ nguyên key.
- Mục 2.1 đo **đường dự phòng chỉ dùng luật**. Đường LLM được đo trên mẫu nhỏ hơn (150 tin, rồi chạy lại 100 tin trong số đó), xem mục 2.3. Kết quả của đường LLM đổi giữa các lần chạy.
- Bộ SMS che số, nên độ bắt thật của các luật về số bị đánh giá thấp. Mục 2.2 có phân tích độ nhạy.
- Nhãn chi tiết (lừa đảo, mờ ám, quảng cáo) do một agent AI gán, chưa có người rà.
- Nhãn gốc của bộ SMS có lỗi (mục 2.4). PhishVN tự báo tỉ lệ nhãn sai khoảng 12% ở phần lừa đảo.
- PhishVN chỉ có URL, không có tin nhắn. Phần lừa đảo đã xác minh dừng ở tháng 2/2025.
- Cả hai bộ đều mới công bố năm 2026 và chưa có bài báo đã bình duyệt để đối chiếu.

## 6. Bước tiếp theo (đề xuất, chưa làm)

1. ~~Dùng danh bạ Tín Nhiệm Mạng~~: **đã làm**, xem mục 4b. Chưa làm phần "cài app từ link không được chứng nhận thì xem là nặng", vì trên phần train nhiều tin nhà mạng mời tải app có link không nằm trong danh bạ (`km.vtmoney.vn`, `my.vnpt.com.vn`), nên sẽ tăng báo nhầm nặng.
2. ~~Nhận diện tên miền giả ngân hàng~~, ~~tên miền gõ sai một chữ~~ và ~~thay chữ nhiều hơn một ký tự~~: **đã làm**, xem mục 4b-2, 4b-3 và 4b-5.
3. ~~Tin không có link dẫn sang Zalo hoặc Telegram~~: **đã làm**, xem mục 4b-4. Còn lại là tin chỉ có số điện thoại hoặc số tài khoản bị che (37 trong 55 tin bị bỏ sót ở mục 2.2). Muốn đưa phần kiểm tra "theo mồi nhử" vào câu lệnh gửi LLM thì phải làm sau buổi quay v3.
4. ~~Đo lại đường LLM~~: **đã làm** ngày 30/11 sau buổi quay v3, xem mục 2.3 (`--llm=150`), mục 1.2 (`check-demo` 35/35) và `eval:claims`. Việc còn lại là **giảm báo nhầm nặng của đường LLM** (5/109 so với 1/109 của đường luật):
   - tin gửi mã mà `deliversCode()` chưa nhận ra: cảnh báo "đừng cung cấp mã", mật khẩu một lần, tin mất dấu;
   - "nạp thẻ để khôi phục dịch vụ" của nhà mạng.
   Các ca này tìm thấy trên phần test, nên phải tìm thêm ca tương tự trên phần train rồi mới sửa. Đo lại thì dùng claims đã lưu, không cần gọi LLM.
5. ~~Khuyến mãi tính phí của nhà mạng~~: **đã quyết và đã làm**, xem mục 4b-6. Còn lại một lỗi khác của LLM chưa sửa: LLM đọc "đồng ý chia sẻ thông tin cá nhân" (quảng cáo vay) là đòi mật khẩu. Để sau buổi quay.
6. Mỗi lần sửa thì làm trên phần train, phần test chạy một lần, báo cả số trước và sau.

## 7. Câu dùng cho slide (điền số thật, ghi nguồn)

- "Đo trên 597 SMS thật của bộ dữ liệu công khai *Vietnamese SMS Dataset* (2026, CC BY 4.0): chỉ 4 tin hợp lệ (0,9%) bị kết luận là lừa đảo, giảm từ 3,4% sau khi sửa các lỗi tìm thấy trên phần train."
- "Trên 2.587 URL lừa đảo đã được Tín Nhiệm Mạng (NCSC) xác minh, có trong bộ PhishVN (CC BY 4.0): hệ thống nhận ra cả 35 tên miền giả mạo MoMo, GHN, GHTK."
- Nếu dùng câu thứ hai, phải ghi kèm "sau khi sửa theo chính bộ này".
- **Không dùng** "bắt 99% link lừa đảo" (mục 3).
- Nên nói kèm điểm yếu: tin lừa đảo không có link, dẫn sang Zalo hay Telegram, là phần chưa bắt tốt.

## 8. Chạy lại

```bash
cd apps/storefront
npm run eval:sms                       # train + test, chỉ dùng luật, vài giây; tự tải dữ liệu lần đầu
npm run eval:sms -- --split=train --verbose
npm run eval:sms -- --split=test --labels=.data/eval/sms-test-labels-independent.json
npm run eval:sms -- --split=test --unmask --labels=…   # phân tích độ nhạy
npm run eval:sms -- --split=test --llm=100 --labels=…  # LLM thật (LLM_* trong .env.local): mỗi tin ít nhất 1 lượt, giãn 4 s, tự dừng khi hết quota.
                                                       # Gói miễn phí: 500 lượt/ngày/model, dùng chung với bản demo
                                                       # (đợt chấm 03–11/12: không chạy trên key của bản demo)
npm run eval:phishvn -- --verbose
npm run eval:sms -- --no-registry      # so sánh: không có danh bạ Tín Nhiệm Mạng (app luôn có)
npm run build:tin-nhiem-mang           # tạo lại data/verify/tin-nhiem-mang.json từ PhishVN
node scripts/merge-human-labels.mjs --from=<thư mục xuất từ trang rà nhãn>   # mục 4c
```

Kết quả nằm ở `apps/storefront/.data/eval/`.
