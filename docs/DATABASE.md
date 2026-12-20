# Thiết kế cơ sở dữ liệu – SATI AI Project Estimator

PostgreSQL 16 · Prisma 6 · Cập nhật: 27/11/2026 (Sprint 1)

## 1. Quy tắc chung

| Quy tắc | Cách áp dụng |
|---|---|
| Khóa chính | UUID (`@db.Uuid`, sinh bởi Prisma) |
| Thời gian | `created_at`, `updated_at` kiểu `timestamptz` |
| Người thao tác | `created_by`, `updated_by` (UUID người dùng) trên bảng nghiệp vụ |
| Xóa | Soft delete bằng `deleted_at` cho dữ liệu nghiệp vụ; không xóa lịch sử giá, lịch sử dự toán |
| Tiền | `Decimal(20,4)`; đơn giá tối đa 4 chữ số thập phân; thành tiền/tổng làm tròn đến đồng (ROUND_HALF_UP) bằng `@sati/calculation-engine` |
| Tỷ lệ | `Decimal(9,6)` dạng thập phân (0.2 = 20%) |
| Khối lượng | `Decimal(18,4)` |
| Tên | Bảng/cột `snake_case` (`@@map`, `@map`), model Prisma `PascalCase` |
| Version | Thiết kế, BOQ, dự toán, báo giá có bảng revision; báo giá phát hành lưu snapshot JSON bất biến |
| Audit | `audit_logs` ghi before/after trong cùng transaction |
| Toàn vẹn | Khóa ngoại `ON DELETE RESTRICT` cho dữ liệu nghiệp vụ, `CASCADE` chỉ cho bảng con thuần kỹ thuật |

## 2. Bảng đã triển khai (migration `init_sprint0_sprint1`)

### 2.1. Nhóm quản lý
| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `users` | Người dùng | `password_hash` (null = chưa bật đăng nhập Phase 1) |
| `roles` | 7 vai trò: ADMIN, PROJECT_MANAGER, TECHNICAL_ENGINEER, ESTIMATOR, PURCHASING, ACCOUNTANT, VIEWER | seed |
| `permissions` | 18 quyền dạng `module.action` | seed |
| `role_permissions` | Quyền của vai trò | bổ sung so với danh sách gốc để chuẩn hóa N-N |
| `user_roles` | Vai trò của người dùng | |
| `customers` | Khách hàng, mã `KH-NNNN` | soft delete; không xóa được khi còn dự án |
| `contacts` | Người liên hệ của khách hàng | một người liên hệ chính / khách hàng |
| `projects` | Dự án, mã `DA-YYYY-NNNN`, đủ 17 trường Module 02, `status` enum 15 trạng thái | index: status, customer_id, created_at, deleted_at |
| `project_members` | Thành viên dự án (Phase 2 phân quyền theo dự án) | |
| `project_settings` | Thông số riêng từng dự án (key/JSON) – margin mục tiêu, dự phòng, quản lý phí… | không dùng tỷ lệ cố định cho mọi dự án |
| `project_status_history` | Lịch sử chuyển trạng thái | bổ sung |
| `code_sequences` | Bộ đếm sinh mã nguyên tử | bổ sung |

### 2.2. Nhóm tài liệu
| Bảng | Mục đích |
|---|---|
| `project_documents` | Tài liệu logic của dự án: tiêu đề, loại (8 loại), mô tả, cờ **tài liệu mật**, `current_version_no` |
| `document_versions` | Mỗi lần tải lên = 1 phiên bản: tên gốc, phần mở rộng, MIME, dung lượng, **SHA-256**, đường dẫn lưu trữ tương đối |

### 2.3. Nhóm hệ thống
| Bảng | Mục đích |
|---|---|
| `system_settings` | Cấu hình hệ thống (thông tin công ty, tiền tệ, quy tắc làm tròn) |
| `audit_logs` | Nhật ký thay đổi |

