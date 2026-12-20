import { z } from 'zod';
import { normalizeVi } from './text';

/**
 * Nhập hàng loạt thư viện từ Excel (Sprint 10): vật tư, nhà cung cấp, định mức, đơn giá nhân công.
 * Quy trình: tải file → hệ thống nhận cột theo tiêu đề (có thể chọn lại) → xem trước từng dòng (lỗi, trùng, hành động)
 * → người dùng xác nhận → ghi trong MỘT giao dịch. Không bao giờ ghi đè dữ liệu có sẵn.
 */
export const LIBRARY_IMPORT_KINDS = {
  MATERIAL: 'Vật tư',
  SUPPLIER: 'Nhà cung cấp',
  NORM: 'Định mức',
  LABOR_RATE: 'Đơn giá nhân công',
} as const;
export type LibraryImportKind = keyof typeof LIBRARY_IMPORT_KINDS;

/** Đoạn đường dẫn API ↔ loại. */
export const LIBRARY_IMPORT_PATHS: Record<LibraryImportKind, string> = {
  MATERIAL: 'material',
  SUPPLIER: 'supplier',
  NORM: 'norm',
  LABOR_RATE: 'labor-rate',
};
export function libraryImportKindFromPath(p: string): LibraryImportKind | null {
  const hit = (Object.entries(LIBRARY_IMPORT_PATHS) as [LibraryImportKind, string][]).find(([, v]) => v === p);
  return hit ? hit[0] : null;
}

export interface LibraryImportField {
  key: string;
  /** Tiêu đề cột trong file mẫu */
  header: string;
  required: boolean;
  /** Mô tả trong sheet Hướng dẫn */
  help: string;
  /** Ví dụ (chỉ ghi trong sheet Hướng dẫn, không nằm trong sheet dữ liệu) */
  example: string;
  /** Các tiêu đề khác được tự nhận (đã chuẩn hóa không dấu) */
  aliases: string[];
}

const f = (key: string, header: string, required: boolean, help: string, example: string, aliases: string[] = []): LibraryImportField => ({
  key, header, required, help, example, aliases,
});

