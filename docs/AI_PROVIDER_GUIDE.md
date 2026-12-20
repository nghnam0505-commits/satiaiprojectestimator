# Hướng dẫn cấu hình AI (Sprint 6, bổ sung Anthropic Claude ở Sprint 9b)

AI chỉ là **trợ lý soạn nháp**. Hệ thống không bao giờ để AI tự đặt giá vốn, giá bán, margin, tự duyệt hay gửi báo giá. Mọi đề xuất đều chờ người dùng duyệt.

## 1. Chuẩn bị khóa mã hóa (bắt buộc trước khi lưu API Key)

API Key được mã hóa AES-256-GCM ở backend bằng `APP_ENCRYPTION_KEY` trong file `.env`. Key không bao giờ gửi về trình duyệt, không ghi vào log hay nhật ký sửa đổi (chỉ ghi 4 ký tự cuối).

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# Dán kết quả vào .env:
APP_ENCRYPTION_KEY=<chuỗi vừa tạo>
```

Khởi động lại API sau khi sửa `.env`. **Giữ bản sao khóa này cùng bản sao lưu database**: mất hoặc đổi khóa thì các API Key đã lưu không giải mã được (hệ thống báo lỗi và yêu cầu nhập lại key, không dùng key sai).

Tùy chọn: `AI_TIMEOUT_MS` (mặc định 120000) – thời gian chờ tối đa mỗi lần gọi AI.

## 2. Nhà cung cấp hỗ trợ

| Provider | Gửi dữ liệu ra ngoài? | Cần API Key | Địa chỉ API mặc định | Ghi chú |
|---|---|---|---|---|
| Anthropic Claude | Có | Có | `https://api.anthropic.com` | Gọi qua SDK chính thức `@anthropic-ai/sdk`; xem §2a |
| Google Gemini | Có | Có | `https://generativelanguage.googleapis.com/v1beta` | Key truyền qua header `x-goog-api-key` (không nằm trên URL) |
| Groq | Có | Có | `https://api.groq.com/openai/v1` | Chuẩn OpenAI-compatible |
| OpenAI API | Có | Có | `https://api.openai.com/v1` | Chuẩn OpenAI |
| Ollama | **Không** (chạy trên máy) | Không | `http://localhost:11434/v1` | Chuẩn OpenAI-compatible của Ollama |

Hệ thống **không giả định hạn mức miễn phí** của bất kỳ nhà cung cấp nào. Hạn mức, giá, model khả dụng do nhà cung cấp quyết định và có thể thay đổi – kiểm tra trên trang của nhà cung cấp. Muốn kiểm soát chi phí, tự đặt “Hạn mức token/tháng” cho từng provider (xem §4).

## 2a. Anthropic Claude (console.anthropic.com)

**Lấy API Key:** đăng nhập https://console.anthropic.com → *Settings → API Keys* → *Create Key*. Credit nạp ở *Settings → Billing* (tài khoản chưa có credit sẽ bị từ chối với thông báo “hết hạn mức / hết credit”). Key chỉ dán vào ô **API Key** trong menu **Cấu hình AI** – không gửi qua email/chat, không ghi vào file trong mã nguồn.

**Chọn model:** bấm **Kiểm tra kết nối** để lấy danh sách model thật từ tài khoản (tên hiển thị, cửa sổ ngữ cảnh). Tham khảo khi chọn (giá do Anthropic công bố, có thể thay đổi – kiểm tra trang giá của Anthropic trước khi nhập vào hệ thống):

| Model | Dùng cho | Gợi ý |
|---|---|---|
| `claude-haiku-5-5` | Thử nghiệm, hỏi đáp nhanh | Rẻ nhất – phù hợp để thử với ít credit |
| `claude-sonnet-5-5` | Phân tích hồ sơ, đề xuất BOQ hằng ngày | Cân bằng chất lượng/chi phí |
| `claude-opus-5-5` | Phân tích yêu cầu phức tạp, soạn phương án | Chất lượng cao, đắt hơn |

Sau khi kiểm tra kết nối: bấm **Sửa** ở model muốn dùng → tự đánh dấu năng lực theo tài liệu của Anthropic (các model Claude hiện hành đọc được ảnh và trả JSON) và nhập **giá tham khảo** USD/1 triệu token nếu muốn ước tính chi phí. Hệ thống không tự gán năng lực hay giá.

**Cách hệ thống gọi Claude:**
- Không gửi `temperature` (các model Claude hiện hành từ chối tham số này); `max_tokens` tối thiểu 16.000 vì Claude luôn suy luận trước khi trả lời và phần suy luận tính vào `max_tokens` (chỉ tính phí theo token thực dùng).
- Với các model hỗ trợ (`claude-fable-5-2`, `claude-fable-5-1`, `claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5-5`) hệ thống bật **dự phòng phía máy chủ Anthropic** (`fallbacks: "default"`): nếu bộ lọc an toàn từ chối một yêu cầu, Anthropic tự chuyển sang model phù hợp. Ngoài ra vẫn có *Model dự phòng* của hệ thống (§3).
- Claude từ chối trả lời (`stop_reason: refusal`) → báo lỗi “Claude từ chối yêu cầu (lý do)”, không coi là câu trả lời.
- Chỉ dùng API Key lưu trong app; không đọc token hay hồ sơ đăng nhập Anthropic có sẵn trên máy chủ.
- Ảnh gửi kèm: JPEG, PNG, GIF, WebP.

