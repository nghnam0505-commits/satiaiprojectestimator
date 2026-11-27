# Quy tắc tính toán tài chính

Mã nguồn: `packages/calculation-engine` · Test: `src/finance.test.ts` (16 ca)

## 1. Nguyên tắc
- Mọi phép tính tiền dùng **decimal.js** (độ chính xác 40 chữ số). Không dùng `number` JavaScript cho tiền.
- Tiền truyền giữa các tầng dạng **chuỗi** (`"825000000"`); database lưu `Decimal(20,4)`.
- **Làm tròn**: ROUND_HALF_UP. Thành tiền và tổng làm tròn đến **đồng** (0 chữ số thập phân). Đơn giá lưu tối đa 4 chữ số thập phân. Tỷ lệ (margin, VAT, chiết khấu) 6 chữ số thập phân.
- Làm tròn tại **từng dòng** (thành tiền = round(SL × đơn giá)), tổng = cộng các dòng đã làm tròn – khớp với cách bảng Excel/báo giá hiển thị.
- AI không bao giờ gọi các hàm này để tự đặt giá vốn hay margin.

## 2. Công thức
| Đại lượng | Công thức | Hàm |
|---|---|---|
| Thành tiền | round(SL × Đơn giá) | `lineAmount` |
| Tổng giá thành | Trực tiếp + Gián tiếp + Dự phòng | `projectCost` |
| Dự phòng | Số tiền cố định, **hoặc** tỷ lệ × cơ sở (Trực tiếp / Trực tiếp + Gián tiếp) do người dùng chọn | `projectCost.contingency` |
| Giá bán chưa VAT | S = C / (1 − M), 0 ≤ M < 1 | `sellingPriceFromMargin` |
| Lợi nhuận | P = S − C | `profitOf` |
| Margin thực tế | P / S | `profitOf` |
| Chiết khấu | tỷ lệ × S hoặc số tiền (không vượt S) | `applyDiscount` |
| VAT | round(giá trước thuế × thuế suất); `null` = không chịu thuế | `vatOf` |
| Cảnh báo margin | mục tiêu − thực tế (nếu > 0) | `marginShortfall` |
| Khối lượng | tích các thông số (ví dụ điểm × m/điểm × hệ số) | `quantityFromFactors` |

## 3. Ví dụ kiểm chứng
- Giá thành 660.000.000, Margin 20% → Giá bán 825.000.000, Lợi nhuận 165.000.000, Margin thực tế 20%.
- Margin 10% → 733.333.333 (660.000.000 / 0,9 = 733.333.333,33 → làm tròn).
- Chiết khấu 5% trên 825.000.000 → 783.750.000; margin thực tế 15,7895% (thấp hơn mục tiêu 4,2105% ⇒ cảnh báo).

## 4. Quy định chống tính trùng (áp dụng từ Sprint 2–4)
- Giá vốn vật tư ghi rõ **cơ sở giá** (chưa VAT / đã VAT / giao tại công trình / nhập kho / kèm vận chuyển). Nếu cơ sở đã gồm vận chuyển thì dòng chi phí vận chuyển trực tiếp không áp dụng cho vật tư đó.
- Dự phòng không áp lên các khoản người dùng đánh dấu đã có dự phòng trong đơn giá.
- VAT tách riêng, không cộng vào giá vốn khi tính margin (trừ khi VAT đầu vào không được khấu trừ – người dùng chọn cơ sở "đã VAT").
