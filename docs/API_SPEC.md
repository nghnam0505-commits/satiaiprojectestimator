# Đặc tả REST API (Sprint 1–9)

Base URL: `http://localhost:4000/api` · JSON UTF-8 · Tiền và số thập phân trả về dạng **chuỗi** · Ngày `YYYY-MM-DD`

Lỗi: `{ "statusCode": 400, "message": "Dữ liệu không hợp lệ", "errors": [{ "field": "name", "message": "Nhập tên dự án" }] }`
Từ Sprint 9 mọi API cần **đăng nhập** (cookie `sati_session` HttpOnly, gửi kèm `credentials: 'include'`), trừ `GET /health`, `GET /auth/status`, `POST /auth/login`, `POST /auth/setup`. 401 `UNAUTHENTICATED` = chưa đăng nhập/hết phiên; 403 `FORBIDDEN` kèm `missing: [quyền]` = thiếu quyền; 403 `PASSWORD_CHANGE_REQUIRED` = phải đổi mật khẩu tạm; 429 `ACCOUNT_LOCKED` = tạm khóa. Request ghi (POST/PUT/PATCH/DELETE) có header `Origin` không thuộc `CORS_ORIGIN` bị từ chối 403.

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

## BOQ (Sprint 3)
| Method | Path | Mô tả |
|---|---|---|
| GET / POST | `/disciplines` | Danh sách bộ môn / thêm `{code, name}` (409 trùng mã) |
| GET | `/boq` | Danh sách bảng BOQ (dự án, số dòng, tổng giá vốn, phiên bản) |
| GET | `/projects/:projectId/boq` | Bảng BOQ: nhóm, dòng (kèm nguồn, vật tư), phiên bản, `summary {total, byDiscipline, byCategory}` (mỗi nhóm `{total, lines, incompleteLines}`), `hasUnsavedChanges`. 404 nếu dự án chưa có BOQ |
| POST | `/projects/:projectId/boq` | Tạo bảng BOQ `{name?}` (409 nếu đã có) |
| POST / PUT / DELETE | `…/boq/categories[/:id]` | Thêm `{disciplineId, name}` / đổi tên `{name}` / xóa mềm (409 nếu còn dòng) |
| POST / PUT | `…/boq/items[/:id]` | Thêm / sửa đầy đủ: `categoryId, itemType, materialId?, name, description, brand, model, origin, unitName, formulaType (MANUAL\|L_W\|L_W_H\|QTY_X_POSITIONS\|POINTS_X_NORM\|DRAWING), formulaParams {length, width, …}, factor?, factorConfirmed, drawingRef (bắt buộc khi DRAWING), costSource (NONE\|LIBRARY_QUOTE\|MANUAL), unitCost?, costNote? (bắt buộc khi MANUAL), note`. 400 khi hệ số ≠ 1 chưa xác nhận, thiếu/âm thông số, khác ĐVT với vật tư khi lấy giá thư viện, vật tư chưa có báo giá hiệu lực. 409 nếu dòng đã duyệt |
| PATCH | `…/boq/items/:id` | Sửa nhanh 1 ô: `{expectedUpdatedAt*, name?, unitName?, quantity? ('' = xóa), unitCost? ('' = xóa), costNote?, note?, itemType?}`. 409 nếu dòng đã duyệt hoặc đã bị sửa ở nơi khác. Sửa KL → công thức chuyển “nhập tay” |
| POST | `…/boq/items/delete` | `{itemIds}` – xóa mềm (409 nếu có dòng đã duyệt) |
| GET | `…/boq/items/:id/history` | Nguồn, lịch sử duyệt/mở khóa, nhật ký thay đổi |
| POST | `…/boq/paste` | Dán nhiều dòng `{categoryId, itemType, costNote? (bắt buộc nếu có giá), rows: [{name, unitName, quantity, unitCost, brand, model, origin, note}] ≤ 500}` |
| POST | `…/boq/refresh-costs` | Cập nhật giá vốn từ báo giá mới nhất cho dòng chưa duyệt lấy giá thư viện → `{checked, changed, missing}` |
| POST | `…/boq/approve` / `…/boq/unlock` | `{itemIds, note?}` / `{itemIds, reason*}`. Không duyệt dòng chưa có KL |
| POST / GET | `…/boq/revisions` / `…/boq/revisions/:no` | Lưu phiên bản `{note?}` (409 nếu BOQ vừa thay đổi) / xem snapshot |
| POST | `…/boq/from-import` | `{importBatchId, disciplineId, itemType}` – chỉ phiên đã xác nhận của cùng dự án; 409 nếu đã chuyển → `{created, withCost, categories}` |

