# Hướng dẫn cài đặt – SATI AI Project Estimator (Phase 1, PC Local)

## Cách 1 – Docker Desktop (khuyến nghị cho máy sử dụng)

### 1. Chuẩn bị
- Windows 10/11 64-bit (bật WSL2) hoặc macOS / Ubuntu; RAM ≥ 8 GB (khuyến nghị 16 GB); ổ trống ≥ 20 GB.
- Cài **Docker Desktop**: https://www.docker.com/products/docker-desktop/ → mở Docker Desktop, chờ biểu tượng chuyển sang "Running".

### 2. Lấy mã nguồn
Giải nén file `sati-ai-project-estimator-*.zip` (hoặc `git clone` repository) vào ví dụ `D:\SATI\sati-ai-project-estimator`.

### 3. Tạo file cấu hình
Trong thư mục mã nguồn, sao chép `.env.example` thành `.env`, mở bằng Notepad và **đổi `POSTGRES_PASSWORD`** thành mật khẩu riêng (đổi cả trong `DATABASE_URL`).

### 4. Khởi động
Mở PowerShell (hoặc Terminal) tại thư mục mã nguồn:
```powershell
docker compose up -d --build
```
Lần đầu mất khoảng 5–15 phút để tải và build. Khi xong, mở trình duyệt: **http://localhost:3000**

Lần đầu: trang đăng nhập hiện **Thiết lập lần đầu** – tạo tài khoản Quản trị hệ thống (email + mật khẩu ≥ 10 ký tự có chữ và số), sau đó vào **Người dùng & phân quyền** để tạo tài khoản cho từng người.

Kiểm tra: vào **Cài đặt hệ thống** – cả 3 mục (Cơ sở dữ liệu, Thư mục lưu trữ, Dịch vụ xử lý tài liệu) phải có dấu ✓.

### 5. Dừng / khởi động lại
```powershell
docker compose stop      # dừng, giữ nguyên dữ liệu
docker compose start     # chạy lại
docker compose logs api  # xem nhật ký khi có lỗi
```
**Không** chạy `docker compose down -v` – lệnh này XÓA database.

### 6. Dữ liệu nằm ở đâu – sao lưu và phục hồi
- Database: volume Docker `sati-estimator_pgdata`.
- File dự án: thư mục `storage/` trong thư mục mã nguồn.

- Bản sao lưu: thư mục `backups/` trong thư mục mã nguồn. Mỗi bản là một thư mục `sati-backup-<ngày>-<giờ>-xxxx` gồm `database.dump`, `storage.tar.gz`, `manifest.json` (mã SHA-256, số bản ghi).

**Sao lưu**
- Tự động: mặc định mỗi 24 giờ, giữ 14 bản tự động gần nhất (đổi bằng `BACKUP_INTERVAL_HOURS`, `BACKUP_KEEP` trong `.env`; `0` = tắt). Bản tạo tay không bao giờ tự xóa.
- Trên giao diện: **Sao lưu dữ liệu** → **Sao lưu ngay** (quyền quản trị).
- Dòng lệnh: `docker compose exec api node apps/api/dist/backup/cli.js backup --note "ghi chú"`.
- **Chép thư mục `backups/` sang ổ khác / máy khác định kỳ** (ổ USB, NAS, Google Drive…). Bản sao lưu chứa toàn bộ dữ liệu (kể cả giá vốn) và không mã hóa – cất nơi an toàn.

**Phục hồi** (thay toàn bộ dữ liệu hiện tại bằng bản sao lưu)
1. Xem danh sách: `docker compose run --rm --no-deps api node apps/api/dist/backup/cli.js list`
2. Dừng ứng dụng: `docker compose stop web api` (database `db` vẫn chạy).
3. Phục hồi: `docker compose run --rm --no-deps api node apps/api/dist/backup/cli.js restore <tên-bản-sao-lưu> --yes`
   - Công cụ kiểm tra SHA-256 trước (hỏng → dừng, không đụng dữ liệu), **tự tạo bản sao lưu “Trước phục hồi”** của dữ liệu hiện tại, phục hồi database trong một giao dịch, chuyển file cũ vào `storage/.truoc-phuc-hoi-<thời điểm>/` rồi giải nén file từ bản sao lưu, cuối cùng đối chiếu số bản ghi.
4. Chạy lại: `docker compose start api web`.

