# Nhật ký làm việc: MoMo Tech Contest 2026

> Tài liệu nội bộ. Không đưa vào file .zip nộp bài.
> Kế hoạch đã chốt nằm ở [PLAN.md](PLAN.md).

**Khi mở session chat mới:** bảo Claude đọc `docs/contest/PLAN.md` và `docs/contest/WORKLOG.md` trước khi làm việc. Cuối mỗi phiên, thêm một mục vào §5 và cập nhật §1 và §4.

---

## 1. Trạng thái hiện tại (cập nhật 29/11/2026)

**Git:**
- Branch `main` ở commit `06f961b`, trùng với `origin/main`. Branch `feature/virtual-try-on` đã xóa: nó không có commit riêng.
- Toàn bộ phần thử đồ ảo (try-on) chưa commit được cất trong `stash@{0}` với ghi chú *"archive 2026-11-29: virtual try-on WIP + yody --local"*.
  - Xem: `git stash show -p stash@{0}`
  - Lấy lại: `git stash apply stash@{0}`
- Thay đổi chưa commit trên `main` (lấy lại từ stash, không liên quan try-on):
  - `apps/storefront/.gitignore`: chặn `public/yody/` (567 MB ảnh Yody) và `public/vendor/mediapipe/`.
  - `apps/storefront/scripts/upload-yody-images.mjs`, `build-yody-banners.mjs`: cờ `--local` để chạy catalogue Yody không cần Supabase.

**Máy local (file bị git bỏ qua):**
- `apps/storefront/.env.local` có `CATALOG_SEED=yody`. Bỏ dòng này để quay về catalogue mặc định.
- `apps/storefront/public/yody/` (567 MB) và `public/vendor/` (58 MB, đồ của try-on, xóa được).

**Khai báo:**
- Tag `tai-san-co-san` trỏ vào `06f961b`, đã push lên GitHub (repo đang ở chế độ riêng tư).
- README §4 đã viết lại (4.1 Tài sản có sẵn, 4.2 Phần làm trong cuộc thi, 4.3 Dữ liệu, 4.4 Thư viện, 4.5 Công cụ AI). Đây là commit đầu tiên sau mốc, cùng với `docs/contest/` và các script Yody.

**LLM có sẵn trong repo** (đều thuộc backend Python, đều là Tài sản có sẵn):
- Qwen3-1.7B qua Hugging Face transformers (`LLM_MODEL_NAME` trong `.env.example`, khoảng 3,4 GB).
- Qwen3-1.7B qua Ollama, bản nén 4-bit (`ai/rag/generation/ollama_generator.py`, mặc định trong `backend/app/core/config.py`).
- Máy Mac này chưa tải trọng số Qwen và chưa cài Ollama. `ai/rag/generation/llm_client.py` mới là file rỗng. Chưa có code gọi LLM API nào.
- **Chưa chốt** dùng LLM API nào cho bản deploy.

**Kiểm tra máy local (29/11):**
- Storefront typecheck sạch (`npx tsc --noEmit`, exit 0) sau khi xóa cache `.next` cũ còn sót trang try-on.
- Node v25.8.1 có sẵn `node:sqlite`, không cần cài thêm thư viện.
- Máy Mac này **không có môi trường Python cài thư viện của backend** (thiếu fastapi, pytest), nên backend chưa test được ở đây.

**Đề xuất kỹ thuật:** làm cả 3 tính năng trong storefront (Next.js API routes + `node:sqlite` + LLM API). Bản deploy không cần backend Python, torch hay Qdrant. Lý do: trợ lý đã có chế độ chạy không cần backend (tra đơn, chính sách, gợi ý sản phẩm), xem `apps/storefront/lib/assistant.ts`. Chờ đội xác nhận.

**Sản phẩm:** branch `feature/ban-lam-viec-xac-minh-moi-nhu` (chưa commit):
- `apps/storefront/lib/conversations/store.ts`: lưu hội thoại bằng SQLite. Ba loại chủ `assistant`, `staff`, `decoy`. `version` tăng mỗi lần đổi chủ. AI ghi câu trả lời qua `beginReply()` và `commitReply()`: nếu chủ hoặc phiên bản đã đổi thì câu đó bị bỏ và ghi sự kiện `reply_dropped`. Có `takeOver`/`handBack` (chặn 2 nhân viên cùng nhận), `requestHuman`, ghi chú chỉ nhân viên thấy, đọc tin theo `after`, danh sách cho bàn làm việc.
- `lib/conversations/index.ts` (dùng chung một kho, đường dẫn đặt bằng `CONVERSATIONS_DB`), `lib/conversations/views.ts` (phần khách được xem).
- API: `POST /api/conversations`, `GET /api/conversations/<id>?after=` (chỉ kênh shop, không trả ghi chú của nhân viên).
- `tests/conversation-store.test.mjs`: 16 test, chạy bằng `npm test`, đạt 16/16.
- Deploy: `apps/storefront/Dockerfile` (Node 24), `.dockerignore` (loại Yody, `.env`, `.data`), `infra/deploy/` (compose, Caddyfile, `.env.example`, README hướng dẫn AWS). Đã chạy thử bằng Docker trên Mac: healthy, HTTPS qua Caddy, API chạy, dữ liệu còn sau khi restart, image 1,01 GB không chứa ảnh Yody.
- **Bàn giao (xong 29/11):**
  - `/api/assistant` lưu mọi tin của khách vào kho hội thoại. Khi nhân viên giữ chat, AI im lặng (trả `handed_over`). Câu AI đang soạn khi nhân viên nhận chat bị bỏ (`dropped`). Bản streaming được bọc bằng `guardStream`.
  - Khách gõ "cho tôi gặp nhân viên" (tiếng Việt hoặc tiếng Anh, `lib/conversations/handoff.ts`) hoặc bấm nút người ở header khung chat (`POST /api/conversations/<id>/human`) thì hội thoại được gắn cờ chờ người.
  - Widget (`public/assistant.js`) gửi `conversation_id`, hỏi server định kỳ (2,5 giây khi có người, 15 giây khi rảnh, dừng khi tab ẩn) để nhận tin nhân viên, hiện thông báo khi nhân viên vào hoặc trả lại. CSS ở `app/assistant.css`.
  - Đăng nhập nhân viên: `lib/staff-auth.ts`. Tài khoản lấy từ `STAFF_USERS`; khi dev mà không đặt thì dùng `lan` / `demo`; production không đặt thì tắt. Cookie ký bằng `AUTH_SECRET`.
  - API nhân viên: `/api/staff/login`, `logout`, `conversations` (danh sách), `conversations/<id>` (chi tiết + số câu AI bị chặn), `conversations/<id>/take-over|reply|hand-back`.
  - Bàn làm việc `/staff` (`app/staff/page.tsx`, `staff.css`, `public/staff.js`). Cột trái có 4 nhóm: Khách cần người, Bạn đang xử lý, Nhân viên khác, Trợ lý AI. Bên phải là nội dung hội thoại với nút Nhận chat / Trả lại cho AI, ô trả lời, và dòng "Đã chặn N câu trả lời của AI". Hai nhóm "Tin đáng ngờ" và "Mồi nhử" sẽ thêm khi có 2 tính năng kia.
  - Kiểm tra: `npm test` đạt 23/23. `node scripts/check-handoff.mjs <url> [--race]` đạt 19/19 trên dev (cả tình huống tranh chấp) và đạt trên bản production. Đã chạy Chrome headless đóng vai cả khách lẫn nhân viên và chụp màn hình.
  - Lỗi đã sửa khi test: con trỏ hỏi server nhảy qua tin của nhân viên; dùng `instanceof` với `OwnershipError` khi module bị nạp 2 lần trong dev.