## Dự toán & lợi nhuận (Sprint 4)

| Method | Path | Mô tả |
|---|---|---|
| GET/POST | `/tax-rates` | Danh mục thuế suất (`code, name, kind STANDARD/ZERO/EXEMPT, rate "0.08", isActive`) |
| PUT | `/tax-rates/:id` | Sửa; 409 nếu đổi loại/tỷ lệ của thuế suất đã dùng |
| GET/POST | `/norms?includeInactive=&confirmedOnly=` | Thư viện định mức |
| POST | `/norms/:id/new-version` · `/norms/:id/confirm` `{confirmedBy}` · `/norms/:id/deactivate` | Phiên bản mới (không ghi đè), xác nhận, ngừng dùng |
| GET | `/estimates` | Danh sách dự toán (số liệu hiện tại) |
| GET/POST | `/projects/:id/estimate` | Xem (toàn bộ dòng, kết quả tính, cảnh báo, phiên bản) / tạo dự toán (400 nếu chưa có BOQ, 409 nếu đã có) |
| GET | `/projects/:id/estimate/customer` | Bản khách hàng – không có giá vốn/lợi nhuận/margin |
| PUT | `/projects/:id/estimate/settings` | `{expectedVersion, targetMargin, discountRate, discountAmount, contingencyMode, contingencyRate, contingencyAmount, contingencyBase, contingencyNote, note}`; 409 khi `expectedVersion` cũ |
| POST/PUT/DELETE | `/projects/:id/estimate/costs[/:id]` | Chi phí trực tiếp ngoài BOQ / gián tiếp (xóa mềm) |
| PUT | `/projects/:id/estimate/margin-rules` | `{scope DISCIPLINE/CATEGORY, targetId, margin \| null}` |
| PUT | `/projects/:id/estimate/tax-rules` | `{scope ITEM_TYPE/DISCIPLINE/CATEGORY, targetKey, taxRateId \| null}` |
| PUT | `/projects/:id/estimate/lines` | `{boqItemId, unitSellPrice?, taxRateId?, note?}` – giá nhập tay bắt buộc `note` |
| POST/GET | `/projects/:id/estimate/revisions[/:no]` | Lưu / xem phiên bản (400 nếu còn dòng chưa có giá bán) |
| POST | `/projects/:id/estimate/approvals` | `{revisionNo, action APPROVE/REJECT, note}` – chỉ phiên bản mới nhất, REJECT bắt buộc `note` |

Tỷ lệ gửi dạng chuỗi thập phân 0–1 (`"0.2"` = 20%); tiền là chuỗi số nguyên đồng. Dashboard `/dashboard` bổ sung `finance.totalEstimateValue/totalCost/totalExpectedProfit/averageMargin/estimatesCount` và `alerts.overBudgetProjects/overBudgetList`.

## Xuất file, thông tin công ty, báo giá (Sprint 5)

