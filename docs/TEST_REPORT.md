# Báo cáo kiểm thử – Sprint 0 → 10

## Sprint 10 – Nhập thư viện hàng loạt từ Excel (20/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` (bản build production) → **69/69 bước**, không lỗi console.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck + Ruff | Đạt, 0 lỗi |
| Unit – api (3 test mới: đọc số kiểu VN/quốc tế, ngày, tự nhận cột theo tiêu đề) + kiểm tra mọi route có khai báo quyền | **65/65** |
| Unit – shared-types / calculation-engine / web | **49/49** · **65/65** · **10/10** |
| Integration – API + PostgreSQL thật | **164/164** (6 test mới `library-import.e2e-spec.ts`: file mẫu không có dữ liệu mẫu; vật tư – xem trước không ghi, trùng mã bỏ qua & không ghi đè, trùng tên cho chọn, ô lỗi `#DIV/0!`, trùng mã trong file, tạo đơn vị mới, nhật ký có nguồn file/sheet/dòng, xác nhận 2 lần → 409; tiêu đề khác mẫu ở dòng 3 tự nhận + chọn lại cột + thiếu cột bắt buộc; NCC trùng MST, email sai; định mức phiên bản mới chưa xác nhận / giống hệt bỏ qua / loại sai / giá trị 0; đơn giá nhân công bắt buộc nguồn, “1.250.000”, ngày không có thật, hủy phiên, không đọc chéo loại) |
| Document processor (Pytest) | **28/28** |
| UI (Chrome headless) | **69/69 bước** (mới: nhập vật tư từ Excel trên trang Thư viện vật tư – xem trước 2 tạo mới / 2 lỗi, xác nhận, vật tư hiện trong danh sách; nút nhập Excel + file mẫu ở trang định mức, đơn giá nhân công, nhà cung cấp; BOQ chưa có import → hướng dẫn + nút đến Hồ sơ và bản vẽ) |


## Sprint 9b – Kết nối Anthropic Claude (20/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ** (exit 0). UI: `node apps/web/e2e/smoke.mjs` (bản build production) → **đạt toàn bộ**, không lỗi console.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck + Ruff | Đạt, 0 lỗi |
| Unit – api (4 test mới cho bộ kết nối Claude: địa chỉ `/v1/messages`, không gửi `temperature`, `max_tokens` ≥ 16.000, ảnh base64, chỉ dẫn JSON; bật `fallbacks: "default"` + beta header cho model hỗ trợ; từ chối → lỗi rõ; hết credit → QUOTA; 429 → RATE_LIMIT; key sai → AUTH không lộ key; danh sách model) | **62/62** |
| Unit – shared-types / calculation-engine / web | **49/49** · **65/65** · **10/10** |
| Integration – API + PostgreSQL thật | **158/158** (5 test mới: kiểm tra kết nối key sai/đúng qua SDK chính thức; hỏi đáp qua Claude, 429 → model dự phòng, ghi nhật ký token; phân tích yêu cầu JSON; hết credit; Claude từ chối) |
| Document processor (Pytest) | **28/28** |
| UI | Thẻ “Anthropic Claude” hiện trong Cấu hình AI, mặc định tắt, địa chỉ `https://api.anthropic.com` |
| Nhà cung cấp thật | **Chưa kiểm thử** – cần key thật; làm theo `docs/AI_PROVIDER_GUIDE.md` §7 trên máy của SatiGroup |


