# MODA: bàn làm việc chung giữa AI và con người, chống lừa đảo mạo danh shop (MoMo Tech Contest 2026)

Khách mua online hay nhận tin nhắn tự xưng là shop: "đơn lỗi, bấm link để hoàn tiền", "đọc mã OTP cho nhân viên". Sản phẩm này giúp khách kiểm tra những tin đó với dữ liệu thật của shop, chuyển cho nhân viên khi cần, và để AI đóng vai nạn nhân nói chuyện với kẻ gian nhằm thu bằng chứng. AI làm phần lớn việc. Con người quyết định ở những điểm quan trọng: nhận chat, giao cho mồi nhử, duyệt bằng chứng.

---

## Phạm vi dự thi (xin đọc trước)

**Phần dự thi là 3 module dưới đây.** Đội làm mới cả 3 trong thời gian cuộc thi, sau mốc `tai-san-co-san` (xem §4).

**Cửa hàng MODA bao quanh 3 module là nền có sẵn của đội, không thuộc phần dự thi.** Đội chỉ mượn cửa hàng làm nơi chạy 3 module. Cửa hàng cung cấp đơn hàng, kênh liên hệ chính thức và chính sách để đối chiếu, cùng khung chat cho khách dùng. Đội đã khai báo cửa hàng là Tài sản có sẵn (§4.1) và đề nghị Ban giám khảo không chấm phần này.

| # | Module dự thi | Làm gì | Mã nguồn chính (trong `apps/storefront/`) | Dùng thử ở đâu |
|---|---|---|---|---|
| 1 | **Xác minh với chính chủ** | Khách dán một tin đáng ngờ tự xưng là shop. LLM tách ra các lời khẳng định trong tin: mã đơn, số tiền, link, số điện thoại, có đòi OTP hay đòi chuyển khoản không. Quy tắc cố định (không dùng LLM) đối chiếu từng lời khẳng định với đơn hàng thật, kênh liên hệ chính thức và chính sách của shop, rồi ra kết luận. LLM chỉ viết lời giải thích cho kết luận đó | `lib/verify/`, `app/api/verify/`, `data/verify/` | Thẻ "Kiểm tra tin nhắn lạ" trong trợ lý `/assistant`, hoặc dán thẳng tin vào ô chat. Nhóm "Tin đáng ngờ" trên `/staff` |
| 2 | **Bàn giao cho nhân viên** | Hội thoại được lưu trên server (SQLite), và mỗi hội thoại có đúng một chủ: AI, nhân viên hoặc mồi nhử. Khách bấm "Gặp nhân viên". Nhân viên thấy thẻ tóm tắt do AI viết rồi bấm "Nhận chat". Từ lúc đó AI không gửi thêm tin nào cho khách, vì máy chủ kiểm tra chủ hội thoại trước mỗi tin gửi đi. Nhân viên có thể trả hội thoại lại cho AI | `lib/conversations/`, `lib/brief/`, `lib/staff-auth.ts`, `app/staff/`, `public/staff.js`, `app/api/staff/`, `app/api/conversations/` | Nút "Gặp nhân viên" trong chat. Bàn làm việc của nhân viên ở `/staff` |
| 3 | **Mồi nhử** | Nhân viên bấm "Giao cho mồi nhử". Một AI đóng vai nạn nhân hư cấu (cô Tư) nói chuyện tiếp với kẻ gian, để kẻ gian tự đưa ra số tài khoản nhận tiền và đường link. Bằng chứng phải được nhân viên duyệt rồi mới vào danh sách cảnh báo. Danh sách này quay lại module 1 và có thể tra qua API `GET /api/check-account` | `lib/decoy/`, `app/mo-phong/`, `public/mo-phong.js`, `app/api/decoy/`, `app/api/check-account/`, `app/api/staff/evidence/` | Nút "Giao cho mồi nhử" trên `/staff`. Kênh kẻ gian mô phỏng ở `/mo-phong`, để giám khảo tự đóng vai kẻ gian |

