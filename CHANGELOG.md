# Changelog

## [0.3.0] – 29/11/2026 – Sprint 3: Bóc tách BOQ
- DB: `disciplines`, `boq_sheets`, `boq_categories`, `boq_items`, `boq_item_sources`, `boq_approvals`, `boq_revisions` (migration `sprint3_boq`). Trigger PostgreSQL: phiên bản BOQ chỉ ghi thêm. Seed 6 bộ môn nền.
- Engine: `evaluateQuantity` (6 công thức, hệ số phải xác nhận), `boqLineCost`, `summarizeBoq` (tổng nhóm/bộ môn/BOQ + đếm dòng thiếu dữ liệu).
- API: `/disciplines`, `/boq`, `/projects/:id/boq` (nhóm, dòng, sửa nhanh có chống ghi đè, xóa mềm, dán nhiều dòng, cập nhật giá thư viện, duyệt/khóa, mở khóa có lý do, lịch sử, phiên bản, tạo từ import Excel).
- Giao diện: danh sách BOQ, bảng BOQ kiểu Excel (nhóm theo bộ môn, tổng tự động, sửa tại ô Enter/Tab/Esc, dán từ Excel, sao chép, lọc, sắp xếp, thu gọn nhóm), form dòng với công thức + chọn vật tư thư viện, truy vết nguồn, phiên bản. Nút “Bóc tách BOQ” trên trang dự án.
- Kiểm thử: 79 unit, 69 integration (gồm file mẫu SatiGroup thật), 12 Python, 30 bước UI. Thứ tự chạy e2e cố định theo sprint.

## [0.2.0] – 29/11/2026 – Sprint 2: Material Database & Import SatiGroup Estimate
- DB: `units`, `unit_conversions`, `material_categories`, `material_brands`, `materials`, `suppliers`, `material_suppliers`, `supplier_quotes`, `material_price_history`, `import_batches`, `import_rows` (migration `sprint2_materials_suppliers_import`). Trigger PostgreSQL: lịch sử giá chỉ ghi thêm; báo giá chỉ được hủy, không sửa/xóa.
- Engine: `landedCost` – giá vốn theo 5 cơ sở (chưa VAT, đã VAT, giao công trình, nhập kho, kèm vận chuyển), chặn cộng trùng vận chuyển.
- API: `/units`, `/material-categories`, `/materials` (+ so sánh NCC, giá tham khảo), `/suppliers`, `/supplier-quotes` (+ preview, void), `/imports` (tạo bản nháp, xem, xác nhận, hủy). Dashboard có số vật tư chưa có giá.
- Python: `POST /excel/rows` trả giá trị, công thức, lỗi của vùng dòng.
- Giao diện: Thư viện vật tư, chi tiết vật tư (báo giá, so sánh NCC, lịch sử giá), Nhà cung cấp, Quản lý giá vốn, trình Import 2 bước từ hồ sơ dự án, lịch sử import theo dự án.
- Kiểm thử: 63 unit, 49 integration (gồm file mẫu SatiGroup thật), 12 Python, 19 bước UI.

## [0.1.0] – 27/11/2026 – Sprint 0 + Sprint 1

### Sprint 0 – Khởi tạo
- Monorepo pnpm: `apps/api` (NestJS 11), `apps/web` (Next.js 15), `services/document-processor` (FastAPI), `packages/shared-types`, `packages/calculation-engine`.
- Prisma 6 + PostgreSQL 16: migration `init_sprint0_sprint1`, seed vai trò/quyền/người dùng mặc định/cấu hình công ty (không dữ liệu giả).
- Docker Compose 4 dịch vụ (db, document-processor, api, web), cổng chỉ mở trên 127.0.0.1.
- Engine tài chính Decimal: tổng giá thành, dự phòng, Margin, lợi nhuận, chiết khấu, VAT cấu hình, cảnh báo margin, khối lượng.
- Health check: database, thư mục lưu trữ, document-processor.
- Tài liệu kiến trúc, database, kế hoạch, trạng thái.

### Sprint 1 – Project Management
- Dự án: CRUD, mã DA-YYYY-NNNN tự sinh nguyên tử, tìm kiếm, lọc, phân trang, xóa mềm có xác nhận mã.
- Khách hàng + người liên hệ (mã KH-NNNN).
- Trạng thái dự án: 15 trạng thái, ma trận chuyển hợp lệ, lịch sử.
- Tài liệu: tải lên 10 định dạng, phiên bản không ghi đè, SHA-256, phát hiện trùng, tài liệu mật, tải xuống tên tiếng Việt, xóa mềm.
- Phân tích cấu trúc Excel: tiêu đề 2 tầng, loại giá, lỗi #REF!/#DIV/0!, dòng mô tả bổ sung, dòng tổng.
- Dashboard: số dự án theo nhóm trạng thái, ngân sách dự kiến, dự án gần đây, bộ lọc; chỉ số tài chính hiển thị "—" kèm lý do.
- Audit log cho mọi thao tác ghi.
- Giao diện tiếng Việt (Navy/White/Gray/Blue), sidebar 15 mục (mục chưa triển khai hiển thị thông báo sprint dự kiến).
- Kiểm thử: 39 unit, 29 integration, 8 Python, 13 bước UI.