| Method | Path | Mô tả |
|---|---|---|
| GET / PUT | `/settings/company` | `{company, logo}` / lưu `{name, shortName, address, taxCode, phone, email, website, bankAccount, bankName, representative, representativeTitle}` |
| POST / GET / DELETE | `/settings/company/logo` | Tải logo (multipart `file`, PNG/JPEG ≤ 2 MB) / xem / gỡ |
| POST | `/projects/:id/boq/export` | `{format: XLSX\|DOCX\|PDF}` → bản ghi xuất file |
| POST | `/projects/:id/estimate/export` | `{format, revisionNo?}` – dự toán nội bộ theo phiên bản đã lưu (mặc định bản mới nhất; 400 nếu chưa lưu) |
| GET / POST | `/quotations[?projectId=]` | Danh sách / lập báo giá `{projectId, estimateRevisionNo, title?}` – 400 nếu phiên bản chưa được duyệt nội bộ |
| GET / PUT | `/quotations/:id` | Xem / sửa (chỉ khi Nháp) `{expectedVersion, title, recipientName, recipientAddress, attentionTo, quoteDate YYYY-MM-DD, validityDays, paymentTerms, deliveryTerms, warrantyTerms, otherTerms, note}`; 409 khi `expectedVersion` cũ |
| POST | `/quotations/:id/sync` | `{expectedVersion, estimateRevisionNo}` – cập nhật dòng + tổng từ phiên bản đã duyệt khác |
| POST | `/quotations/:id/issue` · `/revise` · `/cancel` | Phát hành `{expectedVersion, note?}` (tạo L*n* bất biến) / mở bản sửa đổi / hủy `{reason}` |
| GET | `/quotations/:id/revisions/:no` | Snapshot bản phát hành |
| POST | `/quotations/:id/export` | `{format, revisionNo?}` – có `revisionNo` = bản đã phát hành; không có = bản nháp (đóng dấu BẢN NHÁP) |
| GET | `/exports?projectId=&docType=` | Nhật ký xuất file (`docType` BOQ / INTERNAL_ESTIMATE / QUOTATION) |
| GET | `/exports/:id/download` | Tải file; header `X-Content-SHA256` |

Bản ghi xuất file: `{id, docType, format, refRevisionNo, isDraft, isConfidential, fileName, sizeBytes, sha256, totals, createdAt, downloadPath}`.

## AI (Sprint 6)

API Key chỉ được gửi lên, **không bao giờ trả về**. AI chỉ được gọi từ `POST /ai/conversations/:id/messages`.

| Method | Path | Mô tả |
|---|---|---|
| GET | `/ai/providers` | `{providers: [{code, name, enabled, baseUrl, hasApiKey, apiKeyLast4, needsKey, external, monthlyTokenLimit, blockOverLimit, usedTokensThisMonth, overLimit, lastTest*, models[]}], encryptionConfigured, routing}` |
| PUT | `/ai/providers/:code` | `{enabled, baseUrl, monthlyTokenLimit, blockOverLimit}` – 400 khi bật provider cần key mà chưa có key |
| PUT / DELETE | `/ai/providers/:code/key` | Lưu `{apiKey}` (mã hóa) / xóa key (tắt provider) |
| POST | `/ai/providers/:code/test` | Gọi danh sách model → `{ok, message, models}`; lưu model mới (không gán năng lực) |
| POST | `/ai/providers/:code/models` · PUT `/ai/models/:id` | Thêm / sửa model `{modelId, displayName, supportsVision, supportsJson, supportsReasoning, contextWindow, priceInPerMTok, priceOutPerMTok, capabilityVerified, isActive}` |
| PUT | `/ai/routing` | `{primaryModelId, fallbackModelIds (≤5, khác model mặc định), visionModelId (phải có supportsVision)}` |
| GET | `/ai/usage?projectId=&status=&limit=` | `{monthStart, summary (tháng VN theo provider/trạng thái), logs}` |
| GET | `/ai/prompts` | Mẫu prompt |
| GET / POST | `/ai/conversations?projectId=` | Danh sách / tạo `{projectId, title}` |
| GET / DELETE | `/ai/conversations/:id[?confirm=true]` | Chi tiết (tin nhắn + đề xuất) / xóa mềm (bắt buộc `confirm=true`) |
| POST | `/ai/conversations/:id/messages` | `{task: CHAT\|ANALYZE\|BOQ_SUGGEST, content, attachments: [{documentId, pages?, mode: TEXT\|IMAGE}] (≤5), confirmConfidential}` → `{userMessage, assistantMessage, suggestions, attempts, warnings}`. **409** `code: CONFIDENTIAL_CONFIRM_REQUIRED` khi có tài liệu mật và provider bên ngoài mà chưa xác nhận. Lỗi AI không trả 5xx: tin nhắn trả lời có `status: ERROR` + `errorMessage` |
| GET | `/ai/suggestions?projectId=&status=` | Đề xuất BOQ |
| POST | `/ai/suggestions/:id/accept` | `{categoryId, itemType, name, description, unitName, quantity, quantityBasis}` – có khối lượng phải có cơ sở; tạo dòng BOQ Nháp `costSource NONE`, `sourceType AI_SUGGESTION`; 409 nếu đã xử lý |
| POST | `/ai/suggestions/:id/reject` | `{note}` |

