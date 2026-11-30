# Deploy lên VPS

Gồm hai dịch vụ:
- **storefront:** Next.js chạy trên Node 24.
- **Caddy:** đứng trước storefront, tự lấy và gia hạn chứng chỉ HTTPS.

Hội thoại (SQLite) và dữ liệu cửa hàng nằm trong volume `storefront-data`, nên khởi động lại hay build lại container đều không mất. Bản deploy không chạy backend Python.

## 1. Tạo máy (AWS EC2)

Tài khoản AWS mới chọn **gói Free**: tối đa $200 credit trong 6 tháng, không bị trừ tiền nếu không tự chuyển sang gói Paid. Tài khoản tự đóng khi hết 6 tháng **hoặc hết credit**, nên phải để mắt tới số credit còn lại (Billing → Credits) tới hết 11/12.

- Region: gói Free khóa project vào **một region gán sẵn lúc đăng ký**. Tài khoản của đội được gán **Asia Pacific (Sydney)**, `ap-southeast-2`. Muốn dùng Singapore thì phải nâng lên gói Paid, nên cứ dùng Sydney: độ trễ từ Việt Nam khoảng 150 ms, không đáng kể so với thời gian gọi LLM.
- **Ubuntu Server 24.04 LTS (x86)**, máy **`c7i-flex.large`** (2 vCPU, 4 GB RAM), ổ **30 GB gp3**. Gói Free chỉ cho chạy t3.micro, t3.small, t4g.micro, t4g.small, c7i-flex.large, m7i-flex.large (không có `t3.medium`). `c7i-flex.large` tốn khoảng $2–3 credit mỗi ngày; muốn tiết kiệm thì dùng `t3.small` (2 GB) và thêm swap trước khi build (xem dưới).
- Security group: mở cổng 22 (SSH, chỉ **My IP**), 80 và 443 TCP. Mở thêm 443 UDP nếu muốn HTTP/3.
- Gắn một **Elastic IP** để địa chỉ IP không đổi khi máy khởi động lại (IPv4 công khai cũng trừ vào credit, khoảng $0,12/ngày).
- Trong Billing, đặt **cảnh báo chi tiêu** (Budgets) và xem trang Credits mỗi tuần.

Với `t3.small`, thêm 2 GB swap để `next build` không thiếu bộ nhớ:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 2. Tên miền

Tạo bản ghi **A** trỏ tên miền tới Elastic IP. Chưa có tên miền thì dùng **DuckDNS** (miễn phí): đăng nhập https://www.duckdns.org, tạo một subdomain (ví dụ `moda-contest` → `moda-contest.duckdns.org`), điền Elastic IP vào ô *current ip* rồi bấm *update ip*. Đợi đến khi lệnh `dig +short <tên miền>` trả về đúng IP rồi mới chạy Caddy.

## 3. Cài Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu && newgrp docker
```

## 4. Lấy mã nguồn

Server chỉ lấy được những gì **đã push lên GitHub**: commit và push nhánh cần deploy trước (đang làm trên `feature/ban-lam-viec-xac-minh-moi-nhu`; thêm `-b <nhánh>` vào lệnh clone nếu chưa merge vào `main`).

Repo đang ở chế độ riêng tư, nên dùng **deploy key chỉ đọc**. Tạo khóa trên server rồi dán nội dung `~/.ssh/deploy.pub` vào GitHub → Settings → Deploy keys:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/deploy -N ""
cat ~/.ssh/deploy.pub
GIT_SSH_COMMAND='ssh -i ~/.ssh/deploy' git clone git@github.com:nguyendangcole/e-commerce-competi.git
```

## 5. Cấu hình và chạy

```bash
cd e-commerce-competi/infra/deploy
cp .env.example .env
nano .env                      # SITE_DOMAIN, AUTH_SECRET (openssl rand -base64 32), STAFF_USERS, LLM_*
docker compose up -d --build   # lần đầu mất vài phút
docker compose ps              # storefront phải ở trạng thái "healthy"
```

Mở `https://<SITE_DOMAIN>/` để kiểm tra. Bàn làm việc của nhân viên ở `https://<SITE_DOMAIN>/staff` (tài khoản lấy từ `STAFF_USERS`).