## Sprint 9 – Đăng nhập, phân quyền, sao lưu/phục hồi, đóng gói (10/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` (bản build production) → **66/66 bước**, chạy 2 lần: lần 1 đi đường “tạo quản trị viên lần đầu”, lần 2 đi đường “đăng nhập (sai mật khẩu bị từ chối)”; không lỗi console.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – api (4 test mới `permissions.spec.ts`: **mọi route đều khai báo quyền hoặc công khai có chủ đích**, danh sách route công khai cố định, vai trò Chỉ xem không có quyền ghi/giá vốn, băm mật khẩu) | **58/58** |
| Unit – shared-types / calculation-engine / web | **49/49** · **65/65** · **10/10** |
| Integration – API + PostgreSQL thật (mọi spec cũ chạy qua đăng nhập) | **153/153** (7 test `auth.e2e-spec.ts`, 4 test `backup.e2e-spec.ts`) |
| Document processor (Pytest) | **28/28** |
| UI thao tác thực tế (Chrome headless) | **66/66 bước** (mới: chưa đăng nhập → chuyển trang đăng nhập; tạo quản trị/đăng nhập, cookie HttpOnly không đọc được bằng JavaScript; tạo người dùng Chỉ xem (kiểm tra lỗi nhập), đăng nhập → buộc đổi mật khẩu tạm → không thấy/không mở được trang quản trị; sao lưu → kiểm tra SHA-256 → xóa có xác nhận; đăng xuất → cookie cũ bị từ chối) |
| Chạy thật công cụ dòng lệnh | `backup`, `list`, `verify`, `restore` không có `--yes` (từ chối), `restore --yes` trên database phát triển (tự sao lưu trước, số bản ghi khớp); phục hồi vào thư mục là điểm gắn tmpfs (giống Docker volume) → chuyển file cũ vào thư mục con, bản sao lưu sau đó không chứa thư mục này |
| Docker | `docker compose config` hợp lệ; **build image API không chạy được trong môi trường này** (mạng chặn deb.debian.org và postgresql.org) – chưa kiểm thử image |

### Đối chiếu yêu cầu Sprint 9

| Yêu cầu | Kết quả |
|---|---|
| Không có API nghiệp vụ nào truy cập được khi chưa đăng nhập | Đạt – 401 cho mọi route trừ health/đăng nhập; test quét toàn bộ controller |
| Mật khẩu / phiên an toàn | Đạt – scrypt; chỉ lưu SHA-256 mã phiên; cookie HttpOnly + SameSite=Lax; cùng thông báo cho sai email/sai mật khẩu (kèm thời gian xử lý tương đương); khóa sau 5 lần sai; chặn ghi từ Origin lạ |
| Quyền kiểm tra ở backend | Đạt – Dự toán viên không duyệt BOQ/dự toán, không xóa dự án, không cấu hình AI; Chỉ xem không xem BOQ/giá vốn, Tổng quan không trả giá trị dự toán/giá vốn/lợi nhuận; Kỹ sư không xem dự toán |
| Người thao tác thật được ghi nhận | Đạt – audit log ghi `user_id` người đăng nhập (trước đây là người dùng hệ thống) |
| Không tự khóa hệ thống | Đạt – không tự ngừng/tự bỏ quyền quản trị; luôn còn ≥ 1 quản trị viên |
| Sao lưu toàn vẹn | Đạt – SHA-256 từng file; sửa 1 byte → kiểm tra báo hỏng, phục hồi bị từ chối |
| Phục hồi đúng dữ liệu | Đạt – phục hồi vào database riêng: số bản ghi 15 bảng khớp manifest, file khớp, trigger chỉ ghi thêm vẫn còn |
| Xác nhận trước khi xóa / ghi đè | Đạt – xóa bản sao lưu cần `confirm=true` + hộp thoại; phục hồi cần `--yes`, script yêu cầu gõ “PHUC HOI”, luôn tự sao lưu dữ liệu hiện tại trước |

## Sprint 8 – Đọc bản vẽ CAD (DXF/DWG), tạo BOQ từ bản vẽ (08/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` trên bản build production + máy chủ AI giả lập + document-processor → **60/60 bước**, không lỗi console.

