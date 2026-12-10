# Xử lý tài liệu – năng lực và giới hạn

Dịch vụ: `services/document-processor` (Python FastAPI, cổng 8001). Không gọi AI. Không sửa file gốc.

## 1. Năng lực hiện có (Sprint 1)

| Định dạng | Lưu trữ + phiên bản | Phân tích nội dung |
|---|---|---|
| XLSX / XLSM | Có | **Có – phân tích cấu trúc** (mục 2) |
| XLS (Excel 97-2003) | Có | Chưa – lưu lại dạng .xlsx |
| CSV | Có | Chưa (S2 – import) |
| PDF | Có | **Có – chữ theo trang + ảnh trang** (S6, mục 5). Chưa OCR |
| JPG / PNG | Có | Gửi cho model AI có vision khi người dùng chọn (S6) |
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

## 3b. Import SatiGroup Estimate (Sprint 2)

Luồng: Python chỉ **trích xuất** (`/excel/rows`: giá trị tính sẵn, công thức, lỗi); API Node áp dụng mapping và quy tắc nghiệp vụ bằng Decimal:

- Ô lỗi (`#REF!`, `#DIV/0!`…), công thức có `#REF!`, công thức chưa có giá trị tính sẵn, chữ không phải số, số âm → **lỗi**, giá trị = rỗng (không bao giờ thành tiền).
- Số dạng chữ kiểu Việt Nam (`1.250.000`, `12,5`) được đọc đúng; số thực Excel (`4104000.0000000005`) làm tròn 4 chữ số lẻ.
- Dòng không STT, không ĐVT, không mã, không giá ≠ 0 nhưng có mô tả → gộp vào thông số của hạng mục phía trên (có thể tắt).
- Dòng có STT là cha của STT khác (5 → 5.1) hoặc không ĐVT/giá → **nhóm**, không tạo vật tư.
- Dòng tổng / thuế / bằng chữ (không có ĐVT) bị bỏ qua và liệt kê.
- Cảnh báo: thành tiền ≠ SL × đơn giá (dung sai max(1đ, 0,01%)), STT trùng, tên trùng trong file, ĐVT chưa có trong danh mục, thiếu số lượng, thiếu giá nhập.
- Đối chiếu thư viện: mã vật tư → tên chuẩn hóa (+model). Mặc định: lỗi → Bỏ qua; trùng → Liên kết; còn lại → Tạo mới. Người dùng đổi được từng dòng.
- Xác nhận: không ghi đè thông tin vật tư có sẵn; đơn giá nhập → báo giá IMPORT theo VAT/cơ sở giá vốn người dùng chọn; giá bán/thị trường/đã thầu → lịch sử giá dạng tham khảo.

Kết quả với file mẫu SatiGroup (sheet `21.10`): đọc > 50 hạng mục, nhận diện nhóm và dòng mô tả gộp, giá nhập `=1250000*1.08` đọc thành 1.350.000 (đã gồm VAT 8% – người dùng khai báo khi xác nhận), các ô `#REF!` ở cột R không ảnh hưởng vì cột không được map; nếu map sẽ báo lỗi.

## 5. PDF (Sprint 6)

- `POST /pdf/text` (pypdf): lấy **lớp chữ** của từng trang; trang không có chữ (`has_text: false`, thường là bản scan) được báo rõ – hệ thống **không** đoán nội dung.
- `POST /pdf/render` (pypdfium2): ảnh PNG một trang để gửi model AI có khả năng đọc ảnh (người dùng chọn chế độ “Ảnh trang”).
- OCR thêm ở Sprint 7 (xem §5b). Trang scan đọc được bằng OCR hoặc qua model vision do người dùng cấu hình.
- Chỉ đọc khi người dùng chọn tài liệu và bấm gửi trong AI Project Assistant; nội dung gửi AI được ghi trong tin nhắn (tài liệu, phiên bản, trang, chế độ).

## 5b. OCR (Sprint 7)

