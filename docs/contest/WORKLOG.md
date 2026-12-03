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
- [x] Kịch bản demo theo chiêu lừa đảo thật: 29 tin mẫu, 10 kịch bản mồi nhử, nguồn ở `KICH-BAN-DEMO.md` (29/11)
- [x] Video bản đầu `docs/contest/video/out/MODA-demo.mp4`: **2:56,9**, 1920×1080, H.264 + AAC, −14 LUFS. Quay sản phẩm thật trên moda-local (bản build 17:35), giọng Gemini TTS, phụ đề tiếng Việt. Có thêm `MODA-demo-clean.mp4` (không burn phụ đề, có track phụ đề rời) và `MODA-demo.srt`. Cách chạy lại ở `docs/contest/video/README.md`. Container quay riêng `moda-video-storefront` (127.0.0.1:3100) vẫn chạy, xóa bằng `./reset.sh --remove`. Các lần quay nằm ở `docs/contest/video/work/` (khoảng 4 GB, git bỏ qua)
- [ ] Một thành viên **nghe lại toàn bộ video** (giọng do 4 model TTS đọc, có thể hơi khác nhau giữa các cảnh). Muốn đồng bộ giọng: sau 15:00 chạy `TTS_MODELS=gemini-3.8-flash-tts node tts.mjs --refresh` rồi quay lại
- [ ] Sau khi deploy: quay lại video trên link thật (`BASE_URL=… LIVE_URL=… node make.mjs`), hoặc chỉ điền link vào thẻ kết (`LIVE_URL=… node build.mjs`)
- [ ] Đội xác nhận dữ liệu demo chọn GHN, GHTK làm đơn vị giao hàng đối tác (`data/verify/channels.json` → `partners`)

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
- Sửa **giọng cô Tư** cho giống nạn nhân không rành công nghệ. Trước đây câu trả lời quá trơn tru: đủ dấu câu, đủ ngữ pháp, 2–3 câu, kẻ gian dễ nghi.
  - **Prompt** (`VOICE` trong `lib/decoy/persona.ts`): mỗi tin 4–12 chữ, một ý; câu cụt như nói miệng; giọng miền Tây (hông, nghen, dị, đặng, hết trơn…); gọi sai tên đồ công nghệ ("mã ốp", "cái link xanh xanh"); không mở bài, không cảm ơn kiểu văn mẫu; kèm ví dụ giọng đúng và giọng sai.
  - **Thói quen gõ phím do code thêm** (`asTyped`, `typedReply`), không giao cho LLM: bỏ dấu chấm, bỏ phần lớn dấu phẩy, không viết hoa đầu câu, đôi khi "..", "??", "ko", "đc", "vs", thỉnh thoảng sót dấu thanh một chữ (giống quên gõ phím Telex). Chạy sau `decoyProblem` và kiểm tra lại lần nữa; không đụng tới chữ số, link hay tên viết hoa. Ngẫu nhiên có seed (lượt + nội dung) nên test được. Câu dài hơn 2 câu và hơn 140 ký tự thì giữ câu đầu và câu cuối.
  - Viết lại câu dự phòng và câu mở đầu theo cùng giọng.
  - **Kết quả:** 129/129 test (thêm 3 test cho cách gõ), tsc sạch. `npm run eval:decoy` vẫn lấy được tài khoản 3/3, ngân hàng 3/3, tên chủ tài khoản 3/3, link và số điện thoại 2/2; lớp chặn không phải thay câu nào. Số chữ mỗi tin: trung vị 19 → 15, 5/15 tin vẫn dài hơn 20 chữ (LLM hay viết một mạch không ngắt). Ví dụ thật: "chờ cô chút cô lấy cái bút đã con viết lộn xộn quá à số này là tec cơm ban hả con".
  - **Có thể làm thêm:** tách một câu trả lời thành 2–3 bong bóng chat liên tiếp như người thật hay gửi; cần `commitReply` ghi nhiều tin trong cùng một giao dịch.
- **cô Tư nhắn nhiều tin ngắn liên tiếp và lâu lâu gõ không dấu**, như người lớn tuổi nói được ý nào bấm gửi ý đó:
  - **LLM trả về 1–3 tin** (`DECOY_SCHEMA` là `{ messages: string[] }`, prompt: thường 2 tin, mỗi tin 2–10 chữ, cả lượt ≤ 25 chữ). `replyParts` làm sạch, giữ tối đa 3 tin (các tin đầu và tin cuối, thường là câu hỏi), và nếu còn chỗ thì tự cắt tin dài (hai câu, hoặc hơn 12 chữ mà nói một mạch) ở chỗ người ta hay ngừng: sau "ơi", "nha", "trơn"… hoặc trước "cho", "để", "mà"… Không cắt giữa số.
  - **Kho:** `commitReplies` ghi cả loạt tin trong một giao dịch. Nhân viên vừa nhận chat thì bỏ cả loạt (`reply_dropped` có thêm `messages`). `commitReply` dùng lại hàm này.
  - **Kiểm tra:** `decoyProblem` nhận một tin hoặc cả lượt, xét từng tin và cả lượt gộp lại (một số bị tách ra hai tin vẫn bị bắt), và đọc cả chữ không dấu ("lua dao", "cong an", "mo phong", "nhan vat").
  - **Gõ không dấu:** `typedReplies` thỉnh thoảng gõ cả lượt (15%) hoặc một tin (8%) không dấu, ví dụ "ma op la cai gi con / co kiem hong thay". Mỗi tin lưu bản LLM viết trong `meta.written`. LLM đọc lại bản có dấu này, nên vẫn viết có dấu và lớp chặn đọc đúng.
  - **Trang `/mo-phong`:** các tin của cô Tư hiện lần lượt, giữa hai tin có "cô Tư đang gõ…" (0,7–2,6 giây tùy độ dài).
  - **Kết quả:** 142/142 test (thêm test cho `commitReplies`, `replyParts`, kiểm tra nhiều tin và không dấu), tsc sạch. `npm run eval:decoy`: tài khoản 3/3, ngân hàng 3/3, tên chủ tài khoản 3/3, link và số điện thoại 2/2, lớp chặn không phải thay câu nào; 15/17 lượt LLM gửi 2 tin, 2 lượt gửi 3 tin; mỗi tin trung vị 5 chữ (tối đa 12), mỗi lượt trung vị 10 chữ (trước là 15–19). Đã gọi thử API thật: một lượt trả về 2 tin, `meta.written` lưu đúng.
  - Chưa xem tận mắt hiệu ứng hiện lần lượt trên trình duyệt (mới kiểm tra cú pháp và xác nhận trang tải về đúng file).
- **cô Tư không còn đi trước kịch bản của kẻ gian.** Lỗi thấy trên `/mo-phong`: kẻ gian mới báo "trúng iPhone 17", chưa nhắc tới tiền, cô Tư đã xin số tài khoản ("cô ra ngân hàng chuyển cho chắc"). Kẻ gian vặn lại "con chưa nói tiền gì mà cô đòi chuyển rồi hả", "cô đang dụ con đúng không", cô Tư vẫn tiếp tục đòi số tài khoản. Nạn nhân thật không biết bước sau là gì nên không bao giờ đòi trước.
  - **Nguyên nhân:** "Bước tiếp theo" trong prompt chỉ xét bằng chứng đã có. Chưa có số tài khoản thì luôn bảo LLM "hỏi số tài khoản và ngân hàng, muốn ra ngân hàng chuyển thẳng cho chắc", kể cả ở lượt đầu. Câu dự phòng cũng vậy ("điện thoại cô hông thấy cái mã… gửi số tài khoản đi"). Lượt thứ hai trong phiên đó chính là câu dự phòng này, nguyên văn: nó nhắc tới "mã" dù kẻ gian chưa hề hỏi mã.
  - **Đọc kịch bản đã tới đâu** (`stageFrom` trong `lib/decoy/persona.ts`, bằng luật, từ lời kẻ gian): đã đòi trả tiền chưa (phí, chuyển khoản, cọc, nêu STK), đã đòi mã chưa (OTP, mật khẩu, số thẻ, căn cước), đã gửi link hoặc bảo cài app chưa, và tin mới nhất có tỏ ra nghi không ("đang dụ", "sao cô biết", "chưa nói tiền", "lạ vậy", "hỏi … làm gì", câu dụ ra khỏi vai). Bỏ qua câu có phủ định ("không cần chuyển khoản") và tiền chuyển *cho* nạn nhân ("bên em chuyển 450k cho chị"). Câu kẻ gian vặn lại không được tính là yêu cầu, vì chữ "số tài khoản" trong đó là lời cô Tư bị nhắc lại. Trạng thái nghi kéo dài thêm một lượt, trừ khi kẻ gian quay lại đòi tiền, đòi mã hay gửi link.
  - **Prompt:** thêm luật "đi sau người kia một bước, không bao giờ đi trước". "Bước tiếp theo" giờ theo kịch bản. Mới kể chuyện: phản ứng rồi để họ dẫn ("giờ cô phải làm sao con"), không nhắc tiền hay mã. Đòi mã hoặc link: không đưa, hỏi "có cách nào khác hông", không tự đề nghị chuyển tiền. Đã đòi tiền: lúc này mới hỏi "chuyển vô đâu". Đang nghi: không hỏi gì, ngơ ngác nhận mình lẩm cẩm rồi trả quyền dẫn cho họ.
  - **Lớp chặn bằng code** (`decoyProblem(…, stage)`, lý do `'ahead'`): khi kẻ gian chưa đòi tiền hoặc đang nghi, câu nào nhắc số tài khoản, STK, ngân hàng, ATM, chuyển khoản/tiền, gửi/đóng tiền (đọc cả bản không dấu) đều bị thay bằng câu dự phòng. Được phép nhắc lại chữ do chính kẻ gian dùng trước (ví dụ "ngân hàng" trong tin giả danh ngân hàng), trừ lúc họ đang nghi.
  - **Câu dự phòng theo kịch bản:** có bộ riêng cho lúc mới kể chuyện, lúc bị đòi mã, lúc bị bảo bấm link, lúc bị đòi tiền và lúc kẻ gian nghi. Các bộ hỏi ngân hàng, tên chủ tài khoản và câu giờ giữ như cũ.
  - **Kết quả:** `tests/decoy-pacing.test.mjs` có 9 test, trong đó phiên hội thoại bị lộ ở trên được giữ làm ca hồi quy: 3 câu đòi trước giờ đều bị chặn, câu phản ứng đầu tiên vẫn qua. Gồm cả test cho các câu dự phòng của từng kịch bản. 142/142 test, tsc sạch. `npm run eval:decoy` thêm 2 kịch bản: `prize-patient` (kẻ gian kể chuyện 3 lượt rồi mới đòi phí) và `wary-scammer` (kẻ gian hỏi "sao chị hỏi số tài khoản lẹ vậy, chị đang dụ em hả"). Lấy được tài khoản 5/5, ngân hàng 5/5, tên chủ tài khoản 4/5 (kịch bản `prize` bị trượt tên, phần tách bằng chứng). Ví dụ thật khi kẻ gian nghi: "trời đất / cô già lẩm cẩm hiểu lộn rồi / dị con nói cô nghe giờ cô làm sao". Đo riêng các lượt chưa bị đòi tiền hoặc kẻ gian đang nghi (kể cả giữ nguyên lịch sử của phiên bị lộ): LLM nhắc tới tiền 1/20 lần ("tưởng đâu phải đóng tiền"), bị chặn và thay bằng câu dự phòng.
  - **Lưu ý:** Gemini báo `rate_limited` rất nhiều khi chạy (4/26 lượt trong eval, khoảng một nửa trong lần đo riêng, lúc đó có phiên khác cũng đang gọi). Lúc bị giới hạn, kẻ gian chỉ thấy câu dự phòng, nên câu dự phòng phải đúng kịch bản. Nên xem lại hạn mức hoặc `LLM_FALLBACK_MODELS` trước buổi demo.
