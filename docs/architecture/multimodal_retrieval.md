# Multimodal Retrieval Architecture — Hybrid (image + text) product search

Tài liệu này mô tả tầng tìm kiếm sản phẩm: ba endpoint, chiến lược so khớp, cơ chế hợp
nhất (fusion) và cách đo chất lượng.

```
                 ┌─ /search/text        text → (image | text | rrf) vector
query (text/ảnh) ─┼─ /search/image       ảnh  → image vector
                 └─ /search/multimodal  ảnh + text → fusion (rrf | weighted | blend)
                                                  ↓
                            payload filter (color_family, product_type, gender)
                                                  ↓
                                   Qdrant product_embeddings (Cosine)
```

---

## 1. Ba lỗi đã sửa (và vì sao chúng làm search "vô dụng")

### 1.1 Query text bị so với *mô tả*, không phải với *ảnh*

FashionSigLIP là dual-encoder kiểu CLIP: nó chỉ được huấn luyện để kéo gần cặp **text ↔
ảnh**. Trước đây `/search/text` encode câu truy vấn rồi so với vector `fashion_text` (là
embedding của *description*), tức là so **text ↔ text** — nằm ngoài phân phối huấn luyện.
Trong không gian đó các câu dồn vào một chỏm nón hẹp, điểm số na ná nhau và thứ hạng mất ý
nghĩa.

Nay chiến lược do `SEARCH_TEXT_STRATEGY` quyết định:

| Giá trị | So khớp | Ghi chú |
| --- | --- | --- |
| `image` *(mặc định)* | query text ↔ **vector ảnh** sản phẩm | đúng chiều SigLIP được train |
| `text` | query text ↔ vector description | hành vi cũ, giữ để đối chứng |
| `rrf` | cả hai nhánh, hợp nhất theo thứ hạng | đắt gấp đôi, thường tốt nhất |

### 1.2 Payload filter trỏ vào field không tồn tại

`ProductFilter` lọc theo key `color_master` và `target_group`, trong khi ingest ghi payload
là `color_family` và `gender` (payload index cũng tạo trên hai key sau). Hai key kia chỉ là
*property chỉ-đọc* của `ProductPayload`, **không bao giờ được lưu vào Qdrant** — nên mọi
truy vấn có filter đều trả về 0 kết quả một cách im lặng. Đã sửa key, và
`GENDER_TO_TARGET_GROUPS` giờ nhận cả `Women`/`Men` (giá trị catalog) lẫn
`Ladieswear`/`Divided`/`Menswear` (giá trị H&M) qua `MatchAny`.

### 1.3 Model có thể chạy với trọng số ngẫu nhiên mà không báo lỗi

`open_clip.create_model_and_transforms` **không raise** khi không tải được checkpoint: nó
ghi log `Model initialized randomly` rồi trả về mạng chưa huấn luyện. Phía sau mọi thứ vẫn
"chạy": vector 768 chiều, chuẩn L2 = 1.0, HTTP 200 — nhưng mọi similarity là nhiễu, và
**index tạo trong trạng thái đó là rác**. Nguyên nhân thường gặp: hết dung lượng đĩa, mất
mạng, hoặc bị HF Hub giới hạn tốc độ.

`MultimodalEmbeddingService` giờ chạy một probe 3 câu ngay sau khi load model: nếu
`cos("black leggings", "black tights")` không cách `cos("black leggings", "a photo of a
dog")` quá 0.05 thì raise ngay với hướng dẫn xử lý. Tắt bằng
`EMBEDDING_REQUIRE_PRETRAINED=false`. Kiểm tra thủ công:

```powershell
python scripts/check_model_weights.py
```

Model đã huấn luyện cho spread ~0.24–0.27; model ngẫu nhiên cho ~0.01 (thậm chí âm).

---

## 2. Modality gap — vì sao không được cộng thẳng điểm

Trong không gian CLIP/SigLIP, vector ảnh và vector text nằm ở hai cụm tách rời. Độ lớn
điển hình:

```
cosine(query text, ảnh sản phẩm)    ≈ 0.10 – 0.35   (biên độ hẹp)
cosine(ảnh truy vấn, ảnh sản phẩm)  ≈ 0.60 – 0.90   (biên độ rộng)
```

Cộng thẳng `score_img + score_txt` thì nhánh ảnh (biên độ rộng hơn) quyết định toàn bộ thứ
hạng, nhánh text thành trang trí. Ba cách xử lý, cài trong
[`ai/multimodal/retrieval/multimodal_search.py`](../../ai/multimodal/retrieval/multimodal_search.py):

| Hàm | Cách làm | Khi nào dùng |
| --- | --- | --- |
| `reciprocal_rank_fusion` | `Σ w_b / (k + rank_b)`, chỉ dùng **thứ hạng** | mặc định — bất biến với thang đo nên miễn nhiễm modality gap |
| `weighted_score_fusion` | chuẩn hoá min-max/z-score **từng nhánh** rồi cộng có trọng số | khi cần giữ thông tin "cách biệt bao nhiêu" |
| `blend_query_vectors` | `normalize(α·v_ảnh + (1-α)·v_text)`, một vector một lần search | truy vấn dạng "ảnh này nhưng màu đen" |

Toàn bộ là hàm thuần (không Qdrant, không torch) nên test được trực tiếp.

### RRF làm gì (ví dụ có trong test)

| SKU | rank ảnh | cos ảnh | rank text | cos text | tổng thô | RRF |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1 | 0.90 | 3 | 0.18 | **1.08** → hạng 1 | 0.03227 → đồng hạng 1 |
| B | 2 | 0.62 | 2 | 0.25 | 0.87 → hạng 2 | 0.03226 → hạng 3 |
| C | 3 | 0.60 | **1** | 0.26 | 0.86 → hạng 3 | 0.03227 → đồng hạng 1 |

C là sản phẩm khớp text nhất nhưng bị tổng thô đẩy xuống cuối; RRF kéo nó lên đồng hạng
nhất. `k = 60` (giá trị gốc của Cormack et al.) giảm ảnh hưởng của vài hạng đầu; `k` nhỏ
hơn làm fusion "winner-takes-all" hơn.

---

## 3. Endpoint `/api/v1/search/multimodal`

`multipart/form-data`, mọi tham số đều tuỳ chọn trừ việc **phải có ít nhất một** trong
`file` (ảnh) hoặc `query` (text) — thiếu cả hai trả `400 empty_query`.

| Tham số | Ý nghĩa |
| --- | --- |
| `file` | ảnh truy vấn (JPEG/PNG/WebP, ≤ 5 MB) |
| `query` | câu truy vấn hoặc mệnh đề chỉnh sửa ("but in black") |
| `mode` | `rrf` *(mặc định)* \| `weighted` \| `blend` |
| `alpha` | trọng số ảnh khi `mode=blend` (0..1, mặc định 0.6) |
| `color`, `product_type`, `gender` | **payload filter chính xác** |
| `top_k` | 1..50 |

Hành vi:

* Chỉ có ảnh → `image_only`, giữ nguyên cosine gốc (không phải điểm RRF).
* Chỉ có text → đi theo `SEARCH_TEXT_STRATEGY`.
* Có cả hai → fusion theo `mode`.
* Filter không khớp gì → **tự bỏ filter, search lại**, và đặt `filter_relaxed: true` (tránh
  trả rỗng khi LLM/người dùng trích sai thuộc tính). Tắt bằng `SEARCH_RELAX_FILTER_IF_EMPTY=false`.

Response có `evidence[]`: thứ hạng và điểm thô của từng sản phẩm **trong từng nhánh**, nên
một kết quả hybrid giải thích được:

```json
{"product_id": "SP00006", "fused_score": 0.0325,
 "ranks": {"image": 2, "text": 7}, "scores": {"image": 0.81, "text": 0.24}}
```

Lưu ý khi đọc: **không so sánh** `scores.image` với `scores.text` — hai modality khác thang
đo, đó chính là lý do fusion làm việc trên thứ hạng.

