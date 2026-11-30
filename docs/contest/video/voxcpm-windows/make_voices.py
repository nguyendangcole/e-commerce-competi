"""Giọng đọc video demo MODA bằng VoxCPM2 (OpenBMB, Apache-2.0), một giọng cho cả 13 câu.

Chạy trên máy có GPU NVIDIA (nhanh) hoặc chỉ CPU (chậm, nhưng cần đủ RAM: khoảng 10 GB trống).

  python make_voices.py ref                     tạo 3 giọng mẫu: voices/ref-0.wav, ref-1.wav, ref-2.wav
  python make_voices.py lines 1                 tạo 13 câu, giọng clone từ voices/ref-1.wav
  python make_voices.py lines 1 receive,loop    chỉ làm lại vài câu
  python make_voices.py lines 1 receive --seed 21    làm lại một câu với seed khác nếu đọc chưa hay

Giọng mẫu được "thiết kế" từ một câu mô tả, rồi mọi câu đều clone từ đúng file mẫu đó,
nên cả 13 câu cùng một giọng (chỉ dùng mô tả thì mỗi lần ra giọng hơi khác).
"""
import argparse
import json
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
from voxcpm import VoxCPM

HERE = Path(__file__).resolve().parent
OUT = HERE / "voices"
VOICE = "(A young woman from southern Vietnam, warm, clear and friendly narrator voice, calm medium pace)"
REF_TEXT = "Xin chào, mình là trợ lý của MODA. Hôm nay mình giới thiệu bàn làm việc chung giữa AI và con người, giúp khách mua sắm an toàn hơn."

parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=["ref", "lines"])
parser.add_argument("ref", nargs="?", type=int, help="số của giọng mẫu đã chọn (0, 1, 2)")
parser.add_argument("ids", nargs="?", default="all", help="các câu cần làm, cách nhau bởi dấu phẩy, hoặc all")
parser.add_argument("--seed", type=int, default=7)
args = parser.parse_args()
OUT.mkdir(exist_ok=True)

device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"Thiết bị: {device}" + (f" ({torch.cuda.get_device_name(0)})" if device == "cuda" else " — không thấy GPU NVIDIA, sẽ chậm"), flush=True)
t0 = time.time()
# optimize=False: không dùng torch.compile (trên Windows thường không chạy được).
model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False, optimize=False, device=device)
rate = model.tts_model.sample_rate
print(f"Đã nạp model sau {time.time() - t0:.0f} giây ({rate} Hz)", flush=True)


def speak(path: Path, seed: int, **kw) -> None:
    t1 = time.time()
    torch.manual_seed(seed)
    wav = model.generate(cfg_value=2.0, inference_timesteps=10, **kw)
    sf.write(path, wav, rate)
    print(f"  {path.name}: {len(wav) / rate:.1f} giây âm thanh, mất {time.time() - t1:.0f} giây", flush=True)


if args.mode == "ref":
    for seed in range(3):
        speak(OUT / f"ref-{seed}.wav", seed, text=VOICE + REF_TEXT)
    print("Nghe voices/ref-0.wav, ref-1.wav, ref-2.wav, chọn một giọng rồi chạy: python make_voices.py lines <số>")
    sys.exit(0)

if args.ref is None:
    sys.exit("Thiếu số giọng mẫu: python make_voices.py lines 1")
ref = OUT / f"ref-{args.ref}.wav"
if not ref.exists():
    sys.exit(f"Không thấy {ref}. Chạy python make_voices.py ref trước.")
lines = json.loads((HERE / "lines.json").read_text(encoding="utf-8"))["lines"]
wanted = list(lines) if args.ids == "all" else args.ids.split(",")
for key in wanted:
    # "Ultimate cloning": file mẫu kèm đúng lời của nó giữ giọng và nhịp gần nhất.
    speak(OUT / f"{key}.wav", args.seed, text=lines[key], prompt_wav_path=str(ref), prompt_text=REF_TEXT, reference_wav_path=str(ref))
print(f"Xong {len(wanted)} câu trong thư mục voices/. Chép các file <id>.wav (không cần ref-*.wav) sang máy Mac: docs/contest/video/work/voice/")
