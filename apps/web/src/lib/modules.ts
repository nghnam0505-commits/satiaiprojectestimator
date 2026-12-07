import {
  BarChart3, Bot, Boxes, Calculator, ClipboardList, Cpu, FileSpreadsheet, FileText, FolderKanban,
  HardHat, LayoutDashboard, Layers, LineChart, Receipt, Ruler, Settings, Truck, Users,
} from 'lucide-react';

/** Sidebar theo Phần 14. `sprint` = sprint dự kiến triển khai đối với module chưa có. */
export interface NavItem { href: string; label: string; icon: typeof Bot; ready: boolean; sprint?: number }
export const NAV: readonly NavItem[] = [
  { href: '/', label: 'Tổng quan', icon: LayoutDashboard, ready: true },
  { href: '/projects', label: 'Quản lý dự án', icon: FolderKanban, ready: true },
  { href: '/customers', label: 'Khách hàng', icon: Users, ready: true },
  { href: '/ai-assistant', label: 'AI Project Assistant', icon: Bot, ready: true },
  { href: '/documents', label: 'Hồ sơ và bản vẽ', icon: FileText, ready: true },
  { href: '/design', label: 'Phương án thiết kế', icon: Layers, ready: true },
  { href: '/boq', label: 'Bóc tách BOQ', icon: ClipboardList, ready: true },
  { href: '/materials', label: 'Thư viện vật tư', icon: Boxes, ready: true },
  { href: '/norms', label: 'Thư viện định mức', icon: Ruler, ready: true },
  { href: '/labor-rates', label: 'Đơn giá nhân công', icon: HardHat, ready: true },
  { href: '/suppliers', label: 'Nhà cung cấp', icon: Truck, ready: true },
  { href: '/cost', label: 'Quản lý giá vốn', icon: FileSpreadsheet, ready: true },
  { href: '/estimates', label: 'Dự toán', icon: Calculator, ready: true },
  { href: '/profit', label: 'Phân tích lợi nhuận', icon: LineChart, ready: true },
  { href: '/quotations', label: 'Báo giá', icon: Receipt, ready: true },
  { href: '/reports', label: 'Báo cáo', icon: BarChart3, ready: true },
  { href: '/ai-config', label: 'Cấu hình AI', icon: Cpu, ready: true },
  { href: '/settings', label: 'Cài đặt hệ thống', icon: Settings, ready: true },
];

/** Module chưa triển khai (trang /modules/[slug]) – hiện tất cả module trong sidebar đã có. */
export const MODULE_INFO: Record<string, { title: string; sprint: number; scope: string[] }> = {};
