# System Architecture — Fashion Retail AI System

Tài liệu này mô tả kiến trúc tổng thể của hệ thống **Fashion Retail AI System**, bao gồm các thành phần (components) theo **4 tầng (Layers)** và cách chúng tương tác với nhau trong các luồng xử lý chính. Tài liệu được thiết kế để vừa phản ánh đúng cấu trúc hệ thống hiện tại, vừa dùng làm đầu vào trực tiếp để vẽ **System Architecture Diagram** (Draw.io, Canva, Mermaid, v.v.).

---

## 1. Kiến trúc Tổng quan 4 Tầng (4-Layer Architecture)

```text
+-----------------------------------------------------------------------------------+
| LAYER 1: INPUT CHANNELS                                                           |
|  [Software Interface: Web UI / Storefront / Admin UI]   [RFID Hardware / Reader]  |
+-----------------------------------------------------------------------------------+
                                  |                                   |
                                  v                                   v
+-----------------------------------------------------------------------------------+
| LAYER 2: ORCHESTRATION & ROUTING                                                  |
|  [Input Gateway & Validation]                                                     |
|        |                                                                          |
|        +--> [Conversation Memory] (bổ sung ngữ cảnh hội thoại)                    |
|        |                                                                          |
|        +--> [Intent & Modality Router / Query Planner]                            |
|                  |-- Clarification Gate (hỏi lại nếu thiếu thông tin)             |
|                  |-- Route: Product | Policy | Mixed | Chitchat                   |
+-----------------------------------------------------------------------------------+
         |                          |                                 |
         v                          v                                 v
+-----------------------------------------------------------------------------------+
| LAYER 3: CORE PROCESSING & RETRIEVAL                                              |
|  +---------------------------+  +------------------------+  +------------------+  |
|  | Product Retrieval Module  |  | Policy Retrieval Module|  | RFID Resolution  |  |
|  | - Text-to-Product         |  | - Hybrid Search        |  | Module (External |  |
|  | - Image-to-Product        |  |   (Dense + Sparse)     |  | / Integration)   |  |
|  |   (+ Detection/Crop)      |  | - RRF & Reranker       |  | - Tag Decoding   |  |
|  | - Multimodal (Blend/RRF)  |  | - Context Builder      |  | - SKU/State Map  |  |
|  +---------------------------+  +------------------------+  +------------------+  |
|        |         |                        |                          |            |
|        |         +------> [Gate 2: Quality Check & Step-back] <------+            |
|        v                                  v                          v            |
|  +-----------------------------------------------------------------------------+  |
|  | DATA & INDEX STORE                                                          |  |
|  | [Vector Index Store]      [Session & Cache Store]     [Asset/Doc Storage]   |  |
|  | - Product Embeddings      - Conversation History      - Product Images      |  |
|  | - Knowledge Chunks                                    - Policy Handbooks    |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
                                  |
                                  v
+-----------------------------------------------------------------------------------+
| LAYER 4: GENERATION & RESPONSE                                                    |
|  [Context Aggregator & Prompt Builder] --> [LLM Generation] --> [Response Output] |
+-----------------------------------------------------------------------------------+
```

---

## 2. Chi tiết các Components theo từng Tầng

### Layer 1 – Input Channels (Kênh tiếp nhận đầu vào)
1. **Software Interface (`apps/web-ui`, `apps/storefront`, `apps/admin-ui`)**
   - Giao diện khách hàng (tìm kiếm bằng chữ, tải ảnh sản phẩm, tìm kiếm kết hợp ảnh + chữ, chat hỏi đáp mua sắm & chính sách).
   - Giao diện quản trị (nhập dữ liệu sản phẩm, tải tài liệu chính sách/FAQ).
2. **RFID Hardware / Edge Reader *(Module tích hợp ngoại vi)***
   - Thiết bị đọc thẻ RFID gắn trên sản phẩm tại cửa hàng (mỗi thẻ chứa mã định danh riêng, SKU, size).
   - Gửi tín hiệu quét thẻ phục vụ tra cứu tồn kho, xác thực sản phẩm và hỗ trợ quy trình đổi trả/thanh toán tại quầy.
   - *Ghi chú hiện trạng:* Trong phạm vi domain của cửa hàng (`data/knowledge/so_tay_chinh_sach_moda_store.md`), thẻ RFID là định danh vật lý của từng sản phẩm; phần xử lý tín hiệu/truy xuất RFID do module tích hợp riêng đảm nhiệm trước khi đưa vào hệ thống chung.

