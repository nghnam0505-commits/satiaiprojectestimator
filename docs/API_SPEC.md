# Đặc tả REST API (Sprint 1–2)

Base URL: `http://localhost:4000/api` · JSON UTF-8 · Tiền và số thập phân trả về dạng **chuỗi** · Ngày `YYYY-MM-DD`

Lỗi: `{ "statusCode": 400, "message": "Dữ liệu không hợp lệ", "errors": [{ "field": "name", "message": "Nhập tên dự án" }] }`
Mã lỗi: 400 dữ liệu sai / xác nhận thiếu, 404 không tìm thấy, 409 xung đột (trùng, đang được tham chiếu), 413 file quá lớn, 503 document-processor không chạy.

## Health
| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | Kiểm tra database (phiên bản, số migration), thư mục lưu trữ, document-processor |

## Khách hàng
| Method | Path | Mô tả |
|---|---|---|
| GET | `/customers?search=` | Danh sách (kèm người liên hệ, số dự án) |
| GET | `/customers/:id` | Chi tiết + người liên hệ + dự án |
| POST | `/customers` | Tạo. Body: `name*`, `customerType` (COMPANY\|GOVERNMENT\|INDIVIDUAL\|OTHER), `taxCode`, `address`, `phone`, `email`, `note` |
| PUT | `/customers/:id` | Cập nhật toàn bộ (trường không gửi → null) |
| DELETE | `/customers/:id` | Xóa mềm (409 nếu còn dự án) |
| POST | `/customers/:id/contacts` | Thêm người liên hệ: `fullName*`, `position`, `phone`, `email`, `isPrimary`, `note` |
| PUT | `/customers/:id/contacts/:contactId` | Cập nhật người liên hệ |
| DELETE | `/customers/:id/contacts/:contactId` | Xóa mềm người liên hệ |

## Dự án
| Method | Path | Mô tả |
|---|---|---|
| GET | `/projects` | Query: `search`, `status`, `customerId`, `projectGroup`, `managerName`, `from`, `to`, `includeArchived`, `page`, `pageSize` (≤200). Trả `{ total, page, pageSize, items }` |
| GET | `/projects/filter-options` | Giá trị gợi ý cho bộ lọc (nhóm dự án, người phụ trách, loại công trình) |
| GET | `/projects/:id` | Chi tiết + khách hàng + người liên hệ + lịch sử trạng thái |
| GET | `/projects/:id/history` | Audit log của dự án |
| POST | `/projects` | Tạo. Body: `name*`, `customerId`, `contactId`, `location`, `siteAddress`, `projectType`, `projectGroup`, `areaM2` (chuỗi số), `floors`, `headcount`, `durationDays`, `budgetVnd` (chuỗi số), `startDate`, `expectedEndDate`, `managerName`, `scopeOfWork`, `note` |
| PUT | `/projects/:id` | Cập nhật toàn bộ (không cho sửa khi đang Lưu trữ) |
| POST | `/projects/:id/status` | `{ status, note? }` – kiểm tra ma trận chuyển trạng thái |
| DELETE | `/projects/:id?confirmCode=DA-2026-0001` | Xóa mềm, bắt buộc mã xác nhận đúng |

## Tài liệu dự án
| Method | Path | Mô tả |
|---|---|---|
| GET | `/projects/:projectId/documents` | Danh sách + phiên bản mới nhất |
| GET | `/projects/:projectId/documents/:documentId` | Chi tiết + tất cả phiên bản |
| POST | `/projects/:projectId/documents` | multipart: `file*`, `category` (CUSTOMER_REQUEST\|DRAWING\|BOQ\|QUOTATION\|SPECIFICATION\|PHOTO\|CONTRACT\|OTHER), `description`, `isConfidential`, `title`. Trả thêm `duplicateOf` nếu trùng nội dung |
| POST | `/projects/:projectId/documents/:documentId/versions` | multipart: `file*`, `note` – tạo phiên bản mới (400 nếu giống hệt bản hiện tại) |
| GET | `/projects/:projectId/documents/:documentId/versions/:versionNo/download[?inline=true]` | Tải file, header `X-Content-SHA256` |
| GET | `/projects/:projectId/documents/:documentId/versions/:versionNo/excel-structure` | Phân tích cấu trúc Excel qua document-processor |
| DELETE | `/projects/:projectId/documents/:documentId?confirm=true` | Xóa mềm (file giữ nguyên) |