## Sprint 7 – Đơn giá nhân công, phương án thiết kế, OCR

| Method | Path | Mô tả |
|---|---|---|
| GET | `/labor-rates?includeInactive=&confirmedOnly=` | Danh sách (kèm số dòng BOQ đang dùng) |
| POST | `/labor-rates` | `{code, name, trade?, unit, rate, referenceSource (bắt buộc), effectiveFrom?, scope?, note?}` – 409 nếu mã đã có |
| POST | `/labor-rates/:id/new-version` | Cùng body – phiên bản cũ ngừng dùng, bản mới chưa xác nhận |
| POST | `/labor-rates/:id/confirm` · `/deactivate` | `{confirmedBy}` / `{}` |
| GET / POST | `/projects/:id/design-options` | Danh sách / tạo thủ công `{disciplineId, title}` |
| POST | `/projects/:id/design-options/ai-draft` | `{disciplineId, title, instructions, attachments: [{documentId, pages?, mode: TEXT\|IMAGE\|OCR}], confirmConfidential}` → `{option, rejected, quantityDropped, warnings}`. 409 `CONFIDENTIAL_CONFIRM_REQUIRED`; 422 `AI_BAD_FORMAT` (không tạo phương án) |
| GET | `/projects/:id/design-options/:optionId` | Chi tiết + mọi phiên bản + lịch sử duyệt |
| PUT | `/projects/:id/design-options/:optionId` | `{expectedVersion, content, note?}` → phiên bản mới, trạng thái Chờ duyệt; 409 nếu sai version |
| POST | `…/:optionId/submit` | `{expectedVersion}` – từ AI_DRAFT/REJECTED → PENDING_REVIEW |
| POST | `…/:optionId/decision` | `{expectedVersion, decision: APPROVE\|REJECT, approverName, note (bắt buộc khi REJECT)}` – chỉ khi PENDING_REVIEW |
| POST | `…/:optionId/to-boq` | `{expectedVersion, categoryId, items: [{index, quantity\|null, quantityBasis}]}` – chỉ phiên bản đã duyệt mới nhất, nhóm đúng bộ môn, 1 lần/phiên bản (409), có khối lượng phải có cơ sở; dòng BOQ `sourceType DESIGN`, `costSource NONE` |
| DELETE | `…/:optionId?confirm=true` | Xóa mềm (bắt buộc `confirm=true`) |
| POST | `…/:optionId/export` | `{format, revisionNo?}` – thuyết minh kỹ thuật 11.1 (`TECHNICAL_PROPOSAL`) |
| POST | `/projects/:id/construction-plan/export` | `{format}` – kế hoạch thi công 11.5 (`CONSTRUCTION_PLAN`) từ các phương án đã duyệt; 400 nếu chưa có |
| POST | `/projects/:id/documents/:docId/versions/:n/ocr` | `{pages? (≤10)}` → `{version, data: {page_count, pages: [{page, text, words, low_confidence_words, mean_confidence, lang}], low_confidence_threshold}}`; 503 nếu máy chủ chưa cài Tesseract |

