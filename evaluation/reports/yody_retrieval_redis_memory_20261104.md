
# Báo cáo kiểm thử retrieval và Redis conversation memory — 2026-11-04

## Phạm vi và dữ liệu

Nguồn dữ liệu được kiểm tra là `metadata-20261104T071909Z-1-001.zip` cùng ba kho ảnh YODY được cung cấp tại `D:\Data DesktopL\Downloads`.

| Thành phần | Số file ảnh | SKU duy nhất | Khớp metadata | Coverage metadata |
| --- | ---: | ---: | ---: | ---: |
| Metadata | — | 1,182 | 1,182/1,182 | 100.0% |
| Studio | 3,473 | 1,182 | 1,182/1,182 | 100.0% |
| Model | 7,295 | 815 | 815/1,182 | 69.0% |
| Feedback | 1,982 | 79 | 79/1,182 | 6.7% |

Không có SKU ảnh mồ côi ở cả ba kho. Các trường retrieval quan trọng (`product_name`, `product_type`, `category`, `gender`, `color_family`, `material`, `description`, `caption`, `image_path`) đều không rỗng trên 1,182 bản ghi.

Thiết kế benchmark phù hợp: studio là gallery/index; model là image-query cùng SKU (815 SKU); feedback là image-query in-the-wild (79 SKU); text-query lấy `caption`/`product_name` và SKU là ground truth. Không dùng cùng một file ảnh làm query và gallery để tránh self-match/data leakage.

## Retrieval — metric đã có

Metric thống nhất: Hit-rate@k, Precision@k, Recall@k, MRR@k và latency trung bình. Báo cáo hiện hữu `retrieval_50_report.json` đo 31 text query và 150 ảnh query đã augment.

| Chiến lược | N | Hit@1 | Hit@3 | Hit@5 | Precision@5 | Recall@5 | MRR@5 | Latency trung bình |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Text → Image (FashionSigLIP) | 31 | 54.84% | 77.42% | 77.42% | 30.97% | 62.45% | 0.6505 | 34.55 ms |
| Text → Text (`fashion_text`) | 31 | 41.94% | 67.74% | 70.97% | 24.52% | 51.69% | 0.5296 | 34.73 ms |
| Image → Image, augment crop/light/JPEG | 150 | 99.33% | 99.33% | 99.33% | 19.87% | 99.33% | 0.9933 | 55.09 ms |

Kết luận từ metric đã đo: vector ảnh là baseline tốt hơn text-vector cho text query (+6.45 điểm Hit@5, +0.1209 MRR@5); truy hồi ảnh bền vững trước biến đổi ảnh trên bộ cũ.

## Retrieval YODY — baseline đã chạy

Gallery là 1,182 ảnh studio (một ảnh metadata tham chiếu cho mỗi SKU) trong collection Qdrant riêng `yody_product_embeddings_20261104`. Bộ query cố định có 150 mẫu không dùng lại file gallery: 50 text caption, 50 ảnh model và 50 ảnh feedback. Mỗi query chỉ có một SKU ground truth; do đó Recall@5 bằng Hit@5 và Precision@5 bằng Hit@5/5.

| Nhánh / chiến lược | N | Hit@5 | Precision@5 | Recall@5 | MRR@5 | nDCG@5 | Miss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Text caption → text vector | 50 | 100.0% | 20.0% | 100.0% | 0.9600 | 0.9705 | 0 |
| Text caption → image vector | 50 | 42.0% | 8.4% | 42.0% | 0.2413 | 0.2856 | 29 |
| Text caption → RRF | 50 | 76.0% | 15.2% | 76.0% | 0.5603 | 0.6102 | 12 |
| Model image → studio image | 50 | 46.0% | 9.2% | 46.0% | 0.3087 | 0.3457 | 27 |
| Feedback image → studio image | 50 | 28.0% | 5.6% | 28.0% | 0.1840 | 0.2076 | 36 |
| Tất cả image query → studio image | 100 | 37.0% | 7.4% | 37.0% | 0.2463 | 0.2766 | 63 |