export const LIBRARY_IMPORT_FIELDS: Record<LibraryImportKind, LibraryImportField[]> = {
  MATERIAL: [
    f('code', 'Mã vật tư', false, 'Để trống → hệ thống tự sinh VT-xxxxx. Mã đã có trong thư viện → bỏ qua dòng (không ghi đè).', 'CAP-CAT6-UTP', ['ma', 'ma vt', 'ma hang', 'ma vat tu/thiet bi']),
    f('name', 'Tên vật tư', true, 'Tên vật tư / thiết bị / nhân công.', 'Cáp mạng Cat6 UTP', ['ten', 'ten vat tu thiet bi', 'ten hang', 'mo ta', 'ten hang muc', 'hang muc', 'dien giai']),
    f('unit', 'Đơn vị tính', true, 'Đơn vị chưa có trong danh mục sẽ được tạo khi xác nhận.', 'm', ['dvt', 'don vi', 'd.v.t', 'dv']),
    f('category', 'Nhóm vật tư', false, 'Mã hoặc tên nhóm đã có trong thư viện. Không khớp → để trống nhóm.', 'MANG', ['nhom', 'ma nhom', 'loai']),
    f('discipline', 'Bộ môn', false, 'Mã (NETWORK_IT, ELECTRICAL…) hoặc tên bộ môn. Để trống → lấy theo nhóm.', 'Hạ tầng mạng và CNTT', ['bo mon', 'linh vuc']),
    f('brand', 'Thương hiệu', false, 'Hãng sản xuất.', 'Commscope', ['hang', 'hang sx', 'hang san xuat', 'nhan hieu']),
    f('model', 'Model', false, 'Mã sản phẩm của hãng.', '1427254-6', ['ma san pham', 'model/ma hieu', 'ma hieu']),
    f('specification', 'Thông số kỹ thuật', false, 'Thông số, quy cách.', '4 đôi, 23AWG, vỏ PVC', ['thong so', 'quy cach', 'thong so ky thuat']),
    f('origin', 'Xuất xứ', false, 'Nước sản xuất.', 'Trung Quốc', ['xuat xu', 'nuoc san xuat']),
    f('description', 'Ghi chú', false, 'Ghi chú thêm.', '', ['ghi chu', 'mo ta them']),
  ],
  SUPPLIER: [
    f('name', 'Tên nhà cung cấp', true, 'Tên công ty / cửa hàng.', 'Công ty TNHH Thiết bị Mạng ABC', ['ten', 'ten ncc', 'ten cong ty', 'nha cung cap']),
    f('taxCode', 'Mã số thuế', false, 'MST đã có trong thư viện → bỏ qua dòng (không ghi đè).', '0312345678', ['mst', 'ma so thue']),
    f('address', 'Địa chỉ', false, '', '12 Nguyễn Văn A, Q.1, TP.HCM', ['dia chi']),
    f('phone', 'Điện thoại', false, '', '028 1234 5678', ['sdt', 'so dien thoai', 'dien thoai']),
    f('email', 'Email', false, 'Phải đúng định dạng email.', 'baogia@abc.vn', ['e-mail', 'thu dien tu']),
    f('contactName', 'Người liên hệ', false, '', 'Nguyễn Văn B', ['lien he', 'nguoi lien he']),
    f('paymentTerms', 'Điều kiện thanh toán', false, '', 'Công nợ 30 ngày', ['thanh toan', 'dieu kien thanh toan']),
    f('deliveryTerms', 'Điều kiện giao hàng', false, '', 'Giao tại công trình nội thành', ['giao hang', 'dieu kien giao hang']),
    f('warrantyTerms', 'Bảo hành', false, '', '12 tháng', ['bao hanh', 'dieu kien bao hanh']),
    f('note', 'Ghi chú', false, '', '', ['ghi chu']),
  ],
  NORM: [
    f('code', 'Mã định mức', true, 'Mã mới → tạo định mức. Mã đã có và giá trị khác → tạo PHIÊN BẢN MỚI (chưa xác nhận). Giống hệt → bỏ qua.', 'DM-CAP-DIEM', ['ma', 'ma dm']),
    f('name', 'Tên định mức', true, '', 'Cáp mạng cho 1 điểm mạng', ['ten', 'ten dinh muc', 'noi dung']),
    f('normType', 'Loại định mức', true, 'Định mức vật tư / nhân công / vật tư phụ / hao hụt / thi công (hoặc mã MATERIAL, LABOR, CONSUMABLE, WASTE, CONSTRUCTION).', 'Định mức vật tư', ['loai', 'loai dinh muc']),
    f('value', 'Giá trị', true, 'Số lớn hơn 0, tối đa 6 chữ số thập phân.', '35', ['gia tri', 'dinh muc', 'he so']),
    f('unit', 'Đơn vị kết quả', true, 'Đơn vị của giá trị (vd. m).', 'm', ['don vi', 'dvt', 'don vi ket qua']),
    f('baseUnit', 'Đơn vị cơ sở', true, 'Tính trên 1 đơn vị này (vd. điểm).', 'điểm', ['don vi co so', 'tren 1']),
    f('scope', 'Phạm vi áp dụng', false, '', 'Văn phòng, tủ rack cách xa ≤ 50 m', ['pham vi', 'ap dung']),
    f('referenceSource', 'Nguồn tham chiếu', false, 'Nguồn của định mức (khuyến nghị ghi).', 'Thống kê 5 công trình 2025', ['nguon', 'nguon tham chieu', 'can cu']),
    f('note', 'Ghi chú', false, '', '', ['ghi chu']),
  ],
  LABOR_RATE: [
    f('code', 'Mã đơn giá', true, 'Mã mới → tạo đơn giá. Mã đã có và giá trị khác → tạo PHIÊN BẢN MỚI (chưa xác nhận). Giống hệt → bỏ qua.', 'NC-KEO-CAP', ['ma', 'ma don gia']),
    f('name', 'Tên công việc', true, '', 'Kéo cáp mạng trong ống', ['ten', 'ten cong viec', 'cong viec', 'noi dung']),
    f('trade', 'Nghề / tổ đội', false, '', 'Thợ mạng', ['nghe', 'to doi', 'bac tho']),
    f('unit', 'Đơn vị tính', true, '', 'm', ['dvt', 'don vi']),
    f('rate', 'Đơn giá (VND)', true, 'Đơn giá vốn nhân công, số không âm.', '8000', ['don gia', 'don gia vnd', 'gia', 'don gia nhan cong']),
    f('referenceSource', 'Nguồn đơn giá', true, 'Bắt buộc: hợp đồng tổ đội, bảng lương nội bộ, báo giá thầu phụ…', 'Hợp đồng tổ đội số 05/2026', ['nguon', 'nguon don gia', 'can cu']),
    f('effectiveFrom', 'Hiệu lực từ', false, 'Ngày dạng dd/mm/yyyy hoặc yyyy-mm-dd, hoặc ô ngày của Excel.', '01/01/2026', ['hieu luc', 'ngay hieu luc', 'ap dung tu']),
    f('scope', 'Phạm vi áp dụng', false, '', 'Nội thành TP.HCM', ['pham vi']),
    f('note', 'Ghi chú', false, '', '', ['ghi chu']),
  ],
};

