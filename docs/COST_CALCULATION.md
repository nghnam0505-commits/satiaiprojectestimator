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

## 5. Giá vốn từ báo giá nhà cung cấp (Sprint 2 – `landedCost`)

Thứ tự tính (Decimal, giữ 4 chữ số lẻ cho đơn giá):

1. **Chiết khấu**: `giá sau CK = giá NCC − CK` (CK theo % hoặc số tiền/đơn vị).
2. **Tách VAT**: nếu giá đã gồm VAT thì `giá chưa VAT = giá sau CK / (1 + VAT)`; thuế suất **bắt buộc nhập** theo hóa đơn NCC, hệ thống không mặc định.
3. **Cơ sở giá vốn** (người dùng chọn cho từng báo giá):

| Cơ sở | Giá vốn |
|---|---|
| Giá mua chưa VAT | giá chưa VAT (không được nhập vận chuyển) |
| Giá mua đã VAT | giá chưa VAT + VAT (khi VAT đầu vào không khấu trừ) |
| Giá giao đến công trình | giá chưa VAT; bắt buộc đánh dấu "giá đã gồm vận chuyển", vận chuyển cộng thêm = 0 |
| Giá nhập kho | giá chưa VAT + vận chuyển về kho |
| Giá mua kèm vận chuyển | giá chưa VAT + vận chuyển |

4. **Chống tính trùng vận chuyển**: nếu đánh dấu "giá NCC đã gồm vận chuyển" mà vẫn nhập vận chuyển > 0 → báo lỗi.
5. **Quy đổi đơn vị**: nếu đơn vị báo giá khác đơn vị vật tư, giá vốn chia cho hệ số quy đổi; không có hệ số → báo lỗi, không lưu.

Ví dụ (đã kiểm thử): giá 10.800.000 đã gồm VAT 8%, vận chuyển 200.000, cơ sở "kèm vận chuyển" → chưa VAT 10.000.000 → giá vốn **10.200.000**. Giá 9.500.000, CK 5% → **9.025.000**.

**Không phải giá vốn**: giá thị trường, giá đã thầu, giá bán trong file cũ chỉ lưu ở lịch sử giá với loại `*_REFERENCE`, không bao giờ dùng làm giá vốn.

## Khối lượng và thành tiền BOQ (Sprint 3)

`packages/calculation-engine/src/boq.ts`:

| Công thức | Thông số | Khối lượng |
|---|---|---|
| Nhập thủ công | quantity | quantity |
| Dài × Rộng | length, width | L × W |
| Dài × Rộng × Cao | length, width, height | L × W × H |
| Số lượng × Số vị trí | quantityPerPosition, positions | q × n |
| Số điểm × Định mức | points, normPerPoint | điểm × định mức |
| Theo bản vẽ | quantity (+ tham chiếu bản vẽ bắt buộc) | quantity |

- Hệ số hao hụt/dự phòng: tùy chọn, **không có giá trị mặc định**; hệ số ≠ 1 chỉ được áp khi `factorConfirmed = true`, nếu không → lỗi. Hệ số ≤ 0 → lỗi. Thông số thiếu hoặc âm → lỗi.
- Khối lượng làm tròn 4 chữ số thập phân (ROUND_HALF_UP). Lưu diễn giải, vd. `100 × 35 × 1.1 = 3850`.
- Thành tiền giá vốn = khối lượng × đơn giá vốn, làm tròn **đến đồng**. Thiếu khối lượng hoặc đơn giá → thành tiền **trống** (không phải 0).
- Tổng nhóm / bộ môn / BOQ = tổng các dòng có thành tiền; số dòng thiếu dữ liệu được đếm riêng (`incompleteLines`) để người dùng biết tổng chưa đầy đủ.
- Đơn giá vốn “theo thư viện” = `unit_cost` của báo giá NCC còn hiệu lực mới nhất (đã quy đổi theo cơ sở giá vốn ở trên). Không bao giờ dùng giá thị trường, giá đã thầu, giá bán làm giá vốn.

