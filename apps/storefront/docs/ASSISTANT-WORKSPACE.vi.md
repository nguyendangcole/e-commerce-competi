# Trợ lý MODA — trang làm việc và công cụ phong cách (v3)

Đặc tả cho phiên bản thứ ba của trợ lý AI, gồm ba phần:

- Một trang riêng tại `/assistant`.
- Các công cụ chăm sóc khách hàng thao tác trên dữ liệu thật: tra cứu đơn hàng, yêu cầu đổi/trả/huỷ đơn, chuyển sang nhân viên.
- Các công cụ phong cách dùng camera hoặc ảnh: phân tích tông màu cá nhân, tìm size.

Thử đồ ảo và phụ kiện AR được lên kế hoạch cho giai đoạn sau.

Tài liệu này kế thừa [ASSISTANT-UX.md](ASSISTANT-UX.md) (v2: khung chat, chế độ dock, tìm bằng ảnh, câu hỏi tiếp nối). Mọi quy định ở đó vẫn giữ nguyên; tài liệu này chỉ mô tả phần thay đổi và phần mới. Bản tiếng Anh: [ASSISTANT-WORKSPACE.md](ASSISTANT-WORKSPACE.md).

---

## 1. Vì sao cần làm

Đồ án lấy **chăm sóc khách hàng** làm trọng tâm, nên trợ lý là phần chính của sản phẩm chứ không phải tính năng phụ. Ở v2, trợ lý chỉ là một nút tròn 52 px ở góc màn hình:

| Vấn đề | Hệ quả |
| --- | --- |
| Trợ lý không có địa chỉ riêng | Không gắn được vào menu, email hay mã QR tại cửa hàng; khách dễ bỏ qua. |
| Trợ lý chỉ biết trả lời | Khách hỏi "Đơn của tôi đâu?" chỉ nhận được link tới *Tài khoản*; hỏi "Tôi mặc size gì?" chỉ nhận được link tới bảng size. Khách vẫn phải tự làm. |
| Không nhớ gì về khách | Mỗi cuộc trò chuyện bắt đầu từ con số không: size, màu hợp, ngân sách. |
| Không có trải nghiệm để *thử* | Khách thích các trải nghiệm tương tác như soi da của Shopee hay đổi màu tóc của các hãng thuốc nhuộm. Hiện chưa có gì như vậy. |

### 1.1 Là AR, không phải VR

Soi da, đổi màu tóc hay thử đồ ảo đều là **AR (thực tế tăng cường)**: thêm hoặc thay đổi hình ảnh của người thật trên camera. **VR (thực tế ảo)** thay toàn bộ thế giới bằng cảnh 3D và cần kính chuyên dụng. Tài liệu, giao diện và báo cáo đều dùng "AR" hoặc "thử đồ ảo".

### 1.2 Chuyển ví dụ mỹ phẩm sang thời trang

MODA bán quần áo, giày và túi, không bán mỹ phẩm. Vì vậy các ý tưởng được giữ lại nhưng điều chỉnh cho phù hợp với mặt hàng:

| Ví dụ mỹ phẩm | Tương đương trong thời trang | Trạng thái |
| --- | --- | --- |
| Soi da → tư vấn dưỡng da | **Phân tích tông màu cá nhân** → quần áo có màu hợp với tông da | v3 |
| Quiz "Tôi hợp tông son nào?" | **Tìm size** → size đúng cho từng sản phẩm | v3 |
| Thử màu tóc | **Thử đồ ảo** trên ảnh của khách | sau này (§ 8) |
| AR son môi / phấn mắt | **AR phụ kiện** (kính, mũ, khuyên tai) trên camera trực tiếp | sau này, chỉ khi shop có bán phụ kiện (§ 8) |

---

## 2. Các quyết định