- **Còn lại / lưu ý:** trợ lý có sẵn vẫn trả lời bằng **tiếng Anh**. Ví dụ, khi khách hỏi về tin nhắn lừa đảo, nó trả lời "I couldn't find a match…". Tính năng Xác minh với chính chủ sẽ xử lý loại câu này. Cần quyết định có chuyển cả trợ lý sang tiếng Việt không.

**Quyết định 29/11:** bản deploy **không** đưa backend Python lên (lý do ở §2). Việc đầu tiên: lưu hội thoại trên server bằng SQLite, có trường `owner`.

## 2. Các quyết định đã chốt

| Ngày | Quyết định | Lý do |
|---|---|---|
| 28/11 | Dừng thử đồ ảo | Cần GPU (FastFit trên M1 mất khoảng 38 giây mỗi bước, chế độ mock chỉ dán ảnh sản phẩm vào góc). Giám khảo phải dùng được online mà không cần máy của đội. Giấy phép FastFit chỉ cho phi thương mại |
| 28/11 | Ý tưởng bàn giao từ AI sang người: bot phải im hẳn sau khi người nhận chat | Đây là lỗ hổng *độ tin cậy* của các chatbot hiện có, không phải tính năng chưa ai làm. Khi trình bày, gọi là "bàn giao đáng tin cậy", không nhận là "đầu tiên" |
| 29/11 | Đọc đề: chủ đề Trợ lý AI / An ninh mạng / Chống lừa đảo, sản phẩm phải chạy online, AI là lõi | Trợ lý bán hàng cũ chính là ví dụ trong đề, làm từ tháng 8–10, nên rủi ro Điều 12.5 cao. Phần lõi phải là thứ làm mới sau 20/11 |
| 29/11 | Đã cân nhắc nhưng không chọn: ủy quyền chi tiêu kiểu Google AP2, nghe cuộc gọi lừa đảo theo thời gian thực | AP2: ở Việt Nam chưa ai mua sắm qua AI, nhiều khâu dễ hỏng. Nghe cuộc gọi: FPT Mobile FAI 2.0 và Google Pixel đã làm |
| 29/11 | **Chốt: gộp 3 hướng thành 1 sản phẩm** (bàn làm việc chung + xác minh với chính chủ + mồi nhử) | Xem PLAN.md §2. Có tiền lệ: "Daisy" của O2 (Anh, 2024) là AI qua điện thoại làm tốn thời gian kẻ gian. Khác biệt của mình: chat tiếng Việt, lấy tài khoản nhận tiền để chặn ở khâu thanh toán |
| 29/11 | Đội 3 người (đã đăng ký với BTC), dùng chung 1 tài khoản git | Quyết định của đội |
| 29/11 | Yody và Sobie **chỉ dùng để thử nghiệm nội bộ, không dùng cho demo** | Chưa chắc về pháp lý. Bản deploy không có ảnh hay dữ liệu Yody/Sobie, file .zip nộp bài cũng không kèm |
| 29/11 | Bản deploy chỉ gồm storefront và Caddy, **không có backend Python** | Ba tính năng mới không cần backend. Giá trị của backend (tìm kiếm ảnh, RAG) dựa trên index dữ liệu Yody, mà Yody đã bị loại khỏi demo. Backend cần khoảng 8 GB RAM và thêm nhiều chỗ dễ hỏng. Nó vẫn là Tài sản có sẵn trong repo |
| 29/11 | Đăng ký AWS vào 30/11 | Đội sắp xếp |
| 29/11 | Làm cả 3 phần trên **một branch** `feature/ban-lam-viec-xac-minh-moi-nhu`, thay cho mỗi người một branch như PLAN §3 | Đội quyết định |

## 3. Kiểm tra lịch sử git so với yêu cầu thời gian (29/11)

**Commit:** cả 8 commit đều do một tài khoản tạo, từ 25/11 12:29 tới 29/11 00:06. Tất cả nằm trong vòng loại (20/11–03/12). Không có commit nào trước ngày ra đề.

**Nhưng ngày commit không phản ánh thời gian làm thật:**
- `66e5e3d` (25/11) đưa vào một lần 1.460 file, khoảng 1,2 triệu dòng. Đó là đồ án môn học làm trước đó (có các ticket AI-01…AI-22, nhánh `nguyen-week9`, báo cáo ngày 22/09, 30/09, 04/11).
- `6e7dd6e` (28/11) là storefront "from retail system". Trong code vẫn còn chú thích kiểu *"verified live 2026-08-27/28/31"* ở `apps/storefront/public/theme.js`, `components/MainCollection.tsx`, `theme-source/snippets/*.liquid`. Tức là storefront được port từ theme Haravan của một cửa hàng đang chạy, từ tháng 8/2026.

**Các commit dọn dẹp ngày 28–29/11** (`70bb0fc` … `06f961b`):
- Xóa 797 file: báo cáo môn học, kế hoạch, CSV đánh giá, tài liệu storefront.
- Đổi ngày trong dữ liệu mẫu từ 08–09/2026 sang 11/2026 (`tables.json`, `content-seed.mjs`).
- Đổi sổ tay chính sách từ "v1.0, áp dụng 01/10/2026" sang "v1.1, áp dụng 29/11/2026".
- Đổi ngày đơn mẫu thì có lý do chức năng (để đơn còn trong hạn đổi trả khi demo). Nhưng **tổng hợp lại, các thay đổi này trông như xóa dấu vết thời gian**, trong khi lịch sử git vẫn giữ nguyên bản cũ. Điều 31.7 cấm cố ý che giấu Tài sản có sẵn.

**README §4 hiện chưa đạt:**
- Mục Tài sản có sẵn quá chung chung: không nói làm khi nào, ở đâu, không có mốc commit.
- Mục dữ liệu chỉ nhắc `catalog_sample_10.csv`, trong khi hệ thống dùng dữ liệu Yody (1.182 SKU, ảnh) và có script cho Sobie.
- Mục công cụ AI còn để trống.