## 2b. Bảng Sprint 2 (migration `sprint2_materials_suppliers_import`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `units` | Đơn vị tính | `code` chuẩn hóa không dấu (vd. `he_thong`) – chống trùng "Cái"/"cái" |
| `unit_conversions` | Hệ số quy đổi đơn vị (chung hoặc theo vật tư) | `factor` Decimal(18,6) |
| `material_categories` | Nhóm vật tư dạng cây, gắn bộ môn | Xóa mềm |
| `material_brands` | Thương hiệu | Tên duy nhất |
| `materials` | Vật tư/thiết bị/nhân công | `code` duy nhất, `normalized_name` để tìm không dấu & phát hiện trùng, ngừng dùng thay vì xóa |
| `suppliers` | Nhà cung cấp | Mã NCC-xxxx, MST không trùng (kiểm tra ở API) |
| `material_suppliers` | Liên kết vật tư–NCC (mã hàng NCC, thời gian giao, bảo hành) | |
| `supplier_quotes` | Báo giá NCC – mỗi lần báo giá một dòng | Lưu đầu vào + `unit_cost` + `cost_breakdown`; **trigger** chỉ cho phép hủy (is_voided), cấm sửa/xóa |
| `material_price_history` | Lịch sử giá (PURCHASE / MARKET_REFERENCE / AWARDED_BID_REFERENCE / SELLING_REFERENCE) | **Trigger append-only**: cấm UPDATE/DELETE |
| `import_batches` | Phiên import (file, sha256, sheet, mapping, tùy chọn, tổng hợp, trạng thái DRAFT/CONFIRMED/CANCELLED) | Gắn dự án + phiên bản tài liệu |
| `import_rows` | Từng dòng đọc được: dữ liệu thô, đã phân tích, lỗi, cảnh báo, đối chiếu, quyết định, vật tư kết quả | Unique (batch, row) |

## 2c. Bảng Sprint 3 (migration `sprint3_boq`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `disciplines` | Bộ môn (INTERIOR, ELECTRICAL, NETWORK_IT, MEP_ELV, EQUIPMENT, OTHER + bộ môn người dùng thêm) | `code` duy nhất, seed 6 bộ môn nền |
| `boq_sheets` | Bảng BOQ của dự án (1 dự án = 1 bảng) | `version` tăng mỗi lần sửa (khóa lạc quan khi lưu phiên bản), `current_revision_no`, `next_item_no` cấp mã `BOQ-NNNN` |
| `boq_categories` | Nhóm (hạng mục) thuộc một bộ môn | Mã `BỘMÔN.NN`; xóa mềm, chặn xóa khi còn dòng |
| `boq_items` | Dòng BOQ | `item_type` 6 loại; `quantity Decimal(18,4)` **NULL = chưa xác định** (không coi là 0); `formula_type` + `formula_params` JSON + `factor Decimal(10,4)` + `factor_confirmed` + `formula_text`; `unit_cost Decimal(20,4)`, `cost_amount Decimal(22,0)` (đồng); `cost_source` NONE/LIBRARY_QUOTE/MANUAL + `supplier_quote_id` + `cost_note`; `source_type` MANUAL/EXCEL_IMPORT/DRAWING/AI_SUGGESTION; `status` DRAFT/APPROVED; xóa mềm |
| `boq_item_sources` | Truy vết nguồn khối lượng | Tài liệu + phiên bản, file, sheet/trang, layer, tham chiếu (vd. “Dòng 5 (+6)”), `import_row_id`, phương pháp, độ tin cậy, trạng thái kiểm tra |
| `boq_approvals` | Lịch sử duyệt / mở khóa (kèm lý do) | Chỉ ghi thêm |
| `boq_revisions` | Phiên bản BOQ – snapshot JSON (nhóm, dòng, nguồn, tổng) | Unique (sheet, revision_no); **trigger append-only** cấm UPDATE/DELETE |