| Câu hỏi | Quyết định | Lý do |
| --- | --- | --- |
| Trang riêng hay nút chat? | **Cả hai, dùng chung một cuộc trò chuyện.** Nút chat vẫn có ở mọi trang; `/assistant` là trang đầy đủ. Hai nơi dùng chung `sessionStorage`, nên chuyển qua lại không mất gì. | Câu hỏi nhanh nên hỏi ngay cạnh sản phẩm; phiên dài, công cụ và hỗ trợ đơn hàng cần nhiều không gian hơn. |
| Công cụ chạy ở đâu? | **Ngay trong cuộc trò chuyện**, dưới dạng thẻ công cụ trong khung tin nhắn, ở cả nút chat lẫn trang riêng. Thanh bên của trang mở đúng các thẻ đó. | Trợ lý gợi ý công cụ đúng lúc ("Tôi mặc size gì?" → *Tìm size*). Kết quả công cụ trở thành một phần cuộc trò chuyện để các câu trả lời sau dùng tiếp. |
| Nhớ những gì? | Một **hồ sơ phong cách** (mùa màu, size, kiểu mặc) lưu trong `localStorage`, chỉ trên thiết bị này, có nút *Xoá*. Ảnh và khung hình camera **không bao giờ** được lưu hay tải lên. | Có ích qua nhiều lần ghé, không cần tài khoản, và không để dữ liệu sinh trắc học trên máy chủ. |
| Phân tích khuôn mặt ở đâu? | **Ngay trên trình duyệt** (MediaPipe Face Landmarker, chạy WASM). Chỉ kết quả ("Mùa Hạ, tông lạnh") rời khỏi thiết bị. | Bảo vệ quyền riêng tư (ảnh khuôn mặt là dữ liệu cá nhân nhạy cảm), không tốn chi phí (không cần máy chủ GPU), và nhanh (không phải tải ảnh lên). |
| Hành động chăm sóc khách hàng | **Hành động thật trên dữ liệu thật**: tra cứu đơn, yêu cầu đổi/trả/huỷ, gửi tin nhắn cho đội ngũ kèm nội dung cuộc trò chuyện. Mọi hành động đều được máy chủ kiểm tra lại. | Đây chính là phần chăm sóc khách hàng của đồ án. |
| Cách xây dựng | Giống v2: markup render phía máy chủ và JavaScript thuần (`public/assistant.js` + `public/assistant-tools.js`), không dùng React phía client. | Phần body của trang không bao giờ được hydrate (xem `PORTING.md`). |

---

## 3. Trang `/assistant`

### 3.1 Các lối vào

| Vị trí | Nội dung |
| --- | --- |
| Header | Biểu tượng lấp lánh cạnh nút tìm kiếm, có `aria-label` "MODA Assistant", dẫn tới `/assistant`. |
| Đầu khung chat | Nút biểu tượng *Mở toàn trang*; bị ẩn khi đang ở chính trang đó. |
| Trang sản phẩm | Nút *Tìm size của tôi* cạnh *Bảng size*; mở khung chat với công cụ tìm size cho đúng sản phẩm đó. |
| Câu trả lời của trợ lý | Chip công cụ trong câu trả lời, ví dụ *Tra cứu đơn hàng* hoặc *Tìm size của tôi* (§ 4.2). |
| Link trực tiếp | `/assistant?tool=colour \| size \| order \| contact` mở trang và khởi động sẵn công cụ đó, mỗi tab một lần, để tải lại trang không mở lại công cụ. Dùng được trong email, mã QR tại cửa hàng và bài đăng mạng xã hội. |

### 3.2 Bố cục

```
≥ 1280 px
┌────────────────┬──────────────────────────────────────┬──────────────────┐
│ CÔNG CỤ        │  MODA Assistant · Online      [Mới]  │ HỒ SƠ PHONG CÁCH │
│ 🎨 Tông màu    │ ──────────────────────────────────── │ Mùa     Hạ  ●    │
│ 📏 Tìm size    │                                      │ ●●●●●● bảng màu  │
│ 📷 Tìm bằng ảnh│  tin nhắn của bot / khách            │ Áo      M        │
│                │  thẻ sản phẩm: lưới 3 cột            │ Quần    M        │
│ HỖ TRỢ         │  thẻ công cụ (form, kết quả)         │ Kiểu mặc Vừa     │
│ 📦 Tra đơn     │                                      │ [Xoá hồ sơ]      │
│ ↩ Đổi trả      │                                      │                  │
│ 🚚 Giao hàng   │                                      │ LIÊN HỆ          │
│ 💬 Gặp nhân    │  [📎] [Hỏi về kiểu dáng, size…] [➤]  │ Zalo · Gọi       │
│    viên        │  Trợ lý tự động — …                  │                  │
└────────────────┴──────────────────────────────────────┴──────────────────┘
   260 px                    co giãn (≤ 840 px)                   300 px

1024–1279 px: hai cột. Phần hồ sơ và liên hệ chuyển xuống dưới danh sách
công cụ ở cột trái.
< 1024 px: một cột. Các công cụ thành một hàng chip cuộn ngang phía trên
cuộc trò chuyện; phần hồ sơ và liên hệ nằm bên dưới cuộc trò chuyện.
```

