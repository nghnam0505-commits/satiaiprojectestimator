import { z } from 'zod';

/** Danh sách quyền (Sprint 9). Mã quyền dùng chung cho backend (kiểm tra) và giao diện (ẩn/hiện). */
export const PERMISSION_LABELS = {
  'project.read': 'Xem dự án',
  'project.write': 'Tạo/sửa dự án',
  'project.status': 'Đổi trạng thái dự án',
  'project.delete': 'Xóa dự án',
  'customer.read': 'Xem khách hàng',
  'customer.write': 'Tạo/sửa khách hàng',
  'customer.delete': 'Xóa khách hàng',
  'document.read': 'Xem/tải hồ sơ, phân tích bản vẽ',
  'document.write': 'Tải lên hồ sơ',
  'document.delete': 'Xóa hồ sơ',
  'material.read': 'Xem vật tư, nhà cung cấp, báo giá NCC',
  'material.write': 'Sửa vật tư, nhà cung cấp, nhập báo giá NCC, import Excel',
  'library.write': 'Sửa định mức, đơn giá nhân công, thuế suất',
  'library.confirm': 'Xác nhận định mức, đơn giá nhân công',
  'boq.read': 'Xem BOQ (có giá vốn)',
  'boq.write': 'Sửa BOQ',
  'boq.approve': 'Duyệt / mở khóa dòng BOQ',
  'design.read': 'Xem phương án thiết kế',
  'design.write': 'Soạn/sửa phương án thiết kế',
  'design.approve': 'Duyệt phương án thiết kế',
  'cost.read': 'Xem dự toán nội bộ, giá thành, lợi nhuận',
  'cost.write': 'Sửa dự toán (chi phí, margin, VAT)',
  'estimate.approve': 'Duyệt dự toán nội bộ',
  'quotation.read': 'Xem báo giá khách hàng',
  'quotation.write': 'Lập/sửa báo giá nháp',
  'quotation.issue': 'Phát hành / sửa đổi / hủy báo giá',
  'ai.use': 'Dùng trợ lý AI',
  'ai.configure': 'Cấu hình AI (API Key, model)',
  'system.configure': 'Cài đặt hệ thống, thông tin công ty',
  'user.manage': 'Quản lý người dùng và phân quyền',
  'backup.run': 'Sao lưu / phục hồi dữ liệu',
} as const;
export type PermissionCode = keyof typeof PERMISSION_LABELS;
export const PERMISSIONS = Object.keys(PERMISSION_LABELS) as PermissionCode[];

const ALL_BUT = (...ex: PermissionCode[]) => PERMISSIONS.filter((p) => !ex.includes(p));

/** Vai trò hệ thống và quyền mặc định (seed đồng bộ lại mỗi lần chạy). */
export const SYSTEM_ROLES: { code: string; name: string; permissions: PermissionCode[] }[] = [
  { code: 'ADMIN', name: 'Quản trị hệ thống', permissions: PERMISSIONS },
  { code: 'PROJECT_MANAGER', name: 'Quản lý dự án', permissions: ALL_BUT('system.configure', 'ai.configure', 'backup.run', 'user.manage') },
  {
    code: 'TECHNICAL_ENGINEER', name: 'Kỹ sư kỹ thuật',
    permissions: ['project.read', 'customer.read', 'document.read', 'document.write', 'material.read', 'boq.read', 'boq.write', 'design.read', 'design.write', 'ai.use'],
  },
  {
    code: 'ESTIMATOR', name: 'Dự toán viên',
    permissions: ['project.read', 'project.write', 'project.status', 'customer.read', 'customer.write', 'document.read', 'document.write', 'material.read', 'material.write',
      'library.write', 'boq.read', 'boq.write', 'design.read', 'cost.read', 'cost.write', 'quotation.read', 'quotation.write', 'ai.use'],
  },
  { code: 'PURCHASING', name: 'Mua hàng', permissions: ['project.read', 'document.read', 'material.read', 'material.write', 'boq.read'] },
  { code: 'ACCOUNTANT', name: 'Kế toán', permissions: ['project.read', 'customer.read', 'material.read', 'boq.read', 'cost.read', 'quotation.read'] },
  { code: 'VIEWER', name: 'Chỉ xem', permissions: ['project.read', 'customer.read', 'document.read', 'design.read'] },
];

export const PASSWORD_MIN = 10;
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Mật khẩu tối thiểu ${PASSWORD_MIN} ký tự`)
  .max(200)
  .refine((p) => /[A-Za-zÀ-ỹ]/.test(p) && /\d/.test(p), 'Mật khẩu phải có cả chữ và số');

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
  password: z.string().min(1, 'Nhập mật khẩu').max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const setupSchema = z.object({
  fullName: z.string().trim().min(2, 'Nhập họ tên').max(150),
  email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
  password: passwordSchema,
});
export type SetupInput = z.infer<typeof setupSchema>;

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, 'Nhập mật khẩu hiện tại'), newPassword: passwordSchema })
  .refine((d) => d.currentPassword !== d.newPassword, { message: 'Mật khẩu mới phải khác mật khẩu cũ', path: ['newPassword'] });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const userCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
  fullName: z.string().trim().min(2, 'Nhập họ tên').max(150),
  roleCodes: z.array(z.string().min(1)).min(1, 'Chọn ít nhất một vai trò'),
  /** Mật khẩu tạm – người dùng phải đổi ở lần đăng nhập đầu */
  password: passwordSchema,
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  roleCodes: z.array(z.string().min(1)).min(1, 'Chọn ít nhất một vai trò').optional(),
  isActive: z.boolean().optional(),
});
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const resetPasswordSchema = z.object({ password: passwordSchema });

export interface AuthMe {
  id: string;
  email: string;
  fullName: string;
  roles: { code: string; name: string }[];
  permissions: PermissionCode[];
  mustChangePassword: boolean;
}

export function hasPermission(me: Pick<AuthMe, 'permissions'> | null | undefined, ...perms: PermissionCode[]): boolean {
  return !!me && perms.every((p) => me.permissions.includes(p));
}