- `POST /pdf/ocr` (render trang 200 dpi, cạnh dài ≤ 2800 px → Tesseract `vie+eng`, ≤ 20 trang/lần; API giới hạn 10 trang) và `POST /image/ocr` (JPG/PNG, thu nhỏ nếu quá lớn).
- Trả chữ theo dòng, số từ, **độ tin cậy trung bình** (0–100) và số từ dưới ngưỡng 60. `/health` báo `pdf_ocr`/`image_ocr` theo việc máy chủ có Tesseract hay không; thiếu Tesseract → 503 với thông báo cần cài gói.
- Chạy cục bộ trong container document-processor (gói `tesseract-ocr`, `tesseract-ocr-vie`) – không gửi tài liệu ra ngoài.
- Khi gửi cho AI ở chế độ OCR: chữ được ghi rõ “OCR, độ tin cậy …%, cần kiểm tra”; ghi chú tài liệu liệt kê trang có độ tin cậy thấp. AI soạn phương án vẫn được đánh dấu nguồn “Lấy từ hồ sơ” nhưng người dùng phải đối chiếu bản gốc.
- Giới hạn: chữ viết tay, ký hiệu/kích thước trên bản vẽ, bảng nhiều cột thường sai hoặc xáo trộn; chưa nhận dạng bảng có cấu trúc.

## 5c. Bản vẽ CAD (Sprint 8)

- `POST /cad/dxf` (ezdxf 1.4.5, đọc bằng `recover` – file hỏng nhẹ được tự sửa và báo số lỗi còn lại). Chỉ đọc **Model space**:
  - đơn vị theo `$INSUNITS` (inch, foot, mm, cm, dm, m, km); 0/không ghi → không đổi ra mét, cảnh báo;
  - layer: tên, màu, tắt/đóng băng, số đối tượng;
  - block: đếm INSERT theo (tên block, layer);
  - chiều dài theo layer: LINE, ARC, LWPOLYLINE/POLYLINE 2D-3D (cung bulge tính đúng), SPLINE (xấp xỉ sai số 0,01 đơn vị); polyline kín tính cả cạnh đóng;
  - diện tích polyline kín theo layer (xấp xỉ cung);
  - chữ TEXT/MTEXT (bỏ mã định dạng), kích thước DIMENSION (số đo + chữ ghi đè).
- Không đọc: Paper space, đường/chữ bên trong block (chỉ đếm block), ATTRIB, HATCH, đối tượng proxy/AEC, lưới/mặt.
- `POST /cad/dwg`: chuyển DWG → DXF bằng LibreDWG `dwg2dxf` hoặc ODA File Converter **nếu máy chủ có** (tự tìm trong PATH hoặc biến `SATI_DWG2DXF`, `SATI_ODA_CONVERTER`), rồi phân tích như DXF. Không có công cụ → 503. Ubuntu 24.04 không có gói LibreDWG; ODA File Converter miễn phí nhưng độc quyền (cần đăng ký và kiểm tra điều khoản) – hệ thống không tự cài.
- API lưu kết quả vào `cad_analyses` (chỉ ghi thêm); dòng BOQ lấy từ bản vẽ ghi nguồn vào `boq_item_sources` (file, phiên bản, layer, block, mã kết quả).

## 4. Kế hoạch
- S2: import có mapping, dùng báo cáo này làm bước 1.
- S6: PDF (pdfplumber/PyMuPDF: văn bản, bảng, render trang), ảnh → AI vision (chỉ khi người dùng bấm phân tích, cảnh báo tài liệu mật).
- S7: OCR PDF scan/ảnh (đã làm, §5b). S8: DXF (đã làm, §5c), DWG qua công cụ chuyển đổi khi máy chủ có. Sau: xem bản vẽ dạng hình, chọn đối tượng trên hình; mọi dữ liệu trích xuất lưu `extraction_sources` (file, phiên bản, trang/sheet/layer, vị trí, phương pháp, độ tin cậy, trạng thái xác minh).