## Sprint 8 – Bản vẽ CAD

| Method | Path | Mô tả |
|---|---|---|
| POST | `/projects/:id/documents/:docId/versions/:n/cad-analysis` | Phân tích phiên bản bản vẽ (.dxf; .dwg khi máy chủ có công cụ chuyển đổi) → lưu và trả kết quả `{id, fileName, sourceFormat, unitName, toMeter, result: {units, layers, blocks, lengths, areas, texts, dimensions, warnings…}, boqLinks}`. 400 nếu không phải bản vẽ/file hỏng; 503 nếu DWG mà chưa có công cụ |
| GET | `/projects/:id/cad-analyses` | Danh sách kết quả (không kèm `result`, có `summary` và số dòng BOQ đã lấy) |
| GET | `/projects/:id/cad-analyses/:aid` | Chi tiết + `boqLinks` (dòng BOQ lấy từ kết quả này) |
| POST | `/projects/:id/cad-analyses/:aid/to-boq` | `{lines: [{kind: BLOCK_COUNT\|LAYER_LENGTH\|CLOSED_AREA, layer, block?, categoryId, itemType, name, unitName?, factor?, factorConfirmed, note?}], unitToMeter?, unitConfirmed}` → `{analysis, items}`. Khối lượng máy chủ tính từ kết quả đã lưu; dòng `sourceType DRAWING`, công thức `DRAWING`, `costSource NONE`, Nháp. 400: số liệu không có, trùng, nhóm không thuộc dự án, bằng 0, bản vẽ không ghi đơn vị mà chưa xác nhận hệ số |

## Sprint 9 – Đăng nhập, người dùng, sao lưu
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/auth/status` | công khai | `{ setupRequired }` – true khi chưa ai có mật khẩu |
| POST | `/auth/setup` | công khai | Tạo quản trị viên đầu tiên `{ fullName, email, password }` (409 nếu đã có); đặt cookie |
| POST | `/auth/login` | công khai | `{ email, password }` → đặt cookie; sai → 401 cùng một thông báo; khóa → 429 |
| GET | `/auth/me` | đăng nhập | Họ tên, email, vai trò, danh sách quyền, `mustChangePassword` |
| POST | `/auth/logout` | đăng nhập | Thu hồi phiên hiện tại |
| POST | `/auth/password` | đăng nhập | `{ currentPassword, newPassword }` – thu hồi các phiên khác |
| GET | `/roles` | user.manage | Vai trò + quyền |
| GET | `/users` | user.manage | Danh sách (không bao giờ trả mật khẩu/hash; có `hasPassword`) |
| POST | `/users` | user.manage | `{ email, fullName, roleCodes[], password }` – mật khẩu tạm, buộc đổi |
| PUT | `/users/:id` | user.manage | `{ fullName?, roleCodes?, isActive? }` – không tự ngừng / tự bỏ quyền quản trị; phải còn ≥ 1 quản trị viên |
| POST | `/users/:id/reset-password` | user.manage | `{ password }` – mở khóa, thu hồi phiên, buộc đổi |
| GET | `/backups` | backup.run | Cấu hình, lần tự động gần nhất, danh sách bản sao lưu (manifest) |
| POST | `/backups` | backup.run | `{ note? }` – tạo bản sao lưu (503 nếu máy chủ thiếu pg_dump) |
| POST | `/backups/:name/verify` | backup.run | Kiểm tra SHA-256, đọc thử database và file lưu trữ |
| GET | `/backups/:name/files/:file` | backup.run | Tải `database.dump` / `storage.tar.gz` (header `X-Content-SHA256`) |
| DELETE | `/backups/:name?confirm=true` | backup.run | Xóa bản sao lưu |

Phục hồi không có API – dùng `node apps/api/dist/backup/cli.js restore <tên> --yes` khi đã dừng ứng dụng.

## Sprint 10 – Nhập thư viện từ Excel

`<loại>` = `material`, `supplier` (quyền `material.read` / `material.write`), `norm`, `labor-rate` (quyền `cost.read` / `library.write`).

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/library-imports/<loại>/template` | File mẫu .xlsx (sheet Dữ liệu chỉ tiêu đề + sheet Hướng dẫn) |
| GET | `/library-imports/<loại>` | 50 phiên nhập gần nhất |
| POST | `/library-imports/<loại>/preview` | multipart: `file` (.xlsx/.xlsm ≤ 10 MB), `headerRow` (mặc định 1), `sheetName`, `mapping` (JSON `{trường: "A"}`, trống = tự nhận). Trả phiên DRAFT + `rows` (giá trị, lỗi, cảnh báo, `action` CREATE/NEW_VERSION/SKIP/ERROR, `reason`, `canForceCreate`), `summary`, `sheets`, `headers`. Thiếu cột bắt buộc → phiên CANCELLED, `summary.missingRequired`. **Không ghi vào thư viện.** |
| GET | `/library-imports/<loại>/:id` | Xem phiên |
| POST | `/library-imports/<loại>/:id/confirm` | `{ excludeRows: number[], forceCreateRows: number[] }` → ghi trong một giao dịch; 409 nếu đã xác nhận/hủy; 400 nếu không còn dòng nào hoặc chọn “vẫn tạo” cho dòng không được phép |
| POST | `/library-imports/<loại>/:id/cancel` | Hủy phiên nháp |