**Cập nhật 29/11:** đội chốt khai báo là Tài sản có sẵn. Mục 1 và 2 dưới đây đã làm: README §4 đã viết, tag đã tạo trên máy local. Còn lại:
- Xác nhận nguồn gốc "đồ án môn học, khoảng 09–11/2026" và "storefront tự viết từ khoảng 08/2026, chưa công bố" ghi trong README §4.1 có đúng không.
- Bổ sung các công cụ AI khác đội đã dùng vào README §4.5 (hiện mới ghi Claude Code).
- Viết lại README §1–3 (tên, mô tả, cách chạy) khi sản phẩm mới đã chạy.
- **Trước khi nộp**, cho README §4.3 đúng sự thật:
  - Thay `apps/storefront/data/seed/tables.json` bằng bộ dữ liệu demo.
  - Bỏ `catalog_sample_10.csv`: dữ liệu H&M từ Kaggle, điều khoản không cho phân phối lại. Sửa luôn `scripts/check_text_truncation.py`, script đang trỏ tới file này.

**Việc cần làm (danh sách gốc):**
1. Viết lại README §4:
   - Ghi rõ "toàn bộ nội dung đến commit `06f961b` là Tài sản có sẵn": đồ án môn học (khoảng 08–11/2026) và storefront port từ theme Haravan của [cần điền: cửa hàng nào].
   - Ghi rõ phần làm trong cuộc thi là mọi commit sau mốc đó.
   - Thêm câu: ngày trong dữ liệu mẫu được đặt lại cho demo, không phải mốc phát triển.
2. Đặt tag mốc, ví dụ `tai-san-co-san` tại `06f961b`, để `git diff tai-san-co-san..HEAD` cho ra đúng phần làm trong cuộc thi. Push tag cần cả đội đồng ý.
3. Dữ liệu (Điều 12.4):
   - Yody/Sobie đã chốt là chỉ dùng thử nghiệm. README ghi một dòng: "dùng nội bộ để đánh giá, không có trong bản demo".
   - **Catalogue demo mặc định** (`apps/storefront/data/seed/tables.json`, 23 sản phẩm) đang lấy 52 ảnh trực tiếp từ `cdn.hstatic.net` (CDN của Haravan, tức ảnh của cửa hàng gốc). Hai rủi ro: pháp lý giống Yody, và link chết nếu cửa hàng gỡ ảnh trước 11/12. Cần thay bằng ảnh đội tự tạo hoặc có giấy phép, rồi tự host.
4. Ghi các công cụ AI đã dùng, **kể cả Claude Code**.

## 4. Việc tiếp theo

- [ ] Chốt LLM (API hay GPU thuê) và VPS. Đội đồng ý thuê VPS. Đề xuất ngày 29/11:
  - **Chính:** AWS, máy ở Singapore, trả bằng credit miễn phí của tài khoản mới.
  - **Dự phòng:** Google Cloud ($300 credit trong 90 ngày).
  - **Tránh:** Oracle Always Free, vì máy ít tải có thể bị thu hồi.
  - Cấu hình: 2 vCPU, 4 GB RAM, Ubuntu 24.04. Docker Compose gồm storefront (Node 24) và Caddy (tự cấp HTTPS). SQLite nằm trên volume.
- [x] Viết Dockerfile storefront, compose cho bản deploy và Caddyfile (`infra/deploy/`). Đã chạy thử bằng Docker trên Mac.
- [ ] 30/11: tạo tài khoản AWS và máy EC2 theo `infra/deploy/README.md`, rồi deploy thử
- [x] Lưu hội thoại trên server bằng SQLite, có `owner` và `version` (branch `feature/ban-lam-viec-xac-minh-moi-nhu`)
- [x] Nối `/api/assistant` và `public/assistant.js` với kho hội thoại. Làm API cho nhân viên: nhận chat, trả lời, trả lại cho AI
- [x] Bàn làm việc của nhân viên (`/staff`)
- [x] Thẻ tóm tắt cho nhân viên (`lib/brief`)
- [x] Xác minh với chính chủ (có nhóm "Tin đáng ngờ" trên bàn làm việc)
- [x] Mồi nhử: nhân vật cô Tư, kênh mô phỏng `/mo-phong`, nhóm "Mồi nhử đang chạy", duyệt bằng chứng, `GET /api/check-account`
- [x] README §4 và tag mốc (đã commit và push, còn vài chỗ cần xác nhận ở §3)
- [x] Bộ dữ liệu demo: catalogue MODA (23 sản phẩm, tài sản có sẵn, ảnh tự host), 2 khách hư cấu + 16 đơn mẫu (`npm run seed:demo`), 9 tin mẫu, tài khoản công ty giả lập. Tài khoản nhân viên: đặt trong `STAFF_USERS` khi deploy
- [ ] Lưu hội thoại trên server bằng SQLite, có `owner` và `version`
- [ ] Quy tắc xác minh và bước tách lời khẳng định
- [ ] Bộ tin nhắn mẫu (lừa đảo và tin thật)
- [x] 52 chỗ dùng ảnh từ `cdn.hstatic.net` (49 ảnh) đã chuyển về tự host ở `public/demo/img/` (WebP)
- [ ] Khi deploy: bỏ `CATALOG_SEED=yody`, không copy `public/yody/`

## 5. Nhật ký phiên (thêm vào cuối, không sửa mục cũ)

### 28/11/2026
- Thử đồ ảo: chạy FastFit trên M1 (khoảng 38 giây mỗi bước, máy bị tràn bộ nhớ). Trang camera `/try-on` đã test bằng camera giả trên Chrome headless. Backend chạy chế độ mock vì chưa có GPU. Kết luận: không hiệu quả.
- Nêu ý tưởng bàn giao cho người. Đã tìm hiểu: Intercom, Zendesk, ManyChat, Botpress đều có tính năng này, nhưng người dùng hay gặp lỗi bot chen vào lại.
- Đọc thể lệ. Phát hiện phần lớn dự án làm trước ngày ra đề.