Artefact tái lập: `data/external_eval/yody_20261104/benchmark_v1/queries.json`, `evaluation/reports/product_retrieval_20261104-144829.{json,md}` và `evaluation/reports/product_retrieval_20261104-152605.{json,md}`. Query text được lấy từ `caption`, vốn cùng nguồn metadata với mô tả index; kết quả text-vector 100% vì thế là **upper-bound/optimistic baseline**, không được diễn giải là chất lượng với câu hỏi tự nhiên của khách hàng.

Kết luận YODY: cross-modal text→image và image→studio đang yếu trên catalog thực (Hit@5 lần lượt 42.0% và 37.0%). Ảnh feedback khó hơn ảnh model (28.0% so với 46.0%), cho thấy khoảng cách domain giữa ảnh khách hàng và ảnh studio là lỗi retrieval ưu tiên khi nhóm bắt đầu optimization.

## Trạng thái chạy lại trên dataset YODY

Đã trích chính xác 1,182/1,182 ảnh studio metadata tham chiếu để làm gallery, sau đó index đủ 1,182 vector vào collection Qdrant riêng. Redis (`127.0.0.1:6379`) và Qdrant (`127.0.0.1:6333`) đã phản hồi. Index chạy CPU với `batch-size=4`, backend container được giữ tắt để nhường RAM.

Quy trình tái lập sau khi có dung lượng và dịch vụ:

1. Giải nén studio làm gallery, chọn ảnh model/feedback theo SKU làm query; giữ gallery và query là file khác nhau.
2. Index 1,182 SKU vào collection Qdrant riêng, không ghi đè `product_embeddings` đang dùng.
3. Chạy `evaluation/multimodal/run_eval.py` ở `top_k=1,3,5,10`, báo Hit/Precision/Recall/MRR/nDCG và p50/p95 latency theo text, model và feedback.
4. So sánh với baseline bảng trên, chỉ kết luận cải thiện/giảm khi cùng `k`, model và gallery.

## LLM / Redis conversation memory

| Hạng mục | Kết quả | Bằng chứng |
| --- | --- | --- |
| Giới hạn history + cắt context | PASS | `test_memory_keeps_only_recent_turns_and_truncates_context` |
| Redis JSON serialization, TTL refresh, clear | PASS (fake Redis) | `test_redis_store_serializes_messages_and_refreshes_ttl` |
| Redis server thật: PING, serialization, TTL, clear, session isolation | PASS | Redis tại `127.0.0.1:6379`; TTL sau ghi = 30 s, latency append đầu tiên = 6.095 ms |
| Context Redis vào LLM adapter ở turn kế tiếp và sau clear | PASS | Đã chạy `RAGChatService` với Redis thật và adapter LLM capture: turn 2 nhận lịch sử; sau `clear` adapter chỉ nhận câu mới |
| Test chat mặc định với mock search rỗng | FAIL (test fixture) | Clarification sớm không gọi LLM nên assertion `llm.queries[-1]` fail; không phải lỗi serialization/Redis memory |

Lưu ý chất lượng: đã xác nhận Redis server thật cho PING, serialization, TTL refresh, expiry thật (TTL 1 giây), `clear`, cách ly session và context vào LLM adapter. Chưa kiểm tra persistence sau Redis restart; đây là case end-to-end còn lại.

## Kết luận

Dataset YODY đã được benchmark thật và Redis conversation memory đã pass với server thật. Kết quả quan trọng nhất là baseline visual retrieval trên ảnh khác domain còn thấp, đặc biệt feedback→studio. Đây là baseline phù hợp để nhóm bắt đầu optimization; không nên dùng kết quả text caption→text vector 100% làm chỉ số chất lượng chatbot thực tế.
