# Công cụ để Claude Code tự làm video demo

> Tài liệu nội bộ. Tìm hiểu và đối chiếu ngày 29/11/2026: trang chính thức, GitHub, npm, Homebrew.
> Yêu cầu của đề: MP4 **tối đa 3 phút**, quay **sản phẩm đang chạy thật**.
> Pipeline đội đang dùng nằm ở [`video/`](video/), cách chạy xem `video/README.md`.

## 1. Cách đội đang làm: tự động hoàn toàn, chi phí 0đ

| Khâu | Công cụ | Ghi chú |
|---|---|---|
| Quay app thật | [Playwright](https://playwright.dev) 1.65 (`playwright-core`) điều khiển Chrome headless, lấy từng khung hình qua CDP `Page.startScreencast` | Sắc hơn `recordVideo` có sẵn. Có con trỏ giả và hiệu ứng click do script chèn vào. Ba vai chạy ba context: khách, nhân viên, kẻ gian |
| Giọng đọc tiếng Việt | [Gemini API TTS](https://ai.google.dev/gemini-api/docs/speech-generation): `gemini-3.8-flash-tts`, dự phòng `gemini-3.8-flash-lite-tts`, `gemini-3.1-flash-tts-preview` | Cả ba đều có trong free tier, dùng chung key với LLM của sản phẩm. Model 3.8 **đọc nguyên văn** input, nên không được viết lời dặn giọng vào chữ. Mỗi câu được chép lại bằng Gemini để tự kiểm tra đọc đúng |
| Ghép, phụ đề, âm thanh | [ffmpeg](https://ffmpeg.org) bản `ffmpeg-static` (có libass, freetype, x264) | Ghép cảnh, burn phụ đề ASS, chuẩn âm lượng −14 LUFS, H.264 + AAC, `+faststart` |
| Thẻ tiêu đề, thẻ kết | Trang HTML tự viết, cùng Chrome quay lại | Cùng màu và font với sản phẩm |

**Không dùng cho bản nộp:**
- **Giọng "Linh" của macOS.** Giấy phép macOS chỉ cho dùng giọng hệ thống cho mục đích cá nhân, không cho công bố.
- **edge-tts.** Gọi dịch vụ Read Aloud của Edge không chính thức.
- **Gói free của ElevenLabs.** Không cho dùng thương mại và bắt ghi "elevenlabs.io".
- **Các model TTS giấy phép NC** (viet-tts, F5-TTS-Vietnamese).
- **Canva `create-video`.** Sinh cảnh AI hư cấu, trái yêu cầu "sản phẩm thật".

## 2. Lựa chọn khác, nếu muốn video đẹp hơn

| Công cụ | Dùng để | Chi phí, giấy phép | Cài |
|---|---|---|---|
| [Remotion](https://www.remotion.dev) + [plugin Claude Code](https://github.com/remotion-dev/claude-code-plugin) | Dựng video bằng React: zoom theo click, chữ chạy, chuyển cảnh. Có skill `/remotion-captions` | Miễn phí cho nhóm **≤3 người** (đội vừa đủ) | `claude plugin marketplace add remotion-dev/claude-code-plugin` rồi `claude plugin install remotion@remotion` |
| [HyperFrames](https://github.com/heygen-com/hyperframes) (HeyGen) | Dựng HTML/GSAP thành MP4, có khối caption, `npx hyperframes transcribe` lấy timing từng từ | Apache-2.0. Có trong marketplace plugin chính thức của Anthropic. TTS tích hợp không có tiếng Việt | `claude plugin marketplace add heygen-com/hyperframes` |
| [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | Bộ tool và MCP cho ffmpeg: burn phụ đề, giảm nhạc nền khi có giọng, chuẩn loudness | MIT | `npx ffmpeg-skill setup`, kiểm tra bằng `npx ffmpeg-skill doctor` |
| [claude-code-video-toolkit](https://github.com/digitalsamba/claude-code-video-toolkit) | Bộ lệnh dựa trên Remotion, có `/record-demo` | MIT. Phần AI cần GPU đám mây | |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) `--caps=devtools` | Claude quay khi đang thao tác tay (`browser_start_video`) | Apache-2.0. Xuất WebM | |
| [webreel](https://github.com/vercel-labs/webreel) | Kịch bản JSON, con trỏ động, xuất MP4 | Apache-2.0, còn thử nghiệm | |

**Giọng Việt tự nhiên hơn:**
- [FPT.AI TTS](https://docs.fpt.ai/docs/en/speech/documentation/tts-pricing/): miễn phí 100.000 ký tự mỗi tháng, giọng bản địa. Chưa đọc được điều khoản về dùng công khai.
- [VieNeu-TTS v3 Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo): Apache-2.0, chạy local trên Mac, cho dùng thương mại. Clone được giọng thành viên nếu người đó đồng ý.
- [Google Cloud TTS](https://cloud.google.com/text-to-speech/pricing): 40 giọng vi-VN, nhưng phải bật billing.

### 2.1 HyperFrames: đọc kỹ ngày 29/11/2026

Nguồn: [CLAUDE.md của repo](https://github.com/heygen-com/hyperframes/blob/main/CLAUDE.md), README và tài liệu ở hyperframes.heygen.com (quickstart, CLI, video-components, voice-and-audio, determinism, lint-rules).

- **Là gì:** viết video bằng HTML/CSS và GSAP. Chrome headless tua đúng từng khung hình rồi ffmpeg ghép thành MP4. Giấy phép Apache-2.0, dùng thương mại được.
- **Cần:** Node 22+ (máy đang có Node 25), FFmpeg, Chrome.
- **CLAUDE.md:** viết cho người đóng góp vào repo (bun, oxlint). Các luật dùng được cho mình:
  - Sau mỗi lần sửa composition phải chạy `npx hyperframes lint` và `npx hyperframes check`, cả hai đạt mới được xem là xong.
  - Phần tử có thời gian phải có `class="clip"`.
  - Mỗi composition có đúng một GSAP timeline gốc ở trạng thái paused, gắn vào `window.__timelines`.
  - Không dùng `Date.now()`, `Math.random()` không có seed, hay tải mạng lúc render.
- **Lệnh:**
  - `npx hyperframes skills update`: cài skill `/hyperframes` cho Claude Code.
  - `init <thư mục> --video x.mp4 --audio y.wav`
  - `preview`, `lint`, `check`
  - `snapshot --at 0,2,5`: xuất khung hình để tự xem.
  - `render --output final.mp4 --fps 30 --quality high`
- **Đưa footage có sẵn vào:**
  - Video: `<video class="clip" src="…mp4" muted data-start="3" data-duration="6" data-media-start="4">`.
  - Giọng đọc: `<audio id="vo" src="vo.wav" data-start="0" data-duration="…">`.
  - Zoom hay lia máy: bọc video trong một `div` rồi animate `scale`/`x`/`y` của div đó bằng GSAP.
  - Chuyển cảnh: các block `cinematic-zoom`, `whip-pan`, `transitions-push`… cài bằng `npx hyperframes add <tên>`.
- **Hợp với mình ở đâu:** dựng hậu kỳ trên chính các cảnh đã quay. Zoom vào lúc bấm (`record.mjs` đã ghi toạ độ và thời điểm từng cú bấm), chuyển cảnh mượt, chú thích động chỉ vào dòng bằng chứng, thẻ mở và thẻ kết có chuyển động.
- **Không thay được:**
  - Khâu quay app thật.
  - Giọng tiếng Việt: TTS có sẵn của HyperFrames là Kokoro, không có tiếng Việt. `transcribe` dùng Parakeet, cũng không có tiếng Việt, và mình không cần vì phụ đề đã lấy thẳng từ kịch bản.
- **Phải tự kiểm tra:** tài liệu không nói gì về tiếng Việt. Phải nhúng font có đủ dấu bằng `@font-face` (luật lint bắt buộc). Cũng cần kiểm tra ffmpeg có nằm trong PATH không, vì pipeline hiện dùng `ffmpeg-static`.

### 2.2 Kho repo mochistudio.io.vn, nhóm "Video & Âm thanh" (59 repo, xem ngày 29/11/2026)

| Repo | Dùng được không | Vì sao |
|---|---|---|
| **[VoxCPM2](https://github.com/OpenBMB/VoxCPM)** (OpenBMB) | **Dùng qua Colab, không chạy trên máy** | TTS 2B tham số, có tiếng Việt trong 30 ngôn ngữ. Code và trọng số Apache-2.0, dùng thương mại được. Âm 48 kHz. Tả giọng bằng chữ, ví dụ `"(Giọng nữ miền Nam, ấm, rõ)…"`, hoặc clone giọng thành viên nếu người đó đồng ý. Chạy offline, không bị hết hạn mức: sửa được điểm yếu "giọng do 4 model đọc". Cần Python 3.10–3.12 (máy có 3.14, nên phải cài môi trường riêng), khoảng 8 GB bộ nhớ, MPS chỉ được ghi cho web demo, tải khoảng 4–5 GB. Trang dự án yêu cầu ghi rõ là giọng do AI tạo |
| ↳ *Kết quả thử 29/11* | | Trên MacBook M1 Pro 16 GB, chế độ MPS bắt buộc chạy float32 (theo ghi chú trong mã của chính VoxCPM: float16/bfloat16 trên MPS cho ra âm thanh lỗi). Model 2B cần khoảng 8 GB nên máy tràn bộ nhớ swap, mất 25–45 giây mỗi bước giải mã, tức hàng giờ cho một câu, nên đã dừng. Dùng notebook có sẵn `video/voxcpm_colab.ipynb` để chạy trên GPU T4 miễn phí của Colab, rồi chép các file WAV vào `video/work/voice/` |
| [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) | Tùy chọn | Skill Remotion làm video quảng cáo sản phẩm (Apache-2.0). Hợp với một đoạn intro 20–30 giây ngoài video demo |
| /brag | Tùy chọn | Skill làm video ra mắt dự án bằng HyperFrames (§2.1) |
| [video-use](https://github.com/browser-use/video-use) | Không cần | Skill cắt ghép footage thô thành final.mp4. Cần key ElevenLabs để chép giọng. Video của mình đã quay theo kịch bản |
| [ACE-Step 1.5](https://github.com/ACE-Step/ACE-Step-1.5) | Chưa nên | Tạo nhạc nền, code và trọng số MIT, nhưng tài liệu chính thức không nói rõ quyền dùng nhạc tạo ra. Video chỉ có giọng đọc cũng đủ |
| Whisper, whisper.cpp, faster-whisper | Phụ | Chép giọng ngay trên máy để tự kiểm tra lời đọc, thay cho Gemini khi hết hạn mức |
| OpenCut, Concat, OBS Studio | Phụ | Cho người dựng hoặc quay tay |
| edge-tts | Không dùng cho bản nộp | Gọi dịch vụ Microsoft không chính thức |
| Wan2.2, HunyuanVideo, LTX-2, Pixelle-Video, OpenMontage… | Không hợp | Sinh video bằng AI, trái yêu cầu "quay sản phẩm thật", và phần lớn cần GPU lớn |

## 3. Nếu muốn người quay

1. Một thành viên đọc kịch bản (`video/` có sẵn lời thoại) và quay màn hình. Công cụ:
   - [Recordly](https://github.com/webadderallorg/Recordly): AGPL, miễn phí, tự zoom theo con trỏ.
   - [Cap](https://github.com/CapSoftware/Cap): bản free chỉ cho cá nhân.
   - [OBS](https://obsproject.com).
2. Claude ghép phụ đề, chuẩn âm lượng, cắt xuống ≤3:00 bằng ffmpeg.

Ưu điểm: giọng thật. Nhược điểm: sửa một chỗ là phải quay lại.

## 4. Không hợp với đề

- **Avatar AI** ([HeyGen](https://www.heygen.com/mcp), Synthesia): không thay được cảnh quay app thật. Gói free của HeyGen có watermark và mỗi video tối đa 1 phút.
- **Claude Motion:** chỉ có ở gói Team/Enterprise. Dựng animation từ chữ và ảnh, không nhận cảnh quay màn hình.

## 5. Chưa xác minh được

- Hạn mức free tier của Gemini TTS (chỉ xem được trong AI Studio).
- Điều khoản dùng công khai của FPT.AI và Viettel AI.
- Giá và trạng thái Zalo AI TTS.
