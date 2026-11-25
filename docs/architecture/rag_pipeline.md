# RAG Pipeline Architecture — Knowledge Base (AI-14 → AI-21)

Tài liệu này mô tả pipeline RAG trên **tài liệu văn bản** (sổ tay chính sách, bảng giá
dịch vụ, FAQ) — song song và độc lập với pipeline multimodal trên **catalog sản phẩm**.

```
data/knowledge/*.md|txt|pdf
        │
        ├─ AI-15  load + clean            ingestion/documents/load_documents.py
        │           NFC, bỏ header/footer, nối dòng gãy, chuẩn hoá bullet
        │
        ├─ AI-16  structure-aware chunk   ingestion/documents/chunk_documents.py
        │           heading → block → pack ≤ 900 ký tự + overlap + breadcrumb
        │
        ├─ AI-17  text embedding          ai/rag/embeddings/text_embedder.py
        │           multilingual-e5-base, mean pooling, L2 normalize
        │
        ├─ BM25   sparse term weights     ai/rag/retrieval/sparse_retriever.py
        │           tokenizer tiếng Việt (số, %, bigram, bỏ dấu)
        │
        ├─ AI-18  Qdrant collection       database/vector/collections.py
        │           knowledge_chunks · dense "text" 768-d Cosine + sparse "bm25" (IDF)
        │
        ├─ AI-19  indexing pipeline       ingestion/pipelines/rag_pipeline.py
        │           scripts/index_knowledge.py
        │
        ├─ AI-20  retrieval API           POST /api/v1/search/knowledge
        │           backend/app/services/knowledge_service.py
        │           hybrid = dense + BM25 → RRF   (ai/rag/retrieval/hybrid_retriever.py)
        │
        └─ AI-21  evaluation              evaluation/rag/run_eval.py
                    hit_rate@k · recall@k · precision@k · MRR@k
```

---

## 1. Vì sao không dùng fixed-size chunking?

Sổ tay MODA **không phải văn xuôi liên tục**: 11 mục đánh số, các tiểu mục (2.1, 4.2,
7.3…), 11 bảng giá/size và 14 câu FAQ. Cắt cửa sổ cố định 500 ký tự trên tài liệu này gây
ba lỗi rất cụ thể:

| Vấn đề | Hậu quả khi retrieve |
| --- | --- |
| Cắt giữa bảng, mất dòng tiêu đề | Chunk chỉ còn `\| Áo sơ mi \| 30.000 \| 45.000 \|` — mô hình không biết 30.000 là giặt ướt hay giặt khô |
| Trộn cuối mục 3 (bảo hành) với đầu mục 4 (giặt ủi) | Vector nằm giữa hai chủ đề, không gần truy vấn nào |
| Mất ngữ cảnh mục cha | Chunk “45.000 (giặt tay)” không biết mình thuộc *bảng giá giặt ủi* |

Vì vậy chiến lược được chọn là **structure-aware section chunking with breadcrumb
enrichment** — chunk theo cấu trúc tài liệu, không theo độ dài cố định.

## 2. Chiến lược áp dụng (AI-16)

1. **Tách theo heading.** Markdown `#`/`##`/`###`, hoặc heading đánh số dạng
   `4.1 Bảng giá` khi nguồn là PDF/TXT. Mỗi tiểu mục là một đơn vị nghĩa — phần lớn câu
   hỏi khách hàng được trả lời trọn vẹn bởi đúng một tiểu mục.
2. **Tách section thành block**: đoạn văn / bảng markdown / danh sách / mục FAQ.
   Không bao giờ cắt *bên trong* một dòng bảng hay một gạch đầu dòng.
3. **Gộp block đến ngưỡng `max_chars` (900).** Mục ngắn → 1 chunk. Mục dài → cắt tại ranh
   giới block → câu/dòng/item, kèm **overlap 120 ký tự** tính theo *đơn vị nguyên vẹn*
   (câu, dòng bảng, item) nên chunk không bao giờ bắt đầu giữa câu.
4. **Lặp lại dòng tiêu đề bảng** trong mọi mảnh của một bảng bị cắt.
5. **FAQ giữ nguyên tử**: một câu hỏi + câu trả lời = một chunk (kể cả khi ngắn hơn
   `min_chars`), vì đó chính là mức granularity mà khách hàng đặt câu hỏi.
