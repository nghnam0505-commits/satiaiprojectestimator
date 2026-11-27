# Xử lý tài liệu – năng lực và giới hạn

Dịch vụ: `services/document-processor` (Python FastAPI, cổng 8001). Không gọi AI. Không sửa file gốc.

## 1. Năng lực hiện có (Sprint 1)

| Định dạng | Lưu trữ + phiên bản | Phân tích nội dung |
|---|---|---|
| XLSX / XLSM | Có | **Có – phân tích cấu trúc** (mục 2) |
| XLS (Excel 97-2003) | Có | Chưa – lưu lại dạng .xlsx |
| CSV | Có | Chưa (S2 – import) |
| PDF | Có | Chưa (S6) |
| JPG / PNG | Có | Chưa (S6 – AI vision) |
| DOCX | Có | Chưa |
| DXF | Có | Chưa (S7 – ezdxf) |
| DWG | Có | Chưa (S7 – cần ODA File Converter, kiểm tra điều kiện cấp phép) |

Chỉ có upload chưa có nghĩa là đã hỗ trợ phân tích định dạng đó.

## 2. Phân tích cấu trúc Excel (`POST /excel/inspect`)

Phương pháp: openpyxl đọc file 2 lần – lấy **công thức** và **giá trị tính sẵn** (do Excel lưu).

Cho từng sheet:
- `header_row`: dòng có ≥3 cột khớp từ khóa tiêu đề (STT, Mô tả, Xuất xứ, Đvt, Số lượng, Đơn giá, Thành tiền…), quét 30 dòng đầu.
- `group_header_row`: dòng phía trên tiêu đề chứa nhóm giá (xét cả ô gộp).
- `columns[]`: tiêu đề, nhóm, `suggested_role`, `price_type`:
  - `purchase` – GIÁ NHẬP: ứng viên giá vốn, **cần xác nhận**
  - `selling` – GIÁ BÁN
  - `market` – Giá thị trường: **chỉ tham khảo, không phải giá nhập**
  - `awarded_bid` – Giá đã thầu: **chỉ tham khảo, không phải giá vốn**
  - `original` – GIÁ GỐC: **ý nghĩa chưa rõ, người dùng phải xác định**
  - `null` – cột giá không có nhóm: không tự gán loại giá
  - Mọi cột `needs_confirmation = true`.
- `item_rows` (dòng có STT), `continuation_rows` (mô tả nhiều dòng / hạng mục con), `total_rows` (Tổng cộng, Số tiền bằng chữ, VAT…).
- `issues[]`: `broken_reference` (công thức chứa `#REF!`), `error_value` (ô có giá trị lỗi #DIV/0!, #VALUE!, #N/A…).
- `formulas_without_cached_value`: file chưa được Excel tính/lưu ⇒ cảnh báo.
- `sample_rows`: 15 dòng đầu, mỗi ô gồm giá trị (số thực trả dạng chuỗi để tránh mất chính xác) và công thức.

Cấp độ workbook: `distinctHeaderLayouts` – số bố cục tiêu đề khác nhau ⇒ cảnh báo phải mapping riêng từng sheet (không lấy một sheet làm chuẩn).

## 3. Kết quả với file mẫu SatiGroup
Xem TEST_REPORT.md §3.

## 4. Kế hoạch
- S2: import có mapping, dùng báo cáo này làm bước 1.
- S6: PDF (pdfplumber/PyMuPDF: văn bản, bảng, render trang), ảnh → AI vision (chỉ khi người dùng bấm phân tích, cảnh báo tài liệu mật).
- S7: DXF (layer, block, polyline, line, text, dimension, đơn vị `$INSUNITS`), DWG → DXF qua ODA; mọi dữ liệu trích xuất lưu `extraction_sources` (file, phiên bản, trang/sheet/layer, vị trí, phương pháp, độ tin cậy, trạng thái xác minh).
