# Video demo MODA (công cụ nội bộ)

> Không đưa thư mục này vào file .zip nộp bài. Nó chỉ dùng để quay video từ sản phẩm đang chạy thật.

Pipeline tự quay sản phẩm thật bằng Chrome headless, ghép lời dẫn tiếng Việt (Gemini TTS) và phụ đề, rồi xuất MP4 đúng thể lệ: H.264 + AAC, 1920×1080, 30 fps, tối đa 3:00.

| File | Việc |
|---|---|
| `config.mjs` | Mọi thứ video nói và làm: lời dẫn, tin mẫu cho phần lướt nhanh, lời kẻ gian, số đo ở thẻ cuối, link dùng thử |
| `tts.mjs` | Tạo giọng đọc cho từng câu và tự kiểm tra (xem §5) → `work/narration.json` |
| `record.mjs` | Quay một take theo kịch bản PLAN.md §2.1 → `work/take-<giờ>/` (frame, `timeline.json`, `quality.json`) |
| `build.mjs` | Ghép take, giọng và phụ đề → `out/` |
| `check.mjs` | Kiểm tra file theo thể lệ, đo độ to, làm `out/contact-sheet.jpg` (1 khung hình mỗi 10 giây) |
| `make.mjs` | Chạy cả 4 bước. Take nào có lỗi (LLM phải dùng câu dự phòng, thiếu bước…) thì quay lại, tối đa 3 lần |
| `reset.sh` | Tạo instance quay riêng (§1) |

Kết quả trong `out/`:
- `MODA-demo.mp4`: phụ đề in sẵn trên hình. **Đây là file để nộp.**
- `MODA-demo-clean.mp4`: cùng hình, không in phụ đề, có track phụ đề tiếng Việt bật/tắt được. Dùng khi muốn dựng lại.
- `MODA-demo.srt`: phụ đề lấy thẳng từ kịch bản, đúng dấu tiếng Việt.
- `contact-sheet.jpg`, `build.json`: để xem nhanh và biết take nào, model giọng nào đã dùng.

## 1. Chuẩn bị (làm một lần)

```bash
cd docs/contest/video
npm install          # playwright-core (điều khiển Chrome có sẵn trên máy), ffmpeg-static, ffprobe
./reset.sh           # instance quay riêng ở http://localhost:3100
```

Cần có:
- Google Chrome ở `/Applications/Google Chrome.app` (đổi bằng `CHROME_PATH`).
- Docker có image `moda-local-storefront:latest` (build bằng `docker compose -p moda-local up -d --build` trong `infra/deploy`).
- `infra/deploy/.env` có `AUTH_SECRET`, `STAFF_USERS`, `LLM_*`. Key Gemini lấy từ `LLM_API_KEY` trong `apps/storefront/.env.local` (hoặc biến `GEMINI_API_KEY`). Script không in key ra.

**Instance quay riêng.** `reset.sh` chạy container `moda-video-storefront` (cổng `127.0.0.1:3100`, volume riêng `moda-video-data`) từ image `moda-local-storefront:latest`, rồi nạp dữ liệu demo (`scripts/seed-demo.mjs`). Bàn làm việc của nhân viên vì thế luôn trống lúc bắt đầu quay. Script không đụng vào stack `moda-local` hay volume của nó. `make.mjs` tự gọi `reset.sh` trước mỗi take.
- Đổi image hoặc cổng: `IMAGE=… PORT=… ./reset.sh`
- Gỡ: `./reset.sh --remove` (xóa container và volume `moda-video-*`, không xóa gì khác).

## 2. Làm video bằng một lệnh

```bash
node make.mjs
```

Mất khoảng 6–8 phút: giọng đọc (nếu chưa có trong cache), quay khoảng 4 phút, ghép khoảng 2 phút. Video ra ở `out/MODA-demo.mp4`.

Chạy từng bước:

```bash
node tts.mjs                      # giọng đọc (lấy từ cache work/tts/ nếu có)
node tts.mjs --only=brief,loop --refresh
./reset.sh && node record.mjs     # một take; --until=verify để quay thử vài cảnh đầu (ít gọi LLM)
node build.mjs                    # take mới nhất; --take=work/take-… để chọn take; --force nếu dài quá 3:00
node check.mjs
```

