# Changelog

## [0.10.0] – 20/12/2026 – Sprint 10: Nhập thư viện hàng loạt từ Excel
- DB (migration `sprint10_library_imports`): bảng `library_import_batches`.
- API: `/library-imports/{material|supplier|norm|labor-rate}` – file mẫu, xem trước (tự nhận cột theo tiêu đề, chọn lại cột/sheet/dòng tiêu đề), xác nhận trong một giao dịch, hủy. Không ghi đè: trùng mã vật tư / MST bỏ qua; định mức, đơn giá nhân công đổi giá trị → phiên bản mới chưa xác nhận. Kiểm tra từng dòng theo đúng quy tắc form nhập tay; đọc số kiểu Việt Nam, ngày dd/mm/yyyy; ô lỗi Excel báo lỗi.
- Giao diện: nút “Nhập từ Excel” trên trang Thư viện vật tư, Nhà cung cấp, Thư viện định mức, Đơn giá nhân công (tải file mẫu, xem trước từng dòng, bỏ chọn dòng, “vẫn tạo mới” khi trùng tên, xác nhận). Bóc tách BOQ → “Tạo từ import Excel” khi chưa có phiên import: hướng dẫn từng bước, liệt kê phiên đang chờ xác nhận, nút đến mục Hồ sơ và bản vẽ.
- Kiểm thử: thêm 3 unit, 6 integration, 3 bước UI.

## [0.9.1] – 20/12/2026 – Sprint 9b: Kết nối Anthropic Claude
- DB (migration `sprint9b_anthropic_provider`): thêm giá trị `ANTHROPIC` cho `AiProviderCode`; provider “Anthropic Claude” tự tạo ở trạng thái TẮT khi khởi động.
- API: bộ kết nối Claude dùng SDK chính thức `@anthropic-ai/sdk` (danh sách model kèm tên hiển thị và cửa sổ ngữ cảnh; Messages API; ảnh base64; không gửi `temperature`; `max_tokens` ≥ 16.000; bật dự phòng phía máy chủ `fallbacks: "default"` cho model hỗ trợ; xử lý Claude từ chối; dịch lỗi key sai / hết credit / 429 / mất kết nối / quá thời gian sang tiếng Việt, không lộ key). Chỉ dùng key lưu trong app.
- Tài liệu: hướng dẫn lấy key, chọn model, thử nhanh với key thật (`docs/AI_PROVIDER_GUIDE.md` §2a, §7).
- Kiểm thử: thêm 4 unit, 5 integration (máy chủ giả lập Anthropic).

## [0.9.0] – 10/12/2026 – Sprint 9: Đăng nhập, phân quyền, sao lưu/phục hồi, đóng gói
- DB (migration `sprint9_auth`): `users` thêm số lần sai, khóa đến, đăng nhập gần nhất, đổi mật khẩu, buộc đổi mật khẩu (CHECK ≥ 0); bảng `user_sessions` (chỉ lưu SHA-256 của mã phiên). Seed đồng bộ 7 vai trò, 31 quyền mỗi lần chạy.
- API: `/auth` (trạng thái, tạo quản trị viên lần đầu, đăng nhập, thông tin, đăng xuất, đổi mật khẩu); mật khẩu scrypt; cookie HttpOnly SameSite=Lax; hết hạn khi không dùng + hạn tối đa; khóa tạm sau nhiều lần sai; chặn ghi từ Origin lạ. **Mọi API cần đăng nhập** (trừ health, đăng nhập); mọi route khai báo quyền (thiếu khai báo → từ chối, có test quét toàn bộ). `/users`, `/roles` (tạo với mật khẩu tạm, đổi vai trò, ngừng tài khoản, đặt lại mật khẩu; luôn còn ít nhất một quản trị viên). Người tạo/duyệt ghi theo người đăng nhập.
- Tổng quan: giá trị dự toán, giá vốn, lợi nhuận chỉ trả cho người có quyền `cost.read`.
- Sao lưu: `/backups` (tạo, kiểm tra SHA-256 + đọc thử, tải về, xóa có xác nhận), sao lưu tự động theo giờ (giữ N bản tự động); công cụ dòng lệnh `backup / list / verify / restore` (phục hồi tự kiểm tra, tự sao lưu dữ liệu hiện tại, pg_restore trong một giao dịch, giữ thư mục file cũ, đối chiếu số bản ghi); `scripts/backup.sh`, `scripts/restore.sh` (có chế độ Docker).
- Giao diện: trang Đăng nhập (kèm tạo quản trị viên lần đầu), Tài khoản (đổi mật khẩu, buộc đổi mật khẩu tạm), Người dùng & phân quyền (ma trận quyền), Sao lưu dữ liệu; sidebar ẩn mục không có quyền, hiện người dùng + đăng xuất.
- Đóng gói: Dockerfile API cài `postgresql-client-16` (kho PGDG); compose thêm thư mục `./backups`, biến phiên/khóa/sao lưu; `.env.example` bổ sung.
- Kiểm thử: 182 unit, 153 integration, 28 Python, 66 bước UI.