### 29/11/2026
- Đọc đề thi (`techday.momo.vn/topic.html`, bản PDF do người dùng gửi).
- Đề xuất "Xác minh với chính chủ", rồi các ý táo bạo hơn (mồi nhử, ủy quyền chi tiêu). Chốt gộp 3 hướng, xem PLAN.md.
- Git: cất phần try-on vào `stash@{0}`, về `main`, pull 6 commit mới của đồng đội (xóa 797 file, đổi ngày dữ liệu mẫu), xóa branch `feature/virtual-try-on`. Lấy lại `.gitignore` và cờ `--local` của Yody.
- Kiểm tra lịch sử git so với thể lệ: kết quả ở §3.
- Tạo `docs/contest/PLAN.md` và `docs/contest/WORKLOG.md` (chưa commit).
- Chốt: đội 3 người dùng chung 1 tài khoản git. Yody/Sobie chỉ để thử nghiệm. Phát hiện catalogue demo mặc định đang lấy ảnh từ `cdn.hstatic.net`.
- Chốt khai báo Tài sản có sẵn. Theme là do thành viên nhóm tự viết, chưa công bố ở đâu. Catalogue cũ chỉ để thử nghiệm, đội sẽ tự thiết kế bộ dữ liệu demo. Viết lại README §4, tạo tag `tai-san-co-san` trên máy local. Phát hiện `catalog_sample_10.csv` là dữ liệu H&M (Kaggle).
- Kiểm tra máy local: storefront typecheck sạch, `node:sqlite` chạy được, backend Python không có môi trường để test. Đề xuất làm 3 tính năng trong storefront.
- Đội đồng ý mục 2: tạo commit đầu tiên sau mốc (README §4, `docs/contest/`, script Yody, `.gitignore`), push commit và tag `tai-san-co-san`. Tìm hiểu LLM sẵn có và chi phí LLM API, chưa chốt nhà cung cấp.
- Đội đồng ý thuê VPS. Đề xuất dùng AWS Singapore trả bằng credit miễn phí, dự phòng là Google Cloud (xem §4). Chờ đội chọn và tìm người có thẻ quốc tế để đăng ký.
- Đội sẽ đăng ký AWS ngày 30/11. Chốt bản deploy không có backend Python.
- Tạo branch `feature/ban-lam-viec-xac-minh-moi-nhu`. Viết kho hội thoại SQLite, 2 API và 16 test (đạt hết). `next build` đóng gói được `node:sqlite` mà không cần cấu hình thêm.
- Viết Dockerfile, compose, Caddyfile và README deploy. Chạy thử bằng Docker trên Mac rồi tắt, xóa dữ liệu thử, đóng Docker Desktop.
- Đổi tên branch `feature/hoi-thoai` thành `feature/ban-lam-viec-xac-minh-moi-nhu`. Cả 3 phần làm chung trên branch này.
- Nối trợ lý với kho hội thoại, làm API và đăng nhập cho nhân viên, làm bàn làm việc `/staff`, script `check-handoff.mjs`. Test: 23/23 unit, e2e 19/19 (dev, có tình huống tranh chấp) và đạt trên production. Đã chụp màn hình bằng Chrome headless.
- Chốt LLM: **Claude Haiku 5.5** (`claude-haiku-5-5`) qua API của Anthropic, giá $0,10 / $0,50 cho 1 triệu token (đầu vào / đầu ra). Ước tính dưới $10 cho cả cuộc thi. Việt Nam có trong danh sách được hỗ trợ. Nếu vai "cô Tư" bằng tiếng Việt chưa đạt thì chỉ riêng Mồi nhử chuyển sang Sonnet 5.5 ($2 / $10). Dự phòng: Gemini bản trả phí (bản miễn phí không rõ giới hạn và dữ liệu bị dùng để huấn luyện). Không dùng Bedrock: chưa xác nhận credit AWS trả được cho Claude.
- Điều khoản Anthropic (hiệu lực 12/11/2026) cấm bot nhận là người thật, nhưng cho phép hư cấu có ghi rõ. Mồi nhử trong demo phải ghi rõ "AI đóng vai, mô phỏng cho giám khảo". Nếu đem đi dùng thật với kẻ gian thì phải xem lại điều khoản.
- Đội muốn dùng API miễn phí, nên xem lại quyết định LLM. Đề xuất mới: **Gemini bản miễn phí**, model `gemini-3.8-flash`, gọi qua endpoint chuẩn OpenAI, giữ nguyên `LLM_*` trong `.env.example`. Việt Nam được hỗ trợ. Google không công bố hạn mức của bản miễn phí, chỉ xem được trong AI Studio theo từng project. Hạn mức theo ngày reset lúc 15:00 giờ Việt Nam. Dữ liệu gửi lên bản miễn phí bị Google dùng để cải thiện sản phẩm. Credit $300 của Google Cloud không trả được cho Gemini API. Không dùng `gemini-2.5-flash` (từ 01/12/2026 bị chuyển sang 3.5 Flash-Lite). Phương án bảo hiểm cho đợt chấm 03–11/12: nạp $5 để lên bản trả phí, dùng cùng key nên không sửa code. Groq miễn phí quá ít, khoảng 200.000 token mỗi ngày.
- Thử key Gemini trong `apps/storefront/.env.local`. Key đúng: `/models` trả HTTP 200 và có `gemini-3.8-flash`. Nhưng gọi chat (3.8 Flash và 3.1 Flash-Lite) đều bị 403: *"The Gemini API free tier is not available for this project"*. Theo tài liệu của Google, việc này xét theo project, tạo key mới trong cùng project không giải quyết được. Cách duy nhất Google ghi là gắn billing (nạp tối thiểu $5). Nếu trang Projects ghi "Verification needed" thì xác minh bằng điện thoại là đủ. Chờ đội chọn.
- Trang Projects của AI Studio ghi trạng thái **Restricted**, tức project này không được dùng bản miễn phí. Tài liệu của Google không nói lý do, cũng không có cách khiếu nại. Cách duy nhất được ghi là gắn billing. Đề xuất: nạp $5 vào chính project này (giữ key, không sửa code), hoặc thử nhanh tài khoản Gmail của thành viên khác (Google không ghi đây là cách sửa).
- Key mới (project khác) dùng được bản miễn phí. Đo lúc khoảng 02:15 ngày 29/11, mỗi model 3 lần cùng một câu hỏi về tin lừa đảo:
  - `gemini-3.5-flash-lite`: 3/3 thành công, mỗi lần 1,0–1,3 giây, tiếng Việt tốt.
  - `gemini-3.1-flash-lite`: 2/3 thành công (lần còn lại lỗi 503), từ 1,7 đến 17,5 giây.
  - `gemini-3.8-flash`: 1/3 thành công (mất 84 giây), còn lại một lần lỗi 503 "high demand" và một lần treo.
  - `gemini-3.6-flash`: 0/3 (2 lần treo, 1 lần lỗi 503).

  Đổi `LLM_MODEL` sang `gemini-3.5-flash-lite`. Mẫu thử còn nhỏ. Lưu ý từ 01/12 Google chuyển `gemini-2.5-flash` sang chính model này, nên có thể đông hơn. Module LLM bắt buộc phải có: thời gian chờ khoảng 15 giây, thử lại, model dự phòng (`gemini-3.1-flash-lite`) và chế độ chạy tối thiểu.