## 2d. Bảng Sprint 4 (migration `sprint4_estimate`, `sprint4_estimate_revision_versions`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `norms` | Thư viện định mức | Unique (code, version); `value Decimal(18,6)`, `unit`/`base_unit`, `scope`, `reference_source`, `confirmed_by/at`, `is_active`. Phiên bản mới → bản cũ `is_active = false` |
| `tax_rates` | Thuế suất VAT do người dùng khai báo | `kind` STANDARD/ZERO/EXEMPT, `rate Decimal(7,6)` (NULL khi không chịu thuế); CHECK `tax_rates_kind_rate_check`; không seed |
| `estimates` | Dự toán của dự án (1–1) | `target_margin`, `discount_rate`, `discount_amount Decimal(20,0)`, dự phòng (`contingency_mode/rate/amount/base/note`), `status` DRAFT/INTERNAL_APPROVED, `approved_revision_no`, `version` (khóa lạc quan), `current_revision_no` |
| `project_costs` | Chi phí trực tiếp ngoài BOQ / gián tiếp | `kind`, `category`, `discipline_id` (chỉ trực tiếp), `mode` AMOUNT/RATE, `amount`, `rate`, `base` BOQ_DIRECT/DIRECT_TOTAL; xóa mềm |
| `margin_rules` | Margin theo bộ môn / nhóm | Unique (estimate, scope, target) |
| `estimate_tax_rules` | VAT theo loại dòng / bộ môn / nhóm | Unique (estimate, scope, target_key) |
| `estimate_items` | Ghi đè theo dòng BOQ | `unit_sell_price Decimal(20,0)` (bắt buộc `note`), `tax_rate_id` |
| `estimate_revisions` | Phiên bản dự toán – snapshot JSON + tổng (giá thành, giá bán, lợi nhuận, margin, VAT, tổng thanh toán) | Lưu `estimate_version`, `boq_version`, `boq_revision_no`; **trigger append-only** |
| `estimate_approvals` | Duyệt / không duyệt nội bộ | **Trigger append-only** |

`boq_items.norm_id` → `norms` (chỉ với công thức “Số điểm × Định mức”).

## 2e. Bảng Sprint 5 (migration `sprint5_quotation_export`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `quotation_headers` | Báo giá khách hàng | `code` BG-YYYY-NNNN (unique), `estimate_revision_id/no` (phiên bản dự toán đã duyệt), người nhận, ngày, hiệu lực, điều khoản, `status` DRAFT/ISSUED/CANCELLED, `current_revision_no`, `version` (khóa lạc quan), tổng `subtotal/discount/after_discount/vat_total/total_payment Decimal(22,0)`, `vat_by_rate` JSON |
| `quotation_items` | Dòng báo giá | Chỉ thông tin bán: tên, mô tả, hãng, model, xuất xứ, ĐVT, `quantity Decimal(18,4)`, `unit_price Decimal(20,0)`, `amount Decimal(22,0)`, thuế – **không có cột giá vốn**; CHECK không âm |
| `quotation_revisions` | Bản phát hành L1, L2… | Snapshot JSON (báo giá + thông tin công ty lúc phát hành), unique (quotation, revision_no); **trigger append-only** |
| `export_logs` | Nhật ký xuất file | `doc_type` BOQ/INTERNAL_ESTIMATE/QUOTATION, `format`, `ref_id`, `ref_revision_no`, `is_draft`, `is_confidential`, `file_name`, `storage_path`, `size_bytes`, `sha256`, `totals` JSON, `created_by`; **trigger append-only** |

Thông tin doanh nghiệp lưu ở `system_settings` khóa `company` và `company_logo` (đường dẫn, mime, SHA-256). File xuất lưu tại `storage/exports/<projectId>/`, logo tại `storage/settings/` (không ghi đè).