- Cột hội thoại lấp đầy màn hình bên dưới header dính (`height: calc(100dvh - header)`, `min-height: 560px`). Khung tin nhắn cuộn bên trong cột, nên ô nhập luôn hiển thị.
- Ở chế độ trang, khung chat là một vùng thường (`role="region"`, đặt nhãn bằng tiêu đề), không phải hộp thoại. Các nút Đóng, Mở rộng và Dock bị ẩn; trang này không hiển thị nút chat nổi.
- Các nút ở thanh bên mang `data-assistant-tool="…"`. Một trình xử lý click duy nhất khởi động công cụ trong cuộc trò chuyện rồi cuộn tới thẻ đó.

### 3.3 Chế độ trang trong `assistant.js`

Trang render cùng markup khung chat với nút chat: một component duy nhất là `ContactBubble`, bật thuộc tính `embedded`, và gắn thêm `data-embedded` lên phần tử gốc. Khi đó `mode()` trả về `'page'`, và script xử lý như sau:

- luôn mở;
- `close()` không làm gì;
- không có hành vi modal, không `inert`, không khoá cuộn;
- `Ctrl/⌘ + K` đưa con trỏ vào ô nhập;
- không đụng tới lựa chọn bố cục đã lưu (`docked`, `expanded`).

Layout cửa hàng bỏ nút chat nổi trên `/assistant`, nên trang không bao giờ có hai khung chat.

---

## 4. Công cụ bên trong cuộc trò chuyện

### 4.1 Thẻ công cụ

Mỗi công cụ là một tin nhắn có `role: 'tool'`:

```js
{ id, role: 'tool', tool: 'size', context: { product: 'linen-blazer' }, done: false, summary: null }
```

- **Đang mở:** thẻ hiển thị form. Form được tạo mới mỗi lần render, nên khi tải lại trang, công cụ dang dở xuất hiện lại dưới dạng form trống. Giá trị đã nhập không được lưu.
- **Hoàn tất:** thẻ thu lại thành một dòng ghi chú hệ thống (`summary`, ví dụ "Tìm size · Áo size M"). Kết quả được thêm vào như một tin nhắn bot bình thường, gồm chữ, thẻ sản phẩm và chip, nên Sao chép, Thử lại và câu hỏi tiếp nối vẫn hoạt động như trước.
- **Huỷ:** nút *×* trên thẻ xoá thẻ khỏi lịch sử.
- **Giới hạn:** mỗi lúc chỉ có một thẻ công cụ đang mở. Mở công cụ khác sẽ thay thẻ đang mở.
- **Focus:** khi thẻ mở, con trỏ vào ô đầu tiên. Nhấn *Esc* trong thẻ sẽ huỷ thẻ, không đóng khung chat.
- **Bố cục:** thẻ theo bề rộng khung chat. Form xếp một cột trong khung nhỏ, hai cột từ 560 px trở lên (chế độ mở rộng, dock, trang).

### 4.2 Trợ lý gợi ý công cụ

`AssistantReply` có thêm trường `tools: ToolName[]`. Các ý định có sẵn được gắn với công cụ như sau:

| Khách nói | Trợ lý trả lời | Chip công cụ |
| --- | --- | --- |
| "which size", "size guide", "too small" | lời khuyên ngắn về size | **Tìm size của tôi** |
| "my order", "track", "where is my" | "Tôi có thể tra giúp bạn" | **Tra cứu đơn hàng** |
| "return", "exchange", "refund" | chính sách trong một đoạn | **Yêu cầu đổi trả** |
| "colours that suit me", "my colours" (chưa có mùa màu) | giải thích phân tích tông màu là gì | **Tìm màu hợp với tôi** |
| "my colours", "in my colours" (đã có mùa màu) | sản phẩm thuộc bảng màu của mùa | — |
| "human", "agent", "talk to someone" | các kênh liên hệ kèm lời đề nghị | **Nhắn cho nhân viên** |

Chip công cụ là một nút có `data-assistant-tool`. Bấm vào sẽ mở công cụ ngay tại chỗ, không gửi tin nhắn.

### 4.3 Hồ sơ phong cách

Hồ sơ được lưu trong `localStorage` với khoá `moda:profile`:

```json
{
  "season": "summer",
  "undertone": "cool",
  "swatches": ["#A9C6E8", "#B9A7D6", "…"],
  "sizes": { "tops": "M", "bottoms": "M", "shoes": "39" },
  "fit": "regular",
  "measurements": { "height": 168, "weight": 57 },
  "updated": "2026-10-10"
}
```

- Mọi trường đều không bắt buộc. Mỗi công cụ chỉ ghi những trường nó đo được. Số đo chỉ được lưu khi ô *Nhớ trên thiết bị này* đang được tick (mặc định có tick, kèm nhãn rõ ràng).
- Hồ sơ được gửi kèm mỗi tin nhắn dưới tên `profile` (không kèm số đo). Máy chủ dùng hồ sơ để **xếp hạng, không bao giờ để lọc**: sản phẩm thuộc bảng màu của mùa và sản phẩm còn size của khách được đẩy lên trước. Riêng câu "in my colours" sẽ biến bảng màu thành bộ lọc màu.
- Hồ sơ hiển thị ở cột hồ sơ của trang; trong nút chat, sau khi đã lưu thông tin, nó hiện thành một dòng ghi chú. *Xoá hồ sơ* xoá khoá này và thông báo "Đã xoá hồ sơ phong cách".

---

## 5. Công cụ phong cách

### 5.1 Tông màu (phân tích màu cá nhân)

**Khách thấy gì**

1. **Giới thiệu:** "Tìm những màu tôn tông da của bạn. Ảnh của bạn chỉ ở trên thiết bị này." Có ba cách bắt đầu: *Dùng camera* · *Tải ảnh selfie* · *Trả lời 4 câu hỏi*.
2. **Camera / ảnh:** khung xem trực tiếp (lật gương) có viền oval canh mặt, kèm mẹo: "Ánh sáng ban ngày, không dùng filter làm đẹp, quay mặt về phía cửa sổ". Nút *Chụp* lấy một khung hình. Với ảnh tải lên, quá trình phân tích bắt đầu ngay.
3. **Kiểm tra:** nếu không thấy khuôn mặt, hoặc ánh sáng quá tối, quá sáng hay ám màu mạnh, thẻ báo rõ lý do và đưa ra hai lựa chọn: *Thử lại* hoặc *Trả lời câu hỏi*.
4. **Quiz:** bốn câu hỏi, luôn hiện cả sau khi chụp ảnh để xác nhận kết quả. Câu nào cũng có lựa chọn *Không chắc*.
5. **Kết quả:** gồm các phần sau, theo thứ tự:
   - tên mùa và một câu mô tả;
   - 8 ô màu nên mặc và 4 ô màu nên hạn chế;
   - độ tin cậy (*Cao / Trung bình / Thấp*, kèm lý do);
   - một tin nhắn bot gợi ý sản phẩm trong shop có các màu đó, kèm chip *Váy hợp màu tôi* và *Áo hợp màu tôi*.

**Cách hoạt động (trên trình duyệt)**

| Bước | Phương pháp |
| --- | --- |
| Khuôn mặt | MediaPipe Face Landmarker (`@mediapipe/tasks-vision`, phiên bản cố định, tải từ jsDelivr; model `float16` khoảng 3,6 MB, chỉ tải khi mở công cụ). Cho ra 478 điểm mốc, gồm cả mống mắt. |
| Mẫu da | Các điểm ảnh trong những đa giác nhỏ trên hai má và trán (chỉ số điểm mốc cố định). Bỏ các điểm có độ sáng ngoài khoảng 5–95 %, sau đó lấy trung vị của từng vùng. |
| Mẫu mắt / tóc | Mắt lấy từ các điểm mốc mống mắt (468–477). Tóc lấy từ một dải phía trên trán, và chỉ dùng khi dải này khác rõ với da và nền. |
| Không gian màu | sRGB → tuyến tính → XYZ (D65) → CIELAB. |
| Kiểm tra ánh sáng | L\* trung bình của da < 25 hoặc > 92 bị coi là ánh sáng kém. Ám màu mạnh cũng vậy: a\*/b\* trung vị của cả khung hình lệch xa vùng trung tính. |
| Tông da (ấm/lạnh) | Dùng góc màu `h = atan2(b*, a*)` của da: càng cao (càng vàng) thì càng ấm. `u = clamp((h − 57°) / 8°, −1, 1)`. |
| Độ đậm | Dựa trên độ sáng của da và độ tương phản giữa da với mắt và tóc: `d = clamp(((60 − L*da) / 15 + (tương phản − 40) / 20) / 2, −1, 1)`. |
| Quiz | Câu trả lời cộng vào `u` và `d` (xem bảng dưới). Kết quả ảnh và quiz được lấy trung bình; nếu chỉ làm quiz thì quiz quyết định. |
| Mùa | Ấm + sáng → **Xuân**; ấm + đậm → **Thu**; lạnh + sáng → **Hạ**; lạnh + đậm → **Đông**. |
| Độ tin cậy | `min(|u|, |d|)`: trên 0,5 là cao, trên 0,2 là trung bình, còn lại là thấp. Nếu ảnh và quiz ngược dấu nhau thì độ tin cậy là thấp và thẻ nói rõ điều đó. |