---

### Layer 2 – Orchestration & Routing (Điều phối & Phân luồng)
1. **Input Gateway (`backend/app/main.py`, `backend/app/api/routes/*`, `backend/app/middleware/*`)**
   - Tiếp nhận request từ các kênh đầu vào (Chat, Search Text/Image/Multimodal, Knowledge Search, Product/Document Ingestion).
   - Thực hiện kiểm tra hợp lệ dữ liệu (validation kích thước/định dạng ảnh, schema đầu vào), gắn Request ID, đo thời gian xử lý và chuẩn hoá lỗi.
2. **Conversation Memory (`ai/rag/memory/conversation_memory.py`, `session_store.py`)**
   - Quản lý lịch sử hội thoại theo `session_id`.
   - Bổ sung ngữ cảnh từ các lượt hỏi trước để biến câu hỏi ngắn/mơ hồ thành câu truy vấn đầy đủ trước khi định tuyến.
3. **Intent & Modality Router / Query Planner (`ai/rag/core/query_router.py`, `semantic_router.py`)**
   - Phân loại ý định người dùng thành 4 nhánh: `product` (tìm sản phẩm), `policy` (hỏi chính sách/FAQ), `mixed` (cả hai), hoặc `chitchat` (giao tiếp thông thường).
   - **Multi-Query Rewriting:** Viết lại câu hỏi thành nhiều biến thể truy vấn phù hợp với từng kho dữ liệu (ví dụ: dịch/mở rộng sang tiếng Anh cho tìm kiếm sản phẩm, giữ/mở rộng tiếng Việt cho tài liệu chính sách).
   - **Clarification Gate (`backend/app/services/rag_service.py`):** Nếu yêu cầu tìm sản phẩm quá chung chung và thiếu ràng buộc cần thiết, hệ thống dừng lại để hỏi làm rõ thay vì trả về kết quả ngẫu nhiên.

---

### Layer 3 – Core Processing & Retrieval (Xử lý lõi & Truy xuất)

#### A. Product Retrieval Module (`backend/app/services/retrieval_service.py`, `ai/multimodal/*`)
- **Text-to-Product Pipeline:** Mã hoá câu truy vấn văn bản thành vector ngữ nghĩa đa phương thức và đối chiếu với vector sản phẩm trong kho (mặc định so khớp với vector hình ảnh sản phẩm để đảm bảo độ chính xác chéo phương thức), sau đó có thể qua bước Reranker.
- **Image-to-Product Pipeline:** Kiểm tra ảnh đầu vào → (tuỳ chọn) phát hiện và cắt vùng trang phục mục tiêu theo category/product type (`Grounding DINO`) → trích xuất vector đặc trưng ảnh → tìm kiếm tương đồng đa biến thể/màu sắc (Multi-Colorway MaxSim) → (tuỳ chọn) Reranker.
- **Multimodal Retrieval Pipeline (Text + Image):**
  - Chế độ `auto`: tự động nhận diện câu truy vấn chỉnh sửa ảnh (ví dụ: *"cùng mẫu này nhưng màu đen"*) để dùng `blend`, ngược lại dùng `rrf`.
  - Chế độ `blend`: kết hợp vector ảnh và vector chữ ngay ở phía truy vấn theo trọng số `alpha` (có thể do LLM tự ước lượng động theo mức độ thay đổi màu sắc/kiểu dáng/loại trang phục).
  - Chế độ `rrf` / `weighted`: chạy song song nhánh ảnh và nhánh chữ rồi hợp nhất bảng xếp hạng.

#### B. Policy Retrieval Module (`backend/app/services/knowledge_service.py`, `ai/rag/*`)
- **Hybrid Search (Dense + Sparse):** Chạy song song tìm kiếm ngữ nghĩa (Dense vector) và tìm kiếm từ khoá chính xác (BM25 Sparse vector — rất quan trọng cho các mã/thuật ngữ như `RFID`, `VNPay-QR`, số ngày bảo hành), sau đó hợp nhất bằng **Reciprocal Rank Fusion (RRF)**.
- **Reranking (`ai/rag/retrieval/reranker.py`):** (Tuỳ chọn bật) Sắp xếp lại các đoạn tài liệu ứng viên bằng Cross-Encoder để tăng độ chính xác.
- **Context Builder (`ai/rag/context/context_builder.py`):** Mở rộng các đoạn lân cận (`±1` chunk), khử trùng lặp, gộp các đoạn liền kề, cắt gọn theo giới hạn token và đánh số trích dẫn `[1], [2]...`.

