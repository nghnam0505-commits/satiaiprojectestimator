# Kiến trúc hệ thống – SATI AI Project Estimator

Phiên bản tài liệu: 0.1 (Sprint 0–1) · Cập nhật: 27/11/2026

## 1. Định hướng

- **Modular Monolith** cho Phase 1 (không microservices). Mỗi nghiệp vụ là một module NestJS độc lập, giao tiếp qua service, dùng chung một database.
- **Local-first, Cloud-ready**: chạy trên một PC bằng Docker Compose; chuyển lên VPS chỉ đổi biến môi trường (DATABASE_URL, STORAGE_ROOT, CORS_ORIGIN) và thêm reverse proxy + đăng nhập, không đổi cấu trúc dữ liệu hay logic nghiệp vụ.
- **Tách logic nghiệp vụ và AI**: mọi phép tính tiền nằm trong `packages/calculation-engine` (Decimal, có unit test). Module AI (Sprint 6) chỉ tạo *đề xuất* ở trạng thái chờ xác nhận, không ghi trực tiếp vào dữ liệu đã duyệt.

## 2. Sơ đồ thành phần

```
 Trình duyệt (Chrome/Edge trên PC)
        │  http://localhost:3000
        ▼
 ┌──────────────────────┐        REST /api (JSON, multipart)       ┌──────────────────────────┐
 │ apps/web  (Next.js)  │ ───────────────────────────────────────▶ │ apps/api  (NestJS)       │
 │ - Giao diện tiếng Việt│                                          │ - Projects, Customers    │
 │ - React Hook Form+Zod│ ◀─────────────────────────────────────── │ - Documents, Dashboard   │
 │ - TanStack Query     │                                          │ - Audit, Health          │
 └──────────────────────┘                                          │ - (S2+) Materials, BOQ,  │
                                                                   │   Cost, Profit, AI, Export│
                                                                   └────┬───────────┬─────────┘
                                                Prisma ORM              │           │ HTTP (multipart)
                                                                        ▼           ▼
                                                     ┌────────────────────┐  ┌─────────────────────────────┐
                                                     │ PostgreSQL 16      │  │ services/document-processor │
                                                     │ (dữ liệu nghiệp vụ)│  │ Python FastAPI              │
                                                     └────────────────────┘  │ - Excel inspect (S1)        │
                                                                             │ - PDF/OCR/DXF/DWG (S6–S7)   │
                                                     ┌────────────────────┐  └─────────────────────────────┘
                                                     │ storage/ (ổ đĩa)   │
                                                     │ projects/ exports/ │
                                                     │ backups/  temp/    │
                                                     └────────────────────┘
```

## 3. Cấu trúc thư mục

```
sati-ai-project-estimator/
├── apps/
│   ├── api/                 NestJS REST API (cổng 4000, tiền tố /api)
│   │   ├── src/<module>/    controller + service + module cho từng nghiệp vụ
│   │   └── test/            integration test (PostgreSQL thật, DB riêng)
│   └── web/                 Next.js 15 App Router (cổng 3000)
│       ├── src/app/         các trang
│       ├── src/components/  UI (theo mẫu shadcn/ui) + component nghiệp vụ
│       └── e2e/             kiểm thử thao tác thực tế trên trình duyệt
├── services/document-processor/  Python FastAPI (cổng 8001)
├── packages/
│   ├── shared-types/        enum, nhãn tiếng Việt, ma trận trạng thái, schema Zod dùng chung FE/BE
│   └── calculation-engine/  engine tài chính Decimal (margin, VAT, chiết khấu, dự phòng, khối lượng)
├── prisma/                  schema.prisma, migrations/, seed/
├── storage/                 file dự án (không commit)
├── docs/                    tài liệu
├── scripts/                 script tiện ích
└── docker-compose.yml
```

Điều chỉnh so với Master Prompt: gộp `packages/validation` vào `packages/shared-types` (schema Zod nằm cạnh kiểu dữ liệu để FE/BE dùng chung một nguồn), giảm một package phải build.

## 4. Công nghệ đã chọn

| Lớp | Công nghệ | Phiên bản | Lý do |
|---|---|---|---|
| Frontend | Next.js (App Router), React | 15.5 / 19 | Theo yêu cầu; bản 15 ổn định, `output: standalone` cho Docker |
| UI | Tailwind CSS, component theo mẫu shadcn/ui, lucide-react | 3.4 | Theo yêu cầu; component viết sẵn trong `src/components/ui`, có `components.json` để thêm bằng `npx shadcn add` |
| Form/validate | React Hook Form + Zod | 7 / 3.25 | Schema Zod dùng chung với backend |
| Data fetching | TanStack Query | 5 | Cache, trạng thái loading/error |
| Backend | NestJS + Express | 11 | Theo yêu cầu |
| ORM | Prisma | 6.19 | Bản ổn định; Prisma 7/8 còn thay đổi lớn về cấu hình |
| Database | PostgreSQL | 16 | Theo yêu cầu |
| Tính tiền | decimal.js | 10.6 | Không dùng floating-point |
| Xử lý tài liệu | Python 3.12 + FastAPI + openpyxl | 0.115 / 3.1.5 | Hệ sinh thái xử lý Excel/PDF/CAD tốt nhất |
| Test | Vitest, Jest + Supertest, Pytest, Playwright-core | | Unit, integration, UI |
| Triển khai | Docker Compose | | Local PC, chuyển VPS dễ |

