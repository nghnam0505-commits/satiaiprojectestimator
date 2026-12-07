# Mẫu chuẩn hồ sơ xuất – SatiGroup v1

SatiGroup chưa có file mẫu Word/Excel gốc, nên đây là **mẫu chuẩn do hệ thống đề xuất** (07/12/2026). Mẫu áp dụng cho mọi file xuất Excel (XLSX), Word (DOCX) và PDF. Khi SatiGroup có mẫu riêng, chỉ cần sửa bố cục trong `apps/api/src/exports/` (một mô hình tài liệu chung cho 3 định dạng).

File mẫu để xem thử được tạo từ dữ liệu ví dụ 17.4/17.5 (không phải số liệu thật):

```bash
pnpm --filter @sati/api exec tsx scripts/render-samples.ts ./mau-chuan
```

## 1. Quy cách chung

| Mục | Quy định |
|---|---|
| Khổ giấy | A4. Báo giá: đứng. BOQ, dự toán nội bộ: ngang |
| Lề | 15–20 mm. Excel: vừa khổ theo chiều ngang, lặp dòng tiêu đề bảng khi in |
| Font | Word/Excel: Arial 10. PDF: DejaVu Sans nhúng sẵn, hiển thị đúng tiếng Việt trên mọi máy |
| Màu | Xanh navy `#1E3A5F` cho tên công ty, tiêu đề và đầu bảng (chữ trắng). Nền nhạt cho dòng bộ môn và nhóm. Đỏ `#C00000` cho nhãn bảo mật và dấu bản nháp |
| Số tiền | Đồng, không có số lẻ, phân cách hàng nghìn bằng dấu chấm (893.750.000). Số lượng dùng dấu phẩy thập phân (3.850,5). Tỷ lệ ghi theo % (20%) |
| Đơn vị tiền | Ghi rõ ở đoạn mở đầu: “Đơn vị tiền: đồng (VND)…” |
| Chân trang | “Xuất từ SATI AI Project Estimator · Trang X / Y” |
| Tên file | `<Loại>_<Mã>_<Phiên bản>_<YYYYMMDD-HHmmss>.<đuôi>`, ví dụ `BaoGia_BG-2026-0001_L1_20261207-091500.pdf`. Mỗi lần xuất tạo một file mới |

## 2. Đầu trang (mọi loại hồ sơ)

1. Logo ở góc trái (nếu đã tải lên), bên cạnh là **TÊN CÔNG TY** (in hoa, navy).
2. Dòng địa chỉ, sau đó là dòng “MST · ĐT · Email · Website”. Ô nào chưa nhập thì không in.
3. Nhãn bảo mật hoặc dấu bản nháp, nếu có.
4. **Tiêu đề** (in hoa, căn giữa), dưới đó là tiêu đề phụ in nghiêng.
5. Khối thông tin chung theo dạng “Nhãn: giá trị”.
6. Đoạn mở đầu, có ghi đơn vị tiền.

## 3. Bảng hạng mục

- Nhóm theo **bộ môn**, đánh số La Mã (I, II…), chữ in hoa. Trong mỗi bộ môn, nhóm theo **nhóm**, đánh số 1, 2… Mỗi dòng nhóm có tổng riêng.
- STT các dòng chi tiết chạy liên tục cho cả tài liệu.
- Cột “Hạng mục / Mô tả” gồm tên, mô tả kỹ thuật, và “Hãng – Model”.

## 4. Báo giá khách hàng (11.4)

| Phần | Nội dung |
|---|---|
| Tiêu đề | BÁO GIÁ, kèm tiêu đề phụ là tên báo giá |
| Thông tin chung | Số báo giá, lần phát hành, Ngày, Kính gửi, Người nhận, Địa chỉ, Dự án |
| Mở đầu | “<Công ty> trân trọng cảm ơn Quý khách… xin gửi báo giá như sau.” Kèm đơn vị tiền và ghi chú giá chưa gồm thuế GTGT |
| Bảng | STT · Hạng mục / Mô tả · Xuất xứ · ĐVT · Số lượng · Đơn giá · Thành tiền · Thuế |
| Tổng | Cộng, chiết khấu (nếu có), thuế GTGT theo từng thuế suất, **TỔNG THANH TOÁN** |
| Bằng chữ | “Bằng chữ: … đồng.” |
| Điều khoản thương mại | Hiệu lực, thanh toán, giao hàng / tiến độ, bảo hành, điều khoản khác. Chỉ in các mục người dùng đã nhập |
| Thông tin thanh toán | Đơn vị thụ hưởng, số tài khoản và ngân hàng. Chỉ in khi đã khai báo tài khoản |
| Kết | “Rất mong nhận được sự hợp tác của Quý khách.” |
| Ký | ĐẠI DIỆN CÔNG TY, chức vụ, “(Ký, ghi rõ họ tên)”, họ tên người ký |
| Bản nháp | Dấu đỏ “BẢN NHÁP – CHƯA PHÁT HÀNH” |
| **Không bao giờ in** | Giá vốn, giá thành, chi phí, lợi nhuận, margin. Kiểm thử tự động kiểm tra điều này trên cả 3 định dạng |

## 5. Dự toán nội bộ (11.3) và BOQ

- Nhãn đỏ ở mọi trang: “TÀI LIỆU BẢO MẬT – CHỈ LƯU HÀNH NỘI BỘ” (dự toán) hoặc “TÀI LIỆU NỘI BỘ – CÓ GIÁ VỐN” (BOQ).
- Dự toán có các phần: Chi tiết (giá vốn, phân bổ, giá thành, margin, giá bán, lợi nhuận) · Tổng hợp chi phí · Theo bộ môn · Theo loại chi phí · Theo nhà cung cấp, kèm công thức tính. Trong Excel, mỗi phần là một sheet.
- Ô ký của dự toán: NGƯỜI LẬP · NGƯỜI KIỂM TRA · NGƯỜI DUYỆT. Ô ký của BOQ: NGƯỜI LẬP · NGƯỜI KIỂM TRA.

## 6. Thông tin cần SatiGroup điền (Cài đặt hệ thống → Thông tin doanh nghiệp)

Địa chỉ, mã số thuế, điện thoại, email, website, số tài khoản và ngân hàng, họ tên và chức vụ người ký báo giá, logo (PNG/JPEG). Hệ thống không tự điền các thông tin này. File mẫu dùng ô giữ chỗ dạng `[Địa chỉ công ty]`.