#### C. Gate 2 – Quality Check & Step-back (`backend/app/services/rag_service.py`)
- Kiểm tra chất lượng kết quả sau vòng truy xuất đầu tiên.
- Nếu độ tự tin/bằng chứng yếu, sinh thêm 1 truy vấn khái quát hơn (**Step-back query**), truy xuất bổ sung và gộp với kết quả cũ bằng RRF.

#### D. RFID Resolution Module *(Module tích hợp)*
- Nhận tín hiệu mã thẻ RFID từ đầu đọc phần cứng.
- Giải mã, khử nhiễu/trùng lặp lượt quét và ánh xạ mã thẻ sang `SKU` / `article_id` / trạng thái sản phẩm & giao dịch để trả về dữ liệu sản phẩm hoặc ngữ cảnh cho hệ thống.

#### E. Data & Index Store (`database/*`, `storage/*`)
- **Vector Index Store (`Qdrant`):**
  - Collection `product_embeddings`: lưu vector ảnh (`image`), vector mô tả (`fashion_text`) và metadata sản phẩm (`sku`, `article_id`, `product_name`, `category`, `color`, `material`, v.v.).
  - Collection `knowledge_chunks`: lưu vector ngữ nghĩa (`text`), vector thưa (`bm25`) và metadata cấu trúc tài liệu (`doc_id`, `section_id`, `breadcrumb`, `prev/next_chunk_id`).
- **Session & Cache Store (`Redis`):** Lưu lịch sử hội thoại ngắn hạn theo `session_id`.
- **Asset & Document Storage (`storage/`, `data/knowledge/`):** Lưu trữ ảnh sản phẩm và tệp tài liệu chính sách gốc.

---

### Layer 4 – Generation & Response (Tổng hợp & Sinh câu trả lời)
1. **Context Aggregator & Prompt Builder (`ai/rag/generation/prompts.py`)**
   - Gom kết quả từ các nhánh truy xuất (Product Cards + Policy Chunks đã gắn nhãn `[n]`) cùng câu hỏi gốc và ngữ cảnh hội thoại vào System Prompt chuẩn hoá.
2. **LLM Generation (`backend/app/services/llm_service.py`, `ai/rag/generation/*`)**
   - Nhận prompt đã tổng hợp, sinh câu trả lời tự nhiên (hỗ trợ tiếng Việt/tiếng Anh), bắt buộc bám sát dữ liệu truy xuất được (grounded) và gắn trích dẫn `[n]` tương ứng với nguồn chính sách.
   - Với nhánh `chitchat`, trả lời trực tiếp không cần truy xuất kho dữ liệu.
3. **Response Output**
   - Trả về câu trả lời văn bản kèm danh sách **Product Cards**, **Policy Citations/Sources**, và **Plan/Evidence metadata** cho tầng giao diện hiển thị.

---

## 3. Bảng Tương tác giữa các Components (Interaction Matrix)

| Thành phần nguồn | Thành phần đích | Dữ liệu trao đổi | Mục đích |
| :--- | :--- | :--- | :--- |
| **Software Interface** | **Input Gateway** | Text query, Image file, Multimodal input, `session_id` | Gửi yêu cầu tìm kiếm hoặc chat |
| **RFID Hardware Reader** | **RFID Resolution Module** | Tín hiệu thẻ RFID (Tag ID / EPC) | Quét nhận diện sản phẩm vật lý |
| **Input Gateway** | **Conversation Memory** | `session_id`, raw query | Lấy lịch sử để làm rõ câu hỏi |
| **Input Gateway / Memory** | **Intent & Modality Router** | Contextualized query, input modality | Phân loại intent & tách nhánh xử lý |
| **Intent & Modality Router** | **Clarification Gate** | QueryPlan, missing constraints | Hỏi lại user nếu thiếu thông tin lọc |
| **Intent & Modality Router** | **Product Retrieval Module** | Multi-query variants (EN), image bytes | Kích hoạt tìm kiếm sản phẩm |
| **Intent & Modality Router** | **Policy Retrieval Module** | Multi-query variants (VI/EN) | Kích hoạt tìm kiếm chính sách/FAQ |
| **Product / Policy Retrieval** | **Vector Index Store** | Query vectors (Dense / Sparse) + Filters | Truy xuất Top-K ứng viên tương đồng |
| **Product / Policy Retrieval** | **Gate 2 (Step-back)** | Ranked hits & retrieval scores | Đánh giá chất lượng, truy xuất bù nếu yếu |
| **RFID Resolution Module** | **Data Store / Context Aggregator** | SKU, trạng thái sản phẩm/giao dịch | Cung cấp thông tin sản phẩm từ thẻ RFID |
| **Retrieval Modules** | **Context Aggregator** | Top-K Products, Merged Policy Chunks `[n]` | Gom ngữ cảnh sạch trước khi đưa vào LLM |
| **Context Aggregator** | **LLM Generation** | Grounded System Prompt + Context + Query | Sinh câu trả lời có căn cứ & trích dẫn |
| **LLM Generation** | **Conversation Memory** | User query + Final answer | Lưu lượt hội thoại mới vào session |
| **LLM Generation** | **Software Interface** | Answer, Product Cards, Citations `[n]` | Hiển thị kết quả cho người dùng |

