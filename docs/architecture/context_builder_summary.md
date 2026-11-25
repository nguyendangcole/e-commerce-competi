# 📑 Báo Cáo Tổng Hợp: Context Builder trong Kiến Trúc RAG

> **Module**: `ai/rag/context/context_builder.py`  
> **Kiểm thử**: `backend/tests/unit/test_context_builder.py` (100% Pass)  
> **Vai trò**: Tầng tiền xử lý và đóng gói ngữ cảnh tri thức (Knowledge Context) đứng giữa **Retrieval (Qdrant)** và **Generation (LLM - Qwen)**.

---

## 1. Tổng Quan & Vấn Đề Giải Quyết

Khi hệ thống Retrieval (Dense E5 / BM25 / RRF) trả về Top-K Chunks tài liệu:
- Chunks bị **phân mảnh (fragmented)**: Một bảng biểu hoặc điều khoản chính sách có thể bị cắt làm 2 chunk.
- Xuất hiện **trùng lặp (duplicates)**: Các câu truy vấn mở rộng (Multi-Query) có thể lấy về các chunk giống hệt nhau.
- Nguy cơ **tràn Context Window của LLM**: Top-K chunks quá dài làm tốn token, tăng độ trễ và giảm khả năng chú ý (lost in the middle).
- Thiếu **trích dẫn nguồn minh bạch (Citations)**: Khách hàng và LLM cần biết thông tin lấy từ điều khoản / file chính sách nào.

👉 **Context Builder ra đời để chuyển đổi Top-K raw chunks thô thành một khối ngữ cảnh sạch sẽ, liền mạch, có trích dẫn `[1], [2]` và tối ưu độ dài cho LLM.**

---

## 2. Pipeline 5 Bước Xử Lý Cốt Lõi (Core Pipeline)

```mermaid
flowchart TD
    A["Raw Retrieved Chunks (Top-K từ Qdrant)"] --> B["Bước 1: Neighbor Expansion (Mở rộng lân cận)"]
    B --> C["Bước 2: Exact Deduplication (Khử trùng lặp)"]
    C --> D["Bước 3: Merge Adjacent Chunks (Ghép nối liền mạch)"]
    D --> E["Bước 4: Token Budgeting (Kiểm soát dung lượng)"]
    E --> F["Bước 5: Citation Mapping & Markdown Formatting"]
    F --> G["Output: Clean Markdown Context + Citations Metadata"]
```

---

### Chi Tiết 5 Bước Xử Lý:

### 🔹 Bước 1: Neighbor Expansion (Mở rộng lân cận $\pm 1$)
- **Nhiệm vụ**: Tự động lấy thêm chunk liền trước (`prev_chunk_id`) hoặc liền sau (`next_chunk_id`) nếu chunk hiện tại bắt đầu/kết thúc lửng lơ giữa câu hoặc giữa bảng dữ liệu.
- **Ý nghĩa**: Giữ trọn vẹn ngữ nghĩa của điều khoản chính sách.

### 🔹 Bước 2: Exact Deduplication (Khử trùng lặp chính xác)
- **Nhiệm vụ**: Nhận diện các chunk trùng nhau dựa trên khóa duy nhất `(doc_id, chunk_id)`.
- **Cơ chế**: Loại bỏ bản sao nhưng vẫn giữ lại điểm liên quan cao nhất (`highest_score`) và duy trì thứ tự xếp hạng của Retrieval.