Face Landmarker cần WebGL. Khi trình duyệt không có WebGL, hoặc không tải được model, thẻ sẽ báo rõ và đề nghị làm quiz. Đóng khung chat hoặc chuyển sang tab khác sẽ tắt camera.

Các ngưỡng (57°, 8°, 60, 40) chỉ là **giá trị khởi điểm**. Chúng cần được hiệu chỉnh trên một bộ 30–50 ảnh chụp ánh sáng ban ngày có gán nhãn, trong phần đánh giá (§ 9). Tất cả nằm trong một khối hằng số ở đầu mã công cụ.

**Bộ câu hỏi**

| Câu hỏi | Lựa chọn → (u, d) |
| --- | --- |
| Gân ở mặt trong cổ tay bạn có màu… | xanh lá / rêu (+1, 0) · xanh dương / tím (−1, 0) · không rõ (0, 0) |
| Trang sức nào hợp với bạn hơn? | vàng (+1, 0) · bạc (−1, 0) · cả hai (0, 0) |
| Khi đi nắng, da bạn… | dễ rám (+0,5, +0,5) · bị đỏ rồi mới rám (0, 0) · bị đỏ, hiếm khi rám (−0,5, −0,5) |
| Màu tóc và mắt tự nhiên của bạn… | sáng hoặc dịu (0, −1) · trung bình (0, 0) · đậm, tương phản rõ với da (0, +1) |

**Ghép sản phẩm (máy chủ)**

- Bảng màu chỉ có một bản duy nhất, nằm trong `lib/colour-season.ts`; client nhận bảng màu qua API.
- Mỗi mùa có 8 ô màu *nên mặc* và 4 ô màu *nên hạn chế* (tên + mã hex).
- Tên màu của sản phẩm ("Dark Turquoise", "Off White", "Light Beige") được đổi sang mã hex qua bảng tên màu, có xử lý các tiền tố *light / dark / off*. Sau đó so với bảng màu trong không gian CIELAB (ΔE\*76).
- Một màu được coi là **hợp** khi ô *nên mặc* gần nhất cách nó không quá ΔE 22, đồng thời nó không nằm trong phạm vi ΔE 12 của bất kỳ ô *nên hạn chế* nào.
- Một sản phẩm hợp khi có ít nhất một màu còn hàng hợp. Thẻ sản phẩm ghi rõ màu đó ("In Navy").

### 5.2 Tìm size

**Khách thấy gì**

- Khi mở từ trang sản phẩm, thẻ gắn với đúng sản phẩm đó: "Tìm size cho *Linen Blazer*". Khi mở từ thanh bên, thẻ hỏi *Dùng cho?* (Áo · Quần/váy · Giày).
- Các ô nhập: chiều cao (cm), cân nặng (kg), kiểu mặc (Ôm · Vừa · Rộng). Nhóm tuỳ chọn *Chính xác hơn* có thêm vòng ngực, eo và hông (cm). Với giày: chiều dài bàn chân (cm) hoặc size EU thường mang.
- Kết quả gồm:
  - **"Chúng tôi gợi ý M"**, kèm lý do ("chiều cao 168 cm và vòng ngực 90 cm nằm trong khoảng của M");
  - size thay thế khi khách nằm giữa hai size ("Giữa M và L — chọn L nếu thích mặc rộng");
  - thông báo nếu size đó đã hết hàng ở sản phẩm này;
  - trên trang sản phẩm, nút *Chọn M* để chọn luôn size đó trên trang.

**Cách hoạt động (máy chủ)**