---

## 4. Tóm tắt các Luồng Pipeline Chính (Dùng cho các Chart chi tiết)

1. **General Query Pipeline:**
   `User Input / RFID` → `Input Gateway` → `Memory Contextualization` → `Router & Multi-Query` → *(nhánh Retrieval tương ứng)* → `Gate 2 Quality Check` → `Context Aggregator` → `LLM Generation` → `Response`.
2. **Text Retrieval (Product):**
   `Text Query` → `Query Normalization / Rewrite` → `Multimodal Text Encoding` → `Vector Similarity Search` → `(Optional) Reranking` → `Context Aggregator → LLM Generation`.
3. **Image Retrieval (Product):**
   `Image Upload` → `Validation` → `(Optional) Object Detection & Crop` → `Image Feature Encoding` → `Multi-Variant Similarity Search` → `(Optional) Reranking` → `Context Aggregator → LLM Generation`.
4. **Multimodal Retrieval (Text + Image):**
   `Image + Text` → `Fusion Mode Selector (Auto / Blend / RRF)` → *(Nếu Blend: tính `alpha` & trộn vector; nếu RRF: chạy song song 2 nhánh)* → `Vector Search & Fusion` → `Context Aggregator → LLM Generation`.
5. **Policy Text Processing (RAG):**
   `Policy Query` → `Hybrid Search (Dense + BM25)` → `RRF Fusion` → `(Optional) Reranking` → `Context Builder (Neighbor Expand + Dedup + Citation)` → `LLM Generation`.
6. **RFID Retrieval *(Integration Flow)*:**
   `RFID Tag Signal` → `Tag Decoding & Deduplication` → `SKU / Product Mapping` → `Inventory / Transaction Lookup` → `Context Aggregator → LLM Generation`.

---

## 5. Gợi ý Prompt ngắn để vẽ System Architecture Diagram (GPT / Canva)

Nếu bạn muốn đưa sang GPT hoặc Canva để sinh sơ đồ tổng quan **không chứa tên công nghệ cụ thể**, có thể copy đoạn cấu trúc sau:

> Vẽ một **System Architecture Diagram** theo chiều **Trên → Dưới** gồm **4 tầng (Layers)** dạng các khối hộp chữ nhật bo góc, kết nối bằng mũi tên một chiều rõ ràng, không liệt kê tên công nghệ/thư viện cụ thể:
> - **Layer 1 – Input Channels:** `Software Interface (Text / Image / Chat)` và `RFID Hardware / Edge Reader`
> - **Layer 2 – Orchestration & Routing:** `Input Gateway` → `Conversation Memory` → `Intent & Modality Router (with Clarification Gate)`
> - **Layer 3 – Core Processing & Retrieval:**
>   - 3 module xử lý song song: `Product Retrieval Module (Text / Image / Multimodal)`, `Policy Retrieval Module (Hybrid + Context Builder)`, và `RFID Resolution Module`
>   - Kết nối qua khối kiểm tra chất lượng `Quality Check & Step-back`
>   - Nối xuống lớp lưu trữ ở đáy Layer 3: `Data & Index Store (Product Catalog Index, Policy Knowledge Index, Session Cache, Asset Storage)`
> - **Layer 4 – Generation & Response:** `Context Aggregator` → `LLM Generation` → `Response Output (Answer, Product Cards, Citations)`
