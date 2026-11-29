# Trạng thái dự án – SATI AI Project Estimator

Cập nhật: 29/11/2026 · Giai đoạn: Phase 1 · Sprint hiện tại: **Sprint 2 đã xong (chờ review PR), chuẩn bị Sprint 3**

## 1. Module đã hoàn thành (đã kiểm thử)

| Module | Phạm vi đã làm | Kiểm thử |
|---|---|---|
| Sprint 0 – Khởi tạo | Monorepo pnpm, NestJS API, Next.js web, Python document-processor, Prisma + PostgreSQL, migration đầu tiên, seed dữ liệu nền, Docker Compose 4 dịch vụ, health check | Build 4 image Docker, chạy cả hệ thống bằng Compose, health check đạt |
| Engine tính toán (nền cho S3–S4) | Decimal, làm tròn ROUND_HALF_UP, tổng giá thành, dự phòng, Margin S = C/(1−M), lợi nhuận, margin thực tế, chiết khấu, VAT cấu hình, cảnh báo margin, khối lượng theo hệ số | 16 unit test (đủ các ca của Phần 17.4, 17.5) |
| Module 02 – Quản lý dự án | Tạo/sửa/xóa mềm (xác nhận bằng mã), mã tự sinh DA-YYYY-NNNN không trùng khi đồng thời, đủ 17 trường thông tin, tìm kiếm, lọc (trạng thái, khách hàng, nhóm, người phụ trách, thời gian), phân trang | Integration + UI |
| Quản lý khách hàng | CRUD khách hàng (mã KH-NNNN), người liên hệ (liên hệ chính), chặn xóa khi còn dự án | Integration + UI |
| Quản lý trạng thái | 15 trạng thái, ma trận chuyển hợp lệ kiểm tra ở backend, lịch sử trạng thái, khóa lạc quan | Unit + integration + UI |
| Quản lý tài liệu | Tải lên 10 định dạng (PDF, XLSX, XLS, CSV, DWG, DXF, JPG/JPEG, PNG, DOCX), tên tiếng Việt, phiên bản không ghi đè, SHA-256, phát hiện trùng, tải xuống, cờ tài liệu mật, xóa mềm có xác nhận, giới hạn dung lượng | Integration + UI |
| Phân tích cấu trúc Excel (chuẩn bị S2) | Đọc mọi sheet, dòng tiêu đề 2 tầng, gợi ý vai trò cột, nhận diện loại giá (nhập / bán / thị trường / đã thầu / gốc-chưa rõ), phát hiện #REF!, #DIV/0!, ô công thức chưa có giá trị, dòng mô tả nhiều dòng, dòng tổng | 8 test Python (gồm file mẫu SatiGroup thật) + UI |
| Module 01 – Dashboard (phần dữ liệu dự án) | Đếm tổng/đang thực hiện/đang lập dự toán/chờ duyệt/đã gửi báo giá, theo trạng thái, tổng ngân sách dự kiến, dự án gần đây, bộ lọc | Integration + UI |
| Sprint 2 – Thư viện vật tư | Vật tư (mã VT-xxxxx tự sinh/nhập tay, nhóm, bộ môn, thương hiệu, model, thông số, xuất xứ, ĐVT, ngừng dùng), tìm không dấu, lọc theo nhóm/bộ môn/tình trạng giá, cảnh báo trùng tên (phải xác nhận mới tạo), không đổi ĐVT khi đã có báo giá, 24 đơn vị tính + 6 nhóm vật tư nền | Integration + UI |
| Sprint 2 – Nhà cung cấp | NCC (mã NCC-xxxx), MST không trùng, điều khoản thanh toán/giao hàng/bảo hành, danh sách báo giá đã nhận | Integration + UI |
| Sprint 2 – Giá vốn & lịch sử giá | Nhiều báo giá/vật tư; giá đã/chưa VAT, chiết khấu %/số tiền, vận chuyển, 5 cơ sở giá vốn, chặn cộng trùng vận chuyển; xem trước cấu phần giá vốn trước khi lưu; báo giá không sửa được (chỉ hủy có lý do); lịch sử giá chỉ ghi thêm (chặn bằng trigger PostgreSQL); giá thị trường / đã thầu / giá bán chỉ lưu dạng tham khảo; so sánh NCC (giá vốn, thương hiệu, model, giao hàng, thanh toán, bảo hành, xuất xứ, hết hạn) – không tự đặt hàng | 10 unit (landed cost) + integration + UI |
| Sprint 2 – Import SatiGroup Estimate | Chọn sheet, dòng tiêu đề, vùng dữ liệu; mapping cột có gợi ý; đọc giá trị + công thức + lỗi qua Python; tách giá bán / giá nhập / giá thị trường / giá đã thầu; #REF!, #DIV/0!, công thức chưa tính → lỗi, không thành tiền; gộp dòng mô tả tiếp nối; nhận diện nhóm (5 → 5.1); bỏ dòng tổng; cảnh báo thành tiền ≠ SL×đơn giá, STT trùng, tên trùng, ĐVT lạ, thiếu giá nhập; đối chiếu thư viện theo mã/tên; xem trước → người dùng chọn xử lý từng dòng → xác nhận trong 1 transaction; không ghi đè thư viện; lịch sử import theo dự án | 8 unit + integration (gồm file mẫu SatiGroup thật) + UI |
| Dashboard – vật tư chưa có giá | Đếm vật tư đang dùng chưa có báo giá hợp lệ (toàn thư viện), liên kết sang danh sách | Integration + UI |
| Audit trail | Ghi before/after cho tạo/sửa/xóa/đổi trạng thái/tải tài liệu, xem trên trang dự án | Integration |