## 2f. Bảng Sprint 6 (migration `sprint6_ai`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `ai_providers` | 4 nhà cung cấp (GEMINI, GROQ, OLLAMA, OPENAI) | `enabled` (mặc định tắt), `base_url`, `api_key_encrypted` (`v1:iv:tag:ct`, AES-256-GCM bằng `APP_ENCRYPTION_KEY` – không bao giờ trả ra API), `api_key_last4`, `monthly_token_limit` (người dùng tự đặt, CHECK > 0), `block_over_limit`, kết quả kiểm tra kết nối gần nhất |
| `ai_models` | Model của provider | unique (provider, model_id); `supports_vision/json/reasoning` mặc định false, `capability_verified`; `price_in/out_per_mtok Decimal(12,4)` (USD/1M token, người dùng nhập); `source` PROVIDER_LIST/MANUAL |
| `ai_prompt_templates` | Mẫu prompt theo việc (CHAT, ANALYZE, BOQ_SUGGEST) | unique (code, version); v1 tạo khi khởi động nếu chưa có |
| `ai_usage_logs` | Nhật ký mọi lần gọi AI | provider, model, việc, dự án, hội thoại, SUCCESS/ERROR + mã lỗi, token vào/ra, ms, `estimated_cost Decimal(14,6)`, lần thử, có phải dự phòng; **trigger append-only** |
| `ai_conversations` | Hội thoại theo dự án | xóa mềm |
| `ai_messages` | Tin nhắn | USER/ASSISTANT, việc, nội dung, `result` JSON (kết quả có cấu trúc), `attachments` JSON (tài liệu, phiên bản, trang, chế độ chữ/ảnh), provider/model, `usage_log_id`, trạng thái OK/ERROR/PARSE_ERROR; **trigger append-only** |
| `ai_suggestions` | Đề xuất BOQ chờ duyệt | PENDING/ACCEPTED/REJECTED, `payload` JSON (không có trường giá), `boq_item_id` khi duyệt, người/thời điểm/ghi chú quyết định |

Định tuyến model lưu ở `system_settings` khóa `ai_routing` `{primaryModelId, fallbackModelIds[], visionModelId}`.

## 2g. Bảng Sprint 7 (migration `sprint7_labor_rates`, `sprint7_design_options`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `labor_rates` | Thư viện đơn giá nhân công | unique (code, version); `name`, `trade`, `unit`, `rate Decimal(20,4)` (CHECK ≥ 0), `reference_source` (bắt buộc), `effective_from`, `scope`, `confirmed_by/at`, `is_active`. **Trigger** `sati_labor_rate_guard`: chặn DELETE, chặn sửa mã/phiên bản/đơn giá/ĐVT/nguồn và sửa xác nhận đã có – đổi giá bằng phiên bản mới |
| `boq_items.labor_rate_id` | Dòng BOQ dùng đơn giá nhân công | khi `cost_source = LABOR_RATE`; `cost_note` ghi mã, phiên bản, nguồn |
| `design_options` | Phương án thiết kế theo bộ môn | `code` PA-NN unique theo dự án (bộ đếm `code_sequences`), `status` AI_DRAFT / PENDING_REVIEW / APPROVED / REJECTED, `current_revision_no` (CHECK ≥ 1), `approved_revision_no`, `transferred_revision_no`, `version` (khóa lạc quan), xóa mềm |
| `design_revisions` | Nội dung từng phiên bản | `content` JSON (tóm tắt, yêu cầu, giải pháp, hạng mục không giá, tiêu chuẩn, biện pháp, tiến độ, rủi ro, nội dung kỹ sư kiểm tra – mỗi ý có nguồn), `source` AI/USER, provider/model/`usage_log_id`, `attachments` JSON; **trigger append-only** |
| `design_approvals` | Gửi duyệt / duyệt / không duyệt / chuyển BOQ | `revision_no`, `action`, `approver_name` (người thật), `note`; **trigger append-only** |

## 2h. Bảng Sprint 8 (migration `sprint8_cad_analyses`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `cad_analyses` | Kết quả phân tích một phiên bản bản vẽ DXF/DWG | `project_id`, `document_id`, `document_version_no` (CHECK ≥ 1), `file_name`, `source_format` (DXF/DWG), `unit_name`, `to_meter Decimal(18,9)` (null = bản vẽ không ghi đơn vị; CHECK > 0), `result` JSON (layer, block, chiều dài, diện tích, chữ, kích thước, cảnh báo); **trigger append-only** – phân tích lại tạo bản ghi mới |
| `boq_item_sources.cad_analysis_id` | Dòng BOQ lấy khối lượng từ kết quả phân tích nào | FK RESTRICT; cùng với `document_id`, `document_version_no`, `file_name`, `layer`, `reference` (block/layer) |

## 2i. Bảng Sprint 9 (migration `sprint9_auth`)