## 3. Quay trên link thật sau khi deploy

```bash
BASE_URL=https://<tên-miền> LIVE_URL=https://<tên-miền> node make.mjs
```

- Trên server phải có dữ liệu demo (`scripts/seed-demo.mjs`, mật khẩu `DEMO_PASSWORD`) và tài khoản nhân viên trong `STAFF_USERS`. Nếu khác máy này, đặt `STAFF_USERS=lan:<mật khẩu>` và `DEMO_PASSWORD=…` khi chạy.
- Với `BASE_URL`, `make.mjs` không reset gì. Nên quay ngay sau khi deploy, lúc bàn làm việc còn trống. `record.mjs` sẽ cảnh báo nếu đã có hội thoại cũ.
- `LIVE_URL` hiện link ở thẻ cuối. Không đặt thì thẻ cuối ghi "Link dùng thử: (điền sau khi deploy)".
- **Chỉ đổi link hay số đo ở thẻ cuối thì không cần quay lại.** Thẻ mở đầu và thẻ cuối được dựng lại từ `config.mjs` mỗi lần chạy `build.mjs`:
  ```bash
  LIVE_URL=https://<tên-miền> node build.mjs && node check.mjs
  ```
  Thêm `--keep-cards` nếu muốn giữ đúng thẻ đã quay trong take.

## 4. Sửa kịch bản

Mọi chữ nằm trong `config.mjs`:
- `lines`: lời dẫn. `text` là phụ đề, `say` là chữ đưa cho TTS (đọc số đơn bằng chữ, "ây ai" cho AI, "ô tê pê" cho OTP).
- `montage`: id các tin mẫu trong `apps/storefront/public/demo/tin-nhan-mau.json` cho phần lướt nhanh.
- `scammer`, `scamAccount`, `loopMessage`: lời kẻ gian ở `/mo-phong`, số tài khoản kẻ gian đưa ra, và tin kiểm tra lại ở cảnh cuối. Chỉ dùng số giả bắt đầu bằng 0000.
- `numbers`, `numbersNote`: số đo ở thẻ cuối. Chỉ ghi số đã đo thật, lời lẽ khiêm tốn ("trên bộ tin thử của đội", không viết "độ chính xác 100%"). Chỉ cần chạy lại `build.mjs`.
- `v2.scope`: các dòng phạm vi dự thi trên hình của bản v3 (§7c). Sửa chữ ở đây thì không cần quay lại, chỉ cần dựng lại. Phải khớp với README mục "Phạm vi dự thi".

Sửa lời dẫn, tin mẫu hay lời kẻ gian thì phải chạy lại `tts.mjs` (nếu đổi lời dẫn) rồi **quay lại**, vì nhịp quay đi theo độ dài từng câu.

## 5. Giọng đọc

- **Gemini TTS** qua API gốc (`generateContent`, `responseModalities: ["AUDIO"]`, giọng `Kore`). Thứ tự model: `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`. Đổi bằng `TTS_MODELS=…`, đổi giọng bằng `TTS_VOICE=…`.
- **Chỉ gửi đúng câu dẫn.** Gemini 3.8 TTS đọc to toàn bộ chữ được gửi, kể cả câu dặn kiểu "Đọc bằng giọng…". Mình đã gặp lỗi này, và bản chép lại lúc đó còn bỏ sót câu dặn.
- **Tự kiểm tra từng clip**, vì không ai nghe trước:
  1. Chép lại bằng `gemini-3.5-flash-lite` rồi so với câu gốc. Các cách viết khác nhau như "ây ai" và "AI" được coi là một.
  2. Độ dài phải hợp với số chữ.
  3. Không có khoảng lặng dài hơn 1,2 giây ở giữa clip.
  4. Cắt bớt khoảng lặng ở đầu và cuối clip.

  Clip không đạt thì tạo lại, hoặc chuyển sang model sau.