/** Tự nhận cột theo tiêu đề (không dấu, không phân biệt hoa thường). Trả về { field → cột Excel }. */
export function autoMapLibraryColumns(kind: LibraryImportKind, headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  const clean = (s: string) => normalizeVi(s).replace(/[*:()]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const field of LIBRARY_IMPORT_FIELDS[kind]) {
    const names = [clean(field.header), ...field.aliases.map(clean)];
    const hit = Object.entries(headers).find(([col, h]) => !used.has(col) && names.includes(clean(h)));
    if (hit) {
      out[field.key] = hit[0];
      used.add(hit[0]);
    }
  }
  return out;
}

export const LIBRARY_IMPORT_ACTIONS = {
  CREATE: 'Tạo mới',
  NEW_VERSION: 'Tạo phiên bản mới',
  SKIP: 'Bỏ qua',
  ERROR: 'Lỗi – không nhập',
} as const;
export type LibraryImportAction = keyof typeof LIBRARY_IMPORT_ACTIONS;

const colLetter = z.string().trim().regex(/^[A-Z]{1,3}$/, 'Cột Excel dạng A, B, …, AA');

/** Các tham số gửi kèm file khi xem trước (multipart → chuỗi). */
export const libraryImportPreviewSchema = z.object({
  sheetName: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(100).optional()),
  headerRow: z.preprocess((v) => (v === '' || v === undefined ? 1 : Number(v)), z.number().int().min(1, 'Dòng tiêu đề ≥ 1').max(1000)),
  /** JSON { field: "A" } – để trống thì hệ thống tự nhận theo tiêu đề */
  mapping: z.preprocess(
    (v) => {
      if (v === '' || v === undefined || v === null) return undefined;
      if (typeof v !== 'string') return v;
      try {
        return JSON.parse(v);
      } catch {
        return v;
      }
    },
    z.record(z.string(), colLetter).optional(),
  ),
});
export type LibraryImportPreviewInput = z.infer<typeof libraryImportPreviewSchema>;

export const libraryImportConfirmSchema = z.object({
  /** Dòng (số dòng Excel) người dùng bỏ chọn – không nhập */
  excludeRows: z.array(z.number().int().min(1)).max(20000).default([]),
  /** Dòng trùng tên với dữ liệu có sẵn mà người dùng vẫn muốn tạo mới */
  forceCreateRows: z.array(z.number().int().min(1)).max(20000).default([]),
});
export type LibraryImportConfirmInput = z.infer<typeof libraryImportConfirmSchema>;

/** Giới hạn mỗi file. */
export const LIBRARY_IMPORT_MAX_ROWS = 5000;