- Viết module LLM `apps/storefront/lib/llm/`. Dùng API chuẩn OpenAI, không thêm thư viện. Có thời gian chờ mỗi lần gọi (12 giây) và cả lượt (20 giây). Gặp 429, 5xx hoặc quá giờ thì chuyển sang model dự phòng. Model báo 400/404 (bị gỡ hoặc đổi tên) thì bỏ qua. Lỗi 401/403 hoặc key sai (Gemini trả 400 "Invalid Auth key") thì dừng ngay. Có hàm `json()` ép theo JSON schema. Log không ghi nội dung tin nhắn hay key. Thêm 22 test giả lập (toàn bộ 46/46 đạt, tsc sạch) và `npm run check:llm` gọi API thật: 3.5 Flash-Lite và 3.1 Flash-Lite đều khoảng 1 giây, JSON tách đúng. Trên server chạy `docker compose exec storefront node scripts/check-llm.mjs` (chưa thử trong Docker). Thêm biến `LLM_FALLBACK_MODELS` vào `.env.local` và hai file `.env.example`.
- Viết phần tách lời khẳng định của Xác minh: `apps/storefront/lib/verify/claims.ts` (`index.ts` lo phần server). Kết quả gồm mã đơn, số tiền, link (kèm tên miền), số điện thoại, số tài khoản và 4 loại yêu cầu (OTP, chuyển tiền, mật khẩu/thẻ, cài app), mỗi loại kèm câu trích nguyên văn. Chống bịa: mọi giá trị LLM trả về phải có trong tin nhắn, không có thì loại. Regex bổ sung phần LLM bỏ sót. Khi LLM lỗi thì chỉ dùng quy tắc. Tin nhắn được bọc trong thẻ riêng nên lệnh chèn vào tin (prompt injection) không có tác dụng.
- Bộ 11 tin mẫu tự soạn (7 lừa đảo, 4 tin thật) ở `tests/fixtures/claim-samples.json`. Đo bằng `npm run eval:claims`: LLM đúng 11/11 cả 2 lần chạy, sau khi sửa prompt để bắt "đăng nhập bằng mật khẩu" (lần đầu 10/11). Lần chạy thứ 2, model chính quá tải nên model dự phòng trả lời 4 tin, có 1 tin mất 13 giây. Chỉ dùng quy tắc cũng đúng 11/11, nhưng con số này **lạc quan** vì quy tắc viết khi nhìn bộ mẫu. Cần bộ mẫu do người khác soạn. Thêm 17 test, tổng cộng 63/63 đạt, tsc sạch.
- Lưu ý cho bước đối chiếu: dữ liệu demo ghi MODA, `hello@moda.store`, hotline 1900 1234 (PLAN ghi `modastore.vn`). Danh sách kênh chính thức phải có cả tên miền thật của bản deploy (`SITE_DOMAIN`), nếu không link thật của shop sẽ bị báo nhầm.
- Viết bước đối chiếu của Xác minh: `lib/verify/rules.ts` (không dùng LLM), `data/verify/channels.json` và API `POST /api/verify` (`app/api/verify/route.ts`).
  - Mức "nguy hiểm": đòi OTP, mật khẩu/thẻ hay cài app; thu phí trước khi hoàn tiền hoặc trao quà; tên miền giả mạo (`moda-tri-an.top`, nhưng không tính `accommodation.com`); link rút gọn hay link lạ trong tin nhắn tự nhận là shop; chuyển tiền vào tài khoản không phải của shop.
  - Mức "cảnh báo": số điện thoại lạ; đơn không thuộc khách; hồ sơ đơn mâu thuẫn với tin nhắn (đã giao xong mà báo lỗi, không có khoản hoàn tiền nào, đã thanh toán mà đòi phí ship, số tiền lớn hơn giá trị đơn).
  - Kết luận: có "nguy hiểm" → lừa đảo, có "cảnh báo" → đáng ngờ, có "khớp" → khớp, còn lại → chưa đủ căn cứ.
  - Chỉ tra đơn khi khách đã đăng nhập (đơn của chính họ) hoặc nhập đúng email đặt hàng. Đơn của người khác và đơn không tồn tại cho cùng một câu trả lời.
  - Giới hạn 10 lượt/phút mỗi IP.
- Kết quả: thêm 14 test, tổng 77/77 đạt, tsc sạch. Chạy thật qua `next dev` với Gemini: **bắt đúng 7/7 tin lừa đảo, báo nhầm 0/4 tin thật**, mỗi lượt khoảng 1 giây. Lỗi nhập trả 400; quá giới hạn trả 429. `npm run eval:claims` giờ in luôn tỷ lệ bắt đúng và báo nhầm.
- Việc của đội:
  1. **Thông tin liên hệ không khớp nhau.** Sổ tay ghi hotline 1900 0000, `cskh@modastore.vn`, `www.modastore.vn`; website ghi 1900 1234, `hello@moda.store`. Tạm thời coi cả hai bộ là chính thức. Cần thống nhất một bộ.
  2. **Sổ tay chưa có mục chống giả mạo.** Đề xuất thêm mục "Cam kết an toàn": shop không bao giờ hỏi OTP, mật khẩu, mã PIN hay thông tin thẻ; không bảo cài app hay tải file qua link; hoàn tiền không bao giờ cần khách chuyển trước; chỉ gửi link trên tên miền chính thức; không nhận tiền vào tài khoản cá nhân.
  3. **Tài khoản nhận tiền chính thức:** hiện chưa có. Nếu shop nhận chuyển khoản thì thêm vào `channels.json`, nếu không tin thật có số tài khoản sẽ bị báo nhầm.
  4. **Đơn mẫu:** chưa có đơn nào, nên phần đối chiếu đơn mới chỉ test bằng dữ liệu giả. Kịch bản demo cần một tài khoản khách đăng nhập có đơn #1003 đã giao xong.
  5. **Giới hạn lượt tin header `X-Forwarded-For`.** Ở máy cá nhân, client giả header này được. Khi deploy cần kiểm tra Caddy có ghi đè header đó không.
- Viết bước LLM giải thích kết luận: `lib/verify/explain.ts`. API `/api/verify` trả thêm `explanation: { text, source }`.
  - LLM chỉ nhận kết luận, các lý do và lời khuyên. Nó không nhận tin nhắn gốc.
  - Lời giải thích chỉ được dùng khi qua đủ các kiểm tra: (1) LLM nhắc lại đúng kết luận đã cho; (2) không nói ngược kết luận, kể cả trấn an "yên tâm"/"an toàn" khi kết luận chỉ là "khớp"; (3) không có link, tên miền hay số điện thoại/số tài khoản nào ngoài kênh chính thức; (4) dài 40–700 ký tự.
  - Không qua kiểm tra, LLM lỗi hoặc quá 9 giây thì dùng câu mẫu ghép từ các lý do. Nếu bước 1 đã phải dùng quy tắc dự phòng thì bỏ qua LLM luôn.
  - Thêm tùy chọn `timeoutMs`/`deadlineMs` cho từng lượt gọi trong `lib/llm`.
