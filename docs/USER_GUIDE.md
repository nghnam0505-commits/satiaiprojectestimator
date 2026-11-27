# Hướng dẫn sử dụng – SATI AI Project Estimator

Phiên bản: Sprint 1. Các module có nhãn **S2…S8** trên thanh bên chưa được triển khai; khi bấm vào sẽ thấy thông báo phạm vi dự kiến.

## 1. Tổng quan (Dashboard)
- Hiển thị: tổng số dự án, đang thực hiện, đang lập dự toán, chờ duyệt, đã gửi báo giá, phân bổ theo trạng thái, tổng ngân sách dự kiến, dự án cập nhật gần đây.
- Bộ lọc: trạng thái, khách hàng, nhóm dự án, người phụ trách, khoảng thời gian (theo ngày tạo dự án).
- Các ô **Tổng giá trị dự toán, Tổng giá vốn, Lợi nhuận, Biên lợi nhuận** và cảnh báo hiện là "—" vì chưa có dữ liệu dự toán (từ Sprint 3–4). Hệ thống không hiển thị số giả.

## 2. Khách hàng
1. Vào **Khách hàng** → **+ Thêm khách hàng** → nhập tên (bắt buộc), loại, MST, điện thoại, email, địa chỉ → **Lưu**. Mã `KH-0001…` tự sinh.
2. Trong trang khách hàng: **+ Thêm** người liên hệ; tích "Người liên hệ chính" để đánh dấu (chỉ một người chính).
3. Không thể xóa khách hàng đang có dự án.

## 3. Dự án
### Tạo dự án
**Quản lý dự án → + Tạo dự án**. Chỉ **Tên dự án** là bắt buộc. Lưu ý:
- Ngân sách nhập kiểu Việt Nam: `1.500.000.000` (dấu chấm phân nhóm, dấu phẩy thập phân).
- Diện tích có thể nhập `350,5`.
- Chọn khách hàng trước rồi mới chọn người liên hệ.
- Ngày kết thúc dự kiến phải sau ngày bắt đầu.
Mã dự án `DA-2026-0001…` tự sinh khi lưu, trạng thái ban đầu **Dự án mới**.

### Tìm kiếm, lọc
Ô tìm kiếm tìm theo tên, mã, địa điểm, địa chỉ, tên khách hàng. Dự án **Lưu trữ** bị ẩn, tích "Hiển thị cả dự án đã lưu trữ" để xem.

### Đổi trạng thái
Trang dự án → **Đổi trạng thái** → chỉ hiện các trạng thái được phép chuyển tiếp (ví dụ Dự án mới → Đã nhập thông tin). Mọi lần chuyển được ghi vào **Lịch sử trạng thái**.

### Sửa / Xóa
- **Sửa**: mọi trường; trường để trống sẽ được xóa trống.
- **Xóa**: nhập đúng mã dự án để xác nhận. Đây là xóa mềm – dữ liệu và tài liệu vẫn được giữ trong cơ sở dữ liệu để phục hồi.
- **Nhật ký thay đổi** ghi lại mọi lần tạo/sửa/đổi trạng thái.

## 4. Hồ sơ và bản vẽ
Trong trang dự án, mục **Hồ sơ và bản vẽ**:
1. Chọn **Loại hồ sơ** (Bản vẽ, BOQ, Báo giá…), mô tả, tích **Tài liệu mật** nếu cần (sau này hệ thống sẽ cảnh báo trước khi gửi tài liệu mật tới AI bên ngoài).
2. **Chọn file tải lên**. Định dạng: PDF, XLSX, XLS, CSV, DWG, DXF, JPG, PNG, DOCX; tối đa 100 MB (cấu hình được).
3. Nếu nội dung trùng với tài liệu đã có, hệ thống vẫn lưu nhưng báo để bạn biết.
4. Biểu tượng **Phiên bản** (đồng hồ): xem lịch sử, tải **phiên bản mới** khi bản vẽ được sửa. Phiên bản cũ không bị ghi đè, có mã SHA-256 để kiểm tra toàn vẹn.
5. Biểu tượng **Tải xuống** lấy phiên bản mới nhất; tải phiên bản cũ trong cửa sổ Phiên bản.

### Xem cấu trúc file Excel (.xlsx)
Biểu tượng **kính lúp trên trang giấy** (chỉ với file .xlsx): hệ thống đọc file **không dùng AI** và cho biết:
- Từng sheet: dòng tiêu đề, nhóm giá, số dòng hạng mục, dòng mô tả bổ sung, số công thức.
- Gợi ý vai trò từng cột và **loại giá**: Giá nhập (ứng viên giá vốn), Giá bán, Giá thị trường (chỉ tham khảo), Giá đã thầu (chỉ tham khảo), Giá gốc/không rõ (phải xác định).
- Ô lỗi công thức (#REF!, #DIV/0!) – các ô này sẽ bị chặn khi import.
Đây là bước chuẩn bị; chức năng **Import SatiGroup Estimate** (mapping và nhập dữ liệu) có ở Sprint 2.

## 5. Cài đặt hệ thống
Kiểm tra tình trạng database, thư mục lưu trữ, dịch vụ xử lý tài liệu.