| Bảng | Mục đích | Ghi chú |
|---|---|---|
| `users` (bổ sung) | Đăng nhập | `password_hash` (scrypt, định dạng `scrypt$N$r$p$salt$hash`), `failed_login_count` (CHECK ≥ 0), `locked_until`, `last_login_at`, `password_changed_at`, `must_change_password` |
| `user_sessions` | Phiên đăng nhập | `token_hash` CHAR(64) UNIQUE (SHA-256 – mã phiên gốc chỉ nằm trong cookie), `ip`, `user_agent`, `last_seen_at`, `expires_at`, `revoked_at` |
| `roles`, `permissions`, `role_permissions`, `user_roles` | Phân quyền | Đã có từ S1; seed đồng bộ 7 vai trò × 31 quyền (định nghĩa trong `packages/shared-types/src/auth.ts`) |

Sao lưu không dùng bảng: mỗi bản là một thư mục trong `BACKUP_ROOT` có `manifest.json` (SHA-256 từng file, số bản ghi, migration); nhật ký tạo/kiểm tra/xóa ghi vào `audit_logs` (`entity_type = backup`).

## 2j. Bảng Sprint 9b–10

- Migration `sprint9b_anthropic_provider`: thêm `ANTHROPIC` vào enum `AiProviderCode`.
- Migration `sprint10_library_imports`: bảng `library_import_batches` (loại MATERIAL/SUPPLIER/NORM/LABOR_RATE, trạng thái DRAFT/CONFIRMED/CANCELLED, tên file, SHA-256, sheet, dòng tiêu đề, mapping cột, các dòng xem trước dạng JSON, tóm tắt, kết quả sau xác nhận, người tạo/xác nhận). Bản ghi thư viện tạo ra ghi nhật ký `audit_logs` kèm nguồn “Nhập Excel <file> / sheet / dòng” và `libraryImportId`.

## 3. Thiết kế các nhóm bảng cho sprint sau

Các bảng dưới đây đã được thiết kế, sẽ tạo bằng migration ở sprint tương ứng (không tạo sớm để tránh schema chưa được kiểm thử).

### 3.1. Tài liệu nâng cao (Sprint 6–7)
- `document_pages` (document_version_id, page_no, width, height, image_path, text_content)
- `document_extractions` (document_version_id, kind: TEXT|TABLE|DIMENSION|CAD_OBJECT|BOQ_ROW, payload JSON, method, confidence `Decimal(5,4)`, verification_status: UNVERIFIED|VERIFIED|REJECTED)
- `drawing_layers` (document_version_id, name, color, object_count)
- `drawing_objects` (layer_id, type: LINE|POLYLINE|BLOCK|TEXT|DIMENSION, geometry JSON, block_name, text, measured_value, unit)
- `extraction_sources` – **truy xuất nguồn gốc** dùng chung: file, phiên bản, trang/sheet, layer, vùng tham chiếu (bbox/cell range), phương pháp, độ tin cậy, trạng thái xác minh.

### 3.2. Thiết kế (Sprint 6)
- `disciplines` (code: INTERIOR, ELECTRICAL, NETWORK, MEP_ELV, EQUIPMENT, …; cho phép thêm mới)
- `design_options` (project_id, discipline_id, title, status: AI_DRAFT|PENDING_REVIEW|APPROVED|REJECTED|REVISED, current_revision)
- `design_revisions` (option_id, revision_no, content JSON, source: AI|USER, ai_task_id)
- `design_items`, `technical_notes`, `design_approvals` (approver, decision, note, at)

### 3.3. BOQ (Sprint 3 – đã triển khai, xem §2c; phần còn lại ở S4)
- Còn lại: thư viện định mức `norms`, `norm_items` (S4); liên kết `extraction_sources` khi có bóc tách PDF/CAD (S6–S7).
- Thiết kế ban đầu (tham khảo):
- `boq_sheets` (project_id, name, status, current_revision)
- `boq_categories` (sheet_id, parent_id, discipline_id, code, name, sort_order) – cây Bộ môn → Nhóm → Hạng mục
- `boq_items`: boq_code, project_id, discipline_id, category_id, material_id, item_type (MATERIAL|EQUIPMENT|LABOR|CONSUMABLE|SERVICE|WORK_PACKAGE), name, spec, brand, model, origin, unit_id, quantity `Decimal(18,4)`, formula_id, unit_cost `Decimal(20,4)`, cost_amount `Decimal(20,4)`, data_source, note, approval_status, locked
- `boq_formulas` (type: LxW|LxWxH|QTY_x_POSITIONS|POINTS_x_NORM|DRAWING|MANUAL, inputs JSON, contingency_factor nullable + confirmed_by – **hệ số dự phòng phải được người dùng xác nhận**)
- `boq_item_sources` → `extraction_sources`
- `boq_revisions` (snapshot JSON), `boq_approvals`
- Thư viện định mức: `norms` (code, name, unit, version, scope, reference_source, confirmed_by), `norm_items`

