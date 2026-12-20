# Hướng dẫn sử dụng – SATI AI Project Estimator

Phiên bản: Sprint 1. Các module có nhãn **S2…S8** trên thanh bên chưa được triển khai; khi bấm vào sẽ thấy thông báo phạm vi dự kiến.

## 1. Tổng quan (Dashboard)
- Cảnh báo **Vật tư chưa có giá** đếm vật tư đang dùng chưa có báo giá hợp lệ (bấm để xem danh sách).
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

## 5. Thư viện vật tư
- Menu **Thư viện vật tư** → **+ Thêm vật tư**. Mã để trống sẽ tự sinh `VT-00001`. Nếu tên trùng vật tư có sẵn, hệ thống cảnh báo; bấm **Vẫn tạo vật tư mới** nếu thật sự khác.
- Lọc theo nhóm, bộ môn, tình trạng giá (Chưa có giá / Có giá / Báo giá hết hạn). Tìm kiếm không cần gõ dấu.
- Đã có báo giá thì không đổi được đơn vị tính (tránh sai lịch sử giá).

## 6. Nhà cung cấp và báo giá
- Menu **Nhà cung cấp** → **+ Thêm nhà cung cấp** (mã NCC-0001 tự sinh; MST không được trùng).
- Ở trang chi tiết vật tư bấm **+ Báo giá NCC**: chọn NCC, ngày, đơn giá, đánh dấu "đã gồm VAT" và nhập thuế suất theo hóa đơn, chiết khấu, vận chuyển, **cơ sở tính giá vốn**. Khung bên phải hiển thị cách tính giá vốn trước khi lưu.
- Báo giá đã lưu không sửa được; nếu sai hãy **hủy** (nhập lý do) và tạo báo giá mới. Lịch sử giá luôn được giữ.
- **So sánh nhà cung cấp** xếp các NCC theo giá vốn kèm thương hiệu, model, giao hàng, thanh toán, bảo hành. Hệ thống không tự đặt hàng.
- **+ Giá tham khảo**: ghi giá thị trường / giá đã thầu / giá bán – chỉ để tham khảo, không phải giá vốn.

## 7. Quản lý giá vốn
Menu **Quản lý giá vốn**: giải thích 5 cơ sở giá vốn và danh sách giá vốn mới nhất của từng vật tư, lọc vật tư chưa có giá / hết hạn.

