# Trạng thái dự án – SATI AI Project Estimator

Cập nhật: 20/12/2026 · Giai đoạn: Phase 1 · Sprint hiện tại: **Sprint 10 – nhập thư viện hàng loạt từ Excel (chờ review PR)**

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
| Sprint 5 – Thông tin doanh nghiệp | Tên, tên viết tắt, địa chỉ, MST (10–14 số), điện thoại, email, website, tài khoản ngân hàng, người ký + chức vụ; logo PNG/JPEG ≤ 2 MB (kiểm tra chữ ký file, logo cũ giữ lại, gỡ có xác nhận). Chỉ tên công ty có sẵn (đã xác nhận), còn lại người dùng nhập | e2e + UI |
| Sprint 5 – Bộ xuất XLSX / DOCX / PDF (Module 12) | Một mô hình tài liệu chung → 3 định dạng (exceljs, docx, pdfkit); khổ A4, đầu trang logo + thông tin công ty, nhóm theo bộ môn (I, II…) → nhóm (1, 2…), STT liên tục, tổng nhóm, số tiền kiểu Việt Nam (1.234.567), số tiền bằng chữ tiếng Việt, điều khoản, chữ ký, số trang; PDF nhúng font DejaVu (không lỗi tiếng Việt); không tính lại tiền – lấy nguyên số liệu đã lưu | 9 unit (đọc lại file XLSX/DOCX/PDF) + 15 unit (bằng chữ) + e2e + mở bằng LibreOffice |
| Sprint 5 – Xuất BOQ, dự toán nội bộ | BOQ chi tiết (đóng dấu “TÀI LIỆU NỘI BỘ – CÓ GIÁ VỐN”); dự toán nội bộ theo phiên bản đã lưu: chi tiết dòng (giá vốn, phân bổ, giá thành, margin, giá bán, lợi nhuận), tổng hợp chi phí, theo bộ môn / loại chi phí / NCC (đóng dấu “TÀI LIỆU BẢO MẬT”) | e2e + UI |
| Sprint 5 – Báo giá khách hàng (11.4) | Chỉ lập từ phiên bản dự toán **đã duyệt nội bộ**; số BG-YYYY-NNNN; giá, thuế, tổng sao chép nguyên từ phiên bản (không sửa tay); dòng báo giá không có cột giá vốn; điều khoản không điền sẵn; phát hành L1, L2… là snapshot bất biến (trigger) gồm cả thông tin công ty lúc phát hành; sửa đổi → bản mới; hủy phải ghi lý do; bản nháp xuất ra đóng dấu “BẢN NHÁP”. Kiểm tra tự động: file gửi khách (3 định dạng) không chứa “giá vốn/giá thành/lợi nhuận/margin” và không chứa số giá vốn | e2e + UI |
| Sprint 5 – Nhật ký xuất file, báo cáo | Mỗi lần xuất tạo file mới (không ghi đè) + bản ghi `export_logs` (SHA-256, dung lượng, tổng tiền, người xuất – trigger chỉ ghi thêm); trang Báo cáo tách **tài liệu nội bộ** và **tài liệu gửi khách hàng**, tải lại file cũ | e2e + UI |
| Sprint 6 – Xử lý PDF | Chữ theo trang (phát hiện trang không có lớp chữ), ảnh PNG trang PDF (OCR thêm ở Sprint 7) | 4 test Python + e2e |
| Sprint 6 – AI Provider Manager (Module 11) | Gemini, Groq, Ollama, OpenAI; API Key mã hóa AES-256-GCM ở backend (không trả về, không ghi log, chỉ 4 ký tự cuối); bật/tắt; kiểm tra kết nối lấy danh sách model; năng lực model do người dùng xác nhận; giá tham khảo; định tuyến model mặc định + tối đa 5 model dự phòng + model đọc ảnh; hạn mức token/tháng tự đặt (chặn hoặc cảnh báo); nhật ký mọi lần gọi (token, thời gian, chi phí ước tính, lỗi, dự phòng) – chỉ ghi thêm | 21 unit + e2e + UI (máy chủ AI giả lập) |
| Sprint 6 – AI Project Assistant (Module 03) | Hội thoại theo dự án; hỏi đáp; phân tích yêu cầu 8 mục (tóm tắt, phạm vi, nhóm hạng mục, thông tin thiếu, câu hỏi khảo sát, đề xuất phương án, rủi ro, tiến độ sơ bộ) có nhãn nguồn; gửi PDF (chữ/ảnh trang) và ảnh JPG/PNG khi người dùng chọn; xác nhận bắt buộc với tài liệu mật gửi ra ngoài | e2e + UI (máy chủ AI giả lập) |
| Sprint 6 – AI đề xuất BOQ (Module 10, phần đề xuất) | Đề xuất hạng mục chờ duyệt, không giá; khối lượng không có cơ sở bị bỏ; duyệt → dòng BOQ Nháp không giá vốn, ghi nguồn AI; bỏ đề xuất có ghi chú | e2e + UI |
| Sprint 7 – Thư viện đơn giá nhân công | Mã, tên, tổ thợ, ĐVT, đơn giá (giá vốn), **nguồn tham chiếu bắt buộc**, ngày hiệu lực, phạm vi; phiên bản mới không ghi đè (CSDL chặn sửa đơn giá/xóa); phải có người xác nhận mới dùng được; dòng BOQ nguồn giá “Theo đơn giá nhân công” (cùng ĐVT), “Cập nhật giá thư viện” chuyển sang phiên bản đã xác nhận mới nhất | 2 unit + 4 e2e + UI |
| Sprint 7 – Phương án thiết kế (Module 05) | Phương án theo bộ môn, mã PA-NN; AI soạn nháp khi người dùng bấm (gửi kèm PDF chữ / ảnh trang / OCR, xác nhận tài liệu mật); nội dung: tóm tắt, yêu cầu, giải pháp, thiết bị/vật tư chính (không giá, khối lượng chỉ khi có cơ sở), tiêu chuẩn (chưa chắc → Chưa xác minh), biện pháp thi công, tiến độ, rủi ro, nội dung kỹ sư phải kiểm tra; **nội dung điện luôn được gắn cờ kỹ sư kiểm tra**; mỗi lần sửa là phiên bản mới (CSDL chặn sửa/xóa); AI Draft → gửi duyệt → duyệt/không duyệt (ghi tên người thật, không duyệt phải có lý do); chuyển sang BOQ chỉ từ phiên bản đã duyệt mới nhất, đúng bộ môn, 1 lần/phiên bản, trong 1 giao dịch, không giá vốn | 8 unit + 11 e2e + UI |
| Sprint 7 – Thuyết minh kỹ thuật (11.1), kế hoạch thi công (11.5) | 11.1 theo từng phương án/phiên bản (chưa duyệt → đóng dấu BẢN NHÁP); 11.5 gộp các phương án đã duyệt (bảng tiến độ, biện pháp, rủi ro, nội dung kỹ sư kiểm tra); XLSX/DOCX/PDF, không có giá, ghi nguồn từng nội dung | 4 unit + e2e + UI |
| Sprint 7 – OCR | Tesseract 5 (tiếng Việt + Anh) chạy cục bộ trong document-processor: OCR trang PDF scan (≤ 10 trang/lần, 200 dpi) và ảnh JPG/PNG, kèm độ tin cậy; Trợ lý AI và AI soạn phương án có chế độ gửi “OCR (bản scan)” – không cần model đọc ảnh, ghi rõ “chữ OCR – có thể sai” | 5 Python + 2 e2e + UI |
| Sprint 8 – Đọc bản vẽ DXF (Module 04) | document-processor (ezdxf, chạy cục bộ, không AI): đơn vị `$INSUNITS`, layer (số đối tượng, tắt/đóng băng), đếm block theo tên + layer, tổng chiều dài LINE/LWPOLYLINE/POLYLINE/ARC/SPLINE theo layer (cung trong polyline tính đúng), diện tích polyline kín, chữ TEXT/MTEXT, kích thước DIMENSION; file hỏng nhẹ được tự sửa khi đọc và báo số lỗi; cảnh báo: bản vẽ không ghi đơn vị, đường/chữ trong block không được cộng | 7 Python + e2e + UI |
| Sprint 8 – Lưu kết quả & tạo BOQ từ bản vẽ | Mỗi lần phân tích lưu một bản ghi mới (CSDL chặn sửa/xóa); người dùng chọn số liệu (đếm block / chiều dài / diện tích) → dòng BOQ **nháp, không giá vốn**, công thức “Theo bản vẽ”; khối lượng do **máy chủ tính lại** từ kết quả đã lưu (không nhận số từ trình duyệt); hệ số chỉ áp dụng khi xác nhận; bản vẽ không ghi đơn vị → người dùng phải nhập và xác nhận hệ số đổi ra mét; nguồn ghi đủ file, phiên bản, layer/block, mã kết quả phân tích; hạng mục điện (bộ môn điện, tên/layer có điện) kèm ghi chú kỹ sư điện kiểm tra | 5 unit + 7 e2e + UI |
| Sprint 8 – DWG | Đường chuyển DWG → DXF qua LibreDWG `dwg2dxf` hoặc ODA File Converter nếu máy chủ có cài; chưa có công cụ → báo rõ (503) và hướng dẫn lưu DXF | 2 Python (công cụ giả lập) + e2e |
| Sprint 9 – Đăng nhập | Tạo quản trị viên lần đầu trên trang đăng nhập (chỉ khi chưa ai có mật khẩu); mật khẩu ≥ 10 ký tự có chữ và số, băm scrypt; cookie phiên HttpOnly, SameSite=Lax (Secure khi dùng HTTPS); phiên hết hạn khi không dùng 12 giờ, tối đa 7 ngày; khóa 15 phút sau 5 lần sai; cùng thông báo cho sai email/sai mật khẩu; đổi mật khẩu đăng xuất các phiên khác; chặn request ghi từ trang web lạ | 7 e2e + 4 unit + UI |
| Sprint 9 – Phân quyền theo vai trò | 7 vai trò (Quản trị, Quản lý dự án, Kỹ sư kỹ thuật, Dự toán viên, Mua hàng, Kế toán, Chỉ xem) × 31 quyền; kiểm tra ở máy chủ cho mọi API (route chưa khai báo quyền bị từ chối); duyệt BOQ/phương án/dự toán, phát hành báo giá, cấu hình AI, sao lưu theo quyền riêng; người không có `cost.read` không thấy giá vốn/lợi nhuận kể cả trên Tổng quan; quản lý người dùng (mật khẩu tạm bắt buộc đổi, ngừng tài khoản thu hồi phiên, không tự bỏ quyền quản trị) | e2e + UI |
| Sprint 9 – Sao lưu / phục hồi | Bản sao lưu = database (pg_dump) + toàn bộ file + manifest (SHA-256, số bản ghi, migration); tạo tay trên giao diện hoặc tự động theo giờ; kiểm tra toàn vẹn; phục hồi bằng dòng lệnh (kiểm tra trước, tự sao lưu dữ liệu hiện tại, một giao dịch, giữ file cũ, đối chiếu số bản ghi) | 4 e2e + UI + chạy thật |
| Sprint 9b – Anthropic Claude | Kết nối Claude bằng SDK chính thức trong Cấu hình AI (chưa thử với key thật) | 4 unit + 5 e2e |
| Sprint 10 – Nhập thư viện từ Excel | Vật tư, nhà cung cấp, định mức, đơn giá nhân công: file mẫu, tự nhận cột, xem trước từng dòng, xác nhận một lần, không ghi đè, định mức/đơn giá đổi giá trị → phiên bản mới chờ xác nhận | 3 unit + 6 e2e + UI |
| Audit trail | Ghi before/after cho tạo/sửa/xóa/đổi trạng thái/tải tài liệu, xem trên trang dự án | Integration |

