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

**Sản phẩm:** chưa bắt đầu code phần mới. Việc đầu tiên: lưu hội thoại trên server bằng SQLite, có trường `owner`.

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

- [ ] Chốt LLM (API hay GPU thuê) và VPS
- [x] README §4 và tag mốc (đã commit và push, còn vài chỗ cần xác nhận ở §3)
- [ ] **Thiết kế bộ dữ liệu demo trước 01/12** (ngày deploy): 15–25 sản phẩm có ảnh tự tạo, đơn hàng mẫu có email thử, tài khoản nhân viên, tin nhắn lừa đảo và tin thật
- [ ] Lưu hội thoại trên server bằng SQLite, có `owner` và `version`
- [ ] Quy tắc xác minh và bước tách lời khẳng định
- [ ] Bộ tin nhắn mẫu (lừa đảo và tin thật)
- [ ] Thay 52 ảnh catalogue mặc định (đang lấy từ `cdn.hstatic.net`) bằng ảnh tự tạo hoặc có giấy phép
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