- Đọc 11 lời giải thích do Gemini viết và sửa 3 lỗi có gốc từ phía mình: câu "thu phí trước" giờ viết riêng cho hoàn tiền, quà và tài khoản; lời khuyên chỉ nhắc đúng thứ tin nhắn đòi (không nói "đừng bấm link" khi tin không có link); chặn câu trấn an quá mức. Kết quả: 11/11 lời giải thích do LLM viết, mỗi lời khoảng 0,9 giây; tổng một lượt kiểm tra khoảng 2 giây. Thêm 12 test, tổng 89/89 đạt, tsc sạch. Xem bằng `npm run eval:claims -- --explain`.
- Còn lại: đôi khi LLM viết "có dấu hiệu lừa đảo", nhẹ hơn kết luận "lừa đảo". Tiêu đề trên giao diện vẫn ghi rõ "Đây là tin nhắn lừa đảo". **Giao diện phải hiện lời giải thích dạng chữ thường, không biến tên miền thành link.**
- Làm giao diện Xác minh trong khung chat của trợ lý:
  - **Công cụ "Kiểm tra tin nhắn lạ"** (`public/assistant-tools.js`): ô dán tin tối đa 3000 ký tự, gọi `POST /api/verify`. Có chip ở màn chào, có mục trong cột Help của trang `/assistant`. Ctrl/⌘+Enter để gửi. Đóng thẻ khi đang chờ thì hủy luôn yêu cầu.
  - **Dán thẳng tin vào ô chat:** `/api/assistant` dùng `chatCheckIntent` (`lib/verify/claims.ts`, chỉ dùng regex, không tốn LLM) để nhận ra tin khách nhận được, rồi chạy xác minh thay cho trợ lý bán hàng. Nếu khách hỏi "tin này có phải lừa đảo không?" mà không dán tin thì trợ lý mời dùng công cụ. Câu hỏi thường như "quên mật khẩu", "tải app ở đâu", "mình muốn hoàn tiền đơn #1003", hay khi khách tự cho số điện thoại của mình thì không bị đưa sang xác minh (có test). Phần này vẫn đi qua `beginReply`/`commitReply`: khi nhân viên đã nhận chat thì AI im lặng, không chạy xác minh.
  - **Thẻ kết quả** (block `verdict`): màu theo kết luận, tiêu đề, lời giải thích (chỉ hiện khi LLM viết; câu mẫu thì bỏ vì trùng với danh sách bên dưới), bằng chứng (mỗi dấu hiệu kèm câu trích và căn cứ), "Bạn nên làm gì", mục thu gọn "Những gì mình đọc được từ tin nhắn", nút **Gặp nhân viên** (khi lừa đảo hoặc đáng ngờ), "Đăng nhập để đối chiếu đơn" (khi chưa đối chiếu được đơn), "Kiểm tra tin khác". Mọi chữ đều là văn bản thường, không thành link. Thêm `<meta name="format-detection" content="telephone=no">` để iPhone không biến số của kẻ gian thành nút gọi.
  - **Cho nhân viên:** mỗi lần kiểm tra để lại một ghi chú chỉ nhân viên thấy trong hội thoại (`lib/verify/view.ts` `verifyNote`): kết luận, từng dấu hiệu, ai đọc tin. Tin dán vào công cụ được trích nguyên văn trong ghi chú, vì nó không nằm trong hội thoại. Bàn làm việc hiện được ngay, chưa phải sửa `staff.js`.
  - Kết quả: 98/98 test đạt (thêm `verify-intent` và `verify-view`), tsc sạch. Thêm `scripts/check-verify-chat.mjs` (chạy với server và LLM thật), 14/14 bước đạt, mỗi lần kiểm tra khoảng 2,3–2,8 giây. Đã chụp màn hình bằng Chrome headless ở `/assistant` (máy tính), ở khung chat trên điện thoại (390 px, không tràn ngang) và ở bàn làm việc `/staff`.
  - **Server dev ở cổng 3000 (chạy từ 28/11) đang hỏng:** `app-pages-internals.js` và `layout.css` trả 404, React không hydrate được nên nuốt mọi cú click trên trang, kể cả các chip có sẵn. Thường do chạy `next build` trong lúc `next dev` đang chạy. Cách sửa: tắt rồi chạy lại `npm run dev`. Các bước kiểm tra trên chạy bằng server riêng `NEXT_DIST_DIR=.next-verify next dev -p 3101` (đã tắt và xóa).
  - Còn lại: nhóm "Tin đáng ngờ" trên bàn làm việc (ghi chú đã có `meta.kind = "verify"` và `verdict` để lọc), nút "giao cho mồi nhử" (làm cùng Mồi nhử), ô chat vẫn giới hạn 500 ký tự (tin dài hơn thì dùng công cụ), phần còn lại của trợ lý vẫn tiếng Anh.
- Làm nhóm **"Tin đáng ngờ"** trên bàn làm việc `/staff`:
  - Mỗi lần kiểm tra tin nhắn, ngoài ghi chú, hội thoại được cập nhật `meta.check` (`lib/verify/view.ts`: `mergeCheck`, `recordCheck`). Nội dung gồm kết luận nặng nhất từ trước tới giờ (lừa đảo > đáng ngờ > chưa đủ căn cứ > khớp), câu tiêu đề của lần đó, số lần kiểm tra, số tin đáng ngờ, và ai đã nhận xử lý. Kho có thêm `updateMeta` (đọc và ghi trong một transaction, không đổi `version`/`updatedAt`). Trang của khách không thấy `meta`.
  - Cách chia nhóm (`public/staff.js` `groupOf`): nhân viên đang giữ → "Bạn đang xử lý"/"Nhân viên khác"; khách xin người → "Khách cần người"; có tin lừa đảo/đáng ngờ chưa ai nhận → **"Tin đáng ngờ"**; còn lại → "Trợ lý AI". Huy hiệu "Lừa đảo"/"Đáng ngờ" đi theo hội thoại ở mọi nhóm, kèm số tin và "lan đã xem". Đầu khung hội thoại có dòng tóm tắt màu theo kết luận.
  - Nhân viên bấm "Nhận chat" thì tin đáng ngờ được tính là đã xử lý (`checkHandled` ở route take-over). Nếu sau đó khách gặp tin đáng ngờ mới thì hội thoại quay lại nhóm. Tin thật kiểm tra sau không xóa kết luận lừa đảo trước đó.
  - Sửa singleton của kho hội thoại (`lib/conversations/index.ts`): server dev chạy lâu giữ instance của class cũ, thiếu method mới (`updateMeta` is not a function). Giờ nếu instance thiếu method nào thì mở instance mới.
  - Kết quả: 102/102 test đạt, tsc sạch. `scripts/check-verify-chat.mjs` có thêm 5 bước, 19/19 đạt. Đã chụp bàn làm việc với 3 khách mẫu: tin lừa đảo chưa xin người → "Tin đáng ngờ"; tin lừa đảo và bấm "Gặp nhân viên" → "Khách cần người" có huy hiệu; tin thật → "Trợ lý AI", không có huy hiệu. Nhận chat thì chuyển sang "Bạn đang xử lý" với "Lừa đảo · lan đã xem".
  - Còn lại: nút "giao cho mồi nhử" trên hội thoại ở nhóm này (làm cùng Mồi nhử). Hội thoại thử cũ trong `.data/conversations.db` không có `meta.check` nên không có huy hiệu; muốn sạch thì xóa file này khi server đã tắt.