> Bản vẽ kiểm thử là file DXF **do hệ thống dựng** bằng ezdxf (`services/document-processor/tests/make_dxf_fixture.py`, số liệu biết trước: tường 7 m, phòng 5×4 m = 20 m², 3 ổ cắm + 2 đèn) – **chưa kiểm thử với bản vẽ thật của SatiGroup**. DWG: môi trường không có LibreDWG/ODA ⇒ chỉ kiểm thử đường chuyển đổi bằng công cụ giả lập và trường hợp “chưa có công cụ” (503).

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – shared-types (5 test mới `cad.test.ts`: block bắt buộc tên, không nhận khối lượng từ trình duyệt, hệ số đơn vị, tham chiếu, nhận diện điện) | **49/49** |
| Unit – api / calculation-engine / web | **54/54** · **65/65** · **10/10** |
| Integration – API + PostgreSQL thật | **142/142** (7 test mới trong `cad.e2e-spec.ts`) |
| Document processor (Pytest) | **28/28** (7 test mới `test_cad.py`: số liệu bản vẽ mẫu, polyline có cung + không đơn vị, endpoint, file sai/rỗng, DWG không có công cụ, DWG qua công cụ giả lập, health) |
| UI thao tác thực tế (Chrome headless) | **60/60 bước** (2 bước mới: tải DXF → phân tích → xem block/diện tích/chữ; chọn số liệu → hộp thoại xem trước 7,7 m với hệ số xác nhận → 2 dòng BOQ nháp, kiểm tra khối lượng/nguồn/cảnh báo điện qua API và trên bảng BOQ) |

### Đối chiếu yêu cầu Sprint 8

| Yêu cầu | Kết quả |
|---|---|
| Không tạo khối lượng chính thức khi chưa có cơ sở / chưa xác nhận | Đạt – chỉ người dùng chọn số liệu mới tạo dòng; dòng ở trạng thái Nháp; khối lượng có cơ sở ghi rõ (vd. “tổng chiều dài 2 đối tượng trên layer TUONG = 7000 mm = 7 m”) |
| Khối lượng không lấy từ trình duyệt | Đạt – gửi `quantity: 999` bị bỏ, máy chủ tính lại 3 từ kết quả đã lưu |
| Bản vẽ không ghi đơn vị | Đạt – lấy chiều dài/diện tích bị chặn (400) đến khi người dùng nhập và xác nhận hệ số; đếm block không cần; hệ số người dùng ghi vào cơ sở khối lượng |
| Hệ số hao hụt không tự áp | Đạt – hệ số chỉ có hiệu lực khi xác nhận (dùng chung kiểm tra của BOQ) |
| Ghi nguồn | Đạt – `boq_item_sources`: DRAWING, tài liệu, phiên bản, tên file, layer, tham chiếu block/layer, mã kết quả phân tích, USER_CONFIRMED; nhật ký `cad_analysis TO_BOQ` |
| Không ghi đè lịch sử | Đạt – `cad_analyses` trigger chặn UPDATE/DELETE; phân tích lại tạo bản ghi mới |
| Nội dung điện gắn cờ kỹ sư kiểm tra | Đạt – nhóm bộ môn Điện, tên hạng mục có từ khóa điện, layer/block kiểu `E_DIEN`, `O_CAM` → ghi chú “Kỹ sư điện phải tính toán và kiểm tra…” |
| Lỗi một dòng không tạo dòng nào | Đạt – block không có, chọn trùng, nhóm của dự án khác → 400, số dòng BOQ không đổi |
| Không gửi ra ngoài, không dùng AI | Đạt – đọc bản vẽ trong document-processor cục bộ |

## Sprint 7 – Phương án thiết kế, 11.1 / 11.5, đơn giá nhân công, OCR (07/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` trên bản build production + máy chủ AI giả lập + document-processor có Tesseract → **58/58 bước**, không lỗi console.

