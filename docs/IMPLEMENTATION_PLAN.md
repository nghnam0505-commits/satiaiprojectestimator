# Kế hoạch triển khai Phase 1 – SATI AI Project Estimator

Cập nhật: 27/11/2026 · Quy trình: ANALYZE → PLAN → BUILD → TEST → REVIEW → DOCUMENT

## 1. Phân tích yêu cầu nghiệp vụ (tóm tắt)

SatiGroup cần một công cụ chạy trên PC để đi trọn quy trình từ yêu cầu khách hàng đến báo giá: quản lý dự án và hồ sơ → phân tích bản vẽ/Excel → phương án kỹ thuật theo bộ môn → BOQ có nguồn gốc → giá vốn từ thư viện vật tư/nhà cung cấp → chi phí trực tiếp/gián tiếp/dự phòng → giá bán theo **Margin** → dự toán nội bộ và báo giá khách hàng (XLSX/DOCX/PDF).

Ưu tiên cao nhất: **chính xác tài chính, truy xuất nguồn, kiểm soát của con người** (AI chỉ đề xuất). Rủi ro chính:

| Rủi ro | Biện pháp |
|---|---|
| Sai số tiền do floating-point | Engine Decimal riêng, có unit test theo Phần 17.4/17.5 |
| Nhập nhầm giá thị trường/giá đã thầu thành giá vốn | Bộ phân tích Excel gắn nhãn loại giá; import bắt buộc người dùng xác nhận mapping |
| Công thức Excel lỗi (#REF!) thành số tiền | Phát hiện ở document-processor, chặn khi import |
| DWG không đọc được trực tiếp | Sprint 7 dùng ODA File Converter (kiểm tra license) → DXF → ezdxf; báo cáo giới hạn riêng |
| Phụ thuộc một nhà cung cấp AI | Provider Adapter + model dự phòng |
| Rò rỉ API Key / giá vốn | Key mã hóa ở backend, không trả về frontend; báo giá khách hàng tách bảng, không có cột giá vốn |

## 2. Thứ tự và phụ thuộc

```
S0 Khởi tạo ──▶ S1 Dự án/Khách hàng/Tài liệu ──▶ S2 Vật tư & Import Excel ──▶ S3 BOQ ──▶ S4 Cost & Profit ──▶ S5 Export
                                   │                                                          ▲
                                   └──────────────▶ S6 AI (cần S1 tài liệu, S3 BOQ để đề xuất) ┘
                                                    S7 CAD (cần S1 tài liệu, S3 BOQ để gắn khối lượng)
S8 Hoàn thiện: backup/restore, đăng nhập & phân quyền, đóng gói cài đặt, nghiệm thu
```

## 3. Kế hoạch sprint

| Sprint | Nội dung | Deliverable | Trạng thái |
|---|---|---|---|
| **S0** | Khảo sát môi trường, monorepo, Docker Compose, Prisma + PostgreSQL, tài liệu kiến trúc, engine tính toán nền | Skeleton, README, Compose, DB connection | **Hoàn thành** |
| **S1** | Dashboard, CRUD dự án (mã tự sinh, tìm kiếm, lọc, phân trang), khách hàng + người liên hệ, quản lý tài liệu (phiên bản, checksum, tải xuống, xóa mềm), trạng thái dự án + lịch sử, audit log; phân tích cấu trúc Excel (chuẩn bị S2) | CRUD dự án, dữ liệu thật, upload file | **Hoàn thành** |
| S2 | Danh mục vật tư, đơn vị, nhà cung cấp, báo giá NCC, lịch sử giá (chỉ thêm), **IMPORT SATIGROUP ESTIMATE**: chọn sheet, dòng tiêu đề, mapping cột, preview, kiểm tra lỗi, phát hiện trùng mã, xác nhận | Material DB, Import Excel | **Hoàn thành** (PR #1) |
| S3 | BOQ: cây bộ môn/nhóm/hạng mục, bảng dạng Excel (sửa nhanh, copy/paste, khóa dòng duyệt), công thức khối lượng, giá vốn từ thư viện, revision, nguồn gốc | BOQ + test tính toán | **Hoàn thành** (PR #2) |
| S4 | Chi phí trực tiếp/gián tiếp/dự phòng theo dự án, Margin tổng/bộ môn/nhóm/dòng, chiết khấu, VAT cấu hình, cảnh báo margin, báo cáo lợi nhuận | Dự toán nội bộ | **Hoàn thành** (kèm thư viện định mức 5.4; đơn giá nhân công chuyển S6) |
| S5 | Xuất XLSX/DOCX/PDF, template SatiGroup (bảng hiện tại + phần giá thành/lợi nhuận), báo giá khách hàng (không giá vốn), cấu hình logo/công ty | Bộ hồ sơ đầu ra | **Hoàn thành** (BOQ, dự toán nội bộ, báo giá; thuyết minh 11.1, kế hoạch thi công 11.5 và đơn giá nhân công chuyển S6) |
| S6 | AI Provider Manager (Gemini, Groq, Ollama, OpenAI), API Key mã hóa, chọn model + dự phòng, AI chat theo dự án, phân tích văn bản/PDF/ảnh, đề xuất BOQ ở trạng thái chờ duyệt, theo dõi token | AI chạy với provider thật | **Hoàn thành phần mềm** – kiểm thử với máy chủ AI giả lập; chờ người dùng xác nhận với key thật. Chuyển S7: phương án thiết kế (Module 05), thuyết minh 11.1, kế hoạch thi công 11.5, đơn giá nhân công, OCR |
| S7 | Phương án thiết kế (Module 05), thuyết minh 11.1, kế hoạch thi công 11.5, đơn giá nhân công, OCR (chuyển từ S6). DXF/DWG chuyển S8 | Phương án → BOQ, hồ sơ kỹ thuật | **Hoàn thành** – AI kiểm thử với máy chủ giả lập; OCR với Tesseract thật |
| S8 | DXF parser (ezdxf): layer, block, chiều dài, diện tích, chữ, kích thước, đơn vị; lưu kết quả; tạo BOQ từ bản vẽ (người dùng chọn, máy chủ tính, ghi nguồn); DWG qua công cụ chuyển đổi nếu có | Bản vẽ → BOQ | **Hoàn thành phần CAD** – DXF kiểm thử với bản vẽ do hệ thống dựng; DWG chưa có công cụ trong môi trường |
| S9 | Đăng nhập + phân quyền backend, backup/restore (pg_dump + storage, kiểm tra toàn vẹn), kiểm thử tổng thể, bảo mật, hướng dẫn, đóng gói | Nghiệm thu Phase 1 | **Hoàn thành phần mềm** – Docker image chưa build được trong môi trường phát triển (mạng chặn kho gói); chờ chạy thử trên máy SatiGroup |

## 4. Định nghĩa hoàn thành (mỗi module)

Backend + Frontend + Database migration + Validation + Error handling + Test (unit, integration; UI smoke khi có giao diện) + Tài liệu. Chạy: lint, typecheck, unit, integration, migration, thao tác thực tế. Không đánh dấu Done khi chưa kiểm thử.

## 5. Giả định đã ghi nhận

1. Phase 1 có **một người dùng chính** trên một PC ⇒ chưa bật đăng nhập ở S0–S1; toàn bộ cổng chỉ mở trên `127.0.0.1`. Đăng nhập + kiểm tra quyền backend triển khai ở S8 (bảng và seed vai trò/quyền đã sẵn sàng).
2. Mã dự án `DA-YYYY-NNNN`, mã khách hàng `KH-NNNN` (có thể đổi định dạng sau, dữ liệu không ảnh hưởng).
3. Ngày tháng lưu dạng `DATE`, hiển thị múi giờ Asia/Ho_Chi_Minh; bộ lọc thời gian dashboard theo **ngày tạo dự án**.
4. Dung lượng tải lên tối đa mặc định 100 MB/file (`MAX_UPLOAD_MB`).
5. Ma trận chuyển trạng thái (xem ARCHITECTURE.md §6) là đề xuất, có thể điều chỉnh theo quy trình thực tế của SatiGroup.
6. Trong file Excel mẫu, nhóm cột không có tiêu đề nhóm (F/G ở sheet "21.10") **không** được tự coi là giá bán; nhóm "GIÁ GỐC" (sheet "Fix-22.8 (2)") chưa rõ nghĩa ⇒ bắt buộc người dùng xác định khi import.
7. File Excel do người dùng tải lên được giữ nguyên (không sửa file gốc); file mẫu của SatiGroup không được đưa vào repository.
8. Dự toán (S4): chi phí ngoài BOQ phân bổ vào dòng theo tỷ trọng giá vốn; đơn giá bán làm tròn đến đồng; vượt ngân sách so sánh tổng thanh toán **gồm VAT** với ngân sách dự kiến; dashboard tài chính dùng phiên bản dự toán đã lưu gần nhất của mỗi dự án; thứ tự ưu tiên VAT: dòng → nhóm → bộ môn → loại dòng. Không seed thuế suất, định mức, tỷ lệ chi phí.
