# Knowledge retrieval evaluation (AI-21)

- Run at: 2026-09-22T09:03:39+00:00
- Mode: qdrant:knowledge_chunks
- Embedding model: intfloat/multilingual-e5-base
- Chunking: max_chars=900, min_chars=200, overlap=120 -> 0 chunks

## Summary

| Metric | Value |
| --- | --- |
| questions | 22 |
| top_k | 5 |
| hit_rate@5 | 0.9545 |
| recall@5 | 0.9545 |
| precision@5 | 0.4091 |
| mrr@5 | 0.9091 |
| mean_rank_first_hit | 1.1 |
| misses | 1 |

## Per question

| ID | Question | Expected | Top-1 section | Rank of first hit | Recall | Score |
| --- | --- | --- | --- | --- | --- | --- |
| Q01 | Mua hàng nguyên giá thì được đổi trả trong bao nhiêu ngày? | 2.1, 10 | 10 | 1 | 1.00 | 0.8701 |
| Q02 | Hàng giảm giá 30% có được hoàn tiền không? | 2.1, 10 | 10 | 1 | 1.00 | 0.8565 |
| Q03 | Tôi lỡ cắt thẻ RFID rồi thì còn đổi trả được không? | 2.2, 10 | 10 | 1 | 1.00 | 0.9082 |
| Q04 | Đồ lót và đồ bơi có được đổi trả không? | 2.3 | 2.3 | 1 | 1.00 | 0.8652 |
| Q05 | Bao lâu tiền hoàn về thẻ ngân hàng hoặc ví điện tử? | 2.4, 10 | 10 | 1 | 1.00 | 0.8964 |
| Q06 | Tôi mua online, muốn gửi trả hàng về cửa hàng thì làm thế nào? | 2.6, 10 | 2.6 | 1 | 1.00 | 0.8648 |
| Q07 | Áo mới mua bị bung chỉ đường may có được bảo hành không? | 3.1, 3.2 | 3.1 | 1 | 1.00 | 0.8536 |
| Q08 | Áo len giặt máy xong bị co lại, cửa hàng có bảo hành không? | 3.1, 10 | 10 | 1 | 1.00 | 0.8983 |
| Q09 | Giặt ủi một chiếc áo sơ mi hết bao nhiêu tiền? | 4.1 | 10 | 2 | 1.00 | 0.8488 |
| Q10 | Lấy đồ giặt hỏa tốc trong 6 giờ thì phụ thu bao nhiêu phần trăm? | 4.2, 10 | 10 | 1 | 1.00 | 0.8718 |
| Q11 | Cửa hàng có tới nhà lấy đồ giặt không, phí bao nhiêu? | 4.3 | 4.5 | 2 | 1.00 | 0.8591 |
| Q12 | Thành viên hạng Gold được giảm bao nhiêu phần trăm phí giặt ủi? | 4.4, 9 | 4.4 | 1 | 1.00 | 0.8833 |
| Q13 | Đồ bị mất khi giặt thì cửa hàng đền bù thế nào? | 4.5 | 4.5 | 1 | 1.00 | 0.8633 |
| Q14 | Lên lai quần jeans giá bao nhiêu và mất bao lâu? | 5.1, 10 | 10 | 1 | 1.00 | 0.8743 |
| Q15 | Quần đã chỉnh size theo yêu cầu có đổi trả được không? | 5.2, 2.3 | 2.3 | 1 | 1.00 | 0.8597 |
| Q16 | Quần jeans nên giặt và phơi như thế nào cho bền màu? | 6 | 6 | 1 | 1.00 | 0.8493 |
| Q17 | Nữ vòng ngực 88 cm, vòng eo 70 cm thì mặc size nào? | 7.1 | 7.1 | 1 | 1.00 | 0.8609 |
| Q18 | Bé nhà mình cao 120 cm thì chọn size quần áo trẻ em nào? | 7.3 | 7.3 | 1 | 1.00 | 0.8526 |
| Q19 | Phí giao hàng nội thành TP.HCM là bao nhiêu, khi nào được miễn phí? | 8.1 | 8.1 | 1 | 1.00 | 0.8473 |
| Q20 | Cửa hàng có hỗ trợ trả góp 0% không? | 8.2 | 10 | MISS | 0.00 | 0.8445 |
| Q21 | Chi tiêu bao nhiêu thì lên hạng Gold của MODA Club? | 9 | 9 | 1 | 1.00 | 0.8777 |
| Q22 | Khiếu nại về sản phẩm lỗi thì bao lâu cửa hàng phản hồi? | 11 | 11 | 1 | 1.00 | 0.8613 |

## Misses

- **Q20** Cửa hàng có hỗ trợ trả góp 0% không? -> expected ['8.2'], got 10(0.8445), 3.2(0.84), 2.3(0.836), 10(0.8337), 5.2(0.8335)
