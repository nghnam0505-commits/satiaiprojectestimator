# Yêu cầu nghiệp vụ (tóm tắt) – SATI AI Project Estimator

Nguồn: Master Prompt v1.0 của Công ty Cổ phần SatiGroup. Tài liệu này tóm tắt các quy tắc nghiệp vụ đang được áp dụng trong mã nguồn; chi tiết đầy đủ xem Master Prompt.

## 1. Cấu hình đã chốt
Sản phẩm SATI AI Project Estimator · Chủ quản Công ty Cổ phần SatiGroup · Phase 1 Local PC · Hồ sơ PDF, Excel, hình ảnh, DWG/DXF · Phạm vi Nội thất + M&E + thiết bị · Lợi nhuận theo **Margin trên doanh thu** · Phần cứng PC thông thường · AI ưu tiên nhà cung cấp có Free Tier · Ngôn ngữ tiếng Việt · Tiền tệ VND.

## 2. Phạm vi chuyên môn
Xây dựng & nội thất; Điện; Mạng & CNTT; M&E/ELV; Cung cấp thiết bị. Danh mục bộ môn phải mở rộng được (bảng `disciplines`, S3/S6).

## 3. Quy tắc bắt buộc
1. AI **không** tự điền giá vốn, không coi giá thị trường là giá mua, không sửa số lượng đã duyệt, không tự phê duyệt, không đổi margin, không tự gửi báo giá. Mọi đề xuất AI ở trạng thái chờ xác nhận.
2. Không hardcode giá vật tư, chi phí, tỷ lệ quản lý/dự phòng, thuế VAT.
3. Mọi phép tính tài chính bằng code có kiểm thử, dùng Decimal.
4. Không tạo khối lượng chính thức khi không xác định được cơ sở; mọi dữ liệu trích xuất có nguồn gốc.
5. Không xóa dữ liệu bước trước; không ghi đè lịch sử giá, lịch sử dự toán; báo giá phát hành lưu snapshot.
6. Báo giá khách hàng tuyệt đối không chứa giá nhập, giá vốn, lợi nhuận.
7. Không gửi tài liệu lên AI khi người dùng chưa thao tác phân tích; cảnh báo với tài liệu mật.
8. Giao diện tiếng Việt; có hướng dẫn cho chức năng quan trọng.

## 4. Quy trình
CUSTOMER REQUEST → PROJECT INFORMATION → DOCUMENT ANALYSIS → AI TECHNICAL DESIGN → BOQ → MATERIAL COST → PROJECT COST → PROFIT & SELLING PRICE → INTERNAL ESTIMATE → CUSTOMER QUOTATION → EXPORT, với 15 trạng thái dự án (xem ARCHITECTURE.md §6).

## 5. File Excel mẫu SatiGroup
4 sheet, cấu trúc khác nhau, tiêu đề 2 tầng, nhiều bộ giá (bán / nhập / thị trường / đã thầu / gốc), mô tả nhiều dòng, công thức chéo, `#REF!`. Yêu cầu: mapping riêng từng sheet, phát hiện lỗi công thức, phân biệt giá bán – giá nhập, không coi giá thị trường/giá đã thầu là giá vốn, xác nhận trước khi lưu, giữ nguyên file gốc.