- Bảng size chính là bảng size của shop (`pdp_size_guide_html`, `_bottoms`, `_shoes` trong cài đặt theme), được đọc từ HTML thành dạng `{ size, số đo: [min, max] }`. Đổi bảng size thì công cụ tự đổi theo. Bảng size của từng sản phẩm được chọn theo đúng quy tắc của cửa sổ Bảng size (tag trước, rồi loại sản phẩm); quy tắc này được tách thành một hàm dùng chung.
- Điểm của mỗi size là tổng, trên các số đo khách đã nhập, của khoảng cách nằm ngoài khoảng của size đó chia cho độ rộng khoảng (bằng 0 nếu nằm trong khoảng). Size có điểm thấp nhất thắng. Nếu hai size chênh nhau không quá 0,25, kiểu mặc sẽ quyết định: *Rộng* chọn size lớn hơn, *Ôm* chọn size nhỏ hơn, *Vừa* chọn size điểm thấp hơn. Size còn lại được báo là size thay thế.
- Độ tin cậy:
  - cao khi mọi số đo nằm trong khoảng của size được chọn;
  - trung bình khi khách chỉ nhập chiều cao và cân nặng;
  - thấp khi có số đo nằm ngoài mọi dòng của bảng. Khi đó thẻ báo "Nằm ngoài bảng size — vui lòng nhắn cho nhân viên".

### 5.3 Tìm bằng ảnh

Giữ nguyên như v2 (§ 5 của ASSISTANT-UX.md). Trên thanh bên, đây chỉ là thêm một mục, bấm vào sẽ mở hộp chọn file.

---

## 6. Công cụ chăm sóc khách hàng

### 6.1 Tra cứu đơn hàng

- **Đã đăng nhập:** thẻ liệt kê 3 đơn gần nhất. Chọn một đơn để xem trạng thái. *Đơn khác* chuyển sang form nhập.
- **Khách vãng lai:** nhập mã đơn (`#1003` hoặc `1003`) và email đã dùng khi thanh toán.
- **Kết quả:** gồm các phần sau, theo thứ tự:
  - tên đơn và ngày đặt;
  - dòng trạng thái: *Đã đặt → Thanh toán (Đã thanh toán / Trả khi nhận hàng) → Đã giao cho vận chuyển → Đã nhận*. Đơn đã huỷ hiện *Đã huỷ*;
  - các sản phẩm (tên, phân loại, số lượng) và tổng tiền;
  - các hành động phù hợp: *Yêu cầu đổi trả*, *Yêu cầu huỷ đơn* (chỉ khi đơn chưa giao), *Nhắn cho nhân viên*.
- **Bảo mật:**
  - Mã đơn và email phải khớp cả hai (email không phân biệt hoa thường).
  - Sai mã đơn hay sai email đều nhận **cùng một** câu trả lời ("Không tìm thấy đơn hàng với mã và email này"), để form không bị dùng để dò xem mã đơn nào tồn tại.
  - Có giới hạn tần suất cho khách vãng lai (10 lần tra mỗi giờ cho mỗi IP), cộng thêm vào giới hạn chung của trợ lý.
  - Không trả về địa chỉ hay thông tin thanh toán.

### 6.2 Yêu cầu đổi, trả và huỷ đơn

- Bắt đầu từ kết quả tra đơn, nên đơn hàng đã được xác minh. Khách chọn:
  - loại yêu cầu (Trả hàng · Đổi hàng · Huỷ đơn);
  - lý do (Quá chật · Quá rộng · Không giống ảnh · Bị lỗi · Đổi ý · Khác);
  - ghi chú tuỳ chọn, tối đa 500 ký tự.
- Điều kiện được hiển thị trước khi gửi: đổi và trả áp dụng cho đơn đã giao, huỷ chỉ khi đơn chưa giao. Thẻ nêu rõ thời hạn 7 ngày và cho biết đội ngũ là bên quyết định cuối cùng.
- Khi gửi, máy chủ kiểm tra lại đơn (mã đơn + email), rồi ghi một tin nhắn liên hệ gắn nhãn `[Return request]`, `[Exchange request]` hoặc `[Cancellation request]`, kèm mã đơn, các sản phẩm và lý do. Câu trả lời: "Đã gửi yêu cầu cho đơn #1003. Chúng tôi sẽ email cho bạn tại a…@gmail.com trong vòng một ngày làm việc."

### 6.3 Nhắn cho nhân viên (chuyển giao)

