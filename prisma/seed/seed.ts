/**
 * Seed dữ liệu NỀN của hệ thống (vai trò, quyền, người dùng mặc định, cấu hình công ty).
 * KHÔNG tạo dự án, khách hàng, vật tư hay giá giả. Chạy lại nhiều lần an toàn (idempotent).
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const ROLES = [
  { code: 'ADMIN', name: 'Quản trị hệ thống' },
  { code: 'PROJECT_MANAGER', name: 'Quản lý dự án' },
  { code: 'TECHNICAL_ENGINEER', name: 'Kỹ sư kỹ thuật' },
  { code: 'ESTIMATOR', name: 'Dự toán viên' },
  { code: 'PURCHASING', name: 'Mua hàng' },
  { code: 'ACCOUNTANT', name: 'Kế toán' },
  { code: 'VIEWER', name: 'Chỉ xem' },
];

const PERMISSIONS = [
  'project.read', 'project.write', 'project.delete', 'project.status',
  'customer.read', 'customer.write', 'customer.delete',
  'document.read', 'document.write', 'document.delete',
  'cost.read', 'cost.write', 'quotation.read', 'quotation.write',
  'ai.use', 'ai.configure', 'system.configure', 'backup.run',
];

const ROLE_PERMS: Record<string, string[] | '*'> = {
  ADMIN: '*',
  PROJECT_MANAGER: PERMISSIONS.filter((p) => !p.startsWith('system.') && p !== 'ai.configure' && p !== 'backup.run'),
  TECHNICAL_ENGINEER: ['project.read', 'customer.read', 'document.read', 'document.write', 'ai.use'],
  ESTIMATOR: ['project.read', 'customer.read', 'document.read', 'document.write', 'cost.read', 'cost.write', 'quotation.read', 'quotation.write', 'ai.use'],
  PURCHASING: ['project.read', 'document.read', 'cost.read', 'cost.write'],
  ACCOUNTANT: ['project.read', 'customer.read', 'cost.read', 'quotation.read'],
  VIEWER: ['project.read', 'customer.read', 'document.read'],
};

async function main() {
  for (const code of PERMISSIONS) {
    await prisma.permission.upsert({ where: { code }, update: {}, create: { code } });
  }
  const perms = await prisma.permission.findMany();
  for (const r of ROLES) {
    const role = await prisma.role.upsert({ where: { code: r.code }, update: { name: r.name }, create: r });
    const codes = ROLE_PERMS[r.code] === '*' ? PERMISSIONS : (ROLE_PERMS[r.code] as string[]);
    for (const p of perms.filter((x) => codes.includes(x.code))) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: p.id } },
        update: {},
        create: { roleId: role.id, permissionId: p.id },
      });
    }
  }
  const email = process.env.DEFAULT_USER_EMAIL || 'admin@satigroup.local';
  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, fullName: 'Quản trị viên' },
  });
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: adminRole.id } },
    update: {},
    create: { userId: admin.id, roleId: adminRole.id },
  });
  await prisma.systemSetting.upsert({
    where: { key: 'company' },
    update: {},
    create: {
      key: 'company',
      // Chỉ tên công ty đã được xác nhận; các trường khác để trống cho người dùng nhập.
      value: { name: 'Công ty Cổ phần SatiGroup', shortName: 'SatiGroup', taxCode: null, address: null, phone: null, email: null, logoPath: null },
    },
  });
  await prisma.systemSetting.upsert({
    where: { key: 'currency' },
    update: {},
    create: { key: 'currency', value: { code: 'VND', moneyDecimals: 0, rounding: 'ROUND_HALF_UP' } },
  });
  // Đơn vị tính thông dụng (dữ liệu danh mục, không phải giá). Mã = tên chuẩn hóa không dấu.
  const UNITS = ['Cái', 'Bộ', 'Chiếc', 'Mét', 'm2', 'm3', 'Kg', 'Tấn', 'Cuộn', 'Thùng', 'Hộp', 'Gói', 'Lô', 'Hệ thống', 'Công', 'Ngày công', 'Tháng', 'Điểm', 'Lít', 'Tấm', 'Cây', 'Sợi', 'Phòng', 'Trọn gói'];
  for (const name of UNITS) {
    const code = normalizeCode(name);
    await prisma.unit.upsert({ where: { code }, update: {}, create: { code, name } });
  }
  // Nhóm vật tư cấp 1 theo bộ môn (Phần 2.1) – người dùng thêm nhóm con trong ứng dụng.
  const CATEGORIES = [
    ['NT', 'Xây dựng và nội thất', 'INTERIOR'], ['DIEN', 'Hệ thống điện', 'ELECTRICAL'],
    ['MANG', 'Hạ tầng mạng và CNTT', 'NETWORK_IT'], ['ELV', 'Hệ thống M&E và ELV', 'MEP_ELV'],
    ['TB', 'Cung cấp thiết bị', 'EQUIPMENT'], ['NC', 'Nhân công', 'LABOR'],
  ];
  for (const [code, name, disciplineCode] of CATEGORIES) {
    await prisma.materialCategory.upsert({ where: { code }, update: {}, create: { code, name, disciplineCode } });
  }
  // Bộ môn BOQ (Phần 2.1, 5) – người dùng thêm bộ môn mới trong ứng dụng.
  const DISCIPLINE_SEED = [
    ['INTERIOR', 'Xây dựng và nội thất'], ['ELECTRICAL', 'Hệ thống điện'], ['NETWORK_IT', 'Hạ tầng mạng và CNTT'],
    ['MEP_ELV', 'Hệ thống M&E và ELV'], ['EQUIPMENT', 'Cung cấp thiết bị'], ['OTHER', 'Khác'],
  ];
  for (const [i, [code, name]] of DISCIPLINE_SEED.entries()) {
    await prisma.discipline.upsert({ where: { code }, update: {}, create: { code, name, sortOrder: (i + 1) * 10 } });
  }
  console.log(`Seed hoàn tất: ${ROLES.length} vai trò, ${PERMISSIONS.length} quyền, người dùng ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

function normalizeCode(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, '_');
}
