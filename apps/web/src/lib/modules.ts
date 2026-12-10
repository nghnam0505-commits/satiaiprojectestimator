import type { PermissionCode } from '@sati/shared-types';
import {
  BarChart3, Bot, Boxes, Calculator, ClipboardList, Cpu, FileSpreadsheet, FileText, FolderKanban,
  DatabaseBackup, HardHat, LayoutDashboard, Layers, LineChart, Receipt, Ruler, Settings, ShieldCheck, Truck, Users,
} from 'lucide-react';

/** Sidebar theo Phần 14. `sprint` = sprint dự kiến triển khai đối với module chưa có. */
/** `perm` = quyền cần có để thấy mục (ẩn mục người dùng không có quyền; backend vẫn kiểm tra lại). */
export interface NavItem { href: string; label: string; icon: typeof Bot; ready: boolean; sprint?: number; perm?: PermissionCode }
export const NAV: readonly NavItem[] = [
  { href: '/', label: 'Tổng quan', icon: LayoutDashboard, ready: true },
  { href: '/projects', label: 'Quản lý dự án', icon: FolderKanban, ready: true, perm: 'project.read' },
  { href: '/customers', label: 'Khách hàng', icon: Users, ready: true, perm: 'customer.read' },
  { href: '/ai-assistant', label: 'AI Project Assistant', icon: Bot, ready: true, perm: 'ai.use' },
  { href: '/documents', label: 'Hồ sơ và bản vẽ', icon: FileText, ready: true, perm: 'document.read' },
  { href: '/design', label: 'Phương án thiết kế', icon: Layers, ready: true, perm: 'design.read' },
  { href: '/boq', label: 'Bóc tách BOQ', icon: ClipboardList, ready: true, perm: 'boq.read' },
  { href: '/materials', label: 'Thư viện vật tư', icon: Boxes, ready: true, perm: 'material.read' },
  { href: '/norms', label: 'Thư viện định mức', icon: Ruler, ready: true, perm: 'boq.read' },
  { href: '/labor-rates', label: 'Đơn giá nhân công', icon: HardHat, ready: true, perm: 'boq.read' },
  { href: '/suppliers', label: 'Nhà cung cấp', icon: Truck, ready: true, perm: 'material.read' },
  { href: '/cost', label: 'Quản lý giá vốn', icon: FileSpreadsheet, ready: true, perm: 'material.read' },
  { href: '/estimates', label: 'Dự toán', icon: Calculator, ready: true, perm: 'cost.read' },
  { href: '/profit', label: 'Phân tích lợi nhuận', icon: LineChart, ready: true, perm: 'cost.read' },
  { href: '/quotations', label: 'Báo giá', icon: Receipt, ready: true, perm: 'quotation.read' },
  { href: '/reports', label: 'Báo cáo', icon: BarChart3, ready: true, perm: 'cost.read' },
  { href: '/ai-config', label: 'Cấu hình AI', icon: Cpu, ready: true, perm: 'ai.configure' },
  { href: '/users', label: 'Người dùng & phân quyền', icon: ShieldCheck, ready: true, perm: 'user.manage' },
  { href: '/backups', label: 'Sao lưu dữ liệu', icon: DatabaseBackup, ready: true, perm: 'backup.run' },
  { href: '/settings', label: 'Cài đặt hệ thống', icon: Settings, ready: true },
];

/** Module chưa triển khai (trang /modules/[slug]) – hiện tất cả module trong sidebar đã có. */
export const MODULE_INFO: Record<string, { title: string; sprint: number; scope: string[] }> = {};