## 3. Các bước cấu hình (menu **Cấu hình AI**)

1. Ở thẻ provider: dán API Key → **Lưu key** (ô nhập được xóa ngay; chỉ hiện “…4 ký tự cuối”).
2. Sửa **Địa chỉ API** nếu cần (VD Ollama chạy trên máy khác), tick **Bật provider** → **Lưu cấu hình**.
3. Bấm **Kiểm tra kết nối**: hệ thống gọi danh sách model của nhà cung cấp và lưu lại. Thông báo lỗi được dịch sang tiếng Việt (key sai, hết quota, gọi quá nhanh, mất kết nối, máy chủ lỗi…).
4. **Năng lực model** (đọc ảnh, trả JSON, suy luận) **không được tự gán**. Bấm “Sửa” ở từng model để đánh dấu theo tài liệu của nhà cung cấp, tick “Đã xác minh năng lực” khi đã kiểm tra. Có thể nhập **giá tham khảo** (USD / 1 triệu token vào/ra) để hệ thống ước tính chi phí; để trống nếu không có nguồn giá.
5. **Định tuyến model**:
   - *Model mặc định*: dùng cho mọi yêu cầu.
   - *Model dự phòng* (tối đa 5): thử lần lượt khi model trước lỗi (hết quota, 429, timeout, lỗi máy chủ, key sai…). Mỗi lần thử đều ghi nhật ký.
   - *Model đọc ảnh*: chỉ chọn được model đã đánh dấu “Đọc ảnh”. Dùng khi gửi ảnh trang PDF hoặc ảnh JPG/PNG.

## 4. Hạn mức và nhật ký

- **Hạn mức token/tháng** (theo tháng giờ Việt Nam, tính từ nhật ký): khi vượt, nếu tick “Chặn gọi khi vượt hạn mức” thì provider bị bỏ qua (chuyển sang model dự phòng của provider khác nếu có); nếu không tick thì vẫn gọi và hiện cảnh báo.
- **Nhật ký sử dụng AI**: mọi lần gọi (thành công/lỗi) gồm provider, model, việc, token vào/ra, thời gian, chi phí ước tính, có phải model dự phòng không. Nhật ký chỉ ghi thêm (trigger PostgreSQL chặn sửa/xóa).

## 5. Ollama (chạy AI trên máy, không gửi dữ liệu ra ngoài)

1. Cài Ollama theo hướng dẫn tại trang chủ Ollama, tải một model (`ollama pull <tên-model>`).
2. Kiểm tra: `curl http://localhost:11434/v1/models`.
3. Nếu API chạy trong Docker Compose, `localhost` là chính container – đổi Địa chỉ API thành `http://host.docker.internal:11434/v1` (Docker Desktop) hoặc IP máy chủ.
4. Chất lượng và tốc độ phụ thuộc model và cấu hình máy; model có đọc được ảnh hay không phải xem tài liệu của model rồi tự đánh dấu.

## 6. Bảo mật tài liệu

- Tài liệu chỉ được gửi cho AI khi người dùng **chọn tài liệu và bấm Gửi** trong AI Project Assistant. Không có tác vụ nền nào tự gửi hồ sơ.
- Tài liệu đánh dấu **mật** gửi tới provider bên ngoài (Anthropic/Gemini/Groq/OpenAI) → hệ thống chặn (HTTP 409) và hiện hộp thoại liệt kê tài liệu + provider; chỉ gửi khi người dùng bấm “Tôi xác nhận gửi”. Lần gửi được ghi audit `AI_SEND_CONFIDENTIAL`. Ollama không bị hỏi vì dữ liệu không rời máy.
- Giới hạn ngữ cảnh: tối đa 5 tài liệu/lần, 60.000 ký tự chữ trích, 5 ảnh trang/tài liệu.
- Thông tin dự án gửi kèm: mã, tên, khách hàng, loại công trình, địa điểm, diện tích, số tầng, số người, thời gian, phạm vi, ghi chú. **Không gửi giá vốn, ngân sách, margin.**

## 7. Kiểm thử

Kiểm thử tự động dùng **máy chủ AI giả lập** (`apps/api/test/ai-stub-server.js`) mô phỏng API OpenAI-compatible, Gemini và Anthropic Messages (kể cả lỗi 429 để kiểm tra chuyển model dự phòng, hết credit, Claude từ chối, gửi `temperature` bị từ chối). Đây **không phải AI thật**. Môi trường phát triển hiện tại không có API Key thật, nên **chưa kiểm thử với nhà cung cấp thật** – cần người dùng nhập key và bấm “Kiểm tra kết nối” để xác nhận trên máy của SatiGroup.

**Thử nhanh Anthropic Claude với key thật (khoảng vài cent):**
1. Cấu hình AI → thẻ **Anthropic Claude** → dán key → **Lưu key** → tick **Bật provider** → **Lưu cấu hình** → **Kiểm tra kết nối** (phải báo thành công và hiện danh sách model).
2. **Định tuyến model** → *Model mặc định* = `claude-haiku-5-5` → Lưu.
3. Mở một dự án → **Trợ lý AI** → hỏi “Dự án này gồm những gì?”; sau đó thử *Phân tích yêu cầu* với một tài liệu không mật.
4. Xem **Nhật ký sử dụng AI** để kiểm tra token đã dùng; đối chiếu với trang *Usage* trên console.anthropic.com.