6. **Gắn breadcrumb vào text đem đi embed**:
   `Sổ tay… > 4. Dịch vụ giặt ủi > 4.1 Bảng giá` + nội dung chunk.
   Đây là phần “giữ section context” của ticket: một dòng giá đứng riêng vẫn embed đúng
   ngữ cảnh “giá giặt ủi”. Breadcrumb **không** nằm trong `content`, nên tầng sinh câu trả
   lời vẫn nhận văn bản sạch và có thể trích dẫn `section_id`.
7. **Gộp chunk vụn** (< `min_chars` = 200) vào chunk liền kề trong cùng section.

### Vì sao 900 / 200 / 120?

- Tiếng Việt với tokenizer đa ngữ ≈ **3 ký tự / token** → 900 ký tự ≈ **300 token**, an
  toàn trong cửa sổ 512 token của các model e5, không bị truncate.
- 5 chunk × 900 ký tự ≈ 4.500 ký tự ngữ cảnh — vừa với prompt của Qwen mà vẫn còn chỗ cho
  lịch sử hội thoại.
- Overlap 120 ký tự ≈ **13%**, đủ để một câu nằm trên đường cắt xuất hiện ở cả hai chunk,
  nhưng không thổi phồng số điểm trong Qdrant.
- Cả ba tham số đọc từ `KNOWLEDGE_CHUNK_*`; `evaluation/rag/run_eval.py --max-chars …
  --overlap …` cho phép đo lại chất lượng khi đổi tham số.

### Kết quả trên sổ tay MODA

| Chỉ số | Giá trị |
| --- | --- |
| Ký tự sau khi làm sạch | 23.599 |
| Số section nhận diện được | 33 |
| Số chunk | 55 |
| Kích thước chunk (min / trung bình / max) | 147 / 412 / 925 ký tự |
| Token ước lượng trung bình | ~137 |
| Phân bố loại chunk | 17 bảng · 15 danh sách · 14 FAQ · 9 văn bản |

Kiểm tra nhanh: `make knowledge-preview` hoặc
`python scripts/index_knowledge.py --dry-run --preview 5`.

## 3. Schema (AI-14)

`database/vector/knowledge_schemas.py` — `KnowledgeChunkPayload`:

| Nhóm | Trường |
| --- | --- |
| Định danh | `chunk_id` (`<doc_id>::<section_id>#<index>`), `doc_id`, `doc_title`, `source`, `doc_type`, `language`, `version`, `effective_date` |
| Cấu trúc | `section_id`, `section_title`, `heading_path[]`, `heading_level`, `content_type` (`text`/`table`/`list`/`faq`) |
| Nội dung | `content`, `chunk_index`, `position`, `char_count`, `token_estimate` |
| Liên kết | `prev_chunk_id`, `next_chunk_id` — mở rộng ngữ cảnh mà không cần search lần hai |
| Nguồn gốc | `ingested_at` |

Point id trong Qdrant = `uuid5(chunk_id)` → **index lại tài liệu không đổi sẽ ghi đè đúng
những point cũ**, không sinh trùng lặp.

## 4. Embedding (AI-17)

Knowledge base dùng **text encoder riêng**, không dùng FashionSigLIP: SigLIP được huấn
luyện để khớp ảnh thời trang với caption tiếng Anh ngắn, còn ở đây là văn bản tiếng Việt
dài và bảng biểu.

- Mặc định: `intfloat/multilingual-e5-base` — 768-d (đồng bộ với collection sản phẩm),
  cửa sổ 512 token, mạnh với tiếng Việt.
- E5 là model bất đối xứng: passage thêm tiền tố `passage: `, query thêm `query: ` —
  xử lý sẵn trong `KnowledgeTextEmbedder`.
- Mean pooling theo attention mask + chuẩn hoá L2 → dùng Cosine trong Qdrant.
- `KNOWLEDGE_EMBEDDING_MOCK_MODE=true` bật `HashingTextEmbedder` (hashing trick, không
  cần tải model) để chạy pipeline/CI/demo trên máy không có torch. **Chỉ có tín hiệu từ
  vựng, không phải ngữ nghĩa** — không dùng để đánh giá chất lượng thật.

## 5. Collection & retrieval (AI-18, AI-20)

- Collection `knowledge_chunks`, named vector `text` (768-d, Cosine), payload index
  keyword: `chunk_id`, `doc_id`, `doc_type`, `language`, `section_id`, `content_type`,
  `version`.
- `POST /api/v1/search/knowledge` (alias `/api/v1/search_knowledge`):
  câu hỏi → encode query → Qdrant top-K → danh sách chunk kèm `breadcrumb`, `section_id`,
  `score`. Lọc tuỳ chọn theo `doc_id`, `doc_type`, `section_id`, `content_types`.