> AI vẫn dùng **máy chủ AI giả lập** (không có key thật, mạng tới nhà cung cấp AI bị chặn). OCR dùng **Tesseract 5.3.4 thật** (gói `vie`, `eng`) cài trong môi trường kiểm thử.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – shared-types (8 test mới `design.test.ts`: chuẩn hóa JSON AI khoan dung, bỏ giá, bỏ khối lượng không cơ sở, gắn cờ điện theo bộ môn và theo từ khóa, schema duyệt/chuyển BOQ, đơn giá nhân công) | **44/44** |
| Unit – api (4 test mới `design-builders.spec.ts`: 11.1/11.5 không có giá, có nguồn, dấu BẢN NHÁP, xuất được 3 định dạng kể cả phương án rỗng) / calculation-engine / web | **54/54** · **65/65** · **10/10** |
| Integration – API + PostgreSQL thật | **135/135** (17 test mới trong `design.e2e-spec.ts`) |
| Document processor (Pytest) | **21/21** (5 test mới: OCR ảnh, OCR PDF scan, trang không tồn tại, file sai, health) |
| UI thao tác thực tế (Chrome headless) | **58/58 bước** (5 bước mới: đơn giá nhân công → dòng BOQ; AI soạn phương án từ hồ sơ mật; gửi duyệt / không duyệt có lý do / sửa R2 / duyệt; chuyển BOQ + xuất 11.1 Word + 11.5 PDF; OCR ảnh scan trong AI soạn phương án). Bước “module chưa triển khai” thay bằng kiểm tra sidebar không còn module chưa làm |

### Đối chiếu yêu cầu Sprint 7

| Yêu cầu | Kết quả |
|---|---|
| AI không tự duyệt phương án | Đạt – bản AI ở trạng thái “AI soạn nháp”; duyệt trực tiếp → 400; phải gửi duyệt, người duyệt ghi tên |
| AI không ghi giá / không tạo khối lượng không có cơ sở | Đạt – trường giá trong JSON AI bị bỏ (kiểm tra `unitPrice`, `cost` không còn); khối lượng thiếu cơ sở → bỏ; chuyển BOQ có khối lượng bắt buộc có cơ sở (400) |
| Nội dung điện luôn được gắn cờ kỹ sư kiểm tra | Đạt – bộ môn Điện (tạo tay và AI) luôn có dòng kiểm tra; bộ môn khác có CB/kW/sụt áp… cũng được gắn; người dùng xóa dòng này thì hệ thống thêm lại khi lưu |
| Không ghi đè lịch sử | Đạt – phiên bản phương án, lịch sử duyệt: trigger chặn UPDATE/DELETE; đơn giá nhân công: trigger chặn sửa đơn giá/xóa, CHECK ≥ 0 |
| Chỉ phương án đã duyệt mới thành BOQ | Đạt – chặn khi chưa duyệt, khi sửa sau duyệt, sai bộ môn, chuyển lần 2 (409); 1 giao dịch – lỗi một dòng thì không dòng nào được tạo |
| Đơn giá nhân công chưa xác nhận không dùng được | Đạt – 400; đổi ĐVT bị chặn; cập nhật giá chỉ sang phiên bản đã xác nhận |
| Tài liệu mật cần xác nhận khi AI soạn phương án | Đạt – 409 + hộp thoại (UI) |
| OCR chạy cục bộ, kết quả ghi rõ có thể sai | Đạt – chữ OCR gửi AI kèm “độ tin cậy …%, cần kiểm tra”; không cần model vision |

## Sprint 6 – Tích hợp AI (07/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` trên bản build production + máy chủ AI giả lập → **53/53 bước**, không lỗi console.

> **Quan trọng:** mọi kiểm thử AI dùng **máy chủ AI giả lập** (`apps/api/test/ai-stub-server.js`, mô phỏng API OpenAI-compatible và Gemini, kể cả lỗi 429). Chưa kiểm thử với Gemini/Groq/OpenAI/Ollama thật: môi trường phát triển không có API Key và mạng tới api.groq.com, api.openai.com, ollama.com bị chặn. Người dùng cần nhập key thật và bấm “Kiểm tra kết nối” để xác nhận.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – shared-types (7 test mới `ai.test.ts`) | **36/36** |
| Unit – api (21 test mới `ai.spec.ts`: mã hóa AES-GCM, adapter OpenAI/Gemini với fetch giả lập, ánh xạ lỗi 401/403/429/5xx, không lộ key, đọc JSON, kiểm tra nguồn, bỏ giá/khối lượng không cơ sở, ước tính chi phí, tháng giờ VN) / calculation-engine / web | **50/50** · **65/65** · **10/10** |
| Integration – API + PostgreSQL thật | **118/118** (20 test mới trong `ai.e2e-spec.ts`) |
| Document processor (Pytest) | **16/16** (4 test mới: PDF chữ theo trang, trang không có chữ, chọn trang, ảnh trang) |
| UI thao tác thực tế (Chrome headless) | **53/53 bước** (6 bước mới: lưu key + bật + kiểm tra kết nối, đánh dấu vision + định tuyến, hỏi đáp có chuyển model dự phòng, phân tích hồ sơ mật có xác nhận, đề xuất BOQ → duyệt thành dòng BOQ, nhật ký AI). Bước AI tự trả cấu hình về trạng thái ban đầu |

