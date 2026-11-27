# Đặc tả REST API (Sprint 1)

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

## Document processor (nội bộ, cổng 8001)
| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | Trạng thái + năng lực hiện có (`excel_inspect: true`, pdf/dxf/dwg/ocr: false) |
| POST | `/excel/inspect` | multipart `file` (.xlsx/.xlsm) → báo cáo cấu trúc (xem DOCUMENT_PROCESSING.md) |