Trên macOS/Linux có thể dùng `./scripts/restore.sh --docker <tên>` (tự làm bước 2–4, hỏi xác nhận). Phục hồi phải dùng cùng phiên bản ứng dụng với lúc sao lưu (xem `migrations` trong `manifest.json`).

### 7. Cập nhật phiên bản mới
Thay mã nguồn (giữ nguyên `.env` và `storage/`), rồi chạy `docker compose up -d --build`. Migration database được áp dụng tự động khi API khởi động.

## Cách 2 – Chạy trực tiếp (dành cho phát triển)

Yêu cầu: Node.js 22, pnpm 10 (`corepack enable`), Python 3.11+, PostgreSQL 16.

```bash
pnpm install
cp .env.example .env            # sửa DATABASE_URL, DATABASE_URL_TEST
pnpm build:packages
pnpm db:deploy && pnpm db:seed  # tạo bảng + dữ liệu nền

# Document processor
# OCR (Sprint 7) cần Tesseract + gói tiếng Việt. Ubuntu/Debian: sudo apt-get install tesseract-ocr tesseract-ocr-vie
# Windows: cài Tesseract (bản UB Mannheim) kèm ngôn ngữ Vietnamese và thêm vào PATH. Docker image đã cài sẵn.
# Bản vẽ DXF (Sprint 8) dùng thư viện Python ezdxf (đã có trong requirements.txt).
# DWG (tùy chọn): cài ODA File Converter (đăng ký tại opendesign.com, kiểm tra điều khoản) hoặc LibreDWG (dwg2dxf)
# rồi để trong PATH, hoặc đặt SATI_ODA_CONVERTER / SATI_DWG2DXF = đường dẫn chương trình. Không cài → chỉ đọc được DXF.
cd services/document-processor
python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt     # Windows: .venv\Scripts\pip
.venv/bin/uvicorn app.main:app --port 8001
cd ../..

pnpm dev:api    # http://localhost:4000/api
pnpm dev:web    # http://localhost:3000
```

Kiểm thử toàn bộ: `./scripts/check-all.sh` (cần database kiểm thử riêng trong `DATABASE_URL_TEST`).

**Sao lưu / phục hồi khi chạy trực tiếp** (Sprint 9): cần `pg_dump` / `pg_restore` **phiên bản 16** (cùng phiên bản chính với PostgreSQL) và `tar`.
- Ubuntu/Debian: `sudo apt-get install postgresql-client-16` (kho PGDG nếu bản phân phối chưa có).
- Windows: đi kèm bộ cài PostgreSQL 16 – đặt trong `.env`: `PG_DUMP_PATH="C:\Program Files\PostgreSQL\16\bin\pg_dump.exe"`, `PG_RESTORE_PATH="C:\Program Files\PostgreSQL\16\bin\pg_restore.exe"`. Windows 10/11 có sẵn `tar`.
- Lệnh (sau khi `pnpm --filter @sati/api build`): `node apps/api/dist/backup/cli.js backup|list|verify <tên>|restore <tên> --yes` – hoặc `./scripts/backup.sh`, `./scripts/restore.sh`. Dừng API và web trước khi phục hồi. Lập lịch ngoài ứng dụng: Task Scheduler (Windows) / cron chạy lệnh `backup`.

**Mở cho máy khác trong mạng LAN** (tùy chọn): mặc định các cổng chỉ mở trên máy cài đặt. Muốn dùng từ máy khác cần sửa `ports` trong `docker-compose.yml`, `CORS_ORIGIN` và `NEXT_PUBLIC_API_URL` theo địa chỉ máy chủ; nên đặt sau HTTPS (reverse proxy) và đặt `COOKIE_SECURE=true`.

## Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| Trang web báo "Không kết nối được máy chủ API" | API chưa chạy hoặc đang khởi động: `docker compose ps`, `docker compose logs api` |
| `port is already allocated` | Cổng 3000/4000/5432/8001 đang bị dùng. Đổi `POSTGRES_PORT` trong `.env`, hoặc tắt phần mềm đang chiếm cổng |
| "Dịch vụ xử lý tài liệu chưa chạy" khi xem cấu trúc Excel | `docker compose up -d document-processor` |
| "File vượt quá dung lượng cho phép" | Tăng `MAX_UPLOAD_MB` trong `.env` rồi `docker compose up -d` |
| Cảnh báo "ô công thức chưa có giá trị tính sẵn" | Mở file bằng Excel, lưu lại, tải lên phiên bản mới |