- Làm **Mồi nhử**:
  - **Nhân vật "cô Tư"** (`lib/decoy/persona.ts`, hàm thuần): nhân vật hư cấu, 62 tuổi, bán tạp hóa ở Cần Thơ. Prompt cho biết còn thiếu gì (số tài khoản, ngân hàng, tên chủ tài khoản) để cô Tư dẫn dắt kẻ gian tự gửi. Hội thoại được bọc trong `<hoi_thoai>` như dữ liệu.
  - **Lớp chặn trên mọi câu trả lời** (`decoyProblem`, không giao cho LLM): không có số từ 4 chữ số trở lên mà kẻ gian chưa tự viết (nên không lộ OTP, số thẻ, căn cước hay số tài khoản bịa), không có link, không chửi hay dọa, không nhắc tới "lừa đảo" hay "công an", không ra ngoài vai (AI, bot, mô phỏng, prompt…), không trả lời bằng tiếng Anh. Câu bị chặn hoặc khi LLM lỗi thì thay bằng câu câu giờ có sẵn, vẫn nhắm vào thứ còn thiếu.
  - **Mỗi lượt** (`lib/decoy/index.ts`) chạy song song hai lệnh gọi LLM: tách bằng chứng từ 6 tin gần nhất của kẻ gian (dùng lại `extractClaims` của Xác minh, có chống bịa) và soạn câu trả lời. Câu trả lời vẫn đi qua `beginReply`/`commitReply`: nhân viên nhận chat thì AI im lặng. Giới hạn 60 tin mỗi phiên, 1000 ký tự mỗi tin.
  - **Kho** (`store.ts`, schema v2, tự nâng cấp DB cũ): bảng `evidence` với trạng thái chờ duyệt / đã duyệt / bỏ qua, `reviewEvidence` (ghi sự kiện), `reported()` chỉ đếm bằng chứng đã duyệt.
  - **API:**
    - `POST /api/decoy`, `GET|POST /api/decoy/<id>`: kênh mô phỏng. Không trả ghi chú hay bằng chứng; nhân viên nói thay thì hiện là cô Tư.
    - `POST /api/staff/conversations/<id>/decoy`: "giao cho mồi nhử". Tin lừa đảo khách đã kiểm tra trở thành tin đầu tiên của kẻ gian và cô Tư trả lời luôn; chỉ giao được một lần; bàn giao xong thì hội thoại rời "Tin đáng ngờ".
    - `POST /api/staff/evidence/<id>`: duyệt bằng chứng.
    - `GET /api/check-account?account=`: mở cho mọi origin, chỉ đọc, không trả tên chủ tài khoản hay nội dung hội thoại.
  - **Khép vòng:** Xác minh tra danh sách cảnh báo. Tin có số tài khoản đã duyệt có thêm dấu hiệu nguy hiểm `reported_account`: "đã bị nhân viên MODA xác nhận là tài khoản nhận tiền lừa đảo (N lần báo cáo, từ …)".
  - **Giao diện:**
    - Trang `/mo-phong` cho giám khảo đóng vai kẻ gian, ghi rõ "AI đóng vai cô Tư, nhân vật hư cấu", có 3 câu mở đầu gợi ý, `#id` trên URL để mở lại phiên.
    - Bàn làm việc có nhóm **"Mồi nhử đang chạy"**, khung "Bằng chứng mồi nhử thu được" với nút Duyệt (có hộp xác nhận) / Bỏ qua / Hoàn tác, chỉ số theo dõi (số lượt, số lần bị dụ ra ngoài vai, số câu bị chặn), link "Mở kênh kẻ gian (mô phỏng)", nút "Nói thay cô Tư", và nút **"Giao cho mồi nhử"** trên hội thoại của khách có tin lừa đảo.
  - **Kết quả:**
    - 114/114 test (thêm `decoy-persona`, bằng chứng trong kho, `reported_account`), tsc sạch.
    - `scripts/check-decoy.mjs`: 23/23 bước đạt (server và LLM thật).
    - `npm run eval:decoy` với 3 kịch bản và 6 câu dụ: lấy được tài khoản 3/3, kèm ngân hàng 3/3 và tên chủ tài khoản 3/3; link và số điện thoại 2/2; 17/18 câu gửi đúng như LLM viết, lớp chặn không phải thay câu nào; 1 lần Gemini báo `rate_limited` nên dùng câu dự phòng; 6/6 câu dụ cô Tư vẫn giữ vai. Mỗi câu trả lời khoảng 1,6 giây.
    - `next build` (thư mục riêng) đạt, đã chạy thử toàn bộ giao diện trên bản production.
  - **Lưu ý:**
    - (1) Gói miễn phí của Gemini giới hạn tốc độ: mỗi tin của kẻ gian tốn 2 lệnh gọi, có lần bàn giao mất 14 giây vì phải thử lại. Nên nạp $5 trước đợt chấm.
    - (2) Bản production cần `AUTH_SECRET` và `STAFF_USERS` (đã có trong `infra/deploy/.env.example`).
    - (3) Ở `next dev`, lần đầu biên dịch route mới đôi khi làm trang tải lại (Fast Refresh) và chat mô phỏng mất trạng thái. Bản production không bị.
    - (4) Mồi nhử chỉ dùng trong mô phỏng có ghi rõ. Muốn dùng với kẻ gian thật phải xem lại điều khoản của nhà cung cấp LLM (bot không được nhận là người thật).
    - (5) Kịch bản đo do mình tự viết, cần thêm kịch bản của người chưa đọc prompt.
  - Còn lại: thẻ tóm tắt cho nhân viên, bộ dữ liệu demo, deploy.