- Model chưa sẵn sàng → `503 service_unavailable`; collection chưa index →
  `503 collection_not_ready` kèm gợi ý chạy `scripts/index_knowledge.py`.
- `KnowledgeSearchService.build_context()` ghép các chunk thành context block có trích dẫn
  section — điểm nối sang tầng sinh câu trả lời (Qwen) ở tuần sau.

### Hybrid retrieval: dense + BM25

```
câu hỏi ─┬─ e5 "query: …"   → dense search  (vector "text")  ─┐
         └─ BM25 query terms → sparse search (vector "bm25")  ─┴─ RRF (k=10) → cross-encoder (optional) → Top-K
```

**Vì sao cần.** e5 hiểu diễn đạt khác nhau ("bao lâu tiền về thẻ" ≈ "thời gian hoàn
tiền") nhưng làm mờ **token chính xác**: số tiền, phần trăm, mã ("trả góp 0%",
"30.000 đ", "RFID"). Với câu Q20 "trả góp 0%", dense xếp mục 8.2 ở hạng 6, còn BM25 xếp
hạng 1. Ngoài ra khách hay **gõ không dấu**, và e5 đọc kiểu câu này rất kém.

**Lưu trữ.** BM25 là sparse vector `bm25` trong cùng collection, khai báo
`Modifier.IDF`: Qdrant tự tính IDF (`ln(1 + (N − n + 0.5)/(n + 0.5))`) và cập nhật khi
thêm/xoá chunk. Phía Python chỉ tính trọng số term
`tf·(k1+1) / (tf + k1·(1 − b + b·|d|/avgdl))`, với k1 = 1.2, b = 0.75 và `avgdl` = 103
**cố định**, để vector của một chunk không phụ thuộc vào tài liệu khác (re-index vẫn
idempotent). Filter payload áp dụng cho cả hai nhánh ngay trong Qdrant.

**Tokenizer tiếng Việt** (`sparse_retriever.py`):
- NFC, chữ thường; bỏ dấu phân cách hàng nghìn (`30.000` = `30000`), `2.1` giữ nguyên.
- `0%`, `30%` là một token.
- Thêm bigram âm tiết (`đổi_trả`), vì từ tiếng Việt phần lớn gồm 2 âm tiết.
- Bỏ dấu **bất đối xứng**: tài liệu được index cả `đổi` lẫn `doi`. Query có dấu chỉ khớp
  dạng có dấu (`đổi` ≠ `đội`); query không dấu khớp mọi dạng bỏ dấu về nó.

**Fusion.** RRF theo thứ hạng, vì cosine và BM25 khác thang đo. Hai lựa chọn được đo trên
bộ eval:
- `k = 10` thay vì 60 mặc định: với ~50 chunk, k = 60 phẳng đến mức hai thứ hạng trung
  bình thắng một hạng 1 rõ ràng.
- Câu hỏi **không dấu** hạ trọng số dense xuống 0.3
  (`KNOWLEDGE_UNACCENTED_DENSE_WEIGHT`). Không hạ về 0, để câu ASCII mà BM25 không khớp
  được (ví dụ tiếng Anh) vẫn có kết quả từ dense.

**Chế độ.** `mode` trong request: `hybrid` (mặc định, `KNOWLEDGE_SEARCH_MODE`), `dense`,
`sparse`. `sparse` không cần model embedding. Mỗi kết quả có `dense_rank/dense_score` và
`sparse_rank/sparse_score` để giải thích vì sao chunk lên top. Collection index trước khi
có hybrid không có vector `bm25`: API tự chạy dense (`mode: "dense"` trong response).
Pipeline index sẽ dừng và yêu cầu `python scripts/index_knowledge.py --recreate`.

**Kết quả** (22 câu, top-5, `multilingual-e5-base`, Qdrant thật = offline):

| Retrieval | Có dấu: hit@5 | Có dấu: MRR@5 | Không dấu: hit@5 | Không dấu: MRR@5 |
| --- | --- | --- | --- | --- |
| dense (cũ) | 0.955 | 0.909 | 0.591 | 0.511 |
| sparse (BM25) | 1.000 | 0.917 | 1.000 | 0.913 |
| **hybrid** | **1.000** | **0.977** | **1.000** | 0.818 |