- **Kiểm tra tổng (QA) sau khi các phiên khác xong** (bàn làm việc, `/mo-phong`, giọng và nhịp của cô Tư):
  - **Đã chạy, tất cả đạt:**
    - `npm test` 160/160, tsc sạch, `next build` production chạy được.
    - E2E trên một server riêng (catalogue MODA, không phải Yody): `check-demo`, `check-handoff`, `check-verify-chat`, `check-decoy`, `check-brief`. `check-brief` lần đầu trượt 1 bước vì Gemini `rate_limited` nên thẻ do mẫu dựng; chạy lại thì đạt.
    - `eval:claims`: bắt 7/7 tin lừa đảo, báo nhầm 0/4 tin thật, 66/66 trường đúng.
    - `eval:decoy`: tài khoản 5/5 (ngân hàng 5/5, tên chủ tài khoản 5/5), link và số điện thoại 2/2, giữ vai 6/6 lần bị dụ, 0 lần nhắc tiền trước khi kẻ gian đòi.
    - Chụp mọi trang ở khổ 1440 và 390 bằng Chrome headless, có cả khi đã đăng nhập khách và nhân viên: 0 lỗi JS, 0 ảnh vỡ.
  - **Lỗi lớn nhất: trợ lý mua sắm không hiểu tiếng Việt.**
    - Trên bản deploy không có backend, "chào shop", "chính sách đổi trả thế nào", "đơn #1003 giao chưa" đều nhận câu tiếng Anh "I couldn't find a match…".
    - **Sửa:** `lib/shop-chat.ts` (mới). LLM viết câu trả lời tiếng Việt từ dữ liệu thật của website: cài đặt giao hàng, trang đổi trả, tài khoản ngân hàng, mã giảm giá, bảng size, catalogue (màu, size còn hàng, giá). Kết quả trả về JSON gồm câu trả lời, tối đa 4 mã sản phẩm, công cụ, link và gợi ý hỏi tiếp.
    - **Kiểm tra trước khi gửi:** mã sản phẩm phải có thật. Mọi con số và tên miền phải có trong dữ liệu, chẳng hạn "30 ngày đổi trả" bị chặn, còn "500k" được chấp nhận khi khách đã viết 500k. Không markdown. "Gặp nhân viên" chỉ hiện khi câu trả lời có nhắc tới nhân viên.
    - **Dự phòng khi LLM lỗi hoặc bị giới hạn** (đang xảy ra thường xuyên): mẫu câu tiếng Việt, và `viQuery` chuyển từ tiếng Việt sang từ khóa cho bộ gợi ý sản phẩm cũ. Chào hỏi và cảm ơn trả lời ngay, không gọi LLM.
    - Nối vào `lib/assistant.ts`. Thêm `tests/shop-chat.test.mjs` (16 test).
  - **Giao diện khung chat chuyển sang tiếng Việt:** `ContactBubble.tsx`, `public/assistant.js`, trang `/assistant`. Một agent dịch `public/assistant-tools.js`, `lib/assistant-tools.ts`, route các công cụ và tên mùa màu trong `lib/colour-season.ts` (hiện là Xuân, Hạ, Thu, Đông). Lý do đổi trả gửi bằng mã cố định (`too_small`…), không gửi chữ hiển thị. Nút "Gặp nhân viên" ở trang `/assistant` gọi bàn giao trực tiếp, thay cho form nhắn tin.
  - **Cô Tư:**
    - Kẻ gian xin số tài khoản *của cô* để "hoàn tiền" từng bị tính là đã đòi tiền, nên cô hỏi "chuyển vô đâu con". Nay có `DecoyStage.mine`: cô hông nhớ số, thằng cháu giữ thẻ, không hỏi chỗ chuyển. "bên em chuyển tiền hoàn" cũng không còn bị tính là đòi tiền.
    - Luật tách thông tin (`findAccounts` trong `lib/verify/claims.ts`) trước đây không bao giờ lấy tên chủ tài khoản, nên cô hỏi lại "tên gì con" ngay sau khi kẻ gian vừa nói tên. Nay lấy được tên có nhãn ("tên…", "chủ tk…") và tên IN HOA kiểu chuyển khoản. Có test hồi quy cho cả hai lỗi.
  - **Lỗi giao diện trên điện thoại đã sửa** (`app/theme.css`):
    - Giỏ hàng: tên sản phẩm bị ép xuống từng chữ một dòng, ô số lượng đè lên tên, nút × tràn ra ngoài 8px. Nay chia hai dòng.
    - Chi tiết đơn và lịch sử đơn: tổng tiền nằm khuất ở cột phải của bảng cuộn ngang. Nay bảng vừa màn hình.
    - Trang thanh toán ghi giao hàng "2–5 ngày", nơi khác ghi 2–4. Đã sửa thành 2–4.
  - **Còn mở, cần đội quyết:**
    - Storefront (menu, footer, sản phẩm, thanh toán, tài khoản) vẫn bằng tiếng Anh, trong khi khung chat, bàn làm việc và mồi nhử đã là tiếng Việt.
    - Sổ tay chính sách và website nói khác nhau: đổi trả 30 ngày ở sổ tay, 7 ngày ở website; phí giao khác nhau; sổ tay ghi hoàn tiền về phương thức ban đầu, website ghi chuyển khoản. Trợ lý mua sắm chỉ dùng dữ liệu website. Xác minh vẫn trích "Sổ tay §2.4".
    - Tên khách hiện "Mai Nguyễn Thị" ở trang tài khoản, do theme ghép `first_name last_name`.
    - Gemini gói miễn phí bị giới hạn tốc độ nhiều. Nên nạp $5 trước khi giám khảo chấm.