### Đối chiếu yêu cầu an toàn AI

| Yêu cầu | Kết quả |
|---|---|
| API Key mã hóa ở backend, không trả về frontend, không ghi log | Đạt – DB chỉ có `v1:…` (không chứa key), phản hồi API/nhật ký AI/audit/HTML trang không chứa key; lỗi của provider được che key |
| Không gửi tài liệu khi người dùng chưa bấm gửi | Đạt – chỉ endpoint gửi tin nhắn gọi AI; không có tác vụ nền |
| Cảnh báo trước khi gửi tài liệu mật ra AI bên ngoài | Đạt – 409 + hộp thoại; không tạo tin nhắn khi chưa xác nhận; ghi audit khi gửi |
| Không giả định model hỗ trợ ảnh | Đạt – model lấy từ provider có vision = false; định tuyến từ chối model đọc ảnh chưa đánh dấu; chế độ ảnh chỉ dùng model đã đánh dấu |
| Không giả định quota miễn phí | Đạt – hạn mức do người dùng đặt; chặn hoặc cảnh báo khi vượt |
| AI không đặt giá / margin, không tự duyệt | Đạt – prompt cấm giá; kết quả bỏ mọi trường giá; đề xuất ở trạng thái chờ duyệt; dòng BOQ tạo ra có `costSource NONE`, không giá, trạng thái Nháp |
| Không tạo khối lượng chính thức khi không có cơ sở | Đạt – khối lượng AI không kèm cơ sở bị bỏ; duyệt có khối lượng bắt buộc nhập cơ sở (400 nếu thiếu) |
| Phân biệt nguồn thông tin | Đạt – mỗi ý có EXTRACTED/USER_INPUT/INFERRED/UNVERIFIED; EXTRACTED không có hồ sơ → UNVERIFIED |
| Tự chuyển model dự phòng, ghi nhật ký mọi lần gọi | Đạt – 429 → model kế tiếp; nhật ký có cả lần lỗi; nhật ký và tin nhắn không sửa/xóa được (trigger) |


## Sprint 5 – Xuất file & Báo giá khách hàng (07/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` trên bản build production → **47/47 bước**, không lỗi console.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – calculation-engine (15 test mới `words.test.ts`: số tiền bằng chữ) | **65/65** |
| Unit – shared-types (7 test mới: thông tin công ty, báo giá, ngày có thật, hủy, định dạng xuất) | **29/29** |
| Unit – api (9 test mới `exports.spec.ts`: dựng tài liệu + đọc lại file XLSX/DOCX/PDF) / web | **26/26** · **10/10** |
| Integration – API + PostgreSQL thật | **98/98** (13 test mới trong `quotation.e2e-spec.ts`) |
| Document processor (Pytest) | **12/12** |
| UI thao tác thực tế (Chrome headless) | **47/47 bước** (9 bước mới: thông tin công ty + logo, xuất BOQ Excel, duyệt + xuất dự toán nội bộ PDF, tạo báo giá từ R1, điều khoản + xuất nháp Word, phát hành L1 + xuất PDF, trang Báo cáo tách nội bộ/khách hàng, gỡ logo có xác nhận). Mỗi file tải về được kiểm tra đuôi, chữ ký file (PK / %PDF) và dung lượng |

### Đối chiếu 17.7 (xuất file)