Hybrid tốt nhất với câu có dấu. Với câu không dấu, BM25 đứng riêng vẫn nhỉnh hơn. Nếu
kênh chat chủ yếu nhận câu không dấu, có thể hạ tiếp `KNOWLEDGE_UNACCENTED_DENSE_WEIGHT`.

## 6. Đánh giá (AI-21)

`evaluation/rag/run_eval.py` với 22 câu hỏi tiếng Việt trong
`data/evaluation/rag/knowledge_questions.json`. Một chunk được tính là đúng khi
`section_id` của nó nằm trong `expected_sections` của câu hỏi.

- Chế độ **offline** (mặc định): chunk + embed trong bộ nhớ, xếp hạng cosine — không cần
  Docker, tiện để so sánh các tham số chunking.
- Chế độ **`--qdrant`**: gọi đúng service mà API dùng → đo cái endpoint thực sự trả về.
- Chỉ số: `hit_rate@k`, `recall@k`, `precision@k`, `mrr@k`, thứ hạng trung bình của hit
  đầu tiên; `--report` ghi JSON + Markdown vào `evaluation/reports/`.
- `--mode hybrid|dense|sparse` chọn cách retrieval; `--compare-modes` in bảng so sánh cả
  ba. Offline dùng cùng công thức BM25 + RRF với API, nên số liệu hai chế độ trùng nhau.

## 7. Trả lời qua `/chat`: Routing + Multi-Query / RAG-Fusion

`POST /api/v1/chat` ([rag_service.py](../../backend/app/services/rag_service.py)) dùng chung
knowledge base với `/search/knowledge`, nhưng đặt thêm một bước lập kế hoạch trước khi tìm:

```
câu hỏi ─► planner (1 lần gọi Qwen3-1.7B, JSON) ─► route + câu truy vấn viết lại
             │
             ├─ product / mixed ─► mỗi câu tiếng Anh ─► search_text ─┐
             │                                                      ├─ RRF ─► sản phẩm
             ├─ policy / mixed  ─► câu gốc + câu viết lại tiếng Việt ─► knowledge search ─ RRF ─► chunk [1..n]
             └─ chitchat        ─► không tìm, trả lời xã giao
                                                     ─► Qwen trả lời, trích dẫn [n] = sources[n-1]
```

- **Routing** ([query_router.py](../../ai/rag/core/query_router.py)): `product` | `policy` |
  `mixed` | `chitchat`. Chỉ nhánh được chọn mới chạy, nên câu hỏi chính sách không kéo sản
  phẩm ngẫu nhiên vào prompt.
- **Multi-Query**: routing và viết lại câu truy vấn nằm trong cùng một lần gọi LLM, vì trên
  CPU mỗi lần gọi tốn nhiều giây. Câu cho catalog luôn là tiếng Anh (FashionSigLIP chỉ hiểu
  tiếng Anh), nên đây cũng là bước dịch câu hỏi tiếng Việt.
- **RAG-Fusion**: tìm với từng câu rồi gộp bằng RRF (`k = 60`). Kết quả mà nhiều cách diễn
  đạt cùng tìm ra sẽ được đẩy lên. Nhánh chính sách luôn giữ câu gốc của khách trong phép
  gộp, câu viết lại chỉ bổ sung chứ không thay thế.
- **Dự phòng**: LLM ở mock mode, lỗi, hoặc trả JSON không hợp lệ thì chuyển sang routing
  bằng từ khóa (không có câu viết lại). Nếu LLM kết luận `chitchat` nhưng câu có từ khóa sản
  phẩm/chính sách thì dùng kết quả của từ khóa, vì bỏ sót một câu hỏi thật là lỗi đắt hơn.

Cấu hình (`RAG_*` trong `.env.example`): `RAG_QUERY_PLANNER`,
`RAG_MULTI_QUERY_COUNT` (0 = chỉ routing + dịch), `RAG_FUSION_RRF_K`,
`RAG_FUSION_PREFETCH`, `RAG_KNOWLEDGE_TOP_K`.

`RAG_QUERY_PLANNER` chọn ai quyết định route và ai viết câu truy vấn:

| Giá trị | Routing | Multi-Query / RAG-Fusion | Gọi LLM trước khi tìm |
| --- | --- | --- | --- |
| `hybrid` | semantic (e5) | Qwen, chỉ cho nhánh mà route cần | có, trừ chitchat |
| `llm` | Qwen | Qwen, trong cùng lần gọi | luôn luôn |
| `semantic` | semantic (e5) | không | không |
| `rules` | từ khóa | không | không |

