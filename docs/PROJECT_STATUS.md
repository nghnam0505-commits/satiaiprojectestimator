# Trạng thái dự án – SATI AI Project Estimator

Cập nhật: 01/12/2026 · Giai đoạn: Phase 1 · Sprint hiện tại: **Sprint 4 đã xong (chờ review PR), chuẩn bị Sprint 5**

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
| Sprint 3 – Cấu trúc BOQ | Dự án → Bộ môn → Nhóm → Dòng; 6 bộ môn nền (Nội thất, Điện, Mạng/CNTT, M&E/ELV, Thiết bị, Khác), thêm bộ môn mới; mã nhóm `BỘMÔN.NN`, mã dòng `BOQ-NNNN`; 6 loại dòng (Vật tư, Thiết bị, Nhân công, Vật tư phụ, Dịch vụ, Gói công việc); đủ trường: mô tả kỹ thuật, hãng, model, xuất xứ, ĐVT, khối lượng, công thức, đơn giá vốn, thành tiền, nguồn giá, ghi chú, trạng thái duyệt | 20 e2e + UI |
| Sprint 3 – Công thức khối lượng | Nhập tay, Dài×Rộng, Dài×Rộng×Cao, SL×Số vị trí, Số điểm×Định mức, Theo bản vẽ (bắt buộc tham chiếu bản vẽ); lưu loại công thức + thông số + diễn giải (vd. `100 × 35 × 1.1 = 3850`); hệ số hao hụt/dự phòng KHÔNG mặc định, ≠ 1 phải người dùng xác nhận (chặn cả ở giao diện và backend); dòng chưa có khối lượng lưu trống, không coi là 0 | 10 unit (engine) + e2e + UI |
| Sprint 3 – Giá vốn dòng BOQ | 3 nguồn: chưa có / báo giá thư viện (báo giá còn hiệu lực mới nhất, cùng ĐVT) / nhập tay bắt buộc ghi nguồn; giá thị trường, giá trúng thầu không bao giờ dùng làm giá vốn; “Cập nhật giá thư viện” cho dòng chưa duyệt; thành tiền = KL × đơn giá làm tròn đồng, thiếu dữ liệu → trống và đếm “dòng thiếu dữ liệu”, không tính vào tổng | e2e + UI |
| Sprint 3 – Bảng BOQ kiểu Excel | Nhóm theo bộ môn → nhóm, tổng nhóm/bộ môn/toàn BOQ tự động; sửa nhanh tại ô (Tên, ĐVT, KL, Đơn giá, Ghi chú) với Enter/Tab/Esc; chống ghi đè khi 2 nơi cùng sửa; dán nhiều dòng từ Excel (xem trước, báo lỗi ô #REF!); sao chép dòng ra Excel; chọn nhiều dòng; lọc (bộ môn, trạng thái, thiếu dữ liệu, từ khóa), sắp xếp; thu gọn nhóm; xóa mềm có hộp xác nhận | 4 unit (dán/sao chép) + UI |
| Sprint 3 – Duyệt, khóa, phiên bản, truy vết | Duyệt & khóa dòng (không duyệt dòng chưa có KL), mở khóa bắt buộc lý do, lịch sử duyệt; lưu phiên bản R1, R2… là bản chụp cố định (trigger PostgreSQL chặn sửa/xóa), xem lại nội dung phiên bản; truy vết từng dòng: nguồn (bản vẽ / file Excel + sheet + số dòng + phiên bản tài liệu), cách tính, nguồn giá, nhật ký thay đổi | e2e + UI |
| Sprint 3 – BOQ từ import Excel | Chuyển phiên import đã xác nhận thành dòng BOQ: nhóm theo STT nhóm trong file, KL từ file (bỏ ô lỗi), giá vốn từ báo giá thư viện khi cùng ĐVT, dòng #REF!/bỏ qua không vào BOQ, chặn chuyển trùng | e2e (file mẫu) + UI |
| Sprint 4 – Thư viện định mức (5.4) | Định mức vật tư/nhân công/vật tư phụ/hao hụt/thi công: mã, giá trị, đơn vị, phạm vi, nguồn tham chiếu; mỗi thay đổi tạo phiên bản mới (bản cũ ngừng dùng, không ghi đè); phải có người xác nhận mới dùng được; dòng BOQ “Số điểm × Định mức” chọn định mức từ thư viện | e2e + UI |
| Sprint 4 – Thuế suất VAT | Danh mục thuế suất do người dùng khai báo (có thuế suất / 0% / không chịu thuế) – không có thuế suất sẵn; thuế suất đã dùng không đổi được tỷ lệ | e2e + UI |
| Sprint 4 – Chi phí dự án (Module 08) | Chi phí trực tiếp ngoài BOQ (máy thi công, vận chuyển, thuê ngoài…; toàn dự án hoặc theo bộ môn), gián tiếp (khảo sát, thiết kế, QLDA, giám sát, đi lại, lưu trú, VP công trường, bảo hộ, nghiệm thu, bảo hành…) theo số tiền hoặc %; dự phòng theo % hoặc số tiền, bắt buộc ghi cơ sở, cảnh báo tính trùng với hệ số hao hụt đã có trong BOQ; xóa có xác nhận (xóa mềm) | 16 unit (engine) + e2e + UI |
| Sprint 4 – Lợi nhuận & giá bán (Module 09) | S = C/(1−M) theo margin dự án / bộ môn / nhóm (ưu tiên nhóm → bộ môn → dự án), đơn giá bán nhập tay theo dòng (bắt buộc lý do), chiết khấu % và giảm giá toàn dự án; margin ≥ 100% bị chặn; cảnh báo margin thực tế < mục tiêu (dự án, nhóm, dòng), lợi nhuận âm, vượt ngân sách | unit + e2e (ví dụ 17.4/17.5) + UI |
| Sprint 4 – VAT đầu ra | Cấu hình theo loại dòng, bộ môn, nhóm, từng dòng; tổng VAT theo từng thuế suất; dòng chưa có thuế được cảnh báo, không tự gán | e2e + UI |
| Sprint 4 – Dự toán nội bộ, báo cáo | Dự toán nội bộ (bảo mật) tách khỏi bản khách hàng; bản khách hàng chỉ có hạng mục, SL, đơn giá bán, thành tiền, thuế, tổng – kiểm tra tự động không chứa giá vốn/lợi nhuận/margin; báo cáo lợi nhuận theo bộ môn, nhóm, loại chi phí, nhà cung cấp (tỷ trọng giá thành); danh sách dự toán; trang phân tích lợi nhuận | e2e + UI |
| Sprint 4 – Phiên bản & duyệt dự toán | Lưu R1, R2… (bản chụp cố định, trigger chặn sửa/xóa); chỉ duyệt phiên bản mới nhất, khi không có thay đổi chưa lưu (kể cả BOQ thay đổi) và không còn dòng thiếu dữ liệu/thuế/margin; không duyệt phải ghi lý do; sửa sau khi duyệt → về Nháp | e2e + UI |
| Dashboard – tài chính | Tổng giá trị dự toán, tổng giá thành, lợi nhuận dự kiến, margin bình quân, danh sách dự án vượt ngân sách – lấy từ phiên bản dự toán đã lưu gần nhất của từng dự án | e2e + UI |
| Audit trail | Ghi before/after cho tạo/sửa/xóa/đổi trạng thái/tải tài liệu, xem trên trang dự án | Integration |

## 2. Module đang thực hiện

Không có. Sprint 2 (PR #1), Sprint 3 (PR #2, xây trên S2) và Sprint 4 (nhánh `sprint-4-estimate`, xây trên S3) chờ review và merge vào `main` theo thứ tự.

## 3. Module chưa thực hiện

| Module | Sprint dự kiến |
|---|---|
| Gợi ý khối lượng phụ tự động từ định mức (ống/m cáp, phụ kiện/thiết bị…) – hiện chọn định mức cho từng dòng | S5–S6 |
| Thư viện đơn giá nhân công (`labor_rates`) – hiện nhân công là dòng BOQ loại “Nhân công” | S5 |
| Xuất BOQ ra Excel theo mẫu (hiện có “Sao chép” ra TSV để dán vào Excel) | S5 |
| Module 12 – Xuất XLSX/DOCX/PDF, báo giá khách hàng, template SatiGroup | S5 |
| Module 03, 05, 10, 11 – AI Assistant, AI Design, AI Estimation, AI Provider Manager | S6 |
| Module 04 – PDF/ảnh/OCR, DXF/DWG | S6–S7 |
| Đăng nhập, kiểm tra quyền backend (gồm quyền thêm/sửa/xóa/duyệt dòng BOQ theo vai trò), backup/restore, đóng gói cài đặt | S8 |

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
7. BOQ – phân quyền: “thêm/sửa/xóa theo quyền” (17.3) mới có ở mức nghiệp vụ (dòng đã duyệt bị khóa, mở khóa phải có lý do); kiểm tra quyền theo vai trò cần đăng nhập (S8).
8. BOQ – sửa nhanh: gõ quá nhanh liên tiếp trên CÙNG một dòng trước khi lần lưu trước xong có thể nhận thông báo “Dòng đã được sửa ở nơi khác” (do khóa chống ghi đè) – tải lại tự động, nhập lại ô đó.
9. BOQ – dán từ Excel: số được hiểu theo kiểu Việt Nam (1.234,5). Số “1.100” được hiểu là một nghìn một trăm; bảng xem trước luôn hiển thị lại số đã hiểu để kiểm tra trước khi thêm.
10. BOQ – mỗi dự án một bảng BOQ (nhiều phiên bản). Chưa có chuyển dòng giữa các nhóm bằng kéo-thả (dùng “Sửa đầy đủ” để đổi nhóm).
11. Docker image chưa được build lại cho Sprint 2–4 trong môi trường này (đã kiểm thử bằng chạy trực tiếp Node/Python + PostgreSQL 16).
12. Dự toán: chi phí ngoài BOQ được phân bổ vào dòng theo tỷ trọng giá vốn trực tiếp (giả định – có thể đổi sang phân bổ theo giá trị khác nếu SatiGroup yêu cầu).
13. Dự toán: đơn giá bán làm tròn đến đồng, thành tiền = SL × đơn giá ⇒ margin thực tế có thể lệch mục tiêu vài phần nghìn (vd. 19,97% so với 20%) và được cảnh báo. Có thể nhập tay đơn giá để làm tròn theo ý muốn.
14. Vượt ngân sách so sánh **tổng thanh toán gồm VAT** với ngân sách dự kiến của dự án (giả định – ngân sách khách hàng thường gồm VAT).
15. Báo giá khách hàng chính thức (xuất file, mẫu SatiGroup, phiên bản phát hành) ở Sprint 5; Sprint 4 có bản xem trước “Bản khách hàng”.

## 5. Công việc tiếp theo (Sprint 5 – Xuất hồ sơ & Báo giá)

1. Báo giá khách hàng từ phiên bản dự toán đã duyệt (không giá vốn), phiên bản phát hành bất biến.
2. Xuất XLSX/DOCX/PDF theo mẫu SatiGroup (BOQ, dự toán nội bộ, báo giá), cấu hình logo/thông tin công ty.
3. Báo cáo nội bộ và báo cáo khách hàng tách biệt; thư viện đơn giá nhân công.

## 6. Tiêu chí nghiệm thu Phase 1 chưa đạt (Phần 21)

| # | Tiêu chí | Tình trạng |
|---|---|---|
| 1 | Chạy được trên PC Local | **Đạt** (Docker Compose đã chạy thử) |
| 2 | Database lưu dữ liệu thật | **Đạt** |
| 3 | Tạo và quản lý dự án | **Đạt** |
| 4 | Nhập file Excel | **Đạt** (import SatiGroup Estimate S2, chuyển thành BOQ S3) |
| 5–7 | Thư viện vật tư, giá vốn, BOQ | **Đạt** (S2–S3) |
| 8–11 | Chi phí, Margin, VAT, dự toán nội bộ | **Đạt** (S4) |
| 12 | Báo giá khách hàng | Một phần (bản xem trước không giá vốn ở S4; xuất file ở S5) |
| 13 | Xuất Excel/Word/PDF | Chưa |
| 14–15 | AI Provider Manager, provider thật | Chưa |
| 16 | Quản lý file dự án | **Đạt** |
| 17 | Backup/restore | Chưa |
| 18 | Hướng dẫn cài đặt | **Đạt** (bản Sprint 1) |
| 19 | Kiểm thử nghiệp vụ trọng yếu | Đạt cho phạm vi S0–S4 |
| 20 | Không lỗi nghiêm trọng | Chưa phát hiện lỗi nghiêm trọng trong phạm vi S0–S4 |