Phần dùng chung cho 3 module cũng được làm trong cuộc thi:
- `lib/llm/`: gọi LLM, có giới hạn thời gian, thử lại, model dự phòng và chế độ chạy khi LLM lỗi.
- Kiểm thử trong `tests/`.
- Script kiểm tra đầu-cuối `scripts/check-*.mjs` và script đánh giá `scripts/eval-*.mjs`.
- Bộ dữ liệu demo (§4.2).

**Nền có sẵn, không dự thi:** cửa hàng MODA, gồm:
- trang chủ, danh mục, trang sản phẩm, giỏ hàng, thanh toán, tài khoản khách, bài viết;
- khung chat của trợ lý mua sắm, cùng các công cụ tra đơn, đổi trả, chọn size, phân tích màu;
- theme;
- catalogue và ảnh;
- sổ tay chính sách.

Trong cuộc thi, đội có sửa một số chỗ trên phần nền (§4.2), chỉ để 3 module chạy được và để bản demo dùng được bằng tiếng Việt. Những chỉnh sửa đó cũng không thuộc phần dự thi.

---

## 1. Cấu trúc dự án

```text
.
├── apps/
│   └── storefront/          # Ứng dụng Next.js: 3 module dự thi chạy trong cửa hàng MODA (nền có sẵn)
│       ├── lib/verify/      #   Module 1: Xác minh với chính chủ
│       ├── lib/conversations/, lib/brief/, app/staff/
│       │                    #   Module 2: Bàn giao cho nhân viên
│       ├── lib/decoy/, app/mo-phong/
│       │                    #   Module 3: Mồi nhử
│       ├── lib/llm/         #   Gọi LLM, dùng chung cho 3 module
│       ├── app/api/         #   API của 3 module (verify, conversations, staff, decoy, check-account) và của cửa hàng
│       ├── tests/           #   Kiểm thử (npm test)
│       └── scripts/         #   Dữ liệu demo, kiểm tra đầu-cuối, đánh giá
├── data/
│   └── knowledge/           # Sổ tay chính sách của cửa hàng giả lập MODA (nền có sẵn)
└── infra/
    └── deploy/              # Docker Compose (storefront + Caddy) để chạy trên VPS
```

Các phần còn lại của cửa hàng trong `apps/storefront/` (trang, component, theme, catalogue) là nền có sẵn.

---

## 2. Công nghệ sử dụng

* **Ứng dụng:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, chạy trên Node 24.
* **Lưu hội thoại:** SQLite qua module `node:sqlite` có sẵn trong Node.
* **LLM:** Gemini API (`gemini-3.5-flash-lite`, model dự phòng `gemini-3.1-flash-lite`), gọi qua endpoint tương thích OpenAI. Đổi nhà cung cấp bằng các biến `LLM_*`.
* **Hạ tầng:** Docker Compose, Caddy (HTTPS tự động).

---

## 3. Hướng dẫn chạy

### Bản chạy trực tuyến

https://e-commerce-competi-production.up.railway.app (Railway, đã nạp dữ liệu demo). Bàn làm việc của nhân viên ở `/staff`, kênh kẻ gian mô phỏng ở `/mo-phong`. Tài khoản dùng thử nằm trong tờ hướng dẫn sử dụng nộp kèm bài.

### Chạy trên máy (Node 24)

```bash
cd apps/storefront
cp .env.example .env.local   # điền LLM_API_KEY; AUTH_SECRET và STAFF_USERS chỉ bắt buộc khi chạy production
npm install
npm run seed:demo            # hai khách demo và đơn mẫu; mật khẩu lấy từ DEMO_PASSWORD, mặc định "moda-demo"
npm run dev                  # http://localhost:3000
```