## Dashboard
| Method | Path | Mô tả |
|---|---|---|
| GET | `/dashboard` | Query như `/projects` (bộ lọc). Trả `projects`, `byStatus`, `budget`, `finance` (null + `reason` khi chưa có dữ liệu), `alerts`, `recentProjects` |

## Danh mục nền (Sprint 2)
- `GET /units`, `POST /units {name}` – 409 nếu trùng (không phân biệt hoa thường, dấu)
- `GET /material-categories`, `POST /material-categories {code, name, parentId?, disciplineCode?}`

## Vật tư (Sprint 2)
- `GET /materials?search&categoryId&disciplineCode&supplierId&priceStatus=ALL|MISSING|HAS_PRICE|EXPIRED&includeInactive&page&pageSize` → `{total, page, pageSize, items[] (kèm latestQuote)}`
- `GET /materials/:id` – kèm `quotes`, `priceHistory`, `suppliers`
- `POST /materials[?confirmDuplicate=true]` – 409 kèm `duplicates` nếu trùng tên chuẩn hóa (+model)
- `PUT /materials/:id` – 400 nếu đổi ĐVT khi đã có báo giá
- `POST /materials/:id/deactivate`
- `GET /materials/:id/supplier-comparison` – báo giá hợp lệ mới nhất của từng NCC, sắp xếp theo giá vốn
- `POST /materials/:id/price-references {priceType: MARKET_REFERENCE|AWARDED_BID_REFERENCE|SELLING_REFERENCE, unitPrice, effectiveDate, source, note?}`

## Nhà cung cấp & báo giá (Sprint 2)
- `GET /suppliers?search&includeInactive`, `GET /suppliers/:id`, `POST /suppliers`, `PUT /suppliers/:id`
- `POST /supplier-quotes/preview` – tính giá vốn, không lưu → `{quotedPrice, discountPerUnit, netQuotedPrice, priceExVat, vatPerUnit, shippingPerUnit, unitCost, basis, explanation[]}`
- `POST /supplier-quotes {materialId, supplierId?, unitId?, quoteDate, validUntil?, purchasePrice, priceIncludesVat, vatRate? (0–1), discountMode?, discountValue?, shippingPerUnit?, shippingIncludedInPrice, costBasis, leadTimeDays?, paymentTerms?, warrantyMonths?, quotedBrand/Model/Origin?, note?}` – tạo báo giá + lịch sử giá PURCHASE
- `POST /supplier-quotes/:id/void {reason}`

## Import SatiGroup Estimate (Sprint 2)
- `POST /imports {projectId, documentId, versionNo, sheetName, headerRow, dataStartRow, dataEndRow?, columnMapping: {"A": "line_no", ...}, mergeContinuationRows}` → phiên DRAFT + các dòng (chưa ghi thư viện)
- `GET /imports?projectId`, `GET /imports/:id`
- `POST /imports/:id/confirm {recordPurchasePrices, supplierId?, quoteDate, priceIncludesVat, vatRate?, costBasis, recordReferencePrices, categoryId?, decisions: [{rowNumber, decision: CREATE_NEW|LINK_EXISTING|SKIP, materialId?}]}` – 1 transaction; 409 nếu đã xác nhận/hủy
- `POST /imports/:id/cancel`

Vai trò cột: `ignore, line_no, material_code, description, origin, brand, model, unit, quantity, selling_unit_price, selling_amount, purchase_unit_price, purchase_amount, market_unit_price, awarded_unit_price, note`.

## Document processor (nội bộ, cổng 8001)
- `POST /excel/rows` (multipart: file, sheet, start_row, end_row?, columns?) – trả `{rows: [{row, cells: {A: {v, t: n|s|b|d|e, f, err?, noCache?}}}]}`
| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | Trạng thái + năng lực hiện có (`excel_inspect: true`, pdf/dxf/dwg/ocr: false) |
| POST | `/excel/inspect` | multipart `file` (.xlsx/.xlsm) → báo cáo cấu trúc (xem DOCUMENT_PROCESSING.md) |