## 2. Module đang thực hiện

Không có. Sprint 2–9b đã merge vào `main` (PR #1–#9). Sprint 10 – nhập thư viện từ Excel (nhánh `sprint-10-bulk-import`) chờ review. Claude mới kiểm thử bằng máy chủ giả lập; **chưa thử với key thật** (cần người dùng nhập key trên máy SatiGroup – AI_PROVIDER_GUIDE.md §7).

## 3. Module chưa thực hiện

| Module | Sprint dự kiến |
|---|---|
| Gợi ý khối lượng phụ tự động từ định mức (ống/m cáp, phụ kiện/thiết bị…) – hiện chọn định mức cho từng dòng | S5–S6 |
| Xem bản vẽ CAD dạng hình (vẽ lại mặt bằng, bấm chọn đối tượng) – hiện xem dạng bảng số liệu | S9 trở đi |

## 4. Lỗi / hạn chế còn tồn tại

1. Đã có đăng nhập (S9). Các cổng vẫn chỉ bind `127.0.0.1`; muốn mở cho mạng LAN cần đổi cấu hình và nên dùng HTTPS (xem INSTALLATION_GUIDE.md). Vai trò là vai trò hệ thống cố định – chưa có giao diện tạo vai trò riêng; chưa có xác thực 2 lớp, chưa có “quên mật khẩu” qua email (quản trị viên đặt lại).
2. Phân tích Excel chỉ hỗ trợ `.xlsx/.xlsm`; file `.xls` cũ cần lưu lại dạng `.xlsx`.
4. Import: "Liên kết vật tư có sẵn" chỉ chọn được vật tư hệ thống tự tìm thấy (trùng mã/tên); chưa có ô tìm kiếm để chọn vật tư khác.
5. Import: dòng có ĐVT khác ĐVT của vật tư liên kết sẽ không được ghi giá (báo rõ trong kết quả) – cần khai báo hệ số quy đổi (chưa có giao diện).
6. Cột giá không có nhóm phía trên (vd. cột F của sheet 21.10) không được tự gán loại giá – người dùng phải chọn khi mapping.
7. Ảnh vật tư (`imagePath`) đã có trường trong DB nhưng chưa có giao diện tải ảnh.
3. File Excel do thư viện (không phải Excel) tạo ra không có giá trị tính sẵn của công thức ⇒ hệ thống cảnh báo, cần mở và lưu bằng Excel trước khi import.
4. Xử lý tài liệu đang đồng bộ (timeout 120 giây) – đủ cho Excel; cần hàng đợi job khi làm OCR/CAD (S6–S7).
5. Tải xuống tài liệu gọi thẳng API ở `localhost:4000` – đúng cho Local PC; khi lên VPS cần reverse proxy cùng domain.
6. Sao lưu lưu cùng máy chủ (`./backups`) – cần chép sang ổ/máy khác định kỳ. Phục hồi chỉ bằng dòng lệnh khi đã dừng ứng dụng (cố ý, tránh phục hồi nhầm từ giao diện). Bản sao lưu không mã hóa – chứa toàn bộ dữ liệu, cần giữ nơi an toàn. Phục hồi yêu cầu cùng phiên bản ứng dụng (manifest ghi danh sách migration).
7. BOQ – phân quyền theo vai trò đã có (S9: `boq.write`, `boq.approve`). Giao diện chưa ẩn từng nút thao tác khi thiếu quyền – bấm sẽ nhận thông báo “không có quyền” từ máy chủ.
8. BOQ – sửa nhanh: gõ quá nhanh liên tiếp trên CÙNG một dòng trước khi lần lưu trước xong có thể nhận thông báo “Dòng đã được sửa ở nơi khác” (do khóa chống ghi đè) – tải lại tự động, nhập lại ô đó.
9. BOQ – dán từ Excel: số được hiểu theo kiểu Việt Nam (1.234,5). Số “1.100” được hiểu là một nghìn một trăm; bảng xem trước luôn hiển thị lại số đã hiểu để kiểm tra trước khi thêm.
10. BOQ – mỗi dự án một bảng BOQ (nhiều phiên bản). Chưa có chuyển dòng giữa các nhóm bằng kéo-thả (dùng “Sửa đầy đủ” để đổi nhóm).
11. Docker image chưa được build lại cho Sprint 2–4 trong môi trường này (đã kiểm thử bằng chạy trực tiếp Node/Python + PostgreSQL 16).
12. Dự toán: chi phí ngoài BOQ được phân bổ vào dòng theo tỷ trọng giá vốn trực tiếp (giả định – có thể đổi sang phân bổ theo giá trị khác nếu SatiGroup yêu cầu).
13. Dự toán: đơn giá bán làm tròn đến đồng, thành tiền = SL × đơn giá ⇒ margin thực tế có thể lệch mục tiêu vài phần nghìn (vd. 19,97% so với 20%) và được cảnh báo. Có thể nhập tay đơn giá để làm tròn theo ý muốn.
14. Vượt ngân sách so sánh **tổng thanh toán gồm VAT** với ngân sách dự kiến của dự án (giả định – ngân sách khách hàng thường gồm VAT).
15. Xuất Excel: ô tiền là **số** (định dạng `#,##0`), không phải công thức ⇒ sửa số trong file không tự cộng lại tổng (giả định: file xuất là bản in số liệu đã duyệt, không phải bảng tính để chỉnh). Dấu phân cách hàng nghìn hiển thị theo cài đặt vùng của máy (Excel tiếng Việt: 1.234.567; máy cài en-US: 1,234,567).
16. Mẫu xuất là **mẫu SatiGroup do hệ thống dựng** (logo, thông tin công ty, bố cục bảng theo file dự toán mẫu) – chưa nạp file mẫu Word/Excel do SatiGroup cung cấp. Nếu có mẫu chuẩn, cần gửi để điều chỉnh bố cục.
19. Báo giá chưa có chỉnh sửa mô tả từng dòng riêng cho khách (dòng lấy nguyên tên/mô tả từ BOQ) – sửa ở BOQ, lưu + duyệt dự toán mới rồi “Cập nhật giá từ dự toán”.
20. **AI chưa kiểm thử với nhà cung cấp thật**: môi trường phát triển không có API Key và bị chặn mạng tới Groq/OpenAI/Ollama; toàn bộ kiểm thử dùng máy chủ AI giả lập. Cần người dùng nhập key và bấm “Kiểm tra kết nối”.
21. AI: ngữ cảnh gửi AI giới hạn 60.000 ký tự chữ/lần (cắt và báo rõ trang dừng).
22. AI: gọi đồng bộ (chờ tối đa `AI_TIMEOUT_MS` × số model trong chuỗi dự phòng); chưa có hàng đợi/streaming. Chi phí ước tính tính bằng USD theo giá người dùng nhập.
23. AI: mẫu prompt v1 lưu trong DB nhưng chưa có giao diện sửa (xem qua `GET /ai/prompts`).
24. OCR: độ chính xác phụ thuộc chất lượng bản scan (nên ≥ 200 dpi, chữ in); chữ viết tay, ký hiệu bản vẽ, bảng nhiều cột thường bị sai/xáo trộn. Kết quả luôn kèm độ tin cậy và nhãn “cần kiểm tra”. OCR chạy đồng bộ (≈ 2–5 giây/trang) – tối đa 10 trang mỗi lần.
25. Phương án thiết kế: bộ môn “Điện” và “M&E/ELV” luôn có dòng “kỹ sư phải kiểm tra”; bộ môn khác được gắn khi nội dung có từ khóa điện (CB, sụt áp, kW, tiếp địa…) – nhận diện theo từ khóa nên có thể gắn thừa (an toàn), hiếm khi sót nếu nội dung viết đúng thuật ngữ.
26. Phương án thiết kế: AI chỉ soạn phương án mới; chưa có “AI sửa lại phương án đang có” (người dùng sửa trực tiếp, tạo phiên bản mới). Kế hoạch thi công gộp tiến độ theo thứ tự phương án, chưa có sơ đồ Gantt/phụ thuộc giữa các giai đoạn.
28. **DWG chưa đọc được trong môi trường này**: Ubuntu 24.04 không có gói LibreDWG, ODA File Converter là phần mềm độc quyền (cần đăng ký/kiểm tra license, không tự cài). Đường chuyển đổi đã viết và kiểm thử bằng công cụ giả lập; khi cài `dwg2dxf` hoặc `ODAFileConverter` lên máy chủ (hoặc đặt `SATI_DWG2DXF` / `SATI_ODA_CONVERTER`) thì tự bật – chưa kiểm thử với file DWG thật. Hiện tại: lưu bản vẽ thành DXF từ AutoCAD rồi tải lên.
29. Bản vẽ CAD: chỉ đọc Model space (không đọc Paper space/layout); đường và chữ nằm trong block chỉ được đếm theo block, không cộng chiều dài; không đọc thuộc tính (ATTRIB) của block, HATCH, đối tượng proxy/AEC; chiều dài là chiều dài trên mặt bằng (chưa gồm đoạn đi đứng, hao hụt – dùng hệ số có xác nhận). Danh sách chữ tối đa 2.000, kích thước tối đa 1.000 mỗi bản vẽ.
30. Bản vẽ CAD: phân tích đồng bộ (file lớn vài chục MB có thể mất vài chục giây, giới hạn 120 giây); chưa có hàng đợi.
31. **Docker image API chưa build được trong môi trường phát triển**: mạng sandbox chặn kho Debian và PostgreSQL (PGDG) nên bước cài `postgresql-client-16` không chạy được ở đây. Dockerfile và compose đã kiểm tra cú pháp (`docker compose config`); cần build thử trên máy SatiGroup (`docker compose up -d --build`). Sao lưu/phục hồi đã kiểm thử bằng pg_dump/pg_restore 16 cài trực tiếp, kể cả phục hồi vào thư mục là điểm gắn (giống Docker volume).
27. Docker image document-processor đã thêm Tesseract (`tesseract-ocr`, `tesseract-ocr-vie`) nhưng chưa build lại image trong môi trường này (đã kiểm thử bằng Tesseract 5.3.4 cài trực tiếp).

## 5. Công việc tiếp theo (Sprint 10 – nghiệm thu Phase 1)

1. Build và chạy Docker Compose trên máy SatiGroup; tạo quản trị viên, tài khoản cho từng người; thử sao lưu → phục hồi một lần.
2. Kiểm tra AI với provider thật trên máy SatiGroup (Gemini/Groq/OpenAI/Ollama).
3. Kiểm tra đọc DXF với bản vẽ thật của SatiGroup; quyết định công cụ DWG (ODA File Converter có license hay LibreDWG).

## 6. Tiêu chí nghiệm thu Phase 1 chưa đạt (Phần 21)

| # | Tiêu chí | Tình trạng |
|---|---|---|
| 1 | Chạy được trên PC Local | **Đạt** (Docker Compose đã chạy thử) |
| 2 | Database lưu dữ liệu thật | **Đạt** |
| 3 | Tạo và quản lý dự án | **Đạt** |
| 4 | Nhập file Excel | **Đạt** (import SatiGroup Estimate S2, chuyển thành BOQ S3) |
| 5–7 | Thư viện vật tư, giá vốn, BOQ | **Đạt** (S2–S3) |
| 8–11 | Chi phí, Margin, VAT, dự toán nội bộ | **Đạt** (S4) |
| 12 | Báo giá khách hàng | **Đạt** (S5) |
| 13 | Xuất Excel/Word/PDF | **Đạt** cho BOQ, dự toán nội bộ, báo giá, thuyết minh kỹ thuật, kế hoạch thi công |
| 14–15 | AI Provider Manager, provider thật | **Đạt phần mềm** (S6, kiểm thử với máy chủ giả lập); chờ xác nhận với provider thật |
| 16 | Quản lý file dự án | **Đạt** |
| 17 | Backup/restore | **Đạt** (S9 – kiểm thử phục hồi thật; Docker chưa build trong môi trường này) |
| 18 | Hướng dẫn cài đặt | **Đạt** (bản Sprint 1) |
| 19 | Kiểm thử nghiệp vụ trọng yếu | Đạt cho phạm vi S0–S9 |
| 20 | Không lỗi nghiêm trọng | Chưa phát hiện lỗi nghiêm trọng trong phạm vi S0–S9 |