- Gồm tên, email, số điện thoại (tuỳ chọn) và nội dung. Nội dung được điền sẵn "Chào bạn, tôi đang hỏi trợ lý về…" kèm câu hỏi gần nhất của khách.
- Ô *Gửi kèm cuộc trò chuyện* (mặc định có tick) đính kèm bản ghi dạng chữ của 10 tin nhắn gần nhất: chỉ có chữ và tên sản phẩm, không có ảnh.
- Tin nhắn được ghi qua cùng hàm `createContactMessage` với trang Liên hệ. Câu trả lời cho biết khi nào khách sẽ nhận được phản hồi, và liệt kê các kênh trực tiếp (Zalo, Messenger, hotline) cho việc gấp.

---

## 7. API (storefront)

Mọi công cụ gửi JSON tới `POST /api/assistant/tools/<tool>`. Lỗi dùng cùng dạng `{ error: { code, message } }` và cùng các mã lỗi với `/api/assistant`, thêm hai mã:

- `400 invalid`: một trường không hợp lệ; `field` cho biết trường nào.
- `404 not_found`: không tìm thấy đơn hàng.

| Công cụ | Request | Response (200) |
| --- | --- | --- |
| `size` | `{ product?, kind?, height, weight, chest?, waist?, hips?, foot?, shoe?, fit }` | `{ kind, size, alternative, confidence, reasons[], product?: { title, url, sizes[], available }, reply }` |
| `colours` | `{ season, gender? }` | `AssistantReply` + `palette: { season, name, description, wear[], avoid[] }` |
| `orders` | `{}` | `{ signed_in, orders: [{ name, number, created_at, total, status }] }`. Khách vãng lai nhận `signed_in: false` và danh sách rỗng. |
| `order` | `{ number, email }`, hoặc `{ number }` khi đã đăng nhập và đó là đơn của chính khách | `{ order: { name, number, created_at, status, steps[], items[], total, payment, can_return, can_cancel }, reply }` |
| `request` | `{ number, email, type, reason, note? }` | `{ ok: true, reply }` |
| `contact` | `{ name, email, phone?, message, transcript? }` | `{ ok: true, reply }` |

Các thay đổi đi kèm:

- `POST /api/assistant` nhận thêm `profile: { season?, sizes?, fit? }`, được kiểm tra từng trường giống như `history`.
- `AssistantReply` có thêm `tools: ('colour' | 'size' | 'order' | 'request' | 'contact')[]`.
- `AssistantCard` có thêm `note: string | null` ("In Navy").
- Interface lưu trữ có thêm `findOrderByNumber(number)`, cài đặt cho cả kho JSON cục bộ lẫn Supabase.

---

## 8. Giai đoạn sau: thử đồ ảo và AR phụ kiện

| | Thử đồ ảo (trên ảnh) | AR phụ kiện (camera trực tiếp) |
| --- | --- | --- |
| Trải nghiệm | Tải ảnh toàn thân, chọn sản phẩm, nhận ảnh mình mặc món đó sau 10–30 giây | Kính, mũ hoặc khuyên tai bám theo khuôn mặt theo thời gian thực |
| Kỹ thuật | Mô hình diffusion thử đồ (IDM-VTON, CatVTON, OOTDiffusion) chạy trên máy chủ GPU, hoặc qua API có sẵn (Replicate, fal.ai) | MediaPipe Face Landmarker + three.js, cần mô hình 3D (glTF) cho từng sản phẩm |
| Chi phí | Thời gian GPU, khoảng 0,01–0,05 USD mỗi ảnh nếu dùng API. Ảnh sản phẩm phải chụp trải phẳng hoặc trên người mẫu, nền sạch | Mỗi sản phẩm cần một mô hình 3D; đây là chi phí thật sự |
| Quyền riêng tư | Ảnh **có** rời khỏi thiết bị: cần sự đồng ý rõ ràng, xoá sau khi tạo ảnh, không dùng để huấn luyện | Ảnh ở lại trên thiết bị |
| Hiển thị ở đâu | Nút *Thử ngay* trên trang sản phẩm có ảnh trải phẳng phù hợp, và một thẻ công cụ | Nút *Thử* trên trang phụ kiện |
| Điều kiện | Có GPU hoặc ngân sách API, và chỉ ra mắt dạng "Beta" với nhãn rõ ràng | Chỉ khi shop có bán phụ kiện |

**Không làm:** dán ảnh quần áo 2D lên khung xương tư thế trên camera trực tiếp. Kết quả trông giả, làm giảm lòng tin nhiều hơn là tạo thêm giá trị.