- **Hạn mức bản miễn phí rất thấp.** Ngày 29/11, mỗi model TTS chỉ chạy được khoảng 4–10 lần là báo hết hạn mức (HTTP 429). Hạn mức reset lúc 15:00 giờ Việt Nam. Vì vậy 13 câu hiện tại đến từ 4 model, cùng giọng Kore, nên giọng có thể hơi khác giữa các cảnh. `out/build.json` ghi model của từng câu. Muốn tạo lại cả 13 câu bằng một model:
  ```bash
  TTS_MODELS=gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts node tts.mjs --refresh
  ```
  Nên chạy sau 15:00, hoặc dùng key đã nạp tiền.
- **Không dùng giọng "Linh" của macOS cho bản nộp.** Giấy phép của Apple chỉ cho dùng giọng hệ thống cho mục đích cá nhân, phi thương mại, và cấm phát hành công khai. Giọng này chỉ dùng để nháp nhịp (`TTS_DRAFT_VOICE=1`). `build.mjs` bỏ các clip nháp, trừ khi chạy với `--allow-draft-voice`. Nếu mọi model đều lỗi, câu đó không có tiếng nhưng vẫn có phụ đề, và `build.mjs` báo ra.
- **Thay bằng giọng người thật:**
  1. Thu từng câu, lưu thành `work/voice/<id>.wav` (ví dụ `work/voice/title.wav`; id là tên câu trong `config.mjs`).
  2. Chạy `node tts.mjs`. File của người thật được dùng thay cho TTS, độ dài lấy theo file thật.
  3. Chạy `./reset.sh && node record.mjs && node build.mjs`.

  Cách nhanh hơn: dựng lại trong phần mềm dựng phim, dùng `out/MODA-demo-clean.mp4` và `out/MODA-demo.srt`.

## 6. Cách quay và ghép

- **Hình:** `playwright-core` điều khiển Chrome có sẵn, chạy headless. Frame lấy bằng CDP `Page.startScreencast` (JPEG chất lượng 88). Cách này nét hơn `recordVideo`.
  - Trang của khách rộng 1200 px, tỉ lệ 1,6: trang `/assistant` có 2 cột nên khung chat to và dễ đọc.
  - Trang nhân viên và kênh kẻ gian rộng 1280 px, tỉ lệ 1,5: bảng thông tin bên phải của bàn làm việc chỉ hiện từ 1200 px.
  - Mọi frame đều 1920×936, đúng điểm ảnh thật.
  - **Vì sao mỗi tỉ lệ có một Chrome riêng:** nếu giả lập tỉ lệ bằng `deviceScaleFactor` của Playwright, screencast trả frame ở cỡ CSS (1200×585, 1280×624), phóng lên thì mờ, và thỉnh thoảng có frame 1280×537 lạc vào. Vì vậy `lib/director.mjs` mở Chrome với `--force-device-scale-factor` và `--window-size`, không giả lập viewport.
  - Cửa sổ headless dành khoảng 87 px cho giao diện trình duyệt. Script đo lại ở trang đầu tiên và tự chỉnh.
  - Frame nào không đúng 1920×936 thì bị bỏ khi quay (ghi vào `quality.json` mục `oddFrames`), hoặc được `build.mjs` đưa về đúng cỡ.
- **Bố cục:** trang ở trên, bên dưới là dải tối 144 px.
  - Bên trái dải là tên cảnh, ở giữa là phụ đề, nên phụ đề không che ô nhập liệu.
  - Ở cảnh mồi nhử, phía trên trang có dòng "Kẻ gian: thành viên đội đóng vai · cô Tư: AI đóng vai nhân vật hư cấu".
