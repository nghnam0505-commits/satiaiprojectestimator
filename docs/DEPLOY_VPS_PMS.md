# Triển khai Dự toán trên VPS, chung link với PMS

Mục tiêu: SATI AI Project Estimator chạy tại **https://pms.satigroup.vn/du-toan**, trên cùng VPS với SATI PMS.
PMS giữ nguyên tại `https://pms.satigroup.vn/`. Mỗi hệ thống có cơ sở dữ liệu riêng.

## Yêu cầu
- VPS Linux có Docker + Docker Compose ≥ 2.24 (cần cho `!override`), Nginx đang phục vụ pms.satigroup.vn với HTTPS.
- RAM trống khoảng 3 GB (PostgreSQL, API NestJS, Next.js, bộ xử lý tài liệu Python), ổ đĩa trống ≥ 10 GB.

## Các bước
```bash
git clone https://github.com/nghnam0505-commits/satiaiprojectestimator.git /opt/sati-estimator
cd /opt/sati-estimator
cp .env.example .env
# Sửa .env: POSTGRES_PASSWORD (và trong DATABASE_URL), APP_ENCRYPTION_KEY (openssl rand -base64 32)
docker compose -f docker-compose.yml -f deploy/vps/docker-compose.vps.yml up -d --build
```
Sau đó thêm các khối trong `deploy/vps/nginx-du-toan.conf` vào cấu hình Nginx của pms.satigroup.vn rồi
`sudo nginx -t && sudo systemctl reload nginx`. Mở https://pms.satigroup.vn/du-toan, lần đầu tạo tài khoản quản trị.

## Biến tùy chỉnh (đặt trong .env nếu cần)
| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PUBLIC_ORIGIN` | https://pms.satigroup.vn | Domain công khai |
| `BASE_PATH` | /du-toan | Đường dẫn con; đổi thì sửa cả file Nginx |
| `ESTIMATOR_WEB_PORT` / `ESTIMATOR_API_PORT` | 3100 / 4100 | Cổng nội bộ, đổi nếu trùng với PMS |
| `ESTIMATOR_DB_PORT` / `ESTIMATOR_DOCPROC_PORT` | 5433 / 8101 | Cổng nội bộ CSDL và bộ xử lý tài liệu |

`NEXT_PUBLIC_*` được gắn lúc build, nên đổi `PUBLIC_ORIGIN` hoặc `BASE_PATH` phải build lại (`--build`).

## Cập nhật phiên bản
```bash
cd /opt/sati-estimator && git pull
docker compose -f docker-compose.yml -f deploy/vps/docker-compose.vps.yml up -d --build
```

## Liên kết từ PMS
Thêm một mục menu trong PMS trỏ tới `/du-toan`. Đăng nhập chung giữa PMS và Dự toán sẽ làm ở bước sau,
khi có mã nguồn PMS.

Chạy trên máy cá nhân như trước (`docker compose up -d --build`) không thay đổi gì: không đặt `BASE_PATH` thì ứng dụng chạy ở gốc.
