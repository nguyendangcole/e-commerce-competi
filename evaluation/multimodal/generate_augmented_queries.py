"""Generate realistic augmented image queries for Image-to-Image retrieval robustness test.

Techniques applied:
1. Mild Crop: Zoom in / crop 10-15% margin (simulates user screenshot or crop).
2. Lighting variation: Brightness & contrast shift (simulates ambient light / camera sensors).
3. Compression & Mild Blur: JPEG compression (quality 60) + subtle blur (simulates messenger uploads / hand jitter).
4. Subtle Rotation: -3 to +3 degrees rotation with border handling.
"""
import io
import json
import random
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter

PROJECT_ROOT = Path(__file__).resolve().parents[2]
IMAGES_DIR = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "images"
AUG_DIR = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "augmented_images"
QUERIES_FILE = PROJECT_ROOT / "data" / "evaluation" / "retrieval" / "product_queries_50.json"

random.seed(42)


def augment_crop(img: Image.Image) -> Image.Image:
    """Crop 8-15% from random borders."""
    w, h = img.size
    left = int(w * random.uniform(0.05, 0.12))
    top = int(h * random.uniform(0.05, 0.12))
    right = int(w * random.uniform(0.88, 0.95))
    bottom = int(h * random.uniform(0.88, 0.95))
    return img.crop((left, top, right, bottom))


def augment_lighting(img: Image.Image) -> Image.Image:
    """Slight brightness and contrast change."""
    enh_b = ImageEnhance.Brightness(img)
    img_b = enh_b.enhance(random.choice([0.85, 0.9, 1.12, 1.18]))
    enh_c = ImageEnhance.Contrast(img_b)
    return enh_c.enhance(random.choice([0.9, 1.1, 1.2]))


def augment_compression_blur(img: Image.Image) -> Image.Image:
    """Mild blur and heavy JPEG compression."""
    blurred = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.5, 1.0)))
    buf = io.BytesIO()
    blurred.save(buf, format="JPEG", quality=random.randint(55, 70))
    buf.seek(0)
    return Image.open(buf)


def augment_rotation(img: Image.Image) -> Image.Image:
    """Subtle angle tilt (-3 to +3 deg)."""
    angle = random.choice([-3.5, -2.0, 2.0, 3.5])
    return img.rotate(angle, resample=Image.Resampling.BICUBIC, expand=False, fillcolor=(255, 255, 255))


def main():
    AUG_DIR.mkdir(parents=True, exist_ok=True)

    image_files = sorted(list(IMAGES_DIR.glob("*.jpg")) + list(IMAGES_DIR.glob("*.png")))
    print(f"Found {len(image_files)} catalog images in {IMAGES_DIR}")

    aug_queries = []
    qid = 100

    for img_path in image_files:
        sku = img_path.stem
        try:
            with Image.open(img_path) as raw_img:
                img = raw_img.convert("RGB")

                # 1. Crop
                c_img = augment_crop(img)
                c_name = f"{sku}_crop.jpg"
                c_img.save(AUG_DIR / c_name, format="JPEG", quality=90)
                aug_queries.append({
                    "id": f"IA{qid}",
                    "type": "image",
                    "image": f"data/evaluation/retrieval/augmented_images/{c_name}",
                    "relevant_skus": [sku],
                    "transformation": "crop",
                    "note": f"Cropped query for {sku}"
                })
                qid += 1

                # 2. Lighting
                l_img = augment_lighting(img)
                l_name = f"{sku}_lighting.jpg"
                l_img.save(AUG_DIR / l_name, format="JPEG", quality=90)
                aug_queries.append({
                    "id": f"IA{qid}",
                    "type": "image",
                    "image": f"data/evaluation/retrieval/augmented_images/{l_name}",
                    "relevant_skus": [sku],
                    "transformation": "lighting",
                    "note": f"Lighting adjusted query for {sku}"
                })
                qid += 1

                # 3. Compression + Blur
                b_img = augment_compression_blur(img)
                b_name = f"{sku}_compressed.jpg"
                b_img.save(AUG_DIR / b_name, format="JPEG", quality=60)
                aug_queries.append({
                    "id": f"IA{qid}",
                    "type": "image",
                    "image": f"data/evaluation/retrieval/augmented_images/{b_name}",
                    "relevant_skus": [sku],
                    "transformation": "compression_blur",
                    "note": f"Compressed and blurred query for {sku}"
                })
                qid += 1

        except Exception as e:
            print(f"Error processing {img_path}: {e}")

    print(f"Generated {len(aug_queries)} augmented image queries in {AUG_DIR}")

    # Load existing queries and replace/append augmented queries
    with open(QUERIES_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Keep text queries, replace old raw image queries with augmented ones
    text_queries = [q for q in data["queries"] if q.get("type") == "text"]
    data["queries"] = text_queries + aug_queries

    with open(QUERIES_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"Updated {QUERIES_FILE} with {len(text_queries)} text queries + {len(aug_queries)} augmented image queries.")


if __name__ == "__main__":
    main()