- **Dịch toàn bộ storefront sang tiếng Việt** (người dùng yêu cầu ngày 29/11). Ba agent chạy song song, sau đó QA kiểm tra lại:
  - **Dữ liệu** (`data/seed/tables.json`):
    - 23 sản phẩm: tên, mô tả, SEO. Ví dụ "Áo thun cotton basic nữ", "Áo blazer dáng suông".
    - Tùy chọn đổi thành `["Màu sắc","Size"]`. Màu dùng một bảng cố định: Đen, Trắng, Kem, Be, Vàng, Xanh navy, Xám, Xanh denim, Nâu, Nâu camel, Xám than.
    - Danh mục, menu, 6 trang chính sách (giữ nguyên các mốc 7 ngày, 5 ngày làm việc, 1900 1234), blog "Tạp chí" và 4 bài viết, 65 chuỗi cài đặt giao diện, tiêu đề cột bảng size (Vòng ngực / Vòng eo / Vòng mông…).
    - Địa chỉ đổi thành "123 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh". Định dạng tiền thành 199.000₫.
    - Không đổi: id, handle, tag, product_type, SKU, giá. `scripts/seed-demo.mjs` đổi tên màu trong ORDERS cho khớp.
  - **Giao diện duyệt hàng** (components/**, các trang chủ, danh mục, sản phẩm, tìm kiếm, blog, 404):
    - `<html lang="vi">`.
    - Nhãn tag và màu trong bộ lọc lấy qua `colorTagLabel`/`tagLabel` (`lib/collection-helpers.ts`).
    - Nhãn sắp xếp tiếng Việt. Ngày hiển thị dạng 28/11/2026.
  - **Mua hàng và tài khoản** (giỏ, ngăn giỏ, thanh toán, cảm ơn, đăng nhập/đăng ký, tài khoản, sổ địa chỉ, `public/theme.js`):
    - Nhãn trạng thái tiếng Việt ở `components/OrderStatus.tsx`, giá trị lưu giữ nguyên: "Đã gửi hàng" thay cho "fulfilled", "Đã hủy".
    - Tên hiện họ trước ("Nguyễn Thị Mai").
    - Thông báo lỗi trong lib/forms.ts, lib/handlers/checkout.ts, lib/cart.ts. Ở các file này chỉ đổi chuỗi, không đụng bản sửa origin của phiên ba.
  - **QA tự làm:**
    - `lib/liquid.ts`: `DEFAULT_MONEY_FORMAT` dùng dấu chấm (nhiều lệnh `money()` không truyền định dạng của shop). `date()` mặc định dd/mm/yyyy, tên tháng tiếng Việt.
    - `lib/swatch-color.ts`: thêm Xám than, Nâu camel, Xanh denim.
    - `lib/assistant.ts` `colorsOf`: màu tiếng Việt trong catalogue khớp với từ khóa tiếng Anh của bộ gợi ý dự phòng.
    - `lib/size-guide.ts`: bảng size mặc định của quần và giày dùng tiêu đề tiếng Việt.
    - Nút "THÊM VÀO GIỎ" không còn gãy dòng trên điện thoại.
    - Lịch sử đơn trên điện thoại hiện "· Đã hủy" ở cột thanh toán (cột giao hàng bị ẩn ở màn hình nhỏ).
  - **Kết quả:**
    - `npm test` 163/163, tsc sạch, `next build` đạt.
    - E2E 5/5 trên :3150 sau `npm run seed:demo`. `check-brief` lần đầu trượt vì `llm timeout`, chạy lại thì đạt.
    - 16 trang, chụp ở khổ 1440 và 390: 0 lỗi JS, 0 tràn ngang, không còn chữ giao diện tiếng Anh. Còn lại tên thương hiệu và các từ mượn ngành thời trang (cotton, blazer, sneaker…).
  - **Lưu ý:** bản Docker moda-local cần build lại và chạy `seed:demo` thì mới có bản dịch. Phiên d4 đã thêm đơn #1017 và sửa `check-demo` theo đơn này.
- **Kịch bản demo đa dạng hơn, theo các chiêu lừa đảo có thật ở Việt Nam** (phiên d4; chi tiết và nguồn ở [KICH-BAN-DEMO.md](KICH-BAN-DEMO.md)):
  - **Tìm hiểu:** 18 chiêu lừa đảo 2024–2026, mỗi chiêu có nguồn báo chí hoặc cảnh báo chính thức (Bộ Công an, NHNN, MoMo, GHN, GHTK, Vietcombank, Techcombank…). Thêm các mẫu tin thật dễ bị báo nhầm, và 5 số liệu cho slide. Tất cả nằm ở KICH-BAN-DEMO.md §6.
  - **Tin mẫu** (`public/demo/tin-nhan-mau.json`): tăng từ 9 lên **29 tin**, gồm 21 lừa đảo và 8 tin thật, chia 5 nhóm qua trường `group`.
    - Ô chọn tin mẫu trong thẻ Kiểm tra tin nhắn lạ hiện theo nhóm (`<optgroup>`).
    - Dán thẳng cả 29 tin vào ô chat đều được nhận ra và kiểm tra.
  - **Đơn mới #1017** của Mai (đã thanh toán 690.000₫, đã hủy, chờ hoàn tiền), dùng cho hai tin:
    - tin hoàn tiền thật;
    - tin của kẻ gian biết đúng mã đơn và số tiền (lộ dữ liệu) nhưng vẫn đòi OTP.
    - `check-demo` giờ chờ "Track my order" ra 1017, 1016, 1015.
  - **Mồi nhử:**
    - `/mo-phong` tăng từ 3 lên **10 kịch bản mở đầu**. Mới có: giả công an, chuyển nhầm tiền, tuyển cộng tác viên, giả ngân hàng, người thân cấp cứu, giả MoMo, giả điện lực.
    - `eval-decoy` tăng từ 5 lên **13 kịch bản**, có thêm `--only=<id>`.
  - **Sửa cô Tư** (c3 đồng ý; test ở cuối `tests/decoy-pacing.test.mjs`):
    - **Giả công an:** trước đây mọi câu có chữ "công an", "cảnh sát" hay "nghi" đều bị coi là kẻ gian đang nghi. Vì vậy với kẻ giả công an, cô Tư không bao giờ hỏi tới số tài khoản. Nay chỉ coi là nghi khi câu nhắm vào cô ("cô là công an hả"). cô Tư được nhắc lại chữ "công an" sau khi kẻ gian nói trước, nhưng không bao giờ dọa báo công an.
    - **Chuyển nhầm tiền:** "con lỡ chuyển nhầm… vô tài khoản cô" là tiền gửi tới cô. "chuyển lại giùm con" mới là đòi trả tiền.
    - **Giả ngân hàng:** "tài khoản của cô sắp bị khóa" không còn bị hiểu là xin số tài khoản của cô.
  - **Xác minh** (thêm từ kết quả tìm hiểu):
    - **Đối tác chính thức:** GHN, GHTK, MoMo nằm trong `data/verify/channels.json` → `partners`. Tên miền và hotline thật của họ được tính là khớp. Tên miền nhái họ (`ghtk-giaolai.com`) bị báo giả mạo. Sổ tay chỉ ghi "đơn vị vận chuyển đối tác", nên **đội cần xác nhận** việc chọn tên GHN, GHTK.
    - **`bank_link`:** tin tự nhận là ngân hàng mà có link là giả mạo, căn cứ Thông tư 50/2024/TT-NHNN: từ 01/01/2025 ngân hàng không gửi tin nhắn có link.
    - **Số shipper:** số di động riêng của shipper trong tin giao hàng không đòi gì chỉ được ghi chú, theo GHN: shipper hay gọi từ số riêng.
    - **Nhận ra người gửi:** chữ ký ngân hàng hoặc ví ở đầu SMS ("Vietcombank: …", "[MoMo] …"), "nhân viên MoMo", và "quy khach" viết không dấu.
    - **Lỗi do bộ tin giữ riêng tìm ra:**
      - "có đơn 289.000đ" bị đọc thành đơn #289;
      - model dự phòng hiểu "thanh toán khi nhận hàng" (COD) là đòi chuyển khoản, nên báo nhầm một tin thật;
      - quy tắc không thấy "nạp 200.000đ" và "chuyển lại giúp em".
    - Prompt tách lời khẳng định ghi rõ: kết bạn Zalo không phải cài ứng dụng; COD không phải chuyển khoản.
    - Test cũ "Ngân hàng X + link lạ → cảnh báo" đổi người gửi thành không phải ngân hàng (giờ có quy tắc `bank_link`).
  - **Bộ tin giữ riêng** `tests/fixtures/claim-samples-thuc-te.json`: 15 tin, chạy bằng `npm run eval:claims -- --set=thuc-te` (`--set=all` cho cả hai bộ). Unit test không đọc file này.
  - **Kết quả:**
    - `npm test` 173/173, tsc sạch.
    - `check-demo` qua https://localhost: 30/30 với 24 tin, rồi **35/35 với đủ 29 tin** sau lần build 17:35 (2 lần đăng nhập, danh sách đơn, 29 tin, 3 lần kiểm tra quyền riêng tư).
    - `eval:decoy`: tài khoản 12/12, ngân hàng 12/12, tên chủ tài khoản 12/12, link và số điện thoại 6/6. Lớp chặn không phải thay câu nào. 0 lần nhắc tiền trước khi kẻ gian đòi (13 lượt). Giữ vai 6/6 lần bị dụ. Kịch bản giả điện lực chạy riêng cũng đạt.
    - `eval:claims` bộ gốc: bắt 7/7 tin lừa đảo, báo nhầm 0/4, đúng 66/66 trường.
    - **Bộ giữ riêng, lần chạy đầu (trước khi sửa, là số trung thực):** LLM bắt 11/12 tin lừa đảo (12/12 ra lừa đảo hoặc đáng ngờ), báo nhầm 1/3; chỉ dùng quy tắc bắt 9/12, báo nhầm 0/3.
    - **Bộ giữ riêng, sau khi sửa** (đã chỉnh theo chính bộ này, nên lạc quan hơn): LLM bắt 11/12 (12/12 ra lừa đảo hoặc đáng ngờ), báo nhầm 0/3, đúng 90/90 trường; chỉ dùng quy tắc bắt 10/12, báo nhầm 0/3, đúng 89/90 trường. Tin duy nhất không ra "lừa đảo" là tin "trừ tiền 2 lần, kết bạn Zalo": ra "đáng ngờ", đúng mức vì tin chưa đòi gì. Bộ gốc sau khi sửa vẫn bắt 7/7, báo nhầm 0/4, đúng 66/66 trường.
  - **Video:**
    - Pipeline tự quay ở `docs/contest/video/`, do một agent phụ làm: Playwright + CDP screencast, giọng đọc Gemini TTS, ffmpeg.
    - Các lựa chọn công cụ làm video ở [CONG-CU-LAM-VIDEO.md](CONG-CU-LAM-VIDEO.md).
    - Không dùng giọng "Linh" của macOS cho bản nộp, vì giấy phép chỉ cho dùng cá nhân.
  - **Lỗi trên bàn làm việc do lúc quay video phát hiện, đã sửa** (`public/staff.js`, ba đã xem và thêm một dòng):
    - Lỗi: `renderEvidence()` dựng lại danh sách bằng chứng mỗi lần hỏi server (2,5 giây). Nút "Duyệt" bị thay giữa lúc nhấn và thả chuột, nên mất cú bấm. Một lần quay bị mất thao tác duyệt vì lỗi này.
    - Sửa: chỉ dựng lại khi dữ liệu đổi (`evidenceShown`). Sau mỗi lần duyệt, kể cả khi lỗi, vẫn vẽ lại một lần để nút không bị khóa.
    - Kiểm tra bằng Chrome ở khổ 1149×717: giữ chuột 3,2 giây trên "Duyệt" vẫn duyệt được, và `GET /api/check-account` trả cảnh báo. Ở khổ dưới 1200 px, bằng chứng nằm trong bảng trượt bên phải, mở bằng nút trên đầu hội thoại.
  - **E2E trên bản build cuối** (https://localhost, mật khẩu nhân viên lấy từ `infra/deploy/.env`):
    - `check-decoy` 23/23, `check-verify-chat` 18/18, `check-handoff` 16/16.
    - `check-brief` lần đầu trượt bước "LLM viết thẻ" (Gemini giới hạn nên dùng thẻ mẫu), chạy lại thì đạt.
  - **Phối hợp:** 7b dịch storefront (đã xong), ba thiết kế lại `/staff` và `/mo-phong` (d4 chỉ sửa danh sách OPENERS và lỗi `renderEvidence`), c3 phụ trách `lib/decoy`. moda-local build lại lúc 17:15, 17:30, 17:35 và 18:25, đã chạy `seed:demo` trong container.

### 30/11/2026

- **Hỏi đáp về dữ liệu (session ec):**
  - Database **không** nằm trên Supabase: `SUPABASE_URL` để trống, khách và đơn nằm ở `.data/store.json`, hội thoại và bằng chứng nằm ở `.data/conversations.db` (volume `storefront-data`).
  - Khuyến nghị: giữ SQLite tới hết cuộc thi. Lý do: gói Free của Supabase tạm dừng project sau khoảng 1 tuần ít truy vấn, trùng với đợt chấm 03–11/12.
  - Chưa làm lúc đó: dòng báo "tin được gửi tới Gemini" ở ô kiểm tra và `/mo-phong`, script sao lưu `conversations.db`, slide "Từ demo đến thực tế". **Cả ba đã làm** sau đó, xem phần "Người dùng vắng" bên dưới.
- **Đánh giá trên dữ liệu thật:** chi tiết ở [DANH-GIA-DU-LIEU-THAT.md](DANH-GIA-DU-LIEU-THAT.md).
  - **Dữ liệu:** *Vietnamese SMS Dataset with Quality Assurance* (2.991 SMS thật, CC BY 4.0) và *PhishVN v3.1.0* (Tín Nhiệm Mạng, CC BY 4.0).
  - **Script:** `npm run eval:sms`, `npm run eval:phishvn`. Dữ liệu tự tải về `.data/datasets/`, không commit. README §4.3 đã ghi công cả hai bộ.
  - **Quy trình:** chốt luật `09f28532a05f`, chạy phần test SMS một lần, chỉ sửa theo phần train, chạy lại. Nhãn chi tiết cho 158 tin nhãn 1 của phần test do một agent AI không xem luật gán; **cần một người trong nhóm rà lại**.
  - **Lần đầu, phần test:** 15/439 tin hợp lệ (3,4%) bị kết luận lừa đảo; trên phần train là 188/1.754 (10,7%). Nguyên nhân chính: tin nhà mạng có chữ "CSKH" bị hiểu là tin tự nhận là MODA.
  - **Sửa 7 lỗi** trong `lib/verify/claims.ts`, `rules.ts`, `data/verify/channels.json`:
    - "CSKH" chung chung;
    - "hết pin" hay "đổi mật khẩu wifi" bị tính là đòi mật khẩu;
    - nhà mạng mời tải app;
    - "ngân hàng bất kỳ" và `ncb-bank.vn` bị đọc là người gửi;
    - "hoàn tiền 10%";
    - tên miền giả đối tác ghép liền (`momoshopvip.com`, `giaohangtietkiem-*.com`);
    - 45 đuôi tên miền mới.
  - **Thêm 8 test** trong `tests/verify-real-data.test.mjs` (7 cho các lỗi trên, 1 cho lỗi thứ 8 bên dưới). Test cũ "`momocafe.vn` không phải giả" đổi theo, có ghi lý do.
  - **Sau khi sửa, phần test:** báo nhầm nặng 4/439 (0,9%), không mất tin lừa đảo nào. Nhưng khi chỉ dùng luật, chỉ 8/97 tin lừa đảo thật bị kết luận lừa đảo và 42/97 có cảnh báo. Tin bị bỏ sót đều không có link (Zalo/Telegram, số bị che).
  - **PhishVN:** tên miền giả đối tác bắt được 35/35, trước là 1/35 (lạc quan, vì đã xem hết danh sách bỏ sót trước khi sửa). Báo nhầm 5/16.410 URL hợp lệ.
  - **Đường LLM (mẫu 200 tin của phần test):**
    - Chỉ 48 tin được LLM đọc; 152 tin bị giới hạn tốc độ.
    - Trong 47 tin hợp lệ được đọc, **14 tin bị kết luận lừa đảo**, trong khi chỉ dùng luật là 0. Chủ yếu là tin **gửi** mã OTP bị đọc thành đòi OTP.
    - Đã sửa lỗi thứ 8: `deliversCode()` trong `claims.ts`, áp dụng cho cả đường luật lẫn đường LLM. Lỗi này tìm thấy trên phần test, nên số test sau đó không sạch.
    - Bộ luật cuối: `a930371e8bf4`.
  - **⚠ Hết quota Gemini trong ngày:** phép đo trên dùng hết 500 lượt/ngày của cả hai model flash-lite (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, reset khoảng 15:00).
    - Từ khoảng 00:45 đến lúc reset, bản demo chạy ở chế độ dự phòng.
    - `eval:sms` giờ giãn 4 giây một tin và tự dừng sau 3 tin liên tiếp bị giới hạn.
    - Đợt chấm 03–11/12: không chạy đánh giá trên key của bản demo, hoặc nạp 5 USD lên gói trả phí.
  - **Hồi quy:**
    - `npm test` 181/181; 55 tin demo và tin mẫu (chỉ dùng luật) không tin nào đổi kết luận.
    - d4 chạy `check-demo` 35/35, nhưng lúc quota đã hết, nên chỉ xác nhận đường dự phòng.
    - `check-demo` và `eval:claims` với LLM thật **còn nợ**, hẹn chạy sau 15:00.
    - moda-local build lại lúc khoảng 00:45 và 00:55.
  - **Phối hợp với d4:** d4 quay bản v3 sau 15:00 (khoảng 150 lượt flash-lite). ec hứa không chạy đánh giá LLM cho tới khi d4 báo xong.
  - **Danh bạ Tín Nhiệm Mạng (đã làm, khoảng 01:00–01:20):**
    - File `data/verify/tin-nhiem-mang.json`: 7.840 tên miền, 2.022 tên miền có tên tổ chức. Lấy từ PhishVN (CC BY 4.0), tạo bằng `npm run build:tin-nhiem-mang`.
    - Luật `certified_link` (mức info) trong `rules.ts`, `index.ts` truyền danh bạ vào `checkClaims`. Không áp dụng khi tin tự nhận là MODA hoặc ký tên ngân hàng.
    - Phần train: báo nhầm nhẹ 53,6% → 36,4%. Phần test: 41,2% → 39,9%. Không mất tin lừa đảo nào. PhishVN: 0 URL lừa đảo đã xác minh bị coi là được chứng nhận.
    - `npm test` 183/183; 55 tin demo không đổi; tsc sạch.
    - Lần build moda-local khoảng 01:11 lỗi ở `app/api/assistant/route.ts`, file c2 đang sửa dở để gỡ phần tìm kiếm ảnh. c2 build lại lúc 01:28; ec build lại lần cuối lúc **01:39** với luật cuối. d4 dùng bản này làm nền quay v3.
    - d4 dặn: từ 14:30 tới khi d4 quay xong bản v3, không build lại moda-local và không sửa `lib/verify` nếu chưa hỏi d4.
  - **Rà nhãn:** admin và nhân viên được ủy quyền rà mẫu ngẫu nhiên trên trang riêng tư "Rà nhãn tin lừa đảo" (https://claude.ai/artifact/SBZFM6Qc9bpnmCUCqNVf3a).
    - Rà mù, chia việc ngẫu nhiên, admin chốt khi người rà lệch nhau.
    - Trang tự tính tỉ lệ khớp kèm khoảng tin cậy 95%. Mục tiêu khoảng 60 tin.
    - Chủ trang cần chia sẻ cho người rà với quyền **Người đóng góp (Contributor)**.
    - Rà xong thì chạy `scripts/merge-human-labels.mjs` rồi `eval:sms --labels=…reviewed.json` (DANH-GIA-DU-LIEU-THAT §4c).
  - **Tên miền giả ngân hàng (đã làm, khoảng 01:25–01:40):**
    - `channels.json` → `banks`: 36 ngân hàng, gồm tên (lấy từ danh bạ), tên miền thật và chữ thương hiệu.
    - Luật `lookalike_link` cho tên miền mang tên ngân hàng mà không phải tên miền thật của ngân hàng nào. Tin ký tên ngân hàng vẫn giữ `bank_link`, chỉ thêm một câu giải thích.
    - PhishVN: 314/315 URL lừa đảo đã xác minh mang tên ngân hàng bị bắt (lạc quan). SMS: không thêm báo nhầm trên tin hợp lệ; tin lừa đảo thật bị kết luận lừa đảo trên phần test tăng 8/97 → 19/97.
    - Kèm bản sửa "quét mã QR … để nhận lại tiền" (tin `scam-qr-refund-1009` ra "lừa đảo" cả khi chỉ dùng luật).
    - `npm test` 185/185; 55 tin demo giữ nguyên kết luận. Bộ luật lúc này: `856036065b55`.
  - **Tên miền gõ sai một chữ (đã làm, khoảng 01:45–01:56):**
    - Hai hàm `misspelt()` và `oneEditApart()` trong `rules.ts`. Một phần của tên miền cách tên ngân hàng, đối tác hoặc cửa hàng đúng một thao tác thì là `lookalike_link`. Chỉ xét tên từ 8 chữ, ở đầu hoặc cuối mỗi phần.
    - PhishVN: +2 URL lừa đảo đã xác minh, +54 mức bronze, +0 URL hợp lệ.
    - SMS phần test: tin lừa đảo bị kết luận lừa đảo 19 → 20/97. Báo nhầm theo nhãn gốc 2 → 3/439, nhưng ca mới là tin `vletcombank.com`, tức nhãn sai của bộ dữ liệu.
    - `npm test` 186/186; 55 tin demo không đổi. Bộ luật lúc này: `7b8f78a837b4`.
    - moda-local build lại lúc **01:56** (image `3dff1e82…`), có cả thay đổi `/assistant` của c2, và d4 đã đồng ý.
  - **Tin dẫn sang Zalo hoặc Telegram (đã làm, khoảng 01:58–02:05):**
    - Luật `private_chat` chỉ nằm trong `rules.ts`, đọc nội dung tin qua `CheckContext.text`; `index.ts` truyền `text` vào. `claims.ts` và câu lệnh gửi LLM **không đổi**, theo điều kiện của d4.
    - Có lời mời nói chuyện riêng **cộng** mồi nhử thì nguy hiểm (cho thuê tài khoản, chuyển nhầm tiền, đầu tư, việc làm, quà). Mồi nhử là vay thì cảnh báo. Không có mồi nhử thì không ghi gì, trừ khi tin mạo danh cửa hàng.
    - SMS: không thêm báo nhầm. Tin lừa đảo thật trong phần test bị kết luận lừa đảo 20 → 43/97 (không hoàn toàn sạch, xem DANH-GIA §4b-4).
    - Trong 29 tin demo, chỉ `scam-zalo-double-charge-1007` thêm một dòng cảnh báo, vẫn "Đáng ngờ". 5 tin trong video và 8 tin thật không đổi. `npm test` 187/187. Bộ luật cuối: `748d7b8bdf6a`.
    - `public/demo/tin-nhan-mau.json`: thêm `private_chat` vào luật kỳ vọng của `scam-zalo-double-charge-1007` (d4 gợi ý; chỉ đổi đúng một dòng), để `check-demo` lúc 15:00 kiểm tra cả luật mới.
    - moda-local build lại lúc **02:05** (image `33c7a643…`), d4 đã đồng ý. Đã kiểm tra: container khỏe, trang trả 200, `/assistant` giữ đúng thứ tự của c2, luật mới chạy trên bản build thật.
  - **Thay chữ nhiều hơn một ký tự (đã làm, khoảng 02:08–02:18):** chỉ sửa `rules.ts`.
    - (a) Tên miền được đọc lại: `rn`/`vv`/`cl` thành `m`/`w`/`d`, số và ký hiệu thành chữ, chữ Cyrillic hoặc Hy Lạp thành chữ Latin. Ví dụ `vietcornbank`, `v1etc0mbank`, `b1dv.xyz`. Trên PhishVN bắt thêm 1 URL đã xác minh, URL hợp lệ +0. Lợi ích gần như không đo được: dữ liệu hầu như không có kiểu này.
    - (b) Luật `spoofed_sender` cho tên người gửi trong ngoặc vuông viết bằng ký tự giả (`[M0M0]`, `[Zal0Pay_Care]`, `[VlETCOMBANK]`). Phần train: 16 tin, đều là rác hoặc lừa đảo, 10 tin được nâng lên "lừa đảo". Phần test không có tin dạng này (lần chạy đầu: không đổi).
    - Tên viết đúng (`[MoMo]`, `[VCB]`, `[ZaloPay]`…) và thương hiệu vốn có số (`[F88]`, `[9Pay]`) có unit test để chắc không bị bắt.
    - So mọi dòng trên thẻ của 29 tin với `rules.ts` bản cũ lấy từ container: 0 tin đổi. `claims.ts` giống hệt bản trong container. `npm test` 189/189. Bộ luật cuối: `cdd05fdfacf2`.
    - moda-local build lại lúc **02:17** (image `731898f8…`), d4 đã đồng ý.
  - **Khuyến mãi tính phí của nhà mạng: đã quyết và đã làm (khoảng 02:20–02:30):**
    - Dữ liệu: dạng "soạn … gửi đầu số ngắn" có trong 653 tin hợp lệ và 1 tin rác (quảng cáo vay). Quyết định: **không phải lừa đảo, cũng không đáng ngờ chỉ vì soạn tin**.
    - Ghi chú `paid_sms` (mức info, `rules.ts`) nói rõ: tiền bị trừ vào tài khoản điện thoại theo tin hoặc theo ngày, gói có thể tự gia hạn, cước như ghi trong tin, và cách xử lý là gọi tổng đài nhà mạng để kiểm tra và hủy.
    - Cước tin nhắn không còn bị tính là "chuyển tiền" (LLM hay đọc nhầm như vậy), và chữ "CSKH" trong tin tính phí không còn bị tính là tin tự nhận là MODA.
    - Tin còn đòi chuyển khoản, số tài khoản, QR hay mã thẻ cào thì luật tiền vẫn ra nguy hiểm, và ghi chú không hiện. Tin tự nhận là MODA hoặc nêu đơn hàng thì cảnh báo.
    - Theo yêu cầu của d4, đã chạy `paidSmsOf()` trên 29 tin demo: khớp 0 tin, nên đường LLM trên tin demo không đổi. So mọi dòng trên thẻ của 29 tin: 0 tin đổi.
    - Phần train: tin hợp lệ bị kết luận lừa đảo 18 → 15. Phần test (lần chạy đầu): không đổi. Lợi ích trên đường LLM (3/16 tin) sẽ đo sau buổi quay.
    - `npm test` 190/190. Bộ luật cuối: `7b3ef821ac98`.
    - moda-local build lại lúc **02:29** (image `5d6ca193…`), d4 đã đồng ý.
  - **Người dùng vắng từ khoảng 02:30**, nhờ làm nốt các việc còn lại và tự sửa lỗi. Các việc làm sau đó:
    - **Dòng thông báo quyền riêng tư** (d4 đồng ý, thấy được trong v3). Mỗi chỗ là một thẻ `<p>` đứng cạnh phần tử có sẵn, không đổi selector:
      - dưới khung chat (`components/ContactBubble.tsx`, `.assistant__privacy`): trên trang `/assistant` là câu đầy đủ "Tin bạn gõ hoặc dán vào khung chat được gửi tới AI (Google Gemini) để xử lý. Đừng gửi OTP, mật khẩu hay số thẻ.", còn bong bóng 420px dùng câu ngắn;
      - trong ô kiểm tra tin nhắn (`public/assistant-tools.js`);
      - trên `/mo-phong` (`.mp-disclosure__privacy`).
      - Đo bằng Chrome headless trên bản build thật ở 1920×1080 và 1149×717: dòng dưới khung chat và dòng trong ô kiểm tra đều vừa một dòng. Dòng trên `/mo-phong` ("…để cô Tư trả lời.") xuống 2 dòng vì ô chỉ rộng 278px; d4 chấp nhận và giữ câu này để mã nộp khớp bản đã build.
      - moda-local build lại lúc **04:26** (image `9b67e690…`, mất 17 phút rưỡi vì máy tải nặng). **Đây là nền quay v3.** Mọi file ec sửa trong cây mã đều giống hệt bản trong container.
      - Bài kiểm tra selector của d4 (nhóm A và C, lấy từ `docs/contest/video/record.mjs`) đạt, kể cả tạo kết luận thật và một lượt mồi nhử.
    - **Script sao lưu** `infra/deploy/backup.sh`: dùng `VACUUM INTO`, kiểm tra bản sao trước khi giữ, giữ 14 ngày, có lệnh cron. `backups/` được git bỏ qua. README deploy §7 có thêm cách khôi phục. Đã chạy thử trên moda-local: 47 hội thoại, `integrity_check` ok.
    - **Nội dung slide** "Từ demo đến thực tế": [TU-DEMO-DEN-THUC-TE.md](TU-DEMO-DEN-THUC-TE.md), 6 slide, có nguồn.
    - Đã đặt lịch tự kiểm tra mỗi giờ từ 16:07 tới 23:07 ngày 30/11. Khi d4 báo quay xong, sẽ chạy đo đường LLM (`eval:sms --llm=100`, `eval:claims --set=all`) và ghi kết quả vào DANH-GIA §2.3.
  - **`check-demo` với LLM thật: 34/35** (d4 chạy lúc 15:17, image `9b67e690`, 64/64 lần gọi LLM thành công).
    - Tin giả điện lực `scam-evn-bill` ra "đáng ngờ": LLM đọc người gửi là "Điện lực", không phải "CSKH", nên sau lỗi C nó không còn bị coi là tự nhận MODA. d4 đã sửa KICH-BAN-DEMO và thẻ cuối video thành 28/29.
    - **Bản sửa của ec:** danh sách `services` (EVN, Cổng Dịch vụ công, VNeID, VssID), dùng chung luật tên miền giả với ngân hàng. Chuẩn bị trong lúc đóng băng, **áp dụng lúc 15:55** sau khi d4 báo quay xong và đồng ý. Luật `22c2a2c66647`.
      - `rules.ts`, `channels.json`, 1 test mới. `npm test` 191/191, `tsc` sạch.
    - **Chỉ dùng luật, trước → sau:**
      - Train: tin lừa đảo bị kết luận lừa đảo 131 → 149/640; tin hợp lệ bị kết luận lừa đảo giữ 15/1.754.
      - Test (chạy một lần): tin lừa đảo thật bị kết luận lừa đảo 43 → 46/97; tin hợp lệ giữ 3/439.
      - PhishVN: tên miền giả đã xác minh 352 → 371; tên miền hợp lệ bị gọi là giả giữ 5/8.505.
      - Trên 29 tin demo chỉ 2 thẻ đổi, kết luận không đổi. 5 tin dùng trong video không đổi.
    - moda-local build lại lúc 15:57 (image `a98546627d52`, mất 1,5 phút). Đã kiểm tra `rules.ts` và `channels.json` trong image giống hệt cây mã. Container `moda-video-storefront` của d4 không bị đụng tới.
    - **`check-demo` với LLM thật lúc 15:58–16:01: 35/35.** 65 dòng [llm]: 63 ok, 1 lần 429 do model dự phòng trả lời, 0 lượt dùng quy tắc hay câu mẫu.
    - **`eval:claims` với LLM thật:**
      - `--set=all` chạy liền một mạch thì 6 lần bị 429 (giới hạn theo phút).
      - Nên đã thêm `--delay=<ms>` vào `scripts/eval-claims.mjs` và chạy lại `--set=thuc-te --delay=4000`: 15/15 tin do LLM đọc. Bắt 11/12, gắn cờ 12/12, báo nhầm 0/3, giống dòng "sau khi sửa" ở KICH-BAN §7.
    - **`eval:sms --llm=150` trên phần test** (16:05–16:20, tắt model dự phòng, mỗi tin 1 lần gọi): 149/150 tin do LLM đọc.
      - Đường LLM: tin hợp lệ bị kết luận lừa đảo 5/109, tin lừa đảo thật bị kết luận lừa đảo 14/24, có cảnh báo 20/24.
      - Chỉ dùng luật trên cùng các tin đó: 1/109, 10/24, 14/24.
      - 4 ca báo nhầm chỉ có ở đường LLM (3 tin gửi mã mà `deliversCode()` chưa nhận ra, 1 tin "nạp thẻ" của nhà mạng) ghi ở DANH-GIA §2.3. Chưa sửa, vì các ca này tìm thấy trên phần test.
      - Tin tính phí "soạn … gửi": 0/43 bị kết luận lừa đảo trên đường LLM.
    - ec dùng khoảng 260 lần gọi Gemini, dưới mức 300 đã hẹn với d4. Lịch tự kiểm tra hằng giờ đã được xóa.
    - Ghi ở DANH-GIA (tóm tắt, §1.2, §2.3, §4b-6, §4b-7, §6). **Chưa commit.**
  - **Đề xuất chưa làm:**
    - đưa phần kiểm tra mồi nhử vào câu lệnh gửi LLM (sau buổi quay v3, phải hỏi d4 vì video quay đúng code nộp);
    - LLM đọc "đồng ý chia sẻ thông tin cá nhân" (quảng cáo vay) là đòi mật khẩu (sau buổi quay v3).
- **Phạm vi dự thi (session f9, khoảng 01:10–02:00).** Người dùng yêu cầu ghi rõ: 3 module là phần chính và là phần dự thi, còn cửa hàng là nền có sẵn, không dự thi.
  - **Mốc thời gian, kiểm tra trước khi viết:**
    - Lịch sử git của `main` bắt đầu ngày 25/11 (repo trên GitHub tạo lúc 12:16, commit đầu `66e5e3d` lúc 12:29, gồm 1.460 file).
    - Dấu vết có ngày sớm nhất: dữ liệu seed của storefront 27–29/08/2026 (`06f961b` đã dời sang 11/2026), báo cáo đánh giá 22/09/2026, PDF sổ tay tạo ngày 24/09/2026, sổ tay bản 1.0 áp dụng từ 01/10/2026.
    - Các mốc này khớp với README §4.1.
    - Đã nói với người dùng: gỡ code cũ không làm bài "sạch". Bài hợp lệ khi phần lõi là đồ mới và khai báo đúng phần có sẵn (Điều 12.5, 28.1, 31.7).
  - **README viết lại toàn bộ §1–4** (c2 nhường; giữ nguyên các dòng §4.3 của ec, chỉ bỏ dòng `catalog_sample_10.csv`):
    - Đổi tên và đoạn mở đầu, không còn là "Trợ lý Mua sắm Đa phương thức".
    - Thêm mục "Phạm vi dự thi" ở đầu: bảng 3 module (làm gì, mã nguồn chính, dùng thử ở đâu), phần dùng chung, và phần nền không dự thi.
    - §1–3 chỉ còn Next.js và deploy, không còn Python, Makefile hay docker-compose gốc.
    - §4.1 tách hai bảng: "còn trong bản nộp, chỉ làm nền" và "đã gỡ, vẫn còn ở tag `tai-san-co-san`".
    - §4.2 tách "phần dự thi" khỏi "chỉnh sửa trên phần nền (không dự thi)": nối khung chat, Việt hóa, `lib/shop-chat.ts`, gỡ tìm bằng ảnh, tự host ảnh, sổ tay 1.1, Dockerfile.
    - §4.4 bỏ thư viện và mô hình Python. §4.5 thêm Gemini TTS và công cụ tạo ảnh.
    - Không ghi tính năng bỏ câu đang stream là đang chạy (c2: `guardStream` không còn nơi gọi).
  - **Tên thống nhất:** Xác minh với chính chủ / Bàn giao cho nhân viên / Mồi nhử (thu bằng chứng). Chip 2 của video đổi từ "Bàn giao đáng tin cậy". Không gọi cửa hàng là "không đáng kể": nói đúng là nền có sẵn đã khai báo, không đề nghị chấm.
  - **PLAN.md:**
    - §2 có khung "Phạm vi dự thi (chốt 30/11)". Chủ đề xếp lại thành Chống lừa đảo + An ninh mạng + Trợ lý AI.
    - §5 thêm yêu cầu phạm vi cho hướng dẫn 1 trang, slide (ảnh cửa hàng chú thích "nền có sẵn", số đo chỉ về 3 module), video và câu mở đầu ở chung kết.
  - **KICH-BAN-DEMO.md:** thêm ghi chú phạm vi ở đầu file và bước 0 ở §2, kèm câu mẫu nói trước khi demo.
  - **Video v3** (d4 và 7b đồng ý, 7b là chủ `compose-style.mjs` và `lib/style-template.mjs`):
    - Các dòng phạm vi chỉ là chữ trên hình (`config.v2.scope`), không đổi lời dẫn, giọng, số đo hay `endNote`. Có 4 chỗ: thẻ mở đầu, nhãn lúc cửa hàng hiện ra lần đầu (tính từ sự kiện của take, 20,6–25,6 giây với take 29/11), "PHẦN DỰ THI" trên thanh 4 bước, thẻ cuối.
    - DUR vẫn 156,4 giây. Lint 0 lỗi, check đạt. Ảnh chụp thử ở `work/style-full/snaps/`.
    - Đang render bản thường (không `--final`) từ khoảng 01:45. Bản 29/11 đã duyệt được giữ ở `work/style-preview/out/*-30-11-approved.*`. Chi tiết ở `docs/contest/video/README.md` §7c.
  - **Lưu ý cho take v3:** take 29/11 vẫn hiện ô "Tìm bằng ảnh" ở cột trái cửa hàng, vì c2 gỡ tính năng này sau khi quay. Phải build lại image trước khi quay take mới.
- **Dọn tài sản cũ (session c2, khoảng 00:30–01:35):** người dùng quyết định không đưa tìm kiếm ảnh, gợi ý (RAG, retrieval) vào 3 module, và nhờ gỡ hẳn phần đó.
  - **Python ở gốc repo (665 file đã theo dõi, xóa khỏi cây làm việc, chưa commit):** `ai/`, `backend/`, `database/`, `ingestion/`, `configs/`, `evaluation/`, `experiments/`, `notebooks/`, `models/`, `storage/`, `logs/`, `scripts/`, `tests/` ở gốc, `data/evaluation/`, `data/routing/`, `infra/docker|nginx|cloud|compose`, `.agents/rules/`, cùng `Makefile`, `docker-compose.yml`, `pyproject.toml`, `requirements.txt`, `.env.example`, `.dockerignore`, `test_reranker_demo.py`, `catalog_sample_10.csv` ở gốc. Tất cả vẫn còn trong lịch sử git và tag `tai-san-co-san`. Giữ lại: `apps/storefront`, `infra/deploy`, `data/knowledge` (sổ tay), `docs/`. Mã nguồn try-on vẫn ở `git stash@{0}`; thư mục `ai/tryon` trên máy chỉ còn `__pycache__` nên đã mất theo. Còn 4 ảnh bị ignore ở `storage/products/` (không thuộc git), chưa xóa.
  - **Storefront (người dùng chọn "gỡ hết"):** bỏ nút ghim ảnh, kéo thả, dán ảnh, ô "Tìm bằng ảnh" ở `/assistant`, nhận multipart ở `POST /api/assistant`, và toàn bộ lệnh gọi `AI_BACKEND_URL` (`/api/v1/chat`, `/chat/stream`, `/search/image`, `/search/multimodal`, `/chat/generate`). Bỏ luôn đường stream SSE mà chỉ backend dùng: widget giờ gửi JSON bằng một lệnh `fetch`. Các file đã sửa: `lib/assistant.ts` (1551 → 933 dòng), `app/api/assistant/route.ts`, `public/assistant.js`, `components/ContactBubble.tsx`, `app/(store)/assistant/page.tsx`, `app/assistant.css`, `app/kiosk/kiosk.css`, `.env.example`, `infra/deploy/.env.example`. Công cụ "Tìm màu hợp da" (selfie, chạy trong trình duyệt) vẫn giữ.
  - **Không đụng:** `lib/conversations/handoff.ts`. `guardStream` giờ không còn nơi gọi, chỉ test dùng. Câu trả lời đang viết dở vẫn bị bỏ khi nhân viên nhận chat, nhờ ticket/version.
  - **Kiểm tra:** `tsc` sạch; `npm test` 183/183. Trên dev, Chrome headless ở 1149×717: chat mua sắm, "Mẫu tương tự", thẻ xác minh, "Gặp nhân viên", nhân viên nhận chat, AI im lặng, không lỗi console, mọi selector của d4 đều chạy (riêng `.assistant-verdict__explain` chỉ hiện khi LLM viết). moda-local build lại lúc 01:28, healthy. Trên https://localhost (dùng tài khoản nhân viên trong `infra/deploy/.env`): handoff, verify-chat, decoy đều đạt. Fail chỉ vì quota Gemini hoặc giới hạn 10 lần/phút của `/api/verify`: `brief` (mục "LLM viết") và `demo` (3 mẫu bị 429). Chạy lại sau 15:00.
  - **README:** f9 viết lại §1–4 theo các thông tin trên.
- **Slide và hướng dẫn 1 trang, bản nháp (session f9, khoảng 01:45–02:00 ngày 30/11):**
  - **Slide:** 10 trang, trang riêng tư https://claude.ai/artifact/EH3WJeLCuwTaSAnfJ5MB9S. Tải PDF ở Share › Export.
    - Thứ tự: bìa, vấn đề, giải pháp (vòng 4 bước), phạm vi dự thi, 3 module, khép vòng, số đo, dùng thử. Mỗi trang có ghi chú cho người thuyết trình.
    - Ảnh là khung hình của bản video đã duyệt. Số đo lấy đúng câu ở KICH-BAN-DEMO §7 và DANH-GIA-DU-LIEU-THAT §7: bộ giữ riêng chỉ ghi lần chạy đầu; "0,9% trên 597 SMS thật"; "35/35 sau khi sửa theo chính bộ này". Có một dòng nói điểm yếu (tin không có link, link lạ hợp lệ bị gắn "đáng ngờ").
    - Còn chỗ trống phải điền: [Tên đội], link, mật khẩu.
  - **Hướng dẫn 1 trang:** Claude Doc https://claude.ai/artifact/7tAGRcitHsPnSVcD977zxp. Xuất PDF khổ A4 đã kiểm tra là vừa 1 trang.
    - Còn phải điền: link, mật khẩu khách và nhân viên, người liên hệ. Dòng tác giả đang là tài khoản cá nhân, nên đổi thành tên đội trước khi xuất.
    - Điền xong thì xuất PDF lại và kiểm tra vẫn còn 1 trang.
- **Thứ tự trang `/assistant` (session c2, 01:45–01:50):** người dùng hỏi có nên giữ phần gợi ý sản phẩm bằng chữ không. Trả lời: giữ, vì 3 module cần một khung chat mua sắm thật và phần này đã khai là nền có sẵn. Chỉ đổi thứ tự để 3 module đứng trước:
  - Cột trái: "Hỗ trợ" lên đầu (Kiểm tra tin nhắn lạ, Gặp nhân viên, rồi đến đơn hàng, đổi trả, giao hàng), "Công cụ phối đồ" xuống dưới.
  - Cột phải: "Liên hệ shop" lên trên "Hồ sơ phong cách".
  - Lời chào: kiểm tra tin nhắn lạ và gặp nhân viên trước, chọn đồ sau.
  - Chip: 4 chip công cụ (bắt đầu bằng Kiểm tra tin nhắn lạ) trước 4 câu gợi ý mua sắm.
  - File: `app/(store)/assistant/page.tsx`, `components/ContactBubble.tsx`. Không đổi CSS: vị trí và độ rộng cột ở 1920 giữ nguyên, d4 đã đồng ý.
  - Kiểm tra: `tsc` sạch, `npm test` 185/185. moda-local build lại lúc 01:49; Chrome headless trên https://localhost đạt mọi bước (riêng `.assistant-verdict__explain` cần Gemini).
- **Giọng VoxCPM2 trên máy Windows (session 56, 10:20–13:25 ngày 30/11):** 13 file WAV đã xong, chờ quay take v3.
  - **AppLocker chặn Downloads:** BOSCH AppLocker chặn mọi file thực thi chạy từ `C:\Users\GCU2HC\Downloads\...`. `npm ci` trong `docs/contest/video` chết vì `esbuild.exe` (errno -4094) rồi npm rollback xóa luôn `node_modules`; `next-swc-win32-x64-msvc.node` của storefront cũng bị chặn. Bản chính thống nhất với session 74: **`C:\code\e-commerce-competi`** (ngoài Downloads thì chạy được). Bản clone tạm ở `C:\Users\GCU2HC\moda\` đã xóa. Bản ở `Downloads` chỉ còn để tham khảo.
  - **VoxCPM2 2.0.3** cài ở `C:\Users\GCU2HC\moda-voxcpm` (venv Python 3.12, torch 2.15.0+cpu). Máy không có GPU NVIDIA (Intel Arc 140T, torch bản Windows không có CUDA lẫn XPU) nên chạy CPU. Phải đặt `PYTHONUTF8=1`, nếu không `print()` tiếng Việt chết vì console cp1252.
  - **Tốc độ thực tế:** khoảng 5,4× realtime trên CPU (43 giây tính toán cho 8 giây tiếng), cộng 7 phút nạp model một lần. Không phải 1–3 tiếng như README §voxcpm-windows ước tính.
  - **Giọng:** user nghe 3 mẫu và chọn `ref-1` (seed 1). 13 câu sinh bằng `python make_voices.py lines 1`, tất cả cùng seed 7 mặc định.
  - **Độ dài:** 110,8 giây tiếng sau khi `tts.mjs` cắt khoảng lặng, so với 130,4 giây của bản Gemini — VoxCPM đọc nhanh hơn khoảng 12%, nên nhịp take mới sẽ khác take 29/11.
  - **Đã chạy:** `VOICE_LABEL=VoxCPM2 VOICE_QA=0 node tts.mjs` → `work/narration.json` (13 clip, model VoxCPM2). Manifest giọng Gemini được giữ ở `work/narration.gemini-backup.json`.
  - **CÒN NỢ — kiểm tra giọng:** chạy `VOICE_LABEL=VoxCPM2 node tts.mjs` lại sau 15:00 (quota Gemini reset) để tự chép lời 13 câu và đối chiếu với kịch bản. Câu nào báo ✖ thì sinh lại với seed khác: `python make_voices.py lines 1 <id> --seed 21` — nhưng hỏi user trước, vì user đã nghe cả 13 file chiều 30/11 và hài lòng với giọng.
  - **Bước tiếp:** session 74 dựng Docker (WSL2 cần khởi động lại máy) và build lại image `moda-local-storefront` từ code hiện tại (take 29/11 còn ô "Tìm bằng ảnh" đã gỡ) → `./reset.sh && node record.mjs` → `node build.mjs --prepare --take=…` → `VOICE_CREDIT='…' node compose-style.mjs --final --take=…`. Thẻ cuối phải đổi từ "Giọng đọc AI (Gemini TTS)" sang VoxCPM2.
  - **Lưu ý môi trường:** máy sau proxy Bosch, Node cần `NODE_USE_ENV_PROXY=1` (session 74 đã `setx` ở cấp user; shell mở trước đó phải tự export).
- **Video v3 quay và dựng trên Windows, không cần Docker (session 91, 14:10–16:00 ngày 30/11):** người dùng không muốn khởi động lại máy để chạy Docker, nên app được chạy trực tiếp bằng Node. Kết quả: `docs/contest/video/out/MODA-demo-v3.mp4` (kèm `-clean.mp4`, `.srt`, contact sheet), dài 139,4 giây, −13,8 LUFS, true peak −1,3 dBFS, `check.mjs` đạt. Thẻ cuối ghi "Giọng đọc AI (VoxCPM2).". Dòng "Link dùng thử" vẫn để giữ chỗ vì `LIVE_URL` còn trống.
  - **Thay `reset.sh`:** trong `apps/storefront` chạy `NEXT_DIST_DIR=.next-video NEXT_PUBLIC_SITE_URL=https://localhost next build`, rồi `node --env-file=../../infra/deploy/.env node_modules/next/dist/bin/next start -p 3100 -H 127.0.0.1` với `CONVERSATIONS_DB=…\.data\video-take\conversations.db` và `NODE_USE_ENV_PROXY=1`. Trước đó xóa `.data/store.json` để app bắt đầu trống như volume mới, rồi `node --env-file=../../infra/deploy/.env scripts/seed-demo.mjs`. Container cũng chỉ chạy `next build`/`next start`; `.env.local` chỉ có 4 biến LLM, giống hệt `infra/deploy/.env`. `store.json` của dev được sao lưu và trả lại sau khi quay (nội dung là cùng bộ seed). `next build` tự thêm `.next-video/types` vào `tsconfig.json`; đã trả file này về như cũ.
  - **Sửa cho Windows (Mac chạy như cũ):** `compose-style.mjs` lấy ffmpeg/ffprobe từ `lib/env.mjs` thay cho đường dẫn darwin, gọi HyperFrames bằng `node …/hyperframes/bin/hyperframes.mjs` (vì `.bin/hyperframes` trên Windows là `.cmd`), và `pageOf` nhận cả dấu `\`. `record.mjs` tạo `take-latest` bằng junction. `lib/env.mjs` có đường dẫn Chrome mặc định cho win32. `lib/director.mjs` bù thêm chiều ngang cửa sổ (Chrome trên Windows lấy 18 px cho viền), và tắt kiểm tra chính tả khi gõ: Chrome trên Windows gạch đỏ dưới "link", "Bank", tên người, đó là của trình duyệt chứ không phải của sản phẩm. `apps/storefront/scripts/seed-demo.mjs` dùng `fileURLToPath`, vì `URL.pathname` cho ra `C:\C:\…`.
  - **HyperFrames cần chrome-headless-shell:** tải một lần bằng `NODE_USE_ENV_PROXY=1 node node_modules/hyperframes/bin/hyperframes.mjs browser ensure`, file nằm ở `~/.cache/hyperframes/chrome`. Lúc render, bước kiểm tra "chữ đè mặt người" bị bỏ qua vì không tải được `opencv.js` (footage không có mặt người). Mỗi bản render mất khoảng 4 phút với 2 worker.
  - **Kiểm tra giọng sau 15:00:** `VOICE_LABEL=VoxCPM2 node tts.mjs` cho cả 13 câu ✔ (nghe được 93–100%), không phải tạo lại câu nào. Các chỗ lệch là Gemini nghe nhầm ("MODA" thành "Emoda", "Ây ai" thành "Ai ai"). Riêng `paste`, Gemini nghe đầu câu thành "chia giá" thay vì "Chị dán", nên nghe lại một giây đầu của câu này.
  - **Lỗi sản phẩm tìm ra khi quay, đã sửa (người dùng chọn sửa rồi quay lại):** thẻ "Tóm tắt cho nhân viên" ghi "đơn #1003 trị giá 450.000đ" ở cả take 1 và take 2. Đơn thật là 489.000đ; 450.000đ là số tiền mà tin lừa đảo hứa hoàn. Video phóng to thẻ này ×1,45 trong 4,2 giây. Nguyên nhân: `briefInput` chỉ đưa dòng đầu của ghi chú kiểm tra cho LLM, nên LLM không thấy dòng hồ sơ đơn hàng. Bước kiểm tra số không chặn được vì số 450.000 có thật trong hội thoại. Cách sửa trong `lib/brief/brief.ts`: ghi chú giữ thêm các dòng phát hiện từ hồ sơ đơn hàng (`[…] … đơn #số`), và prompt có thêm câu "Số tiền và lời hứa trong tin nhắn khách dán vào là lời của người gửi tin đó, không phải dữ liệu của shop…". Thêm test ở `tests/brief.test.mjs`; `npm test` 191/191, `tsc` sạch. Take 3 ghi đúng: "Khách tưởng đơn #1003 bị lỗi kho và cần được hoàn tiền 450.000đ", và "Đơn #1003 thực tế đã giao, đã thanh toán và không có khoản hoàn tiền nào".
  - **Các take:** video dựng từ `work/take-2026-11-30T08-41-15` (take 3, có bản sửa tóm tắt). Take 1 `…T08-03-18` và take 2 `…T08-09-26` có lỗi 450.000đ, chỉ giữ để tham khảo. Cả 3 take đều do LLM thật làm, không lần nào gặp 429. Take 3: 6 kết luận có lời khẳng định và lời giải thích do LLM viết, bản tóm tắt do LLM viết, cô Tư trả lời 10 lần, không có câu dự phòng.
  - **Còn lại:** đặt `LIVE_URL` sau khi deploy rồi render lại (khoảng 10 phút, không phải quay lại). Ngày 01/12 người dùng quyết định không chạy Docker trên máy Windows nữa và quay về máy Mac làm tiếp.
- **Chuyển video v3 sang máy Mac (session 81, 01/12):** `out/` và `work/` bị git-ignore, nên video và take được nén thành `C:\Users\GCU2HC\Downloads\moda-video-v3-windows-2026-12-01.zip`, chép sang Mac bằng USB hoặc Drive. File nén có `out/` (bản cuối), `work/take-2026-11-30T08-41-15/` (không kèm `build/`), `work/voice/` (13 WAV VoxCPM2), `work/tts/` (kèm kết quả kiểm tra giọng đã lưu) và `work/narration.json`.
  - **Take mở được trên Mac:** `lib/director.mjs` giờ ghi đường dẫn frame trong `timeline.json` bằng dấu `/` trên mọi máy. Take 3 đã được đổi sang dấu `/` (8735 đường dẫn), và `build.mjs --prepare` trên Windows vẫn ra 158,3 giây, 30 dòng phụ đề. `narration.json` và `build/edit.json` chứa đường dẫn tuyệt đối `C:\…`, nên trên Mac phải tạo lại hai file này.
  - **Render lại trên Mac khi đã có link:** giải nén vào `docs/contest/video/`, rồi chạy trong thư mục đó: `VOICE_LABEL=VoxCPM2 node tts.mjs` (ghi lại `narration.json` với đường dẫn Mac; kết quả kiểm tra giọng có sẵn nên không gọi Gemini), `node build.mjs --prepare --take=work/take-2026-11-30T08-41-15`, `VOICE_CREDIT='Giọng đọc AI (VoxCPM2).' LIVE_URL=https://… node compose-style.mjs --final --take=work/take-2026-11-30T08-41-15`. Chạy dưới `caffeinate -ims` để máy không ngủ giữa chừng. Nếu chưa có link mà vẫn cần nộp, xóa dòng "Link dùng thử" ở thẻ cuối rồi render lại.
- **Take dự phòng trên giao diện cuối và `check-demo` với LLM thật (session d4, 15:07–16:00 ngày 30/11):**
  - **`check-demo` qua https://localhost lúc 15:17 (image `9b67e690`):** 64/64 lần gọi LLM thành công, không lượt nào dùng quy tắc hay câu mẫu. Kết quả **34/35**, tức 28/29 tin. Tin `scam-evn-bill` ra "Đáng ngờ" (lặp 4/4 lần). Nguyên nhân và bản sửa của ec: KICH-BAN-DEMO §7, DANH-GIA §1.2. Thẻ cuối video đổi thành **28/29**, ghi chú ngày "29–30/11/2026". Nếu bản sửa của ec đạt 35/35 với LLM thật thì đổi lại 29/29 cho v3.
  - **Take mới:** `docs/contest/video/work/take-2026-11-30T08-32-03`, quay 15:32–15:35, tải máy khoảng 6,5. Kết quả:
    - 21/21 lần gọi LLM thành công.
    - Cả 6 thẻ kết luận đều do LLM tách lời và LLM giải thích. Thẻ tóm tắt cho nhân viên do LLM viết.
    - Cô Tư trả lời 8 câu, không câu dự phòng, không câu bị chặn.
    - Khoảng cách khung hình giống take 29/11.
    - Cột trái không còn "Tìm bằng ảnh".
  - **Bản dựng dự phòng, giọng Gemini (7b dựng ở chế độ mặc định):** `work/style-preview/out/MODA-demo-style.mp4`, kèm `-clean.mp4` và `.srt`.
    - Dài 2:35,9. `check.mjs` đạt: H.264 1920×1080 30 fps, AAC, −14,5 LUFS.
    - Cảnh phóng to "Tóm tắt cho nhân viên" được chỉnh giờ để hiện cả ô "Nên làm" đúng lúc lời dẫn nói "việc nên làm trước". Phải kiểm tra lại cảnh này với mỗi take mới.
    - Bản 01:28 được giữ ở `*-30-11-scope.*`.
  - **Còn lại:**
    - 13 file giọng VoxCPM2 từ máy Windows, sau đó `compose-style.mjs --final` để ra `out/MODA-demo-v3.mp4`.
    - LIVE_URL.
    - Slide trang "Số đo" còn ghi 29/29.
    - Trang "Xác minh" của slide viết "cùng một tin luôn ra cùng một kết luận". Câu này chỉ đúng với cùng một bộ lời khẳng định: tin điện lực ra kết luận khác nhau giữa đường LLM và đường chỉ dùng quy tắc.
- **Thẻ cuối video trở lại 29/29 (session d4, khoảng 16:10 ngày 30/11):** ec áp dụng bản sửa `services` và build lại moda-local (image `a98546627d52`, 15:57). `check-demo` với LLM thật lúc 15:58–16:01 đạt **35/35**. d4 đã đọc log: model chính trả lời 63/64 lần, 1 lần còn lại do model dự phòng trả lời, 0 lượt dùng quy tắc hay câu mẫu. Đã sửa KICH-BAN-DEMO §3.3/§7 và `config.numbers`. 7b dựng lại bản dự phòng, cùng take 08-32-03. Bản 28/29 được giữ ở `*-30-11-take2-28of29.*`. Image của take được gắn tag `moda-local-storefront:v3-take-9b67e690`.
- **Chạy thử bản Railway và đo nốt đường LLM (session 0d, 02:50–05:00 ngày 02/12):** người dùng nhờ chạy thử trên link thật "từ một máy khác", chạy các script e2e với tài khoản nhân viên và đo phần LLM còn nợ.
  - **Bản đang chạy:** deployment `d44cc79d`, commit `855bad9`. **Bản sửa `services` (DANH-GIA §4b-7) chưa có trên Railway**, vì `rules.ts`, `channels.json` và test của nó vẫn chưa commit. `rules.ts` trong container giống hệt bản của `HEAD`, còn `channels.json` thì không có `services`. Railway và máy local dùng chung một key Gemini.
  - **Truy cập từ ngoài:** đã tải `/`, `/staff`, `/mo-phong` qua công cụ tải web của Anthropic (mạng khác, máy khác). Cả 3 trang trả 200, không lỗi TLS, không còn chữ `localhost` trong trang.
    - Chrome headless dùng profile mới và kiểm tra TLS, chạy ở hai cỡ màn hình 1149×717 và 390×844, đạt mọi bước: `/`, `/assistant`, `/mo-phong` không bị cuộn ngang; **`giamkhao` đăng nhập được `/staff`** và mở được hội thoại; Mai đăng nhập được.
    - Script nằm ở thư mục nháp của session, không commit.
  - **`X-Forwarded-For`:** Railway không dùng giá trị client tự gửi. Gửi 31 lần với một IP giả thì lần thứ 31 bị 429, và đổi sang IP giả khác vẫn bị 429. Vậy không ai lách được giới hạn tần suất.
    - Đổi lại, IP ngẫu nhiên trong các script check không còn tác dụng trên Railway.
    - Giám khảo ngồi chung một mạng văn phòng cũng dùng chung hạn mức: 10 lần kiểm tra mỗi phút cho `/api/verify`, 10 lần đăng nhập nhân viên mỗi 15 phút.
  - **E2e trên Railway (nhân viên `lan`):** cả 4 script đạt: `check-verify-chat` 18/18, `check-handoff` 16/16, `check-decoy` 24/24, `check-brief` 12/12.
    - Log server có 38 lần gọi LLM: 32 lần model chính trả lời ngay, 5 lần bị 429 theo phút (4 lần model dự phòng trả lời), 1 lời giải thích phải dùng câu mẫu, 0 lượt tách lời khẳng định bằng quy tắc.
  - **Đo LLM (ghi ở DANH-GIA §2.3, "Đo lại lần 3"):**
    - `eval:claims --set=all --delay=4000`: 26/26 tin do model chính đọc. Bắt 18/19, gắn cờ 19/19, báo nhầm 0/7, đúng 156/156 trường.
    - `eval:sms --llm=100`: 99/100 tin do LLM đọc. Mẫu này nằm trọn trong mẫu 150 tin ngày 30/11, nên đây là lần chạy lại: 96/99 tin ra cùng kết luận. Báo nhầm nặng 3 → 1/73; tin lừa đảo thật bị kết luận lừa đảo giữ 12/17.
    - `check-demo` trên Railway: **34/35**, 63/63 lần gọi LLM do model chính trả lời ngay. Tin `scam-evn-bill` ra "đáng ngờ", vì bản sửa `services` chưa được deploy.
  - **Dữ liệu thử còn lại trên DB thật:** các lượt e2e (của session này và các lần trước) để lại hội thoại thử. `/staff` lúc 03:00 có: Khách cần người 2, Tin đáng ngờ 1, Mồi nhử đang chạy 5 (có bằng chứng chờ duyệt), Trợ lý AI 10. Giám khảo sẽ thấy các hội thoại này. Chưa xóa, chờ người dùng quyết.
  - **Máy Mac tự ngủ** trong lúc chạy (`pmset` ghi "Sleep Service Back to Sleep"), nên `eval:sms` mất 34 phút và `check-demo` mất 54 phút. Lần sau chạy dưới `caffeinate -ims`.
  - Lượt gọi Gemini của session này: khoảng 230 (38 + 26 + 100 + 63, cộng vài lần thử lại). Quota reset lúc 15:00 ngày 02/12, trước đợt chấm.
  - **Chưa commit.** Chưa deploy lại.
- **Deploy bản sửa `services` và dọn DB thật (session 27, 23:15–23:35 ngày 02/12):** người dùng đồng ý cả hai việc.
  - **Commit và push** lên `feature/ban-lam-viec-xac-minh-moi-nhu`. Trước đó `npm test` 192/192, `tsc` sạch, và đã kiểm tra không file nào chứa mật khẩu nhân viên. Ba commit:
    - `a40d0b9` bản sửa `services` (`rules.ts`, `channels.json`, test);
    - `4687765` link Railway và tờ hướng dẫn 1 trang (`docs/contest/huong-dan/`, `out/` bị git bỏ qua);
    - `0c9f60b` kết quả đo LLM, `eval-claims --delay`, thẻ cuối video.
  - **Deploy:** `railway service source connect --repo nguyendangcole/e-commerce-competi --branch feature/ban-lam-viec-xac-minh-moi-nhu --service e-commerce-competi` tạo deployment `48e796ae` (commit `0c9f60b`). Build xong trong khoảng 80 giây, lúc 23:19. `rules.ts` và `channels.json` trong container giống hệt cây mã. Dữ liệu trên volume vẫn còn.
  - **`check-demo` trên link thật: 35/35**, 63/63 lần gọi LLM do model chính trả lời ngay. Đã ghi ở DANH-GIA §2.3.
  - **Dọn DB thật:** có 18 hội thoại, đều tạo lúc 02:17–02:56 ngày 02/12 khi các session chạy kiểm tra. Ngoài ra có 156 tin nhắn, 42 sự kiện và 6 bằng chứng đang chờ duyệt (không bằng chứng nào đã duyệt).
    - Trước khi xóa đã sao lưu bằng `VACUUM INTO` vào `/app/.data/backup-truoc-khi-don-2026-12-02T16-26-44-810Z.db`, bản sao đạt `integrity_check`.
    - Sau đó xóa hết trong một transaction. Giờ là 0/0/0/0. `store.json` (2 khách, 17 đơn demo) không đụng tới.
    - `giamkhao` đăng nhập thấy `/staff` trống, không lỗi console. Số tài khoản thử của `check-decoy` không còn bị báo.
  - **Lưu ý:** mỗi lần chạy script e2e trên link thật lại để hội thoại thử trong DB. Nếu chạy trong đợt chấm thì dọn lại theo cùng cách trên.
- **Đưa 13 file giọng VoxCPM2 vào git (session 22, 23:20 ngày 03/12, máy Windows):** người dùng muốn commit các file voice lên repo. `docs/contest/video/.gitignore` đổi `work/` thành `work/*` + `!work/voice/`, nên chỉ `work/voice/` (13 WAV, khoảng 11 MB) được theo dõi; take, `tts/` và `out/` vẫn bị bỏ qua. Lời dẫn trong `config.mjs` không đổi kể từ khi thu, nên các file vẫn khớp.
  - **Push lên nhánh riêng `video-giong-v3`, không push lên `feature/ban-lam-viec-xac-minh-moi-nhu`:** Railway tự deploy nhánh đó mỗi lần có push, mà luật cấm cập nhật sản phẩm sau 23:59:59 ngày 03/12 (Điều 10.4, 31.4). Chỉ gộp vào nhánh deploy sau ngày 11/12, hoặc sau khi tắt auto-deploy trên Railway.
