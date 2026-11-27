import {
  BarChart3, Bot, Boxes, Calculator, ClipboardList, Cpu, FileSpreadsheet, FileText, FolderKanban,
  LayoutDashboard, Layers, LineChart, Receipt, Settings, Truck, Users,
} from 'lucide-react';

/** Sidebar theo Phần 14. `sprint` = sprint dự kiến triển khai đối với module chưa có. */
export const NAV = [
  { href: '/', label: 'Tổng quan', icon: LayoutDashboard, ready: true },
  { href: '/projects', label: 'Quản lý dự án', icon: FolderKanban, ready: true },
  { href: '/customers', label: 'Khách hàng', icon: Users, ready: true },
  { href: '/modules/ai-assistant', label: 'AI Project Assistant', icon: Bot, ready: false, sprint: 6 },
  { href: '/documents', label: 'Hồ sơ và bản vẽ', icon: FileText, ready: true },
  { href: '/modules/design', label: 'Phương án thiết kế', icon: Layers, ready: false, sprint: 6 },
  { href: '/modules/boq', label: 'Bóc tách BOQ', icon: ClipboardList, ready: false, sprint: 3 },
  { href: '/modules/materials', label: 'Thư viện vật tư', icon: Boxes, ready: false, sprint: 2 },
  { href: '/modules/suppliers', label: 'Nhà cung cấp', icon: Truck, ready: false, sprint: 2 },
  { href: '/modules/cost', label: 'Quản lý giá vốn', icon: FileSpreadsheet, ready: false, sprint: 2 },
  { href: '/modules/estimate', label: 'Dự toán', icon: Calculator, ready: false, sprint: 4 },
  { href: '/modules/profit', label: 'Phân tích lợi nhuận', icon: LineChart, ready: false, sprint: 4 },
  { href: '/modules/quotation', label: 'Báo giá', icon: Receipt, ready: false, sprint: 5 },
  { href: '/modules/reports', label: 'Báo cáo', icon: BarChart3, ready: false, sprint: 5 },
  { href: '/modules/ai-config', label: 'Cấu hình AI', icon: Cpu, ready: false, sprint: 6 },
  { href: '/settings', label: 'Cài đặt hệ thống', icon: Settings, ready: true },
] as const;

export const MODULE_INFO: Record<string, { title: string; sprint: number; scope: string[] }> = {
  'ai-assistant': { title: 'AI Project Assistant', sprint: 6, scope: ['Hội thoại AI theo dự án', 'Tóm tắt yêu cầu, phát hiện thông tin thiếu', 'Phân biệt dữ liệu trích xuất / suy luận / người dùng nhập'] },
  design: { title: 'Phương án thiết kế', sprint: 6, scope: ['Nội thất, Điện, Mạng, M&E/ELV', 'Trạng thái AI Draft → Approved', 'Chỉ phương án đã duyệt mới chuyển thành BOQ'] },
  boq: { title: 'Bóc tách BOQ', sprint: 3, scope: ['Cấu trúc Dự án → Bộ môn → Nhóm → Hạng mục', 'Công thức khối lượng có lưu thông số', 'Revision và khóa dòng đã duyệt'] },
  materials: { title: 'Thư viện vật tư', sprint: 2, scope: ['Danh mục vật tư, thương hiệu, model', 'Import Excel có mapping cột và kiểm tra lỗi'] },
  suppliers: { title: 'Nhà cung cấp', sprint: 2, scope: ['Danh mục nhà cung cấp', 'So sánh báo giá nhà cung cấp'] },
  cost: { title: 'Quản lý giá vốn', sprint: 2, scope: ['Nhiều báo giá cho mỗi vật tư', 'Lịch sử giá không ghi đè', 'Phương pháp tính giá vốn rõ cấu phần'] },
  estimate: { title: 'Dự toán', sprint: 4, scope: ['Chi phí trực tiếp, gián tiếp, dự phòng', 'Dự toán nội bộ (bảo mật)'] },
  profit: { title: 'Phân tích lợi nhuận', sprint: 4, scope: ['Margin S = C / (1 − M)', 'Cảnh báo margin thực tế thấp hơn mục tiêu', 'VAT cấu hình theo dòng/nhóm'] },
  quotation: { title: 'Báo giá', sprint: 5, scope: ['Báo giá khách hàng không chứa giá vốn', 'Xuất XLSX/DOCX/PDF theo mẫu SatiGroup'] },
  reports: { title: 'Báo cáo', sprint: 5, scope: ['Báo cáo nội bộ và báo cáo khách hàng tách biệt'] },
  'ai-config': { title: 'Cấu hình AI', sprint: 6, scope: ['Gemini, Groq, Ollama, OpenAI', 'API Key mã hóa ở backend', 'Theo dõi token và lỗi'] },
};