| Tiêu chí | Kết quả |
|---|---|
| Excel mở được | Đạt – đọc lại bằng exceljs trong test; LibreOffice chuyển sang PDF thành công |
| Word mở được | Đạt – đọc lại `word/document.xml` (JSZip); LibreOffice chuyển sang PDF thành công |
| PDF hiển thị đúng, không lỗi font tiếng Việt | Đạt – `pdftotext` đọc đúng “TỔNG THANH TOÁN”, “Kính gửi”, “Điều khoản thương mại”; `pdffonts` xác nhận DejaVuSans nhúng (Identity-H, Unicode) |
| Báo giá khách hàng không có dữ liệu giá vốn | Đạt – cả 3 định dạng không chứa “giá vốn / giá thành / lợi nhuận / margin / chi phí gián tiếp” và không chứa các số 660.000.000, 500.000.000, 165.000.000; dòng báo giá trong DB không có cột giá vốn |
| Tổng tiền khớp hệ thống | Đạt – 893.750.000 (ví dụ 17.4/17.5) trong file = phiên bản dự toán R2 = báo giá; nhóm cộng đúng; số tiền bằng chữ “Tám trăm chín mươi ba triệu bảy trăm năm mươi nghìn đồng” |
| Không xuất file rỗng | Đạt – mọi file > 1 KB; định dạng sai (CSV) → 400; phiên bản không tồn tại → 404 |

### Nghiệp vụ báo giá

| Tiêu chí | Kết quả |
|---|---|
| Chỉ lập báo giá từ phiên bản dự toán đã duyệt (R1 bị từ chối → 400) | Đạt |
| Phát hành cần tên khách hàng + thông tin công ty | Đạt |
| Bản phát hành (L1) không sửa/xóa được (trigger) và giữ nguyên sau khi sửa đổi thành L2 | Đạt |
| Chống ghi đè khi 2 nơi cùng sửa (409) | Đạt |
| Ngày không có thật (2026-13-01, 2026-02-30) → 400 (trước đây trả 500 – đã sửa) | Đạt |
| Nhật ký xuất file không sửa/xóa được (trigger), SHA-256 khớp file tải về | Đạt |
| Logo: chỉ nhận PNG/JPEG theo nội dung file, ≤ 2 MB | Đạt |

## Sprint 4 – Dự toán & Lợi nhuận (01/12/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` trên bản build production (API + web + document-processor + PostgreSQL 16) → **38/38 bước**, không lỗi console.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – calculation-engine (16 test mới `estimate.test.ts`) | **50/50** |
| Unit – shared-types (4 test mới: thuế suất, dự phòng phải ghi lý do, chi phí, định mức) | **22/22** |
| Unit – api / web | **17/17** · **10/10** |
| Integration – API + PostgreSQL thật | **85/85** (16 test mới trong `estimate.e2e-spec.ts`; 5 test cần file mẫu chạy khi có `SATI_SAMPLE_XLSX`) |
| Document processor (Pytest) | **12/12** |
| UI thao tác thực tế (Chrome headless) | **38/38 bước** (9 bước mới: thuế suất, tạo dự toán, margin, chi phí + xóa có xác nhận, VAT + giá nhập tay, báo cáo lợi nhuận, bản khách hàng không lộ giá vốn, phiên bản/không duyệt, danh sách + dashboard, định mức) |

### Đối chiếu Phần 17.4 / 17.5 (kiểm thử qua API với PostgreSQL thật)