- Khách demo: `mai.demo@example.com` và `nam.demo@example.com`.
- Bàn làm việc của nhân viên ở `/staff`. Khi chạy dev mà không đặt `STAFF_USERS`, tài khoản là `lan` / `demo`.
- Kênh kẻ gian mô phỏng ở `/mo-phong`.
- Kiểm thử: `npm test`. Kiểm tra LLM thật: `npm run check:llm`.

### Chạy bằng Docker hoặc trên VPS

Xem [`infra/deploy/README.md`](infra/deploy/README.md):

```bash
cd infra/deploy && cp .env.example .env && docker compose up -d --build
```

---

## 4. Khai báo theo Thể lệ Cuộc thi

### 4.1 Tài sản có sẵn (Điều 12.5, Điều 28.1)

**Mốc phân chia:** commit `06f961b` (29/11/2026), gắn tag `tai-san-co-san`. Toàn bộ mã nguồn tính đến mốc này là **Tài sản có sẵn**: các thành viên nhóm làm trước cuộc thi, và trong bài dự thi chỉ dùng làm nền kỹ thuật. Như đã nêu ở mục [Phạm vi dự thi](#phạm-vi-dự-thi-xin-đọc-trước), phần dự thi chỉ gồm 3 module làm mới sau mốc này.

Lịch sử git của kho này bắt đầu từ 25/11/2026 vì mã nguồn được chuyển sang một kho mới. Ngày của các commit đầu tiên vì thế không phải thời điểm phát triển những phần dưới đây.

**Còn trong bản nộp, chỉ làm nền:**

| Thành phần | Thư mục | Nguồn gốc |
|---|---|---|
| Storefront Next.js và theme cửa hàng: trang sản phẩm, giỏ hàng, thanh toán, tài khoản, bài viết, khung chat của trợ lý mua sắm, các công cụ tra đơn, đổi trả, chọn size, phân tích màu | `apps/storefront/` (trừ các thư mục của 3 module, xem mục Phạm vi dự thi) | Thành viên nhóm tự viết từ khoảng 08/2026 (dự án cá nhân, chưa công bố ở đâu) |
| Sổ tay chính sách của cửa hàng giả lập "MODA" | `data/knowledge/` | Nhóm tự soạn từ khoảng 09/2026. Trong cuộc thi được cập nhật lên bản 1.1 |
| Catalogue của cửa hàng "MODA": 23 sản phẩm, ảnh sản phẩm, banner và ảnh bài viết (49 ảnh, tạo bằng công cụ AI tạo ảnh khoảng 08/2026) | `apps/storefront/data/seed/tables.json`, `apps/storefront/public/demo/img/` | Thành viên nhóm tự làm trước cuộc thi. Trong cuộc thi chỉ chuyển ảnh từ CDN cũ về tự host (WebP) |

**Đã gỡ khỏi bản nộp, vẫn còn trong lịch sử git tại tag `tai-san-co-san`:**

| Thành phần | Thư mục cũ | Nguồn gốc |
|---|---|---|
| Backend API (FastAPI): chat, tìm kiếm, tra cứu chính sách, định tuyến câu hỏi | `backend/` | Đồ án môn học của các thành viên nhóm, khoảng 09–11/2026 |
| RAG trên tài liệu: chia đoạn, embedding, tìm kiếm lai BM25 + vector, reranker, bộ nhớ hội thoại | `ai/rag/`, `ingestion/`, `database/` | Đồ án môn học |
| Tìm sản phẩm bằng văn bản hoặc ảnh, phát hiện và cắt vùng trang phục | `ai/multimodal/`, `ai/vision/` | Đồ án môn học |
| Gợi ý phối đồ | `ai/recommendation/` | Đồ án môn học |
| Script nạp dữ liệu, đánh giá và kiểm thử của phần Python | `scripts/`, `evaluation/`, `tests/` ở thư mục gốc | Đồ án môn học |

Bản nộp không chạy và không gọi tới phần Python này. Chức năng tìm bằng ảnh trong chat cũng đã được gỡ.

Ngày trong dữ liệu mẫu (đơn hàng, bài viết, sổ tay chính sách) được đặt lại sang 11/2026 để demo chạy đúng thời hạn đổi trả. Đó không phải thời điểm phát triển.

### 4.2 Phần làm trong cuộc thi

Gồm mọi thay đổi sau mốc `tai-san-co-san` (xem bằng `git diff tai-san-co-san..HEAD`).

**Phần dự thi:**
* **3 module:** Xác minh với chính chủ, Bàn giao cho nhân viên, Mồi nhử. Chi tiết và đường dẫn mã nguồn ở mục [Phạm vi dự thi](#phạm-vi-dự-thi-xin-đọc-trước).
* **Phần dùng chung cho 3 module:** gọi LLM (`lib/llm/`), kiểm thử, script kiểm tra đầu-cuối và script đánh giá.
* **Bộ dữ liệu demo do nhóm tự thiết kế:**
  * hai khách hàng hư cấu và các đơn hàng mẫu khớp với tin nhắn mẫu (`apps/storefront/scripts/seed-demo.mjs`);
  * tin lừa đảo và tin thật do nhóm tự soạn (`apps/storefront/public/demo/tin-nhan-mau.json`);
  * tài khoản ngân hàng giả lập của công ty MODA.

**Chỉnh sửa trên phần nền (không thuộc phần dự thi).** Các chỉnh sửa này chỉ để 3 module chạy được và để bản demo dùng được:
* nối khung chat có sẵn với kho hội thoại trên server, thêm thẻ kết quả xác minh và nút "Gặp nhân viên";
* Việt hóa giao diện cửa hàng;
* trợ lý mua sắm trả lời bằng tiếng Việt từ dữ liệu của website (`lib/shop-chat.ts`);
* gỡ tìm bằng ảnh và mọi lời gọi tới backend Python;
* tự host ảnh;
* cập nhật sổ tay chính sách lên bản 1.1;
* `Dockerfile`, `infra/deploy/`, và `lib/origin.ts` để cửa hàng chạy đúng sau Caddy.

### 4.3 Nguồn dữ liệu (Điều 12.4)

| Dữ liệu | Dùng cho | Có trong bản demo và mã nguồn nộp |
|---|---|---|
| Bộ dữ liệu demo: khách hàng, đơn hàng, tin nhắn mẫu, tài khoản ngân hàng của cửa hàng | Bản demo | Có. Nhóm tự tạo trong cuộc thi. Người, email (`example.com`), số điện thoại (đầu số 012x đã thu hồi) và số tài khoản (bắt đầu bằng 0000) đều hư cấu. Tin nhắn mẫu soạn theo các chiêu lừa đảo được cơ quan chức năng và báo chí cảnh báo (nguồn từng chiêu: `docs/contest/KICH-BAN-DEMO.md` §6), không có tin thật của ai |
| *Vietnamese SMS Dataset with Quality Assurance*: 2.991 SMS thật, đã che dữ liệu cá nhân (Trần Nguyễn Thái Tuấn, Lê Hoàng Khang, Nguyễn Minh Tài, Nguyễn Văn Thắng, Mai Hoàng Đỉnh, 2026; [github.com/trannguyenthaituan251209/vietnamese_sms_dataset](https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset)), giấy phép CC BY 4.0 | Đo báo nhầm và độ bắt của "Xác minh với chính chủ" trên tin thật (`docs/contest/DANH-GIA-DU-LIEU-THAT.md`) | Không. `npm run eval:sms` tự tải về `.data/` (bỏ qua khi commit) |
| *PhishVN v3.1.0*: 2.587 URL lừa đảo đã xác minh và 16.410 URL hợp lệ (Thai Nguyen Vu, UTC2, 2026; DOI [10.17632/b97hxbxtpd.4](https://doi.org/10.17632/b97hxbxtpd.4)), giấy phép CC BY 4.0; nguồn gốc: NCSC Tín Nhiệm Mạng, ChongLuaDao, Tranco | Đo quy tắc kiểm tra link; nguồn của danh bạ Tín Nhiệm Mạng bên dưới | Bộ dữ liệu: không (`npm run eval:phishvn` tự tải về `.data/`) |
| **Danh bạ Tín Nhiệm Mạng**: 7.840 tên miền được Tín Nhiệm Mạng (NCSC) chứng nhận, 2.022 tên miền có tên tổ chức, bản chụp 07/2026, lấy từ các dòng `tinnhiem_web` và `tinnhiem_org` của PhishVN (CC BY 4.0; ghi công: NCSC Tín Nhiệm Mạng; PhishVN, Thai Nguyen Vu, UTC2, DOI 10.17632/b97hxbxtpd.4) | "Xác minh với chính chủ": link tới website được chứng nhận, trong tin không mạo danh cửa hàng hay ngân hàng, chỉ được ghi chú chứ không bị cảnh báo. Thêm tên miền `giaohangtietkiem.vn` của GHTK. Tên và tên miền thật của 36 ngân hàng (dùng để nhận ra tên miền giả ngân hàng) cũng lấy từ danh bạ này và từ các URL hợp lệ của PhishVN | Có: `apps/storefront/data/verify/tin-nhiem-mang.json` (tạo bằng `npm run build:tin-nhiem-mang`) và mục `banks` trong `apps/storefront/data/verify/channels.json` |
| Catalogue và ảnh sản phẩm "MODA" (`apps/storefront/data/seed/tables.json`, `apps/storefront/public/demo/img/`) | Bản demo | Có. Tài sản có sẵn (mục 4.1) |
| Sổ tay chính sách "MODA" | Tra cứu chính sách, xác minh | Có. Nhóm tự soạn cho cửa hàng giả lập |
| Dữ liệu sản phẩm Yody, Sobie | Thử nghiệm và đánh giá nội bộ | Không |

### 4.4 Thư viện và mô hình mã nguồn mở (Điều 28.3)

* **Ứng dụng:** Next.js, React, Tailwind CSS (cùng PostCSS, Autoprefixer), qrcode, Supabase JS (tùy chọn, mặc định không dùng), MediaPipe Tasks Vision (phân tích màu ngay trong trình duyệt, thuộc phần nền).
* **Công cụ build và script:** TypeScript, sharp (chuyển ảnh sang WebP), csv-parse.
* **Hạ tầng:** Docker, Caddy.
* **Video demo** (`docs/contest/video/`, không thuộc ứng dụng): playwright-core (quay sản phẩm đang chạy), ffmpeg-static và @ffprobe-installer/ffprobe (FFmpeg), HyperFrames (Apache-2.0, dựng hình), GSAP (giấy phép Standard "no charge"), mô hình đọc giọng VoxCPM2 của OpenBMB (Apache-2.0, chạy trên máy của đội, chỉ để tạo lời dẫn).

Nhóm tuân thủ giấy phép của từng thư viện. LLM là dịch vụ Gemini API của Google, không phải mô hình mã nguồn mở. Bản nộp không chạy mô hình nào trên máy chủ của đội.

### 4.5 Công cụ AI hỗ trợ phát triển (Điều 28.4)

* **Claude Code** (Anthropic): hỗ trợ viết mã, viết tài liệu và rà soát.
* **VoxCPM2** (OpenBMB): giọng đọc lời dẫn trong video demo. Đây là giọng AI do mô hình tạo từ một câu mô tả, không nhân bản giọng người thật. Thẻ cuối của video có ghi. Gemini (Google) được dùng để chép lại lời từng câu và đối chiếu với kịch bản. Các bản nháp trước dùng giọng Gemini TTS.
* **Công cụ AI tạo ảnh:** ảnh catalogue của cửa hàng MODA, làm khoảng 08/2026, trước cuộc thi (mục 4.1).
