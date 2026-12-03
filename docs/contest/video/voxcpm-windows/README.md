# Tạo giọng đọc VoxCPM2 trên máy Windows

Thư mục này chỉ gồm 3 file: `make_voices.py`, `lines.json` (13 câu dẫn) và README này. Chép cả thư mục sang máy Windows, không cần pull cả repo.

**Cần có:**
- Python 3.12 (VoxCPM yêu cầu từ 3.10 tới 3.12).
- Khoảng 10 GB ổ đĩa trống. Model khoảng 4,6 GB, được tải tự động lần đầu chạy.
- Nếu có card NVIDIA với VRAM từ 8 GB thì chạy rất nhanh. Không có thì chạy bằng CPU, chậm (ước tính 1–3 tiếng cho 13 câu) và cần khoảng 10 GB RAM trống.

## 1. Kiểm tra card đồ họa

Mở PowerShell, gõ `nvidia-smi`. Nếu có bảng hiện tên card (ví dụ RTX 3060) là có GPU NVIDIA. Nếu báo lỗi là không có GPU NVIDIA: bỏ qua bước 3b.

## 2. Cài Python 3.12

Tải ở https://www.python.org/downloads/windows/. Lúc cài, tick ô **Add python.exe to PATH**.

## 3. Cài VoxCPM2

Trong PowerShell, cd vào thư mục này:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
```

Nếu PowerShell chặn file `Activate.ps1`, chạy `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` một lần rồi thử lại. Hoặc dùng cmd với `.venv\Scripts\activate.bat`.

**3b. Chỉ khi có GPU NVIDIA:** cài PyTorch bản CUDA trước. Lệnh chính xác lấy ở https://pytorch.org/get-started/locally/ (chọn Windows, Pip, CUDA). Ví dụ:

```powershell
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
```

Bước này bắt buộc: `pip install` bình thường trên Windows chỉ cài PyTorch bản CPU.

Sau đó cài VoxCPM:

```powershell
pip install voxcpm soundfile
```

## 4. Tạo 3 giọng mẫu, nghe rồi chọn một

```powershell
python make_voices.py ref
```

Lần đầu chạy, model được tải về (khoảng 4,6 GB). Dòng đầu tiên cho biết máy chạy bằng `cuda` (GPU) hay `cpu`. Nghe 3 file `voices\ref-0.wav`, `ref-1.wav`, `ref-2.wav` và chọn giọng hay nhất.

## 5. Tạo 13 câu bằng giọng đã chọn

Ví dụ chọn giọng số 1:

```powershell
python make_voices.py lines 1
```

Nghe lại các file trong `voices\`. Câu nào đọc sai hoặc ngắt lạ thì làm lại riêng câu đó với seed khác:

```powershell
python make_voices.py lines 1 receive --seed 21
```

## 6. Chép về máy Mac

Chép 13 file `title.wav`, `receive.wav`, …, `end.wav` (không cần các file `ref-*.wav`) vào `docs/contest/video/work/voice/` trên máy Mac, bằng USB hoặc Google Drive. Sau đó báo Claude.

Từ ngày 03/12, 13 file giọng của bản v3 đã có trong git ở `docs/contest/video/work/voice/`, nên máy Mac chỉ cần `git pull`. Nếu làm lại giọng, chép file mới đè vào thư mục đó rồi commit.

Trên máy Mac, Claude sẽ tự kiểm tra từng câu bằng cách chép lại lời và so với kịch bản, rồi chạy lại theo thứ tự `tts.mjs`, quay lại các cảnh, `build.mjs --prepare`, `compose-style.mjs --final` để ra bản v3 (`out/MODA-demo-v3.mp4`, theo phong cách mới đã chọn).

Giọng do AI tạo: video đã ghi rõ ở thẻ kết. Không clone giọng người thật khi chưa có sự đồng ý của người đó.