## [0.8.0] – 08/12/2026 – Sprint 8: Đọc bản vẽ CAD (DXF/DWG), tạo BOQ từ bản vẽ
- DB (migration `sprint8_cad_analyses`): `cad_analyses` (file, phiên bản, định dạng, đơn vị, hệ số ra mét, kết quả JSON; trigger chỉ ghi thêm); `boq_item_sources.cad_analysis_id`.
- Python: `POST /cad/dxf` (ezdxf 1.4.5 – đơn vị, layer, đếm block, chiều dài theo layer, diện tích polyline kín, chữ, kích thước, cảnh báo), `POST /cad/dwg` (chuyển qua LibreDWG `dwg2dxf` / ODA File Converter nếu có, không có → 503); health `dxf: true`, `dwg` theo công cụ có trên máy chủ.
- API: `POST /projects/:id/documents/:docId/versions/:n/cad-analysis`, `GET /projects/:id/cad-analyses`, `GET /projects/:id/cad-analyses/:aid`, `POST /projects/:id/cad-analyses/:aid/to-boq` (khối lượng máy chủ tính lại, dòng nháp không giá, nguồn bản vẽ đầy đủ, cảnh báo kỹ sư điện).
- Giao diện: trang “Phân tích bản vẽ CAD” của dự án (bản vẽ, kết quả đã phân tích, tab block / chiều dài / diện tích / chữ / kích thước / layer / đã đưa vào BOQ, hộp thoại đưa vào BOQ có xem trước, hệ số xác nhận, xác nhận đơn vị); nút “Phân tích” cho file DXF/DWG trong Hồ sơ và bản vẽ; nút “Bản vẽ CAD” trên trang dự án.
- Kiểm thử: 178 unit, 142 integration, 28 Python, 60 bước UI.

## [0.7.0] – 07/12/2026 – Sprint 7: Phương án thiết kế, thuyết minh 11.1, kế hoạch thi công 11.5, đơn giá nhân công, OCR
- DB (migration `sprint7_labor_rates`): `labor_rates` (mã + phiên bản, ĐVT, `rate Decimal(20,4)`, nguồn tham chiếu bắt buộc, hiệu lực, người xác nhận; trigger chặn sửa đơn giá/xóa; CHECK ≥ 0); `boq_items.labor_rate_id`, nguồn giá `LABOR_RATE`.
- DB (migration `sprint7_design_options`): `design_options` (PA-NN, trạng thái AI_DRAFT/PENDING_REVIEW/APPROVED/REJECTED, phiên bản hiện tại/đã duyệt/đã chuyển BOQ, khóa lạc quan), `design_revisions` và `design_approvals` (trigger chỉ ghi thêm); `boq_items.source_type` thêm `DESIGN`; `export_logs.doc_type` thêm `TECHNICAL_PROPOSAL`, `CONSTRUCTION_PLAN`.
- Python: `POST /pdf/ocr`, `POST /image/ocr` (Tesseract vie+eng, độ tin cậy theo từ); Dockerfile cài `tesseract-ocr`, `tesseract-ocr-vie`.
- API: `/labor-rates` (tạo, phiên bản mới, xác nhận, ngừng dùng); `/projects/:id/design-options` (tạo, AI soạn nháp, sửa → phiên bản mới, gửi duyệt, duyệt/không duyệt, chuyển BOQ, xóa mềm có xác nhận, xuất 11.1); `/projects/:id/construction-plan/export` (11.5); `/projects/:id/documents/:id/versions/:n/ocr`; Trợ lý AI thêm chế độ gửi tài liệu `OCR`; mẫu prompt `DESIGN` v1.
- Giao diện: trang Đơn giá nhân công; trang Phương án thiết kế (danh sách, xem theo phiên bản, sửa có cấu trúc, gửi duyệt, duyệt/không duyệt, chuyển BOQ, xuất 11.1 / 11.5); nút “Phương án thiết kế” trên trang dự án; chọn đơn giá nhân công trong form dòng BOQ; chế độ “OCR (bản scan)” khi gửi tài liệu cho AI. Sidebar không còn module chưa triển khai.
- Kiểm thử: 173 unit, 135 integration, 21 Python, 58 bước UI.