### 3.4. Vật tư (Sprint 2)
- `material_categories` (cây), `materials` (code, name, category, discipline, brand, model, spec, origin, unit, description, image_path, is_active)
- `material_brands`, `suppliers`, `material_suppliers`
- `supplier_quotes` (supplier, material, purchase_price, tax_rate, shipping_cost, discount, **landed_cost** tính bằng engine, quote_date, valid_until, file_document_id, cost_basis: EX_VAT|INC_VAT|DELIVERED_SITE|WAREHOUSE|WITH_SHIPPING)
- `material_price_history` – **chỉ INSERT**, không UPDATE/DELETE (trigger chặn ở database)
- `units`, `unit_conversions`
- Import Excel: `import_batches` (file, sheet, header_row, column_mapping JSON, status), `import_rows` (raw JSON, parsed JSON, errors JSON, decision)

### 3.5. Chi phí (Sprint 4 – phần lớn đã triển khai ở §2d; còn `labor_rates`, `labor_items` ở S6)
- `cost_categories` (DIRECT|INDIRECT + nhóm con), `project_costs` (project, category, amount, basis, note)
- `labor_rates`, `labor_items`, `cost_allocations`
- `contingency_settings` (project, mode: RATE|AMOUNT, rate, base: DIRECT|DIRECT_AND_INDIRECT, amount, basis_note)
- `tax_rates` (code, rate `Decimal(9,6)`, applies_to, is_taxable) – **không hardcode 8%/10%**
- `project_cost_summaries` (snapshot tổng hợp theo lần tính)

### 3.6. Tài chính (Sprint 4–5)
- `estimate_revisions`, `estimate_items`
- `profit_settings` (project, method: MARGIN, target_margin, per-discipline/per-category override)
- `discount_settings`
- `quotation_headers`, `quotation_items` (**không có cột giá vốn**), `quotation_revisions` (snapshot JSON bất biến khi phát hành)

### 3.7. AI (Sprint 6)
- `ai_providers` (code, enabled, **api_key_encrypted** AES-256-GCM bằng `APP_ENCRYPTION_KEY`, key_last4), `ai_models` (capabilities: text/vision/file/reasoning, context_window, price_in/out), `ai_tasks`, `ai_conversations`, `ai_messages` (role, content, **content_origin**: EXTRACTED|INFERRED|USER_INPUT|UNVERIFIED), `ai_usage_logs` (tokens, cost estimate, error), `ai_prompt_templates`

### 3.8. Hệ thống (Sprint 5, 8)
- `approval_logs`, `export_logs` (loại tài liệu, file, checksum, người xuất), `backup_logs`

## 4. Sơ đồ quan hệ (Sprint 1)

```
customers 1──n contacts
customers 1──n projects n──1 contacts (người liên hệ của dự án)
projects  1──n project_status_history
projects  1──n project_documents 1──n document_versions
projects  1──n project_settings
projects  n──n users (project_members)
users     n──n roles (user_roles) n──n permissions (role_permissions)
```

## 5. Migration và seed

- Tạo/áp dụng migration khi phát triển: `pnpm db:migrate`
- Áp dụng trên máy chạy thật / Docker: `pnpm db:deploy` (container API tự chạy khi khởi động)
- Seed dữ liệu nền (vai trò, quyền, người dùng mặc định, tên công ty, cấu hình tiền tệ): `pnpm db:seed` – chạy lại nhiều lần an toàn. **Seed không tạo dự án, khách hàng hay giá giả.**