## 2. Module đang thực hiện

Không có. Sprint 2 nằm trên nhánh `sprint-2-material-database`, chờ review và merge vào `main`.

## 3. Module chưa thực hiện

| Module | Sprint dự kiến |
|---|---|
| Module 06 – BOQ Engine (giao diện dạng Excel, công thức khối lượng, revision, định mức) | S3 |
| Module 08/09 – Cost & Profit Engine (giao diện, lưu cấu hình theo dự án, báo cáo) – engine tính đã có | S4 |
| Module 12 – Xuất XLSX/DOCX/PDF, báo giá khách hàng, template SatiGroup | S5 |
| Module 03, 05, 10, 11 – AI Assistant, AI Design, AI Estimation, AI Provider Manager | S6 |
| Module 04 – PDF/ảnh/OCR, DXF/DWG | S6–S7 |
| Dashboard – chỉ số tài chính & cảnh báo vượt ngân sách | S3–S4 (hiện hiển thị "—" kèm lý do, không số giả) |
| Import: lưu dòng import thành BOQ của dự án (hiện mới lưu vào thư viện + lịch sử import của dự án) | S3 |
| Đăng nhập, kiểm tra quyền backend, backup/restore, đóng gói cài đặt | S8 |

## 4. Lỗi / hạn chế còn tồn tại

1. **Chưa có đăng nhập** (giả định Phase 1 một người dùng). Giảm thiểu: mọi cổng chỉ bind `127.0.0.1`. Không được mở cổng ra mạng LAN trước Sprint 8.
2. Phân tích Excel chỉ hỗ trợ `.xlsx/.xlsm`; file `.xls` cũ cần lưu lại dạng `.xlsx`.
4. Import: "Liên kết vật tư có sẵn" chỉ chọn được vật tư hệ thống tự tìm thấy (trùng mã/tên); chưa có ô tìm kiếm để chọn vật tư khác.
5. Import: dòng có ĐVT khác ĐVT của vật tư liên kết sẽ không được ghi giá (báo rõ trong kết quả) – cần khai báo hệ số quy đổi (chưa có giao diện).
6. Cột giá không có nhóm phía trên (vd. cột F của sheet 21.10) không được tự gán loại giá – người dùng phải chọn khi mapping.
7. Ảnh vật tư (`imagePath`) đã có trường trong DB nhưng chưa có giao diện tải ảnh.
3. File Excel do thư viện (không phải Excel) tạo ra không có giá trị tính sẵn của công thức ⇒ hệ thống cảnh báo, cần mở và lưu bằng Excel trước khi import.
4. Xử lý tài liệu đang đồng bộ (timeout 120 giây) – đủ cho Excel; cần hàng đợi job khi làm OCR/CAD (S6–S7).
5. Tải xuống tài liệu gọi thẳng API ở `localhost:4000` – đúng cho Local PC; khi lên VPS cần reverse proxy cùng domain.
6. Chưa có cơ chế sao lưu/phục hồi tự động (S8). Tạm thời: sao lưu volume PostgreSQL và thư mục `storage/` thủ công (xem INSTALLATION_GUIDE.md §6).

## 5. Công việc tiếp theo (Sprint 2)

1. Migration nhóm vật tư: `units`, `unit_conversions`, `material_categories`, `materials`, `material_brands`, `suppliers`, `material_suppliers`, `supplier_quotes`, `material_price_history` (chỉ thêm), `import_batches`, `import_rows`.
2. Engine giá vốn (landed cost) trong `calculation-engine`, tránh cộng trùng vận chuyển, có unit test.
3. IMPORT SATIGROUP ESTIMATE: từ kết quả phân tích cấu trúc hiện có → chọn sheet → chỉnh dòng tiêu đề → mapping cột (bắt buộc xác định loại giá) → preview → kiểm tra lỗi (#REF!, đơn vị, số âm, trùng mã) → xác nhận → lưu vào dự án/thư viện (không ghi đè).
4. Giao diện thư viện vật tư, nhà cung cấp, lịch sử giá, so sánh nhà cung cấp.

## 6. Tiêu chí nghiệm thu Phase 1 chưa đạt (Phần 21)

| # | Tiêu chí | Tình trạng |
|---|---|---|
| 1 | Chạy được trên PC Local | **Đạt** (Docker Compose đã chạy thử) |
| 2 | Database lưu dữ liệu thật | **Đạt** |
| 3 | Tạo và quản lý dự án | **Đạt** |
| 4 | Nhập file Excel | Một phần: tải lên + phân tích cấu trúc; import dữ liệu ở S2 |
| 5–12 | Thư viện vật tư, giá vốn, BOQ, chi phí, Margin, VAT, dự toán nội bộ, báo giá | Chưa (engine Margin/VAT đã kiểm thử, chưa có giao diện) |
| 13 | Xuất Excel/Word/PDF | Chưa |
| 14–15 | AI Provider Manager, provider thật | Chưa |
| 16 | Quản lý file dự án | **Đạt** |
| 17 | Backup/restore | Chưa |
| 18 | Hướng dẫn cài đặt | **Đạt** (bản Sprint 1) |
| 19 | Kiểm thử nghiệp vụ trọng yếu | Đạt cho phạm vi S0–S1 |
| 20 | Không lỗi nghiêm trọng | Chưa phát hiện lỗi nghiêm trọng trong phạm vi S0–S1 |