## Document processor (nội bộ, cổng 8001)
- `POST /excel/rows` (multipart: file, sheet, start_row, end_row?, columns?) – trả `{rows: [{row, cells: {A: {v, t: n|s|b|d|e, f, err?, noCache?}}}]}`
| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | Trạng thái + năng lực hiện có (`excel_inspect`, `pdf_text`, `pdf_render`: true; `pdf_ocr`, `image_ocr`, `ocr`: true khi có Tesseract; `dxf`: true; `dwg`: true khi có `dwg2dxf`/`ODAFileConverter`) |
| POST | `/excel/inspect` | multipart `file` (.xlsx/.xlsm) → báo cáo cấu trúc (xem DOCUMENT_PROCESSING.md) |
| POST | `/pdf/text` | multipart `file` (.pdf), `pages` "1,3" (tùy chọn) → `{page_count, pages: [{page, text, chars, has_text, width_pt, height_pt}], method, ocr: false}` |
| POST | `/pdf/render` | multipart `file`, `page`, `dpi` (mặc định 110, cạnh dài ≤ 1600 px) → `image/png` |
| POST | `/pdf/ocr` | multipart `file`, `pages` "1,2" (≤ 20) → `{page_count, pages: [{page, text, chars, words, low_confidence_words, mean_confidence, lang}], method: tesseract-ocr, ocr: true, low_confidence_threshold: 60}`; 503 khi chưa cài Tesseract |
| POST | `/image/ocr` | multipart `file` (.png/.jpg/.jpeg) → như một trang của `/pdf/ocr` |
| POST | `/cad/dxf` | multipart `file` (.dxf) → `{fileName, dxfVersion, units: {insunits, name, toMeter}, modelSpaceEntities, layers, blocks: [{block, layer, count}], lengths: [{layer, entityCount, length, lengthM, byType}], areas: [{layer, count, area, areaM2}], texts (≤ 2000), textTotal, dimensions (≤ 1000), dimensionTotal, skipped, warnings}` |
| POST | `/cad/dwg` | multipart `file` (.dwg) → chuyển DXF rồi như `/cad/dxf` + `convertedFrom`, `converter`; 503 khi chưa có công cụ |