`hybrid` ([HybridQueryPlanner](../../ai/rag/core/query_router.py)) giữ route của semantic
router (đo được ở mục dưới) và chỉ hỏi Qwen các câu viết lại của nhánh cần tìm, bằng prompt
riêng ngắn hơn (một ví dụ cùng route). JSON của Qwen không đổi được route. Khi Qwen ở mock
mode hoặc trả JSON hỏng, mỗi nhánh tìm bằng đúng câu khách gõ: routing vẫn chạy, chỉ mất
RAG-Fusion.

Chưa đo: tác động của Multi-Query lên hit@k. Chỗ dự kiến có lợi nhất là câu gõ **không
dấu** ở chế độ `dense` (mặc định trong `config.py`; hit@5 = 0.591 ở bảng trên): câu viết
lại có đủ dấu nên e5 đọc được. Ở chế độ `hybrid`, 22 câu hỏi hiện có đã đạt hit@5 = 1.0,
nên cần bộ câu hỏi khó hơn (W5-30) mới thấy khác biệt.

### Semantic routing và đánh giá routing

`RAG_QUERY_PLANNER=semantic` dùng [semantic_router.py](../../ai/rag/core/semantic_router.py):
so tin nhắn với các câu mẫu của từng route trong
[route_exemplars.json](../../data/routing/route_exemplars.json) bằng multilingual-e5 (đã
load sẵn cho knowledge base). Điểm của một route là trung bình 3 cosine cao nhất. Mỗi câu mẫu
có thêm bản không dấu (sinh tự động). Tin nhắn có nhiều vế được chấm thêm từng vế, loại
`mixed` khỏi phép so vì một vế chỉ có một ý. Vế nào dẫn trước route thứ hai ít nhất 0.02 thì
được bỏ phiếu; hợp các nhánh được bỏ phiếu ra `mixed`. Router này không viết lại câu truy vấn.

`evaluation/rag/run_routing_eval.py` so sánh các router trên 74 tin nhắn có nhãn: 22 câu hỏi
sổ tay (policy), 14 truy vấn text sản phẩm, và 38 câu trong
[routing_queries.json](../../data/evaluation/rag/routing_queries.json) gồm câu hỗn hợp,
chitchat, câu sản phẩm tiếng Việt, câu chính sách có nhắc tên sản phẩm. `--unaccented` thêm
bản không dấu (tổng 127). Script dừng lại nếu một câu đánh giá trùng với câu mẫu hoặc câu
few-shot của LLM. Chỉ số: accuracy, macro-F1, F1 theo route, **coverage** (route dự đoán
có tìm đủ các nguồn mà route đúng cần không), độ trễ.

| Router | Tập | Accuracy | Macro-F1 | Coverage | Mixed recall | Độ trễ p50 |
| --- | --- | --- | --- | --- | --- | --- |
| rules | 74 câu có dấu | 0.703 | 0.673 | 0.919 | 0.833 | ~0 s |
| **semantic** | 74 câu có dấu | **0.905** | **0.895** | **0.960** | 0.833 | 0.11 s |
| rules | + bản không dấu (127) | 0.685 | 0.664 | 0.905 | 0.818 | ~0 s |
| **semantic** | + bản không dấu (127) | **0.858** | **0.856** | **0.929** | 0.773 | 0.11 s |

Đọc kết quả:

- Rules sai nhiều nhất ở câu chính sách có tên sản phẩm ("Giặt ủi một chiếc áo sơ mi hết
  bao nhiêu tiền?" → mixed): chỉ đúng 45% trên 22 câu hỏi sổ tay, semantic đúng 91%.
- Điểm yếu còn lại của semantic là câu **không dấu**: cosine của e5 dồn sát nhau (~0.94) nên
  các vế ít khi dẫn trước đủ 0.02 để bỏ phiếu, và câu hỏi dạng "Co ... khong?" về sản phẩm
  bị kéo về policy.
- Cách chấm vế loại `mixed` được sửa **sau khi** xem lỗi trên chính tập này (accuracy 0.850
  → 0.858 trên 127 câu). Chưa có tập held-out: cần một bộ câu mới để xác nhận số liệu,
  trước khi chỉnh thêm margin hay câu mẫu.
- LLM planner chưa chạy trên tập này: trên máy dev (CPU AVX2, 8 GB) mỗi câu mất vài phút.
  Chạy trên máy có GPU: `python evaluation/rag/run_routing_eval.py --routers semantic,llm`.
