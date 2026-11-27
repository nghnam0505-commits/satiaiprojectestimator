# Báo cáo kiểm thử – Sprint 0 & Sprint 1

Ngày chạy: 27/11/2026 · Môi trường: Linux x86_64, 4 nhân, 15 GB RAM, Node 22.23, Python 3.13, PostgreSQL 16.15, Docker 29.9, Chrome (headless)

Lệnh tổng: `./scripts/check-all.sh` → **đạt toàn bộ**.

## 1. Tổng hợp

| Nhóm | Công cụ | Kết quả |
|---|---|---|
| Lint TypeScript (api, web, packages) | ESLint 9 / tsc | Đạt, 0 lỗi, 0 cảnh báo |
| Lint Python | Ruff | Đạt |
| Typecheck | tsc --noEmit (4 workspace) | Đạt |
| Unit – calculation-engine | Vitest | **16/16** |
| Unit – shared-types | Vitest | **9/9** |
| Unit – api | Jest | **9/9** |
| Unit – web (định dạng tiền/ngày) | Vitest | **5/5** |
| Integration – API + PostgreSQL thật | Jest + Supertest | **29/29** (khi chạy kèm document-processor: 29/29, gồm phân tích Excel qua API) |
| Document processor | Pytest | **8/8** khi có file mẫu SatiGroup (`SATI_SAMPLE_XLSX`); 7 đạt + 1 bỏ qua khi không có file mẫu |
| UI thao tác thực tế | Playwright-core + Chrome | **13/13 bước** – chạy 2 lần: bản local và bản Docker Compose |
| Migration | `prisma migrate deploy` trên DB trống (DB kiểm thử + container Docker) | Đạt |
| Docker | Build 4 image, `docker compose up`, health check, dừng/khởi động lại toàn bộ stack | Đạt – dữ liệu còn nguyên sau khi khởi động lại |

## 2. Đối chiếu tiêu chí Phần 17

### 17.1 Project Management
| Tiêu chí | Test | Kết quả |
|---|---|---|
| Tạo dự án thành công | e2e "tạo dự án với mã tự sinh…", UI "Tạo dự án…" | Đạt |
| Sửa thông tin dự án | e2e "sửa thông tin dự án" | Đạt |
| Upload tài liệu | e2e "tải lên file PDF tên tiếng Việt…", "thêm phiên bản mới…", UI tải PDF + XLSX | Đạt |
| Tìm kiếm dự án | e2e "tìm kiếm theo tên, mã và khách hàng", UI tìm theo tên khách hàng | Đạt |
| Lưu và tải lại dữ liệu | UI "Dữ liệu còn sau khi tải lại trang" | Đạt |
| Không mất dữ liệu sau restart | e2e "dữ liệu còn nguyên sau khi khởi động lại ứng dụng"; Docker: `compose stop` + `up` | Đạt |

### 17.4 Cost Engine / 17.5 Margin Engine (engine, chưa có giao diện)
| Ca | Kết quả mong đợi | Kết quả |
|---|---|---|
| 500tr + 100tr + 20tr + 30tr + 10tr | 660.000.000 | Đạt |
| Margin 20% | Giá bán 825.000.000, LN 165.000.000, margin thực tế 20% | Đạt |
| Margin 0% / 10% / 50% | 660.000.000 / 733.333.333 / 1.320.000.000 | Đạt |
| Margin ≥100%, âm, không phải số | Từ chối | Đạt |
| Chiết khấu 5% | 783.750.000, margin thực tế 15,7895%, cảnh báo thiếu 4,2105% | Đạt |
| VAT 8% / 10% / 0% / không chịu thuế | Tính riêng, cấu hình được | Đạt |
| Làm tròn | ROUND_HALF_UP đến đồng | Đạt |
| Giá bán nhập thủ công | Tính lại LN và margin thực tế | Đạt |
| Khối lượng cáp 100 × 35 × 1,10 | 3.850 m | Đạt |

### Bổ sung (bảo mật & toàn vẹn)
- Từ chối định dạng file không cho phép (.exe), file vượt dung lượng (413, không để lại file tạm).
- Chặn path traversal trong tên file; tên tiếng Việt giữ nguyên khi tải xuống (RFC 5987).
- Mã dự án không trùng khi 5 yêu cầu tạo đồng thời.
- Không xóa được khách hàng còn dự án; xóa dự án phải nhập đúng mã; xóa tài liệu cần `confirm=true` và file vẫn còn trên đĩa.
- Chuyển trạng thái nhảy cóc bị chặn.
- Dashboard trả `null` + lý do cho chỉ số tài chính chưa có dữ liệu (không số giả).

## 3. Kiểm thử với file Excel mẫu SatiGroup

File `1. Sati Group-Báo giá TTPTQD_KH_29.10.26-Giá Gốc - Luân.xlsx` (chỉ đọc, không sửa, không đưa vào repo):
- Đọc đủ 4 sheet: `21.10`, `Fix-22.8 (2)`, `21.10 (2)`, `21.10 (3)`; xác định các sheet có **bố cục cột khác nhau**.
- Dòng tiêu đề = dòng 3, nhóm giá = dòng 1 ở cả 4 sheet.
- Nhận diện đúng: `GIÁ NHẬP` → giá nhập (ứng viên giá vốn, cần xác nhận); `Giá thị trường` → chỉ tham khảo; `Giá đã thầu` → chỉ tham khảo, không phải giá vốn; `GIÁ BÁN` → giá bán; `GIÁ GỐC` → chưa rõ, bắt buộc người dùng xác định.
- Phát hiện công thức `#REF!` (ví dụ `R12` sheet "21.10") và các ô `#DIV/0!`.

## 4. Chưa kiểm thử / giới hạn
- Chưa kiểm thử trên Windows + Docker Desktop thực tế (đã kiểm thử Docker trên Linux). Cần chạy thử trên PC của SatiGroup.
- UI test tạo dữ liệu có tiền tố "[KIỂM THỬ]" trong database đang kết nối – chỉ chạy trên môi trường thử.
- Chưa có kiểm thử tải (nhiều nghìn dự án/tài liệu).