## 8. Import bảng dự toán SatiGroup (Excel)
1. Tải file `.xlsx` vào mục **Hồ sơ và bản vẽ** của dự án, bấm **Import** trên dòng file.
2. Chọn **sheet** (mỗi sheet có thể khác cấu trúc), kiểm tra dòng tiêu đề, dòng dữ liệu đầu/cuối.
3. Kiểm tra **vai trò từng cột**: hệ thống gợi ý theo tiêu đề và nhóm giá (GIÁ NHẬP, GIÁ BÁN, Giá thị trường, Giá đã thầu). Cột giá chưa rõ loại (vd. "GIÁ GỐC" hoặc không có nhóm) phải tự chọn. Giá thị trường / đã thầu chỉ là tham khảo.
4. Bấm **Xem trước & kiểm tra lỗi**: xem dòng lỗi (#REF!…), cảnh báo, dòng nhóm, dòng mô tả đã gộp, vật tư trùng trong thư viện. Chọn xử lý từng dòng: Tạo mới / Liên kết / Bỏ qua.
5. Chọn tùy chọn ghi giá: NCC, ngày áp dụng, giá trong file đã gồm VAT chưa (file mẫu SatiGroup thường là `giá × 1.08` = đã gồm VAT 8%), cơ sở giá vốn, nhóm vật tư cho vật tư mới.
6. Bấm **Xác nhận import…** → xem tóm tắt → **Xác nhận**. Trước bước này chưa có gì được ghi vào thư viện. Có thể **Hủy phiên import**.
7. Lịch sử import nằm ở cuối trang dự án.

## 9. Bóc tách BOQ
Mở dự án → **Bóc tách BOQ** → **Tạo bảng BOQ** (mỗi dự án một bảng, nhiều phiên bản). Menu **Bóc tách BOQ** liệt kê BOQ của mọi dự án.

1. **+ Nhóm**: chọn bộ môn (Nội thất, Điện, Mạng/CNTT, M&E/ELV, Thiết bị, Khác) và đặt tên nhóm, vd. “Mạng LAN tầng 1”.
2. **+ Dòng** (hoặc “+ Dòng” trên từng nhóm): chọn loại dòng, có thể tìm vật tư trong thư viện để lấy tên, ĐVT và giá vốn. Chọn **cách tính khối lượng**: nhập tay, Dài × Rộng, Dài × Rộng × Cao, Số lượng × Số vị trí, Số điểm × Định mức, Theo bản vẽ (phải ghi tham chiếu bản vẽ). Bỏ trống khối lượng nếu chưa xác định – hệ thống **không** coi là 0.
3. **Hệ số hao hụt/dự phòng** (vd. 1,10) không bao giờ tự áp dụng: nhập hệ số và tick **xác nhận** mới được lưu. Ví dụ 100 × 35 × 1,1 = 3.850.
4. **Giá vốn**: “Theo báo giá trong thư viện” (báo giá còn hiệu lực mới nhất, cùng ĐVT) hoặc “Nhập tay” (bắt buộc ghi nguồn). Giá thị trường, giá trúng thầu không được dùng làm giá vốn.
5. **Sửa nhanh như Excel**: bấm vào ô Tên, ĐVT, Khối lượng, Đơn giá vốn, Ghi chú → gõ → **Enter** (lưu, xuống dòng), **Tab** (lưu, sang phải), **Esc** (hủy). Số nhập theo kiểu Việt Nam (1.234,5). Sửa đơn giá sẽ hỏi nguồn giá. Nút bút chì mở form đầy đủ (đổi công thức, nhóm, vật tư).
6. **Dán từ Excel**: copy vùng trong Excel theo thứ tự cột *Tên | ĐVT | Khối lượng | Đơn giá vốn | Hãng | Model | Xuất xứ | Ghi chú* → dán → kiểm tra bảng xem trước → **Thêm N dòng**. **Sao chép** đưa các dòng đang chọn (hoặc đang hiển thị) ra clipboard để dán vào Excel.
7. **Tạo từ import Excel**: chọn phiên import đã xác nhận (mục 8) → hệ thống tạo nhóm theo STT nhóm trong file, giữ nguồn file/sheet/số dòng, lấy giá vốn từ thư viện.
8. **Tổng**: tổng từng nhóm, bộ môn, toàn BOQ tự cập nhật. Dòng thiếu khối lượng hoặc giá vốn hiển thị “Chưa có”, được đếm riêng và **không tính vào tổng**.
9. **Lọc/sắp xếp**: theo bộ môn, trạng thái (chưa duyệt / đã duyệt / thiếu dữ liệu), từ khóa; sắp theo thứ tự nhập, tên, thành tiền. Bấm tên nhóm để thu gọn.
10. **Duyệt & khóa**: chọn dòng → **Duyệt & khóa** (dòng chưa có khối lượng không duyệt được). Dòng đã duyệt có biểu tượng khóa, không sửa/xóa được; **Mở khóa** phải ghi lý do.
11. **Xóa**: chọn dòng chưa duyệt → **Xóa** → xác nhận. Dòng bị ẩn nhưng vẫn còn trong lịch sử và các phiên bản.
12. **Phiên bản**: **Phiên bản → Lưu phiên bản** tạo R1, R2… là bản chụp cố định (không sửa/xóa), bấm **Xem** để xem lại. Dấu • trên nút báo có thay đổi chưa lưu phiên bản.
13. **Truy vết** (biểu tượng kính lúp): xem khối lượng tính thế nào, lấy từ bản vẽ/file Excel nào (sheet, dòng), giá vốn lấy từ đâu, lịch sử duyệt và thay đổi.

BOQ là tài liệu **nội bộ** (có giá vốn) – báo giá khách hàng ở Sprint 5 sẽ không chứa giá vốn.

Với công thức **Số điểm × Định mức**, có thể chọn định mức đã xác nhận trong **Thư viện định mức** (giá trị lấy từ thư viện, không sửa tay được); bỏ chọn để nhập tay.

## 9b. Thư viện định mức
Menu **Thư viện định mức** → **+ Thêm định mức**: mã, loại (vật tư, nhân công, vật tư phụ, hao hụt, thi công), giá trị (vd. 35 m cáp / 1 điểm), phạm vi áp dụng, nguồn tham chiếu. Định mức mới ở trạng thái **Chưa xác nhận** – bấm **Xác nhận** và ghi tên người xác nhận thì mới dùng được trong BOQ. Muốn đổi giá trị: **Phiên bản mới** (bản cũ được giữ, ngừng dùng). Hệ thống không có định mức sẵn.

## 9c. Dự toán nội bộ
Chuẩn bị: khai báo thuế suất ở **Cài đặt hệ thống → Thuế suất VAT** (hệ thống không đặt sẵn 8%/10%). Mở dự án (đã có BOQ) → **Dự toán** → **Tạo dự toán**. Thẻ đầu trang: giá thành, giá bán, chiết khấu, lợi nhuận, margin thực tế/mục tiêu, VAT, tổng thanh toán so với ngân sách; các cảnh báo hiện ngay bên dưới.

1. **Cấu hình margin & VAT**: nhập margin mục tiêu của dự án (vd. 20 → giá bán = giá thành / (1 − 20%)), chiết khấu %, giảm giá (đồng), dự phòng (theo % trên trực tiếp hoặc trực tiếp + gián tiếp, hoặc số tiền – **bắt buộc ghi cơ sở**, không áp mặc định). Bảng margin theo bộ môn/nhóm (để trống = dùng mức trên). Chọn thuế VAT cho từng loại dòng, bộ môn, nhóm.
2. **Chi phí**: thêm chi phí trực tiếp ngoài BOQ (máy thi công, vận chuyển, thuê ngoài… – toàn dự án hoặc một bộ môn) và chi phí gián tiếp (khảo sát, thiết kế, quản lý dự án, giám sát, đi lại, lưu trú…), theo số tiền hoặc %. Xóa phải xác nhận.
3. **Chi tiết dòng**: giá vốn, chi phí phân bổ, giá thành, margin áp dụng (và nguồn), đơn giá bán, lợi nhuận, margin thực tế, VAT. Bút chì: nhập tay đơn giá bán (bắt buộc lý do) hoặc VAT riêng cho dòng. Dòng đỏ = margin thấp hơn mục tiêu, dòng vàng = chưa đủ dữ liệu (không tính).
4. **Báo cáo lợi nhuận**: theo bộ môn, nhóm, loại chi phí, nhà cung cấp – giá thành, tỷ trọng, giá bán, lợi nhuận, margin. Báo cáo nội bộ, không gửi khách.
5. **Bản khách hàng**: hạng mục, số lượng, đơn giá bán, thành tiền, thuế, tổng – không có giá vốn, chi phí, lợi nhuận.
6. **Phiên bản & duyệt**: **Lưu phiên bản** (R1, R2… không sửa/xóa được). **Duyệt** chỉ được với phiên bản mới nhất khi không còn thay đổi chưa lưu (kể cả BOQ), không còn dòng thiếu dữ liệu, thiếu thuế. **Không duyệt** phải ghi lý do. Sửa bất kỳ cấu hình nào sau khi duyệt → dự toán quay về Nháp.

Menu **Dự toán** liệt kê dự toán mọi dự án; **Phân tích lợi nhuận** so sánh margin thực tế với mục tiêu giữa các dự án. **Tổng quan** hiển thị tổng giá trị dự toán, giá thành, lợi nhuận, margin bình quân và dự án vượt ngân sách theo phiên bản dự toán đã lưu gần nhất.

## 9d. Xuất file và báo giá khách hàng
**Chuẩn bị**: Cài đặt hệ thống → **Thông tin doanh nghiệp**: nhập địa chỉ, MST, điện thoại, email, tài khoản, người ký báo giá; tải logo (PNG/JPEG ≤ 2 MB). Thông tin này in trên đầu mọi file xuất.

1. **Xuất BOQ** (trang BOQ, nút Excel / Word / PDF): tài liệu nội bộ có giá vốn, đóng dấu “TÀI LIỆU NỘI BỘ”.
2. **Xuất dự toán nội bộ** (Dự toán → tab Phiên bản & duyệt → thẻ “Xuất file và lập báo giá”): chọn phiên bản đã lưu → Excel / Word / PDF. Gồm chi tiết dòng, tổng hợp chi phí, theo bộ môn, loại chi phí, nhà cung cấp. **Không gửi khách hàng.**
3. **Lập báo giá**: chọn phiên bản **đã duyệt** → **Tạo báo giá từ R…**. Giá, thuế, tổng lấy nguyên từ phiên bản dự toán (không sửa tay). Nhập Kính gửi, ngày, hiệu lực, điều khoản (không điền sẵn) → **Lưu**. “Xuất bản nháp” cho file có dấu BẢN NHÁP để xem trước.
4. **Phát hành**: bấm **Phát hành L1** → xác nhận. Bản phát hành cố định, không sửa được; xuất file gửi khách ở bảng “Các bản đã phát hành”. Muốn thay đổi: **Sửa đổi** → chỉnh → **Phát hành L2** (L1 vẫn giữ nguyên). Đổi giá: sửa dự toán, lưu + duyệt phiên bản mới, rồi “Cập nhật giá từ dự toán”. **Hủy báo giá** phải ghi lý do.
5. **Báo cáo**: menu Báo cáo liệt kê mọi file đã xuất, tách **Tài liệu nội bộ** (có giá vốn) và **Tài liệu gửi khách hàng**; tải lại file cũ bất kỳ lúc nào. Mỗi lần xuất tạo file mới, không ghi đè.

Lưu ý: file Excel chứa số (không phải công thức); dấu phân cách hàng nghìn hiển thị theo cài đặt vùng của máy.

## 9e. AI (Sprint 6)

**Cấu hình AI** (menu Cấu hình AI – xem chi tiết [AI_PROVIDER_GUIDE.md](AI_PROVIDER_GUIDE.md)): dán API Key → Lưu key; tick Bật provider → Lưu cấu hình; bấm Kiểm tra kết nối để lấy danh sách model; bấm Sửa ở model để đánh dấu năng lực (đọc ảnh…) và giá tham khảo; chọn model mặc định, model dự phòng, model đọc ảnh → Lưu định tuyến. Nhật ký sử dụng ở cuối trang.

**AI Project Assistant** (menu hoặc nút “Trợ lý AI” trên trang dự án):
1. Chọn dự án, tạo hội thoại.
2. (Tùy chọn) Tick tài liệu cần gửi kèm (PDF/ảnh). PDF: “Chữ trích” (nhanh, cần PDF có lớp chữ), “Ảnh trang” (cần model đọc ảnh) hoặc “OCR (bản scan)” (nhận dạng chữ trên máy chủ công ty, không cần model đọc ảnh); ô Trang để chọn trang, VD `1,3`.
3. Chọn loại yêu cầu: **Hỏi đáp**, **Phân tích yêu cầu dự án** (8 mục: tóm tắt, phạm vi, nhóm hạng mục, thông tin thiếu, câu hỏi khảo sát, đề xuất phương án, rủi ro, tiến độ sơ bộ) hoặc **Đề xuất hạng mục BOQ**. Nhập nội dung → Gửi (Ctrl+Enter).
4. Tài liệu mật gửi tới AI bên ngoài: hệ thống hỏi xác nhận trước khi gửi.
5. Mỗi ý trong kết quả có nhãn nguồn: **Lấy từ hồ sơ** (kèm trang), **Người dùng nhập**, **AI suy luận**, **Chưa xác minh**. “Lấy từ hồ sơ” chỉ hợp lệ khi có gửi hồ sơ – nếu không, hệ thống tự hạ thành “Chưa xác minh”.
6. Đề xuất BOQ nằm ở cột phải, trạng thái **chờ duyệt**, không có giá. Bấm **Duyệt → BOQ**, chọn nhóm BOQ, sửa tên/ĐVT; khối lượng chỉ ghi khi có cơ sở (bắt buộc nhập cơ sở). Dòng BOQ tạo ra ở trạng thái Nháp, chưa có giá vốn, nguồn “AI đề xuất – người dùng duyệt”. Bấm **Bỏ** để từ chối.
7. Khi model chính lỗi (hết quota, quá tải…) hệ thống tự thử model dự phòng và hiện “Đã thử: …”.

## 9f. Đơn giá nhân công, phương án thiết kế, OCR (Sprint 7)

**Thư viện đơn giá nhân công** (menu Đơn giá nhân công): + Thêm đơn giá → nhập mã, tên, đơn giá (giá vốn), ĐVT (công, giờ, điểm, m…) và **nguồn tham chiếu** (bắt buộc). Bấm **Xác nhận** (ghi tên người xác nhận) – chỉ đơn giá đã xác nhận mới chọn được trong BOQ. Đổi giá: **Phiên bản mới** (bản cũ giữ lại), xác nhận bản mới, rồi bấm “Cập nhật giá thư viện” trong BOQ để các dòng nháp chuyển sang giá mới. Trong form dòng BOQ: Nguồn giá vốn = “Theo đơn giá nhân công (thư viện)” → chọn đơn giá; ĐVT dòng theo ĐVT của đơn giá.

**Phương án thiết kế** (menu Phương án thiết kế hoặc nút trên trang dự án):
1. **AI soạn nháp**: chọn bộ môn, tên phương án, mô tả yêu cầu; tick tài liệu gửi kèm (PDF chữ trích / ảnh trang / **OCR** cho bản scan). AI không ghi giá; khối lượng không có cơ sở bị bỏ. Hoặc **Phương án mới** để tự nhập.
2. Đọc bản nháp: mỗi ý có nhãn nguồn. Ô vàng **“Nội dung kỹ sư phải kiểm tra”** luôn có với nội dung điện (công suất, dòng điện, tiết diện dây, sụt áp, CB, tiếp địa, chịu tải) – kỹ sư phải tính/kiểm tra trước khi duyệt.
3. **Sửa (tạo phiên bản mới)**: sửa từng mục, hạng mục (có khối lượng thì phải ghi cơ sở), tiến độ. Phiên bản cũ giữ nguyên, xem lại bằng ô Phiên bản.
4. **Gửi duyệt** (bản AI) → **Duyệt / Không duyệt**: ghi tên người duyệt; không duyệt phải ghi lý do. Sửa phương án đã duyệt → quay về Chờ duyệt.
5. **Chuyển sang BOQ** (chỉ phương án đã duyệt): chọn nhóm BOQ cùng bộ môn, chọn hạng mục, khối lượng + cơ sở. Dòng BOQ tạo ra ở trạng thái Nháp, chưa có giá vốn, nguồn “Phương án thiết kế”. Mỗi phiên bản chỉ chuyển một lần.
6. Xuất **Thuyết minh kỹ thuật (11.1)** theo phiên bản đang xem (chưa duyệt → có dấu BẢN NHÁP) và **Kế hoạch thi công (11.5)** gộp các phương án đã duyệt – Excel/Word/PDF, không có giá.

**OCR**: dùng cho PDF scan / ảnh chụp (không có lớp chữ). Nhận dạng chạy trên máy chủ công ty (không gửi ra ngoài). Kết quả có thể sai – đặc biệt số liệu, ký hiệu bản vẽ, chữ viết tay; luôn đối chiếu bản gốc. Tối đa 10 trang mỗi lần.

## 9g. Phân tích bản vẽ CAD (Sprint 8)

1. Tải bản vẽ **.dxf** lên mục **Hồ sơ và bản vẽ** của dự án (DWG: chỉ đọc được khi máy chủ có công cụ chuyển đổi – nếu báo “chưa có công cụ”, mở bản vẽ trong AutoCAD và **Save As → DXF**).
2. Bấm **Phân tích** (cạnh file) hoặc nút **Bản vẽ CAD** trên trang dự án → chọn bản vẽ → **Phân tích**. Việc đọc chạy trên máy chủ công ty, không gửi ra ngoài, không dùng AI. Mỗi lần phân tích được lưu lại (không ghi đè).
3. Xem kết quả: đơn vị bản vẽ, **Đếm block** (theo tên block và layer), **Chiều dài theo layer** (đơn vị bản vẽ và mét), **Diện tích** polyline kín, **Chữ**, **Kích thước**, **Layer**. Đọc kỹ ô cảnh báo màu vàng (vd. bản vẽ không ghi đơn vị; đường nằm trong block không được cộng).
4. Tick các số liệu cần dùng → **Đưa … số liệu vào BOQ**: đặt tên hạng mục, nhóm BOQ, loại, ĐVT; hệ số (hao hụt, đoạn đi đứng…) chỉ áp dụng khi tick **xác nhận**. Bản vẽ không ghi đơn vị: nhập số mét cho 1 đơn vị bản vẽ (vd. 0.001 nếu vẽ theo mm) và tick xác nhận. Cột “Xem trước” chỉ để tham khảo – máy chủ tính lại khi tạo.
5. Dòng BOQ tạo ra ở trạng thái **Nháp**, chưa có giá vốn, công thức “Theo bản vẽ”, ghi chú cơ sở khối lượng; hạng mục điện có ghi chú kỹ sư điện phải kiểm tra. Tab **Đã đưa vào BOQ** liệt kê các dòng đã lấy từ kết quả này.

Lưu ý: số liệu là số đo hình học trên mặt bằng – kiểm tra với bản vẽ gốc trước khi duyệt dòng BOQ.

## 9h. Đăng nhập, người dùng, sao lưu (Sprint 9)
**Lần đầu sử dụng**: mở http://localhost:3000 – trang đăng nhập hiện mục **Thiết lập lần đầu**. Nhập họ tên, email, mật khẩu (≥ 10 ký tự, có chữ và số) để tạo tài khoản **Quản trị hệ thống**. Bước này chỉ làm được một lần.

**Đăng nhập**: email + mật khẩu. Nhập sai 5 lần liên tiếp → tài khoản tạm khóa 15 phút (quản trị viên có thể mở khóa bằng “Đặt lại mật khẩu”). Phiên tự hết hạn khi không dùng 12 giờ. Đăng xuất / đổi mật khẩu ở góc dưới thanh bên trái.

**Người dùng & phân quyền** (chỉ quản trị viên): **Thêm người dùng** → họ tên, email, **mật khẩu tạm**, chọn vai trò. Gửi mật khẩu tạm cho người dùng; lần đăng nhập đầu họ phải đổi mật khẩu. **Sửa** để đổi vai trò hoặc ngừng tài khoản (người đó bị đăng xuất ngay). Bảng **Ma trận quyền** cho biết từng vai trò làm được gì. Vai trò chính:
- Quản lý dự án: mọi việc nghiệp vụ, kể cả duyệt BOQ/phương án/dự toán và phát hành báo giá; không cấu hình hệ thống/AI, không quản lý người dùng, không sao lưu.
- Dự toán viên: lập BOQ, dự toán, báo giá nháp; không duyệt.
- Kỹ sư kỹ thuật: hồ sơ, BOQ, phương án thiết kế; không xem giá vốn/dự toán.
- Mua hàng: vật tư, nhà cung cấp, báo giá NCC. Kế toán: xem dự toán, giá vốn, báo giá. Chỉ xem: dự án, khách hàng, hồ sơ, phương án (không thấy giá vốn).
Thanh bên trái chỉ hiện các mục người dùng có quyền; mọi thao tác đều được máy chủ kiểm tra lại.

**Sao lưu dữ liệu** (chỉ quản trị viên): nhập ghi chú (không bắt buộc) → **Sao lưu ngay**. Mỗi bản gồm database và toàn bộ file đã tải lên. **Kiểm tra** để xác nhận bản sao lưu còn nguyên vẹn; có thể tải 2 file về để cất ở ổ khác. Nên sao lưu trước các thao tác lớn (import bảng giá, xóa dữ liệu). Phục hồi do người quản trị máy chủ làm theo INSTALLATION_GUIDE.md.

## 9i. Nhập thư viện hàng loạt từ Excel (Sprint 10)

Có nút **Nhập từ Excel** ở 4 trang: **Thư viện vật tư**, **Nhà cung cấp**, **Thư viện định mức**, **Đơn giá nhân công**.

1. Bấm **Nhập từ Excel** → tải **file mẫu** (sheet “Dữ liệu” chỉ có tiêu đề cột, sheet “Hướng dẫn” giải thích từng cột kèm ví dụ). Cũng có thể dùng file sẵn có: hệ thống tự nhận cột theo tiêu đề (VD “ĐVT”, “Hãng SX”, “Mã VT”), chọn được **dòng tiêu đề** và **sheet**.
2. Chọn file `.xlsx` → **Xem trước**. Nếu cột nào nhận sai/thiếu: mở “Cột trong file”, chọn lại → **Áp dụng cột đã chọn**.
3. Bảng xem trước cho biết từng dòng sẽ **Tạo mới / Tạo phiên bản mới / Bỏ qua / Lỗi** và lý do. Bỏ tick dòng không muốn nhập; dòng trùng tên với dữ liệu có sẵn mặc định bỏ qua, tick **Vẫn tạo mới** nếu đúng là vật tư/NCC khác.
4. Bấm **Xác nhận nhập**. Mọi dòng được ghi trong một lần (lỗi ở dòng nào → không ghi gì). Chưa xác nhận thì thư viện không thay đổi.

Quy tắc:
- **Không ghi đè**: vật tư trùng mã, nhà cung cấp trùng mã số thuế → bỏ qua.
- Định mức / đơn giá nhân công trùng mã nhưng khác giá trị → tạo **phiên bản mới, chưa xác nhận** (phiên bản cũ ngừng dùng, vẫn giữ để truy vết); giống hệt → bỏ qua. Bản ghi nhập từ Excel phải được người có thẩm quyền **Xác nhận** mới dùng được trong BOQ.
- Đơn giá nhân công bắt buộc có cột **Nguồn đơn giá**.
- Số đọc được dạng `1.250.000`, `1,250,000`, `0,02`; ngày dạng `dd/mm/yyyy`, `yyyy-mm-dd` hoặc ô ngày Excel. Ô lỗi (`#REF!`, `#DIV/0!`) hoặc chữ không phải số → báo lỗi, không đoán.
- Vật tư nhập từ Excel **không kèm giá**: giá vốn nhập qua báo giá nhà cung cấp (hoặc import bảng dự toán/báo giá trong Hồ sơ dự án – mục 8). Đơn vị tính chưa có sẽ được tạo khi xác nhận.
- Mỗi file tối đa 5.000 dòng dữ liệu, 10 MB. Mỗi bản ghi tạo ra có nhật ký ghi rõ file, sheet, số dòng.

## 10. Cài đặt hệ thống
Kiểm tra tình trạng database, thư mục lưu trữ, dịch vụ xử lý tài liệu. Nhập **thông tin doanh nghiệp** và logo (dùng cho file xuất). Khai báo **thuế suất VAT** (mã, tên, loại: có thuế suất / 0% / không chịu thuế). Thuế suất đã dùng trong dự toán không đổi được tỷ lệ – tạo mã mới và ngừng dùng mã cũ.