| Tiêu chí | Kết quả |
|---|---|
| Vật tư 500 tr + nhân công 100 tr + vận chuyển 20 tr + QLDA 30 tr + khác 10 tr = **660.000.000** | Đạt |
| Margin 20% → giá bán **825.000.000**, lợi nhuận **165.000.000**, margin thực tế 20% | Đạt |
| Margin 0% / 10% / 50% → 660.000.000 / 733.333.333 / 1.320.000.000 | Đạt (unit) |
| Margin ≥ 100%, âm, sai định dạng → bị từ chối | Đạt (unit + API 400) |
| Margin theo nhóm / bộ môn ưu tiên hơn dự án | Đạt |
| Giá bán nhập tay phải có lý do; margin thấp hơn mục tiêu được cảnh báo | Đạt |
| Chiết khấu 5% + giảm 1.000.000 → 782.750.000, margin 15,68% + cảnh báo | Đạt |
| VAT theo loại dòng / bộ môn / dòng (8%, 10%, không chịu thuế) → VAT 68.750.000, tổng 893.750.000; dòng chưa có thuế được cảnh báo | Đạt |
| Không có thuế suất / định mức / tỷ lệ chi phí mặc định | Đạt (danh mục rỗng khi khởi tạo) |
| Dự phòng phải ghi cơ sở; cảnh báo trùng với hệ số hao hụt BOQ | Đạt |
| Vượt ngân sách (893,75 tr > 850 tr) được cảnh báo, hiện trên dashboard | Đạt |
| Bản khách hàng không chứa khóa cost/profit/margin/direct/budget | Đạt (kiểm tra đệ quy toàn bộ JSON + kiểm tra giao diện) |
| Phiên bản dự toán, lịch sử duyệt không sửa/xóa được (trigger PostgreSQL) | Đạt |
| Không duyệt khi BOQ đổi sau khi lưu phiên bản / còn dòng thiếu dữ liệu | Đạt |
| Chống ghi đè cấu hình (khóa lạc quan) → 409 | Đạt |
| Định mức: phiên bản mới không ghi đè; chỉ định mức đã xác nhận dùng được trong BOQ (100 điểm × 35 × 1,1 = 3.850) | Đạt |


## Sprint 3 – Bóc tách BOQ (29/11/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ**. UI: `node apps/web/e2e/smoke.mjs` trên bản build production (API + web + document-processor + PostgreSQL 16) → **30/30 bước**, không lỗi console.

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – calculation-engine (8 test BOQ mới: công thức, hệ số phải xác nhận, thành tiền, tổng nhóm) | **34/34** |
| Unit – shared-types (4 test BOQ mới) | **18/18** |
| Unit – api | **17/17** |
| Unit – web (4 test mới: đọc dữ liệu dán từ Excel, số kiểu Việt Nam, sao chép TSV) | **10/10** |
| Integration – API + PostgreSQL thật | **69/69** (20 test mới Sprint 3 trong `boq.e2e-spec.ts`) |
| Document processor (Pytest) | **12/12** |
| UI thao tác thực tế (Chrome headless) | **30/30 bước** (11 bước mới BOQ) |

### Đối chiếu Phần 17.3 – BOQ
| Tiêu chí | Test | Kết quả |
|---|---|---|
| Thêm dòng | e2e “L×W×hệ số…”, “lấy giá vốn từ thư viện…”, “dán nhiều dòng”; UI thêm dòng bằng form, dán từ Excel | Đạt |
| Sửa dòng | e2e “sửa ô khối lượng… chống ghi đè”, “sửa ô giá vốn cần nguồn”; UI sửa nhanh ô KL và đơn giá (Enter) | Đạt |
| Xóa dòng theo quyền | e2e “xóa mềm, không xóa nhóm còn dòng”, “duyệt → khóa sửa và xóa”, “mở khóa phải có lý do”; UI xóa có hộp xác nhận, ô đã khóa không mở sửa | Đạt (quyền theo vai trò chờ đăng nhập – S8) |
| Tính khối lượng | 100 × 35 × 1,10 = 3.850 (hệ số phải xác nhận, không gửi hệ số → không áp); 35 × 100 = 3.500; 48 × 0,0417 = 2,0016; tham số thiếu/âm bị từ chối; KL trống ≠ 0 | Đạt |
| Tính đơn giá, thành tiền | 3.850 × 450.000 = 1.732.500.000; 2,0016 × 5.000.000 = 10.008.000; giá thư viện = báo giá hiệu lực mới nhất (không lấy giá thị trường); khác ĐVT → từ chối | Đạt |
| Tổng nhóm | Tổng nhóm, bộ môn, toàn BOQ; đếm dòng thiếu dữ liệu và không tính vào tổng (1.773.208.000, 3 dòng thiếu) | Đạt |
| Lưu version | R1 (1.773.108.000, 6 dòng) → sửa → R2 (1.778.100.000); R1 vẫn giữ KL cũ; UPDATE/DELETE phiên bản bị trigger DB chặn; UI lưu và xem lại R1 | Đạt |
| Truy vết nguồn bản vẽ | KL “theo bản vẽ” bắt buộc tham chiếu → lưu nguồn DRAWING; dòng từ import lưu file, sheet, “Dòng 5 (+6)”, phiên bản tài liệu; UI mở truy vết dòng import | Đạt |