- **Con trỏ chuột:** con trỏ và vòng tròn khi bấm do `lib/cursor.js` vẽ, vì Chrome headless không vẽ con trỏ.
- **Nhịp:**
  - Mỗi câu dẫn bắt đầu cùng lúc với thao tác trên màn hình. Cảnh kéo dài tới khi đọc xong câu. Phần có lời dẫn chạy đúng tốc độ thật.
  - Lúc chờ sản phẩm (LLM) mà không có lời dẫn thì được tua nhanh. Đoạn tua giữ lại nửa giây đầu, phần còn lại thu xuống tối đa 0,6 giây, và góc trên bên phải hiện "»» tua nhanh lúc chờ AI (×N)" để người xem biết.
  - Các đoạn không có lời dẫn và không phải chờ (di chuột, gõ phím, lúc dừng) chạy nhanh hơn 1,25 lần (`BRISK`).
  - Lời dẫn được tăng tốc 6% (`TTS_TEMPO`, mặc định 1,06).
  - **Nghỉ giữa các bước gọi LLM** (`COOLDOWN`, mặc định 4 giây): giữa các tin của phần lướt nhanh, giữa các lượt của kẻ gian, và trước cảnh cuối. Mục đích là không vượt giới hạn số lần gọi mỗi phút của Gemini bản miễn phí, vì vượt thì cô Tư phải dùng câu dự phòng. Lúc nghỉ màn hình đứng yên, và `build.mjs` cắt bỏ hẳn đoạn này (trừ khi đang có lời dẫn).
  - Thẻ cuối giữ thêm 2,6 giây sau câu cuối.
- **Dựng thêm theo `config.edit`** (áp dụng cho mọi take, không cần quay lại, không cần tạo giọng mới):
  - `split`: cắt một câu dẫn ở các khoảng lặng dài nhất của clip, rồi đặt từng phần vào một sự kiện của take, ví dụ ngay trước khi kết luận hiện ra. Câu `loop` được cắt thành 3 phần. Nhờ vậy lúc "Đang đối chiếu…" không còn bị lời dẫn phủ, nên được tua nhanh.
  - `holds`: giữ hình đứng yên để một thứ nằm trên màn hình đủ lâu. Ví dụ thẻ cảnh báo `reported_account` được giữ ít nhất 6,3 giây kể từ lúc có kết quả.
  - `zoom`: chuyển động camera trên một trang tĩnh, chỉ cắt và phóng từ khung hình thật. Trang JSON của `GET /api/check-account` hiện nguyên trang trước, rồi phóng ×2,3 vào `"reported": true` và `"reports": 1`, rồi lia dọc dòng `"message"` ở ×2,2, kèm nhãn "API cho ví điện tử, ngân hàng · GET /api/check-account". Video tự dài thêm cho đủ các bước.
  - `build.mjs` in ra chỗ cắt, các lần giữ hình và mức phóng. `out/build.json` ghi thời điểm từng phần lời dẫn.
  - Nếu video dài quá 3:00, `build.mjs` dừng và không ghi file (trừ khi chạy với `--force`).
- **Âm thanh:** chuẩn hóa độ to 2 lượt về khoảng −14 LUFS, đỉnh −1,5 dBTP, AAC 192 kbps, `+faststart`.
- **Hộp xác nhận "Duyệt":** Chrome headless không vẽ hộp `window.confirm`. Script tự bấm OK và ghi nội dung hộp vào `timeline.json`.
- **Trang JSON của `GET /api/check-account`:** trình xem JSON của Chrome chỉ screencast ở tỉ lệ 1×, nên trang này được chụp bằng screenshot (`camera(…, { still: true })`), có bật "Pretty-print". `build.mjs` cũng tự đưa mọi frame lệch cỡ về 1920×936.
- **Kiểm tra chất lượng take** (`quality.json`):
  - lời giải thích của kết luận có do LLM viết không;
  - thẻ tóm tắt có do LLM viết không (`meta.brief.source`);
  - có bao nhiêu câu của cô Tư là câu dự phòng (`meta.source`);
  - cảnh cuối có báo `reported_account` không;
  - AI có trả lời khách sau khi nhân viên nhận chat không.

## 7. Bản hiện có (29/11/2026)

- **`out/MODA-demo.mp4`:** dài 2:56,9, dựng từ take `work/take-2026-11-29T11-12-03` (đã chỉnh phần cuối theo `config.edit`).
  - Image `moda-local-storefront` build lúc 17:35. Frame nét.
  - Lời giải thích kết luận và thẻ tóm tắt đều do LLM viết. Duyệt bằng chứng chạy đúng, và cảnh cuối có cảnh báo `reported_account`.
  - 2/11 tin của cô Tư là câu dự phòng ("chuyen vo dau con", "co ghi vo giay keu thang chau chuyen gium"), khi kẻ gian đòi 20k. Hai câu này vẫn đúng ngữ cảnh.