### Ràng buộc cứng phải nằm ở filter, không nằm ở text

"Màu đen", "nữ", "đầm" là thuộc tính rời rạc mà vector hay nhầm. Đưa vào `color`/`gender`/
`product_type` (payload filter — chính xác tuyệt đối) thay vì kỳ vọng `alpha` hay nhánh
text xử lý hộ. `blend` chỉ là *gợi ý mềm*.

### Fusion phía server (một round trip)

`ProductVectorRepository.search_fused()` dùng Query API của Qdrant (prefetch + `Fusion.RRF`)
để hợp nhất ngay trong Qdrant. Rẻ hơn (1 round trip) nhưng response chỉ có điểm đã hợp
nhất, **không có thứ hạng từng nhánh**. Dùng nó khi cần độ trễ; dùng fusion phía service
khi cần giải thích.

---

## 4. Đo chất lượng

[`evaluation/multimodal/run_eval.py`](../../evaluation/multimodal/run_eval.py) với 21 truy
vấn trong [`data/evaluation/retrieval/product_queries.json`](../../data/evaluation/retrieval/product_queries.json)
(text tiếng Anh, 2 truy vấn tiếng Việt đối chứng, truy vấn ảnh, truy vấn hybrid, truy vấn
có filter).

Một sản phẩm được tính là đúng khi SKU nằm trong `relevant_skus` **hoặc** payload khớp toàn
bộ `relevant_attributes` (nhãn yếu suy từ catalog — tự mở rộng khi index catalog đầy đủ mà
không phải gán tay). Kích thước tập đúng được đếm bằng cách quét collection một lần, nên
Recall@k có nghĩa thật.

Chỉ số: `hit_rate@k`, `recall@k`, `precision@k`, `mrr@k`, `ndcg@k`.

```powershell
# so sánh đúng câu hỏi quan trọng nhất: text↔text vs text↔ảnh vs rrf
python evaluation/multimodal/run_eval.py --compare --report

# so sánh các kiểu fusion trên truy vấn hybrid
python evaluation/multimodal/run_eval.py --compare-hybrid --images-root .

# một cấu hình cụ thể
python evaluation/multimodal/run_eval.py --strategy image --top-k 10
```

Truy vấn ảnh/hybrid tự động bị **skip** (kèm lý do) nếu thiếu file ảnh, và số lượng skip
được ghi vào báo cáo — không bao giờ âm thầm tính thành "trượt".

### Thứ tự kiểm tra khi search có vấn đề

1. `python scripts/check_model_weights.py` — model có trọng số thật không?
2. Collection có bao nhiêu điểm? (`python scripts/check_qdrant.py`) — index rỗng thì mọi
   tinh chỉnh đều vô nghĩa.
3. `python scripts/check_text_truncation.py --csv <catalog.csv>` — description có bị cắt ở
   64 token không?
4. Rồi mới tới chiến lược: `run_eval.py --compare`.

---

## 5. Việc còn lại

* **Sparse/BM25 branch**: dense vector rất kém với SKU (`SP02999`), tên riêng, con số.
  Qdrant hỗ trợ sparse vector + RRF native; thêm `sparse_vectors_config` khi tạo collection
  rồi bổ sung một prefetch nữa.
* **Reranker (cross-encoder)**: lấy top-50 rồi rerank bằng `BAAI/bge-reranker-v2-m3` trên
  `product_name + description`. Đắt nhưng đẩy `precision@5` mạnh nhất.
* **Tiếng Việt**: text tower của SigLIP là tiếng Anh. Dùng `query_understanding_service`
  sinh `semantic_query` tiếng Anh + thuộc tính để filter, hoặc thêm nhánh vector thứ ba
  embed `product_name + description` bằng `multilingual-e5-base` (đã có sẵn từ tuần 4) rồi
  RRF chung.
* **Chống truncation lúc index**: thay vì embed nguyên description, embed chuỗi ngắn gọn
  dồn thông tin quan trọng lên đầu (tên + màu + chất liệu + loại + mệnh đề đầu).