Bổ sung: chuyển import → BOQ chỉ nhận phiên đã xác nhận, không nhận phiên của dự án khác (404), không chuyển lần hai (409), dòng #REF! không vào BOQ, giá vốn nhập 1.350.000 (gồm VAT 8%) → 1.250.000; không duyệt dòng chưa có KL; “Cập nhật giá thư viện” bỏ qua dòng đã duyệt.

Thứ tự chạy e2e được cố định (`test/sequencer.js`: app → materials → boq) vì các file dùng chung một DB kiểm thử.

Chưa kiểm thử ở Sprint 3: build lại image Docker với code Sprint 2–3; nhiều người sửa cùng lúc trên 2 trình duyệt (đã kiểm thử khóa chống ghi đè ở mức API).

---

## Sprint 2 (29/11/2026)

Lệnh tổng: `SATI_SAMPLE_XLSX=<file mẫu> ./scripts/check-all.sh` → **đạt toàn bộ** (script tự chạy document-processor tạm thời để kiểm thử luồng import end-to-end).

| Nhóm | Kết quả |
|---|---|
| Lint + typecheck (5 workspace) + Ruff | Đạt, 0 lỗi |
| Unit – calculation-engine (gồm 10 test landed cost) | **26/26** |
| Unit – shared-types | **14/14** |
| Unit – api (gồm 8 test phân tích dòng import) | **17/17** |
| Unit – web (gồm chuyển % ↔ tỷ lệ) | **6/6** |
| Integration – API + PostgreSQL thật | **49/49** (20 test mới Sprint 2, gồm import file mẫu SatiGroup thật sheet 21.10) |
| Document processor (Pytest) | **12/12** (4 test mới cho `/excel/rows`, gồm file mẫu thật) |
| UI thao tác thực tế (Chrome headless) | **19/19 bước** (6 bước mới: import mapping → xem trước → xác nhận, tạo NCC, tạo vật tư, báo giá có xem giá vốn, trang giá vốn + cảnh báo dashboard) |

Tiêu chí Phần 17.2/17.3 đã kiểm thử: không ghi đè lịch sử giá (3 báo giá → 3 dòng lịch sử; UPDATE/DELETE bị trigger DB chặn); hủy báo giá có lý do, không khôi phục; so sánh NCC sắp xếp theo giá vốn, bỏ báo giá đã hủy; giá thị trường chỉ lưu tham khảo (không tạo báo giá, `unit_cost` rỗng); chặn cộng trùng vận chuyển; tách VAT 8% (10.800.000 → 10.000.000); chiết khấu 5%; import: mapping trùng vai trò/thiếu cột mô tả bị từ chối, #REF! thành lỗi và không ghi tiền, nhóm 1 → 1.1, gộp dòng mô tả, bỏ dòng tổng, cảnh báo thành tiền lệch và ĐVT lạ, chưa ghi thư viện trước khi xác nhận, xác nhận tạo vật tư + báo giá IMPORT (1.350.000 đã gồm VAT 8% → giá vốn 1.250.000) + giá tham khảo, xác nhận lần 2 bị từ chối (409), import lại cùng file tự liên kết vật tư có sẵn, hủy phiên.

Chưa kiểm thử ở Sprint 2: build lại image Docker và chạy Compose với code Sprint 2 (migration chạy tự động khi container API khởi động – cần kiểm tra lại trên máy công ty).

---

# Sprint 0 & Sprint 1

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