Nạp dữ liệu demo: hai khách hư cấu (`mai.demo@example.com`, `nam.demo@example.com`) và 17 đơn mẫu #1001–#1017 khớp với các tin nhắn mẫu ở `apps/storefront/public/demo/tin-nhan-mau.json`. Đặt mật khẩu để ghi vào tờ hướng dẫn cho giám khảo. Chạy lại lúc nào cũng được: script xóa dữ liệu demo cũ rồi nạp lại, không đụng đơn thật.

```bash
docker compose exec -e DEMO_PASSWORD=<mật khẩu cho giám khảo> storefront node scripts/seed-demo.mjs
```

Từ máy cá nhân, chạy kiểm tra trên bản deploy (cần Node 22 trở lên):

```bash
cd apps/storefront
DEMO_PASSWORD=<mật khẩu đó> node scripts/check-demo.mjs https://<SITE_DOMAIN>             # dữ liệu demo và Xác minh
STAFF_NAME=<tên> STAFF_PASSWORD=<mật khẩu> node scripts/check-handoff.mjs https://<SITE_DOMAIN>
STAFF_NAME=<tên> STAFF_PASSWORD=<mật khẩu> node scripts/check-decoy.mjs https://<SITE_DOMAIN>
```

Các script này tạo vài cuộc trò chuyện thử. Chạy trước ngày nộp, rồi xóa dữ liệu thử nếu cần (`docker compose down -v` xóa **toàn bộ** dữ liệu, kể cả dữ liệu demo: nạp lại bằng lệnh trên).

## 6. Cập nhật (chỉ trước hạn nộp)

```bash
git pull
docker compose up -d --build
```

## 7. Sao lưu hội thoại

Dùng `./backup.sh` (trong thư mục này). Script lưu vào `backups/<ngày_giờ>/` (bỏ qua khi commit) hai thứ:
- `conversations.db`: hội thoại, tin nhắn, nhật ký, bằng chứng mồi nhử;
- `store.json`: khách hàng và đơn hàng.

Trước khi giữ bản sao, script mở bản sao ra đếm số bản ghi, nên nếu sao lưu hỏng thì script báo lỗi ngay. Script tự xóa các bản cũ hơn 14 ngày (`KEEP_DAYS` để đổi số ngày).

```bash
./backup.sh                                   # trên máy chủ
COMPOSE_PROJECT=moda-local ./backup.sh        # stack chạy thử trên máy cá nhân
# Chạy hằng ngày lúc 03:00 (crontab -e):
0 3 * * * cd /home/ubuntu/e-commerce-competi/infra/deploy && ./backup.sh >> backups/backup.log 2>&1
```

Khôi phục từ một bản sao (thay `<ngày_giờ>`):

```bash
docker compose stop storefront
docker compose run --rm --no-deps --entrypoint sh -v "$PWD/backups/<ngày_giờ>:/restore:ro" storefront \
  -c 'cp /restore/conversations.db /restore/store.json /app/.data/ && rm -f /app/.data/conversations.db-wal /app/.data/conversations.db-shm'
docker compose start storefront
```

Cách làm bằng tay, nếu cần. `VACUUM INTO` tạo ra một bản sao nhất quán ngay cả khi site đang chạy:

```bash
docker compose exec storefront node -e "new (require('node:sqlite').DatabaseSync)('/app/.data/conversations.db').exec(\"VACUUM INTO '/app/.data/backup.db'\")"
docker compose cp storefront:/app/.data/backup.db ./conversations-$(date +%F).db
```

Nên bật thêm snapshot EBS hằng ngày (Data Lifecycle Manager).

## 8. Theo dõi

- Dùng UptimeRobot (bản miễn phí) kiểm tra `https://<SITE_DOMAIN>/` 5 phút một lần.
- Xem log: `docker compose logs -f storefront`.

## 9. Sau hạn nộp (23:59:59 ngày 03/12/2026)

- **Không** `git pull`, **không** `--build` nữa. Phải giữ nguyên bản đã nộp tới hết 11/12.
- Gặp sự cố thì chỉ khởi động lại bản đang chạy: `docker compose restart`.
- Ghi lại commit đang chạy: `git rev-parse HEAD`.

## Chạy thử trên máy cá nhân

Đặt `SITE_DOMAIN=localhost` trong `.env`, chạy `docker compose up -d --build`, rồi mở `https://localhost/`. Caddy dùng chứng chỉ nội bộ nên trình duyệt sẽ cảnh báo, bỏ qua được. Tắt và xóa dữ liệu thử bằng `docker compose down -v`.