## [0.6.0] – 07/12/2026 – Sprint 6: Tích hợp AI
- DB (migration `sprint6_ai`): `ai_providers` (API Key mã hóa AES-256-GCM, 4 ký tự cuối, hạn mức token/tháng tự đặt), `ai_models` (năng lực vision/JSON/suy luận do người dùng xác nhận, giá tham khảo), `ai_prompt_templates`, `ai_usage_logs`, `ai_conversations`, `ai_messages`, `ai_suggestions`. Trigger PostgreSQL: nhật ký AI và tin nhắn chỉ ghi thêm.
- Python: `POST /pdf/text` (chữ theo trang, phát hiện trang không có lớp chữ), `POST /pdf/render` (ảnh PNG trang PDF).
- API: `/ai/providers` (key, bật/tắt, kiểm tra kết nối lấy danh sách model, model, định tuyến model + tối đa 5 model dự phòng + model đọc ảnh), `/ai/usage`; cổng gọi AI (adapter OpenAI-compatible cho OpenAI/Groq/Ollama và Gemini REST), tự chuyển model dự phòng khi lỗi, ghi nhật ký mọi lần gọi, ước tính chi phí theo giá người dùng nhập, chặn/cảnh báo khi vượt hạn mức; `/ai/conversations` (hỏi đáp, phân tích yêu cầu 8 mục có đánh dấu nguồn, đề xuất BOQ), gửi PDF dạng chữ hoặc ảnh trang, ảnh JPG/PNG; xác nhận bắt buộc khi gửi tài liệu mật ra AI bên ngoài; `/ai/suggestions` (duyệt → dòng BOQ Nháp không giá vốn, ghi nguồn AI; bỏ).
- Giao diện: trang Cấu hình AI, AI Project Assistant 3 cột (hội thoại + tài liệu | chat | kết quả phân tích + đề xuất BOQ chờ duyệt), nút “Trợ lý AI” trên trang dự án.
- Kiểm thử: 161 unit, 118 integration (máy chủ AI giả lập), 16 Python, 53 bước UI. Chưa kiểm thử với nhà cung cấp AI thật (môi trường phát triển không có key, bị chặn mạng tới Groq/OpenAI/Ollama).

## [0.5.0] – 07/12/2026 – Sprint 5: Xuất file & Báo giá khách hàng
- DB (migration `sprint5_quotation_export`): `quotation_headers`, `quotation_items` (không có cột giá vốn), `quotation_revisions`, `export_logs`. Trigger PostgreSQL: bản phát hành báo giá và nhật ký xuất file chỉ ghi thêm. Thông tin doanh nghiệp + logo trong `system_settings`.
- Engine: `vndInWords` – đọc số tiền VND bằng chữ tiếng Việt (linh, mốt, lăm, không trăm, tỷ lặp).
- API: bộ xuất XLSX (exceljs) / DOCX (docx) / PDF (pdfkit + font DejaVu nhúng) từ một mô hình tài liệu chung; `/settings/company` (+ logo), xuất BOQ, xuất dự toán nội bộ theo phiên bản, `/quotations` (lập từ phiên bản đã duyệt, sửa, cập nhật giá, phát hành L1/L2…, sửa đổi, hủy, xuất), `/exports` (nhật ký, tải lại, SHA-256).
- Giao diện: thẻ Thông tin doanh nghiệp + logo trong Cài đặt; nút xuất trên trang BOQ và tab Phiên bản & duyệt; trang Báo giá (danh sách, chi tiết, phát hành, các bản đã phát hành); trang Báo cáo (file nội bộ / gửi khách tách riêng).
- Sửa lỗi: ngày báo giá không có thật trả 400 thay vì 500.
- Kiểm thử: 130 unit, 98 integration, 12 Python, 47 bước UI.

## [0.4.0] – 01/12/2026 – Sprint 4: Dự toán & Lợi nhuận
- DB (migration `sprint4_estimate` + `sprint4_estimate_revision_versions`): `norms`, `tax_rates`, `estimates`, `project_costs`, `margin_rules`, `estimate_tax_rules`, `estimate_items` (giá bán/VAT ghi đè theo dòng), `estimate_revisions`, `estimate_approvals`; `boq_items.norm_id`. Trigger PostgreSQL: phiên bản và lịch sử duyệt dự toán chỉ ghi thêm. CHECK: thuế suất phù hợp loại thuế. Không seed thuế suất, định mức, tỷ lệ chi phí.
- Engine: `computeEstimate` – chi phí trực tiếp ngoài BOQ, gián tiếp (số tiền hoặc % trên giá vốn BOQ / tổng trực tiếp), dự phòng (người dùng xác nhận, ghi lý do), phân bổ chi phí vào dòng theo tỷ trọng giá vốn (phần dư lớn nhất – tổng luôn khớp đến đồng), margin nhóm → bộ môn → dự án, đơn giá bán nhập tay, chiết khấu % + giảm giá, VAT theo nhóm thuế, lợi nhuận/margin thực tế, phân tích theo bộ môn/nhóm/loại dòng/NCC, cảnh báo.
- API: `/tax-rates`, `/norms` (phiên bản, xác nhận, ngừng dùng), `/estimates`, `/projects/:id/estimate` (cấu hình, chi phí, margin, VAT, ghi đè dòng, bản khách hàng, phiên bản, duyệt nội bộ). BOQ dùng được định mức đã xác nhận. Dashboard: tổng giá trị dự toán, giá thành, lợi nhuận, margin bình quân, dự án vượt ngân sách (theo phiên bản dự toán đã lưu).
- Giao diện: trang Dự toán nội bộ (6 tab), danh sách Dự toán, Phân tích lợi nhuận, Thư viện định mức, Thuế suất VAT trong Cài đặt, chọn định mức trong form BOQ, dashboard tài chính.
- Kiểm thử: 99 unit, 85 integration, 12 Python, 38 bước UI.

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