### 🔹 Bước 3: Merge Adjacent Chunks (Hợp nhất khối liền kề)
- **Nhiệm vụ**: Nếu các chunk liên tiếp nhau thuộc cùng một `section_id` (ví dụ: Chunk #0 và #1 của Mục `2.1 Thời hạn đổi trả`), hệ thống sẽ nối liền nội dung của chúng thành **1 khối thống nhất (MergedBlock)** thay vì hiển thị rời rạc.
- **Tối ưu bảng biểu**: Tự động khử lặp Header của bảng Markdown nếu 2 mảnh liền nhau cùng chứa tiêu đề bảng.

### 🔹 Bước 4: Token / Character Budgeting (Quản lý ngân sách Context)
- **Cấu hình**: `max_tokens = 1500`, `max_chars = 4500`.
- **Cơ chế**: Lần lượt thêm các MergedBlock theo thứ tự ưu tiên điểm số từ cao xuống thấp cho đến khi chạm ngưỡng budget. Các block vượt ngưỡng sẽ bị cắt giảm an toàn.
- **Ý nghĩa**: Đảm bảo prompt luôn vừa vặn trong context window của mô hình ngôn ngữ (Qwen), giảm độ trễ sinh từ (generation latency).

### 🔹 Bước 5: Citation Mapping & Markdown Formatting (Gán trích dẫn nguồn)
- **Nhiệm vụ**: Gán nhãn trích dẫn số học `[1]`, `[2]`, `[3]` cho từng khối tài liệu độc lập kèm đường dẫn Breadcrumb rõ ràng.
- **Định dạng đầu ra**: Markdown chuẩn với thanh phân cách `\n\n---\n\n`.

---

## 3. Cấu Trúc Dữ Liệu Đầu Vào & Đầu Ra (Input / Output Contract)

### 📥 Đầu vào (Input):
- Danh sách `Sequence[KnowledgeChunkResult]` hoặc `Sequence[KnowledgeHit]` từ Qdrant.
- Metadata mỗi chunk: `chunk_id`, `doc_title`, `section_id`, `section_title`, `breadcrumb`, `source`, `content`, `score`, `prev_chunk_id`, `next_chunk_id`.

### 📤 Đầu ra (Output - `BuildContextResult`):
1. **`context_text` (str)**: Đoạn văn bản Markdown sạch nhúng trực tiếp vào System Prompt của LLM.
2. **`citations` (list[CitationSource])**: Danh sách metadata có cấu trúc phục vụ trả về API Response cho Frontend:
   - `citation_id`: Số thứ tự `1, 2, ...`
   - `doc_title`: Tên tài liệu gốc (ví dụ: *Sổ tay chính sách MODA*)
   - `section_title`: Tên điều khoản (ví dụ: *2.1 Thời hạn đổi trả*)
   - `breadcrumb`: Cây thư mục (ví dụ: *Sổ tay > 2. Đổi trả > 2.1 Thời hạn*)
   - `source`: Tên file gốc (`chinh_sach.md`)
   - `score`: Điểm tương đồng cao nhất
3. **`total_tokens_est` (int)**: Số lượng token ước tính đã sử dụng.
4. **`total_blocks` (int)**: Số khối tài liệu độc lập sau khi ghép.

---

## 4. Ví Dụ Minh Họa Trực Quan (Example Walkthrough)

### 🔹 Ngữ cảnh Prompt sinh ra cho LLM (`context_text`):
```markdown
[1] Sổ tay chính sách MODA > 2. Đổi trả > 2.1 Thời hạn
Hàng nguyên giá được đổi trả trong vòng 30 ngày kể từ ngày mua. Hàng giảm giá dưới 50% chỉ được đổi size trong 14 ngày.

---

[2] Sổ tay chính sách MODA > 10. Câu hỏi thường gặp > 10.3 Trả góp
MODA hỗ trợ trả góp 0% lãi suất qua thẻ tín dụng cho đơn hàng từ 3.000.000 VNĐ trở lên.
```

### 🔹 Câu trả lời của LLM với Citation:
> *"Dạ theo chính sách của cửa hàng, bạn có thể đổi trả hàng nguyên giá trong vòng **30 ngày** [1]. Đối với đơn hàng lớn, cửa hàng cũng có hỗ trợ **trả góp 0%** qua thẻ tín dụng [2] ạ."*

---

## 5. Kết Quả Kiểm Thử (Unit Tests Coverage)

Các test cases trong [`backend/tests/unit/test_context_builder.py`](file:///Users/nguyencolece/Desktop/retail%20system/backend/tests/unit/test_context_builder.py):
1. ✅ **`test_merge_adjacent_chunks`**: Ghép thành công 2 chunk liền kề của mục 2.1 thành 1 citation duy nhất `[1]`.
2. ✅ **`test_deduplicate_identical_chunks`**: Loại bỏ chính xác các chunk trùng lặp và giữ lại điểm cao nhất.
3. ✅ **`test_budget_enforcement_cuts_overflow`**: Cắt bỏ an toàn khi tổng độ dài vượt quá `max_chars` hoặc `max_tokens`.
4. ✅ **`test_neighbor_expansion_logic`**: Tự động gọi repository lấy chunk lân cận khi được kích hoạt.
5. ✅ **`test_empty_input_handling`**: Xử lý mượt mà khi không có chunk nào trả về (trả về context rỗng không gây crash).