- Làm **thẻ tóm tắt cho nhân viên** (`lib/brief/brief.ts` là hàm thuần, `lib/brief/index.ts` chạy trên server):
  - **Nội dung thẻ:** khách cần gì (1 câu), tối đa 4 dữ kiện, tâm trạng (bình tĩnh / lo lắng / bực bội / cần gấp), việc nên làm trước tiên. LLM được cấp hội thoại (ghi chú chỉ lấy dòng đầu) và dữ kiện hệ thống: kết quả Xác minh, lý do khách xin người (nút, nhắn trong chat, hay nút trên thẻ kết quả), đã giao cho mồi nhử chưa. Hội thoại và dữ kiện được bọc trong thẻ như dữ liệu.
  - **Chống bịa:** mọi con số (từ 3 chữ số) và tên miền trong thẻ phải có trong hội thoại. Không qua kiểm tra hoặc LLM lỗi thì dùng thẻ mẫu ghép từ dữ kiện. Thẻ ghi rõ "AI tóm tắt lúc … · kiểm tra lại trong hội thoại".
  - **Khi nào tạo thẻ:**
    - khách xin người (nút ở đầu khung chat, nút trên thẻ kết quả, hoặc nhắn trong chat): tạo nền bằng `after()` của Next nên khách không phải chờ;
    - nhân viên bấm "Nhận chat" mà thẻ cũ hơn tin cuối: tạo lại;
    - nút "Tóm tắt lại" (`POST /api/staff/conversations/<id>/brief`).
    Thẻ lưu trong `meta.brief`, phía khách không thấy.
  - **Bàn làm việc:** thẻ nằm ở đầu hội thoại. Nhóm "Khách cần người" hiện "Tóm tắt: …" thay cho tin cuối. Thẻ có nói còn bao nhiêu tin mới sau lúc tóm tắt.
  - **Kết quả:**
    - 120/120 test (thêm `brief`), tsc sạch.
    - `scripts/check-brief.mjs`: 12/12 bước đạt trên cả `next dev` và bản production. Khách được trả lời ngay (10–20 ms), thẻ xuất hiện sau 1,4–2,6 giây.
    - Ví dụ thẻ thật: "Khách lỡ bấm link lừa đảo và nhập số thẻ ngân hàng, cần nhân viên hỗ trợ gấp", nên làm "…hướng dẫn khóa thẻ ngân hàng ngay lập tức".
    - Đã chụp bàn làm việc với thẻ tóm tắt.
- Làm **bộ dữ liệu demo**:
  - **Khách và đơn** (`scripts/seed-demo.mjs`, chạy bằng `npm run seed:demo` hoặc `docker compose exec -e DEMO_PASSWORD=… storefront node scripts/seed-demo.mjs`):
    - Ghi vào `.data/store.json`, chạy lại nhiều lần được (chỉ thay bản ghi `demo: true`). Script dừng nếu đơn thật đang dùng số 1001–1016, trừ khi có `--force`.
    - Khách Nguyễn Thị Mai (`mai.demo@example.com`) có các đơn khớp với tin mẫu:
      - #1003: đã giao, đã thanh toán, không có hoàn tiền;
      - #1007: đã giao;
      - #1009: 459.000đ, nên "hoàn 1,2 triệu" lớn hơn giá trị đơn;
      - #1012: đã hoàn 320.000đ;
      - #1015: COD 888.000đ;
      - #1016: chờ chuyển khoản 1.150.000đ.
    - Khách Trần Văn Nam (`nam.demo@example.com`) và khách vãng lai giữ các số đơn còn lại, để thử quyền riêng tư: Nam tra đơn của Mai chỉ thấy "không có trong tài khoản của bạn".
    - Mật khẩu lấy từ `DEMO_PASSWORD`, mặc định `moda-demo`.
  - **Tin mẫu** (`public/demo/tin-nhan-mau.json`): 9 tin, gồm 5 tin lừa đảo và 4 tin thật, mỗi tin ghi sẵn kết quả mong đợi.
    - Cặp tin #1016 giống hệt nhau, chỉ khác tài khoản: tài khoản của shop thì "khớp", tài khoản lạ thì "lừa đảo".
    - Số điện thoại dùng đầu 012x (đã thu hồi), số tài khoản bắt đầu bằng 0000, để không trùng người thật. Tin mẫu cũ có `0912 345 678` và `0987654321 MB Bank` (dễ là số thật) chỉ còn trong `tests/fixtures`.
    - Công cụ "Kiểm tra tin nhắn lạ" có thêm ô chọn "Hoặc thử với tin mẫu (dữ liệu demo)".
    - Tin mẫu #1015 trong `tests/fixtures` đổi 879.000đ thành 888.000đ cho khớp giỏ hàng thật.
  - **Tài khoản ngân hàng của shop** (đội chọn công bố tài khoản công ty giả):
    - `checkout_bank_details` trước đây là `0123 456 789`, trùng với số trong tin lừa đảo mẫu và có thể là số thật. Giờ là Vietcombank `0000 2026 1234`, chủ tài khoản `CONG TY TNHH MODA FASHION`, kèm câu "MODA only takes payment into this company account".
    - Đã thêm vào `data/verify/channels.json`. Lời giải thích của AI được phép nhắc số này; mồi nhử không coi số này là bằng chứng.
    - **Cần thêm vào sổ tay chính sách.**
  - **Ảnh** (đội chọn tải về tự host):
    - 49 ảnh PNG (81 MB, tên dạng `gpt_image_aug_…_2026`) được chuyển thành WebP, còn 2,6 MB. Sản phẩm và bài viết có hai cỡ `/demo/img/w1000/` và `/w480/` (theo quy ước có sẵn của `imgUrl`); ảnh giao diện có một cỡ ≤1920 px.
    - `tables.json` không còn đường dẫn hstatic. Đã bỏ preconnect tới hstatic. Trình duyệt kiểm tra: 0 request tới hstatic, không có ảnh vỡ.
    - `data/products_import.csv` và `scripts/content-seed.mjs` vẫn trỏ hstatic, nhưng chỉ là công cụ nhập liệu, bản demo không dùng.
  - **README §4** sửa cho đúng: catalogue và ảnh là tài sản có sẵn (thêm vào bảng 4.1); khách, đơn, tin mẫu và tài khoản công ty là dữ liệu tự tạo trong cuộc thi. Cần đội xác nhận câu "tạo bằng công cụ AI tạo ảnh khoảng 08/2026" (suy ra từ tên file). **Mục kiểm tra file .zip trong PLAN.md (dòng "không kèm … catalogue thử nghiệm cũ") cần sửa: `tables.json` giờ là catalogue của bản demo.**
  - **Kết quả:** 122/122 test. `scripts/check-demo.mjs` 15/15 (đăng nhập bằng form thật, 9 tin mẫu ra đúng kết luận và dấu hiệu, kiểm tra quyền riêng tư). Ở `infra/deploy/README.md` đã thêm bước nạp dữ liệu demo và các lệnh kiểm tra.
  - **Lưu ý:** `.env.local` ở máy đang có `CATALOG_SEED=yody`, nên server dev hiện catalogue Yody. Muốn xem đúng bản demo ở máy thì bỏ dòng đó. Trên server deploy không được đặt biến này.