Thư viện dự kiến cho các sprint sau: `exceljs` (xuất XLSX, S5), `docx` (DOCX, S5), Playwright/Chromium hoặc `pdfmake` (PDF tiếng Việt, S5), `pdfplumber`/`PyMuPDF` (PDF, S6), `ezdxf` (DXF, S7), ODA File Converter (DWG → DXF, S7 – cần kiểm tra điều kiện cấp phép), SDK Gemini/Groq/OpenAI + Ollama HTTP (S6).

## 5. Nguyên tắc kỹ thuật đã áp dụng

1. **Validation hai lớp**: Zod ở frontend (phản hồi ngay) và backend (`ZodValidationPipe`, bắt buộc).
2. **Xử lý lỗi tập trung** (`AllExceptionsFilter`): thông báo tiếng Việt, ánh xạ lỗi Prisma (trùng, không tìm thấy, ràng buộc), không lộ stack trace.
3. **Audit trail**: mọi thao tác tạo/sửa/xóa/đổi trạng thái ghi `audit_logs` (before/after) trong **cùng transaction** với thao tác nghiệp vụ.
4. **Soft delete** cho dự án, khách hàng, người liên hệ, tài liệu. Xóa cần xác nhận (dự án: nhập đúng mã).
5. **Không ghi đè file**: mỗi lần tải lên là một phiên bản mới (`v001_`, `v002_`…), lưu SHA-256 để kiểm tra toàn vẹn và phát hiện trùng.
6. **Sinh mã nguyên tử** (`code_sequences`, `INSERT … ON CONFLICT`) – không trùng mã khi tạo đồng thời (đã có test).
7. **Khóa lạc quan** khi đổi trạng thái và khi tạo phiên bản tài liệu.
8. **Tiền tệ**: lưu `Decimal(20,4)`, truyền qua API dạng chuỗi, hiển thị bằng định dạng chuỗi (không `Number()`).
9. **Bảo mật Phase 1** (Sprint 9): đăng nhập bằng cookie phiên HttpOnly (mã phiên chỉ lưu dạng SHA-256), mật khẩu scrypt, khóa tạm khi sai nhiều lần. `AuthGuard` toàn cục: mọi route phải khai báo quyền (`@Perm`) hoặc `@Public` – route thiếu khai báo bị từ chối. Người dùng hiện tại nằm trong AsyncLocalStorage để ghi audit. Frontend không chứa khóa bí mật, chỉ ẩn mục theo quyền; backend luôn kiểm tra lại. Cổng mặc định chỉ bind `127.0.0.1`.
10. **Background job**: Phase 1 xử lý tài liệu đồng bộ qua document-processor với timeout 120 giây; khi có tác vụ nặng (OCR, CAD, AI) sẽ thêm bảng `jobs` + worker trong backend, chỉ dùng Redis/BullMQ khi thực sự cần.

## 6. Luồng nghiệp vụ và trạng thái dự án

Quy trình: CUSTOMER REQUEST → PROJECT INFORMATION → DOCUMENT ANALYSIS → AI TECHNICAL DESIGN → BOQ → MATERIAL COST → PROJECT COST → PROFIT & SELLING PRICE → INTERNAL ESTIMATE → CUSTOMER QUOTATION → EXPORT.

Ma trận chuyển trạng thái nằm ở `packages/shared-types/src/project-status.ts` và được kiểm tra ở backend. Nguyên tắc: tiến tới bước kế tiếp hoặc lùi một bước để sửa; mọi trạng thái đều lưu trữ được; từ lưu trữ khôi phục về Dự án mới; `LOST`/`COMPLETED` chỉ có thể lưu trữ. Mỗi lần chuyển ghi `project_status_history`.

## 7. Khả năng triển khai trên PC Local

| Hạng mục | Yêu cầu tối thiểu | Khuyến nghị |
|---|---|---|
| CPU | 4 nhân | 6–8 nhân |
| RAM | 8 GB (Docker Desktop dùng ~4 GB) | 16 GB |
| Ổ đĩa | 20 GB trống (image ~2.5 GB + dữ liệu) | SSD, 100 GB+ cho bản vẽ |
| Hệ điều hành | Windows 10/11 64-bit (WSL2), macOS 12+, Ubuntu 22.04+ | |
| Phần mềm | Docker Desktop | Node.js 22 + pnpm, Python 3.12 nếu chạy không dùng Docker |

Môi trường phát triển đã kiểm tra: Linux, 4 nhân, 15 GB RAM, Node 22.23, Python 3.13, PostgreSQL 16.15, Docker 29.9.
