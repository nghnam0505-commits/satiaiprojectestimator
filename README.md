# SATI AI Project Estimator

Hệ thống AI hỗ trợ thiết kế, bóc tách khối lượng và lập dự toán thi công – **Công ty Cổ phần SatiGroup**.
Phase 1 · Local PC · Tiếng Việt · VND · Local-first, Cloud-ready.

> Trạng thái: **Sprint 0 → 5 hoàn thành** (quản lý dự án, khách hàng, hồ sơ/bản vẽ, dashboard, thư viện vật tư, nhà cung cấp, giá vốn & lịch sử giá, import bảng dự toán SatiGroup từ Excel, bóc tách BOQ kiểu Excel, thư viện định mức, dự toán nội bộ: chi phí trực tiếp/gián tiếp/dự phòng, margin, chiết khấu, VAT cấu hình, báo cáo lợi nhuận, phiên bản & duyệt; xuất Excel/Word/PDF theo mẫu SatiGroup, báo giá khách hàng không giá vốn với bản phát hành bất biến, nhật ký xuất file). Xem [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Chạy nhanh (Docker Desktop)

```bash
cp .env.example .env      # đổi POSTGRES_PASSWORD (và trong DATABASE_URL)
docker compose up -d --build
```
Mở http://localhost:3000. Chi tiết, sao lưu thủ công, xử lý sự cố: [docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md).

## Phát triển

```bash
pnpm install
pnpm build:packages
pnpm db:deploy && pnpm db:seed
pnpm dev:api          # http://localhost:4000/api
pnpm dev:web          # http://localhost:3000
./scripts/check-all.sh   # lint + typecheck + unit + integration + Python
pnpm --filter @sati/web test:ui   # kiểm thử thao tác trên Chrome (cần API + Web đang chạy)
```

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `apps/api` | NestJS REST API (Prisma, PostgreSQL) |
| `apps/web` | Next.js 15 + Tailwind (giao diện tiếng Việt) |
| `services/document-processor` | Python FastAPI – xử lý Excel (PDF/CAD ở sprint sau) |
| `packages/calculation-engine` | Engine tính Decimal: Margin, VAT, chiết khấu, dự phòng, giá vốn, khối lượng BOQ |
| `packages/shared-types` | Trạng thái, nhãn tiếng Việt, schema Zod dùng chung |
| `prisma` | Schema, migration, seed dữ liệu nền |
| `storage` | File dự án, export, backup (không commit) |
| `docs` | Tài liệu |

## Tài liệu

[Kiến trúc](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Kế hoạch](docs/IMPLEMENTATION_PLAN.md) · [Trạng thái](docs/PROJECT_STATUS.md) · [API](docs/API_SPEC.md) · [Tính toán tài chính](docs/COST_CALCULATION.md) · [Xử lý tài liệu](docs/DOCUMENT_PROCESSING.md) · [Yêu cầu nghiệp vụ](docs/BUSINESS_REQUIREMENTS.md) · [Hướng dẫn sử dụng](docs/USER_GUIDE.md) · [Cài đặt](docs/INSTALLATION_GUIDE.md) · [Báo cáo kiểm thử](docs/TEST_REPORT.md) · [Cấu hình AI](docs/AI_PROVIDER_GUIDE.md) · [Mẫu xuất file](docs/EXPORT_TEMPLATE.md) · [Changelog](CHANGELOG.md)

Các tài liệu BACKUP_RESTORE, SOFTWARE_REQUIREMENTS, DEPLOYMENT sẽ được tạo ở Sprint 8.

## Bảo mật Phase 1
Từ Sprint 9 có đăng nhập, phân quyền theo vai trò và sao lưu/phục hồi (lần đầu mở web sẽ tạo tài khoản quản trị). Mặc định các cổng chỉ mở trên `127.0.0.1`; muốn dùng trong mạng LAN xem INSTALLATION_GUIDE.md (nên dùng HTTPS).
