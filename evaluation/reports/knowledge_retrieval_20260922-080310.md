# Knowledge retrieval evaluation (AI-21)

- Run at: 2026-09-22T08:03:10+00:00
- Mode: offline:data/knowledge
- Embedding model: hashing-mock
- Chunking: max_chars=900, min_chars=200, overlap=120 -> 55 chunks

## Summary

| Metric | Value |
| --- | --- |
| questions | 22 |
| top_k | 5 |
| hit_rate@5 | 0.7727 |
| recall@5 | 0.6818 |
| precision@5 | 0.3545 |
| mrr@5 | 0.6909 |
| mean_rank_first_hit | 1.35 |
| misses | 5 |

## Per question

| ID | Question | Expected | Top-1 section | Rank of first hit | Recall | Score |
| --- | --- | --- | --- | --- | --- | --- |
| Q01 | Mua hàng nguyên giá thì được đổi trả trong bao nhiêu ngày? | 2.1, 10 | 10 | 1 | 1.00 | 0.4739 |
| Q02 | Hàng giảm giá 30% có được hoàn tiền không? | 2.1, 10 | 10 | 1 | 0.50 | 0.4934 |
| Q03 | Tôi lỡ cắt thẻ RFID rồi thì còn đổi trả được không? | 2.2, 10 | 10 | 1 | 1.00 | 0.5334 |
| Q04 | Đồ lót và đồ bơi có được đổi trả không? | 2.3 | 10 | 2 | 1.00 | 0.326 |
| Q05 | Bao lâu tiền hoàn về thẻ ngân hàng hoặc ví điện tử? | 2.4, 10 | 10 | 1 | 1.00 | 0.5182 |
| Q06 | Tôi mua online, muốn gửi trả hàng về cửa hàng thì làm thế nào? | 2.6, 10 | 2.6 | 1 | 1.00 | 0.5032 |
| Q07 | Áo mới mua bị bung chỉ đường may có được bảo hành không? | 3.1, 3.2 | 3.2 | 1 | 1.00 | 0.4269 |
| Q08 | Áo len giặt máy xong bị co lại, cửa hàng có bảo hành không? | 3.1, 10 | 10 | 1 | 0.50 | 0.4497 |
| Q09 | Giặt ủi một chiếc áo sơ mi hết bao nhiêu tiền? | 4.1 | 10 | MISS | 0.00 | 0.1519 |
| Q10 | Lấy đồ giặt hỏa tốc trong 6 giờ thì phụ thu bao nhiêu phần trăm? | 4.2, 10 | 10 | 1 | 1.00 | 0.4359 |
| Q11 | Cửa hàng có tới nhà lấy đồ giặt không, phí bao nhiêu? | 4.3 | 4.5 | 5 | 1.00 | 0.3638 |
| Q12 | Thành viên hạng Gold được giảm bao nhiêu phần trăm phí giặt ủi? | 4.4, 9 | 4.4 | 1 | 1.00 | 0.4323 |
| Q13 | Đồ bị mất khi giặt thì cửa hàng đền bù thế nào? | 4.5 | 4.5 | 1 | 1.00 | 0.3721 |
| Q14 | Lên lai quần jeans giá bao nhiêu và mất bao lâu? | 5.1, 10 | 10 | 1 | 0.50 | 0.1878 |
| Q15 | Quần đã chỉnh size theo yêu cầu có đổi trả được không? | 5.2, 2.3 | 2.3 | 1 | 0.50 | 0.4554 |
| Q16 | Quần jeans nên giặt và phơi như thế nào cho bền màu? | 6 | 4 | 2 | 1.00 | 0.1842 |
| Q17 | Nữ vòng ngực 88 cm, vòng eo 70 cm thì mặc size nào? | 7.1 | 7.4 | MISS | 0.00 | 0.281 |
| Q18 | Bé nhà mình cao 120 cm thì chọn size quần áo trẻ em nào? | 7.3 | 7.4 | MISS | 0.00 | 0.3596 |
| Q19 | Phí giao hàng nội thành TP.HCM là bao nhiêu, khi nào được miễn phí? | 8.1 | 8.1 | 1 | 1.00 | 0.4752 |
| Q20 | Cửa hàng có hỗ trợ trả góp 0% không? | 8.2 | 2.6 | MISS | 0.00 | 0.396 |
| Q21 | Chi tiêu bao nhiêu thì lên hạng Gold của MODA Club? | 9 | 9 | 1 | 1.00 | 0.2546 |
| Q22 | Khiếu nại về sản phẩm lỗi thì bao lâu cửa hàng phản hồi? | 11 | 2.5 | MISS | 0.00 | 0.3671 |

## Misses

- **Q09** Giặt ủi một chiếc áo sơ mi hết bao nhiêu tiền? -> expected ['4.1'], got 10(0.1519), 10(0.146), 6(0.1452), 10(0.1396), 4(0.1325)
- **Q17** Nữ vòng ngực 88 cm, vòng eo 70 cm thì mặc size nào? -> expected ['7.1'], got 7.4(0.281), 7(0.2036), 9(0.1861), 2.4(0.1728), 1(0.1707)
- **Q18** Bé nhà mình cao 120 cm thì chọn size quần áo trẻ em nào? -> expected ['7.3'], got 7.4(0.3596), 8.1(0.2468), 3.1(0.2274), 9(0.2268), 6(0.2154)
- **Q20** Cửa hàng có hỗ trợ trả góp 0% không? -> expected ['8.2'], got 2.6(0.396), 10(0.3521), 4.5(0.34), 10(0.331), 2.6(0.3181)
- **Q22** Khiếu nại về sản phẩm lỗi thì bao lâu cửa hàng phản hồi? -> expected ['11'], got 2.5(0.3671), 2.6(0.3586), 1.1(0.3503), 3.2(0.3448), 10(0.3351)