- **Take dự phòng `work/take-2026-11-29T10-34-01`:** image 17:30, 0 câu dự phòng, nhưng quay trước khi sửa cách lấy hình nên hình bị phóng lên, mờ hơn. Dựng lại bằng:
  ```bash
  node build.mjs --take=work/take-2026-11-29T10-34-01
  ```
  Dài 2:51,8.
- **Giọng đọc:** 13 câu, giọng Kore. Model của từng câu ghi trong `out/build.json`, gồm:
  - 1 câu `gemini-3.8-flash-tts`;
  - 3 câu `gemini-3.8-flash-lite-tts`;
  - 7 câu `gemini-3.1-flash-tts-preview`;
  - 2 câu `gemini-2.5-flash-preview-tts`.

  Các câu đều được chép lại khớp 89–100%. Chưa có ai nghe thử, **cần một người nghe lại trước khi nộp**.

## 7b. Bản v2: dựng bằng HyperFrames

`compose.mjs` dựng **v2** từ cùng take và cùng phần dựng với v1, bằng [HyperFrames](https://hyperframes.heygen.com) `0.9.106` (HTML + GSAP xuất ra MP4). v2 thêm:
- thẻ mở đầu có hiệu ứng: biểu tượng, tiêu đề và ba chip hiện lần lượt;
- thẻ cuối có bốn con số đếm dần lên;
- 5 lần phóng to mượt vào chỗ quan trọng (`config.v2.camera`): bằng chứng của kết luận đầu tiên, thẻ tóm tắt, nút "Nhận chat", nút "Duyệt" và dòng `reported_account`;
- chuyển cảnh ngắn giữa 4 phần (khoảng 0,6 giây qua một lớp màu sáng), rồi tên phần hiện ở góc trên trong 2,6 giây.

Dải phụ đề, tên cảnh, dòng "Kẻ gian: thành viên đội đóng vai · cô Tư: AI đóng vai nhân vật hư cấu", nhãn "tua nhanh" và nhãn API vẫn giữ, nay vẽ bằng HTML với font Be Vietnam Pro (OFL, `assets/fonts/`).

```bash
node build.mjs --prepare        # phần dựng của take mới nhất → <take>/build/edit.json (không đụng out/)
node compose.mjs                # → out/MODA-demo-v2.mp4, -clean.mp4, .srt, MODA-demo-v2-contact-sheet.jpg
node compose.mjs --draft --from=150 --to=177 --workers=1   # thử một đoạn → work/v2-draft/out/
node compose.mjs --no-render    # chỉ ghi work/v2/ và chạy hyperframes lint + check
```

- **v1 không bị ghi đè:** `out/MODA-demo.mp4`, `-clean.mp4`, `.srt` và `contact-sheet.jpg` giữ nguyên.
- **Mỗi lần dựng, `compose.mjs` làm theo thứ tự:**
  1. Ghi một project HyperFrames vào `work/v2/` gồm `index.html`, hình quay của trang (chỉ trang, chưa có dải chữ) và lời dẫn, cả hai cắt đúng đoạn cần dựng.
  2. Chạy `hyperframes lint` và `hyperframes check`; phải đạt cả hai mới render.
  3. Render bản chính và bản không in phụ đề (`--variables '{"captions":"off"}'`), thêm `+faststart` và track phụ đề mềm.
  4. Chạy `check.mjs` trên bản chính.
- **Chạy không gửi dữ liệu ra ngoài:** script đặt sẵn `HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1` và `HYPERFRAMES_SKIP_SKILLS=1`. GSAP (`node_modules/gsap`) và font được chép vào project, nên lúc render không tải gì từ mạng.
- **Thời điểm phóng to** tính theo sự kiện của take (câu dẫn, lúc chờ, camera, mark).
  - Từ take quay sau 29/11, `director.click` ghi lại cả các cú bấm có nhãn: `ask-human`, `open-chat`, `take-over`, `hand-to-decoy`, `approve`.
  - Khi có cú bấm đó, `config.v2.camera` lấy luôn điểm bấm làm tâm phóng. Không có thì dùng sự kiện dự phòng và điểm `cx, cy` đặt sẵn trong config.
- **Lời dẫn từ nơi khác:** đặt file vào `work/voice/<id>.wav` rồi chạy `VOICE_LABEL=VoxCPM2 node tts.mjs`. File được cắt khoảng lặng như clip TTS. Câu được chia nhỏ (`config.edit.split`) sẽ được cắt ở khoảng lặng gần nhất với vị trí mà chữ cho biết, nên vẫn cắt đúng với một giọng khác. Mỗi file cũng được kiểm tra như clip TTS:
  - độ dài so với số chữ;
  - khoảng ngắt dài nhất;
  - lời được Gemini chép lại rồi so với câu (cả dạng đọc lẫn dạng phụ đề).

  Kiểm tra 13 câu tốn khoảng 13 lượt gọi Gemini. Kết quả được lưu theo từng file, nên chạy lại không tốn thêm. Đặt `VOICE_QA=0` để bỏ qua khi hết hạn mức. Dòng ✖ là câu cần tạo lại với seed khác.
- **Dòng ghi công giọng đọc** lấy từ `config.v2.credit`, hoặc đặt bằng biến `VOICE_CREDIT`.
- **Thời gian render:** mỗi 12 giây video mất khoảng 34 giây với 1 worker, nên cả video mất khoảng 8–9 phút. Với `--workers=2`, mỗi bản mất khoảng 3,5 phút.
- **Bản v2 hiện có (29/11/2026):**
  - `out/MODA-demo-v2.mp4` dài 2:56,9, dựng từ take `work/take-2026-11-29T11-12-03` với chính giọng Gemini của v1. Thẻ cuối ghi "Giọng đọc AI (Gemini TTS)".
  - Có kèm `-clean.mp4` (track phụ đề mềm tiếng Việt), `.srt` và `MODA-demo-v2-contact-sheet.jpg`.
  - VoxCPM2 chưa dùng được trên máy này: trên MPS phải chạy float32, tốn khoảng 8 GB và swap nặng. Muốn đổi sang một giọng đồng nhất thì cần quay take mới (bản v3), theo §5 và §7b.

## 7c. Bản v3: phong cách mới (`compose-style.mjs`)

Ngày 29/11 đội chọn phong cách này cho v3. `compose-style.mjs` dựng video bằng HyperFrames từ một take và phần dựng của take đó (`build/edit.json`), giống v2. Phần hình nằm ở `lib/style-template.mjs`, hình minh họa ở `lib/style-art.mjs`. `compose.mjs` (v2) và mọi file v1, v2 trong `out/` giữ nguyên làm dự phòng.

```bash
node compose-style.mjs                                  # → work/style-preview/out/MODA-demo-style.mp4, -clean.mp4, .srt
node compose-style.mjs --final --take=work/take-…       # → out/MODA-demo-v3.mp4, -clean.mp4, .srt
node compose-style.mjs --preview                        # bản thử 31 giây (cảnh mở đầu và chuyển cảnh ①→②)
node compose-style.mjs --snap=21,47,62 --take=…         # chỉ chụp các khung hình đó để xem nhanh, không render
node compose-style.mjs --no-render                      # chỉ ghi project và chạy hyperframes lint + check
```

- Không có `--take` thì script đọc take `work/take-2026-11-29T11-12-03` theo đường dẫn riêng của nó, không qua `take-latest`, vì `record.mjs` trỏ `take-latest` sang mỗi take mới.
- Video không được dài quá 3:00: script dừng trước khi render nếu vượt. Bản 29/11 dài 2:36,4.
- **Khi `LIVE_URL` trống,** thẻ cuối ghi "Link dùng thử: (điền sau khi deploy)". Script in cảnh báo này ở phần tóm tắt cuối, và với `--final` thì in đậm cả lúc bắt đầu lẫn lúc kết thúc, để bản nộp không lọt dòng giữ chỗ. Đặt `LIVE_URL=https://… node compose-style.mjs --final …`, hoặc bỏ dòng đó trước khi nộp.
- Mỗi bản mất khoảng 4–5 phút với 2 worker. Bản chính cộng bản không phụ đề mất khoảng 9 phút.

**Khác v2:**
- **Cảnh mở đầu 4 giây, không lời dẫn:** điện thoại nhận tin SMS lừa đảo, rồi hiện con số 18.900 tỷ đồng có ghi nguồn (`KICH-BAN-DEMO.md` §6.3).
- **Nền tối:** trang web nằm trong một khung trình duyệt. Khung bay vào, thu nhỏ cạnh hình minh họa, rồi phóng ra full màn hình.
- **"AI tách lời khẳng định":** tin nhắn tách thành các lời khẳng định, rồi hiện ba nguồn đối chiếu: đơn hàng, kênh chính thức, chính sách. Kết quả ✓/✗ lấy từ `rules` của kết luận thật trong take, không viết tay.
- **Đoạn lướt 4 tin:** thành lưới 2×2 các thẻ kết luận cắt từ khung hình thật của take. Mỗi ô sáng lên khi lời dẫn nhắc tới, và ghi rõ là đã bỏ thời gian chờ AI. Đoạn khoảng 18 giây không lời dẫn sau đó được cắt bỏ.
- **Đoạn chat mồi nhử không lời dẫn** (giữa "Kẻ gian sốt ruột…" và "Số tài khoản…") chạy nhanh khoảng ×2,3, để khoảng im lặng không quá 6 giây. Đoạn này có một nhãn riêng ghi cả hai mức tua, ví dụ "»» tua nhanh ×2,3 · lúc chờ AI ×28". Mỗi tin nhắn mới có một tiếng "pop" nhỏ.
- **Chuyển cảnh có ý nghĩa:**
  - SMS bay từ điện thoại vào trợ lý.
  - Cuộc trò chuyện bay sang nhóm "Khách cần người".
  - Vòng tròn mở ra từ cô Tư sang kênh của kẻ gian.
  - Số tài khoản bay vào danh sách cảnh báo, rồi vòng lặp khép lại.
  - Các lần đổi trang khác thì trượt ngang.
- **Dải dưới:**
  - Thanh 4 bước.
  - Phụ đề tô màu từ khóa: vàng cho dấu hiệu lừa đảo, xanh cho phần sản phẩm.
  - Chân dung người đang thao tác: chị Mai, Lan, kẻ gian và cô Tư, một khách khác.
- **Hình và âm thanh tự tạo:** hình minh họa vẽ bằng SVG. Hiệu ứng âm thanh tạo bằng ffmpeg ngay trong script. Không dùng ảnh, nhạc hay logo của bên thứ ba.
- **Vẫn giữ:**
  - dòng "Kẻ gian: thành viên đội đóng vai · cô Tư: AI đóng vai nhân vật hư cấu";
  - nhãn "tua nhanh lúc chờ AI" (đặt ở góc dưới bên phải, để không che dòng vai diễn ở trên);
  - nhãn API;
  - các lần phóng to của v2, thêm một lần phóng vào nút "Giao cho mồi nhử";
  - dòng ghi công giọng đọc ở thẻ cuối.

**Phạm vi dự thi trên hình (thêm ngày 30/11).** Phần dự thi là 3 module. Cửa hàng MODA và khung chat là Tài sản có sẵn (README §4.1). Video nói rõ điều này ở 4 chỗ, chỉ bằng chữ trên hình, không đổi lời dẫn hay giọng:
1. **Thẻ mở đầu:** dưới hàng chip có dòng "Phần dự thi: 3 module trên. Cửa hàng MODA, khung chat: Tài sản có sẵn (README §4.1)." Dòng "Quay sản phẩm đang chạy thật. Dữ liệu demo tự tạo." vẫn giữ.
2. **Nhãn lúc cửa hàng hiện ra lần đầu.** Nhãn có hai hàng:
   - "NỀN CÓ SẴN": cửa hàng và khung chat là Tài sản có sẵn, không dự thi.
   - "PHẦN DỰ THI": thẻ kiểm tra tin, kết luận, nút "Gặp nhân viên", bàn làm việc, mồi nhử.

   Nhãn nằm ở dải phía trên cửa sổ trình duyệt, không che điện thoại, bảng "AI tách lời khẳng định" hay ô nhập. Thời điểm hiện tính từ sự kiện của take: từ `T.expand + 0.3`, kéo dài 5 giây, và tắt trước khi bảng lời khẳng định đóng. Nhãn phải ở trên màn hình ít nhất 3,5 giây, nếu không thì bị bỏ và script in cảnh báo. Với take 29/11, nhãn hiện ở giây 20,6–25,6.
3. **Thanh 4 bước ở dải dưới:** có chữ "PHẦN DỰ THI" phía trên. Chữ không ghi số, vì bước ④ "Khép vòng" là đầu ra của module Mồi nhử, không phải module thứ tư.
4. **Thẻ cuối:** dưới dòng "Xác minh → Bàn giao → Mồi nhử → Cảnh báo" có hai dòng: "↑ Phần dự thi, làm trong cuộc thi." và "Cửa hàng MODA và khung chat: Tài sản có sẵn (README §4.1), chỉ làm nền."

Chữ nằm ở `config.v2.scope`. Chip thứ 2 của thẻ mở đầu đổi từ "Bàn giao đáng tin cậy" thành "Bàn giao cho nhân viên", để khớp với cảnh ② và README. Mảng chip này dùng chung với v2 (`compose.mjs`). v2 không được dựng lại, nên `out/MODA-demo-v2.mp4` vẫn ghi tên cũ.

Bản 30/11 có các dòng này nằm ở `work/style-preview/out/MODA-demo-style.mp4`. Bản 29/11 đã duyệt, chưa có các dòng này, được giữ ở `MODA-demo-style-30-11-approved.mp4` (kèm `-clean`, `.srt`, contact sheet).

**Đổi giọng (VoxCPM2 hoặc giọng người thật).** Không cần sửa gì trong `compose-style.mjs`:
1. Đặt 13 file vào `work/voice/<id>.wav`. Mỗi id là tên một câu trong `config.lines`.
2. Chạy `VOICE_LABEL=VoxCPM2 node tts.mjs`.
3. Chạy `./reset.sh && node record.mjs`. Bước này quay một take mới, vì nhịp quay đi theo độ dài từng câu.
4. Chạy `node build.mjs --prepare --take=work/take-<mới>`.
5. Chạy `VOICE_CREDIT='…' node compose-style.mjs --final --take=work/take-<mới>`.

Mọi thời điểm hiệu ứng được tính từ sự kiện và phụ đề của take. Vị trí nút và hàng "Khách cần người" lấy từ các cú bấm mà `director.click` ghi lại trong take. Chỉ khi take không có cú bấm thì mới dùng vị trí đặt sẵn. Không sửa chữ của `config.lines` sau khi đã tạo giọng: chữ đổi thì phải tạo giọng lại.

## 8. Dọn dẹp

```bash
./reset.sh --remove          # container và volume moda-video-*
rm -rf work out node_modules # frame của các take khá nặng (khoảng 2 GB mỗi take)
```

## 9. Trung thực trong video

- Video quay sản phẩm đang chạy thật.
- Kẻ gian do thành viên đội đóng vai.
- Cô Tư là AI đóng vai nhân vật hư cấu. Trang `/mo-phong` tự ghi rõ điều này, và video có thêm dòng chú thích.
- Giọng đọc tạo bằng Gemini TTS. Thẻ cuối có ghi.
- Mọi khách, đơn hàng, số điện thoại và số tài khoản đều là dữ liệu demo tự tạo.
- Video ghi rõ phần nào là phần dự thi và phần nào là Tài sản có sẵn (§7c, "Phạm vi dự thi trên hình"). Cửa hàng MODA và khung chat là nền có sẵn đã khai báo trong README §4.1.