---

## 9. Quyền riêng tư, khả năng tiếp cận, đánh giá

**Quyền riêng tư.** Ảnh khuôn mặt là dữ liệu cá nhân nhạy cảm theo Luật Bảo vệ dữ liệu cá nhân của Việt Nam (có hiệu lực từ ngày 1/1/2026).

- Việc phân tích diễn ra trên thiết bị; khung hình không bao giờ được tải lên hay lưu lại.
- Chỉ xin quyền camera sau khi khách bấm *Dùng camera*, và hiện lời giải thích trước khi trình duyệt hỏi quyền. Camera tắt ngay khi chụp xong hoặc khi đóng thẻ.
- Chỉ lưu kết quả suy ra (mùa màu, size) trong `localStorage`, có nút *Xoá hồ sơ*.
- Quiz luôn có sẵn, nên không ai bị buộc phải dùng camera.
- Tra cứu đơn hàng không trả về địa chỉ hay thông tin thanh toán.

**Khả năng tiếp cận.**

- Thẻ công cụ là `role="group"` có tiêu đề. Mọi ô nhập đều có nhãn. Lỗi được liên kết qua `aria-describedby` và chỉ đọc một lần.
- Ô màu ghi tên màu bằng chữ, không chỉ thể hiện bằng màu.
- Khung xem camera có mô tả bằng chữ, và nút *Chụp* dùng được bằng bàn phím. Đường quiz không cần camera, cũng không cần chuột.
- Vùng bấm tối thiểu 44 px và tôn trọng `prefers-reduced-motion`, như ở v2.

**Đánh giá (cho báo cáo).**

| Chỉ số | Cách đo |
| --- | --- |
| Mức độ sử dụng công cụ | Số lần mở và số lần hoàn tất của từng công cụ (log sự kiện cục bộ khi phát triển, công cụ analytics về sau) |
| Tỷ lệ tự phục vụ | Câu hỏi về đơn hàng / đổi trả được giải quyết mà không cần *Nhắn cho nhân viên* |
| Độ khớp của phân tích màu | So mùa màu từ ảnh + quiz với nhãn của chuyên gia trên 30–50 ảnh ánh sáng ban ngày; so thêm kết quả chỉ dùng ảnh với kết quả chỉ dùng quiz |
| Độ chính xác của size | So size được gợi ý với size khách giữ lại (không đổi) |
| Mức độ hài lòng | Chấm điểm 1–5 sau mỗi kết quả công cụ, trong buổi thử nghiệm với người dùng |

---

## 10. Kế hoạch triển khai

**Trạng thái (tháng 10/2026):** các giai đoạn 3a–3d đã hoàn thành:

- `app/(store)/assistant/page.tsx` và `components/ContactBubble.tsx` (`embedded`);
- `public/assistant.js` (chế độ trang, thẻ công cụ, block) và `public/assistant-tools.js`;
- `app/api/assistant/tools/[tool]/route.ts` cùng `lib/assistant-tools.ts`, `lib/size-guide.ts`, `lib/colour-season.ts` và `lib/rate-limit.ts`;
- `lib/assistant.ts` (hồ sơ, công cụ, "my colours").

Còn lại: hiệu chỉnh các ngưỡng phân tích màu (§ 5.1), và nút *Chọn* cho size gần nhất khi sản phẩm không có size được gợi ý.

| Giai đoạn | Phạm vi | Trạng thái |
| --- | --- | --- |
| 3a | Trang `/assistant` và chế độ trang; các lối vào từ header, khung chat và trang sản phẩm; khung thẻ công cụ; hồ sơ phong cách; `tools` trong câu trả lời | đã xong |
| 3b | Tìm size (đọc bảng size, gắn với sản phẩm, nút *Chọn size*) | đã xong |
| 3c | Tra cứu đơn, yêu cầu đổi/trả/huỷ, nhắn cho nhân viên; `findOrderByNumber` | đã xong |
| 3d | Tông màu: quiz, phân tích camera / ảnh bằng MediaPipe, bảng màu, ghép sản phẩm, xếp hạng theo hồ sơ | đã xong |
| 4 | Lưu cuộc trò chuyện cho khách đã đăng nhập; hồ sơ lưu phía máy chủ | sau này |
| 5 | Thử đồ ảo (beta) | cần GPU / ngân sách API |
| 6 | AR phụ kiện | cần có phụ kiện và mô hình 3D |
