/**
 * Kiểm thử thao tác thực tế trên trình duyệt (UI smoke test) – Sprint 1 → Sprint 9.
 * Sprint 9: cần đăng nhập. Nếu hệ thống chưa có quản trị viên, test tạo quản trị viên đầu tiên qua giao diện bằng
 * SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD (mặc định admin@satigroup.local / SmokeTest2026); nếu đã có, đăng nhập bằng chúng.
 * Yêu cầu: API (4000), Web (3000) đang chạy, có Chrome/Chromium.
 * Sprint 6 cần máy chủ AI GIẢ LẬP: node ../api/test/ai-stub-server.js 18766 (AI_STUB_URL, mặc định http://127.0.0.1:18766)
 * và API có APP_ENCRYPTION_KEY. Bước AI tự trả cấu hình Groq/định tuyến về trạng thái ban đầu sau khi chạy.
 * Chạy: CHROME_PATH=/usr/bin/google-chrome node e2e/smoke.mjs [thư-mục-ảnh]
 * Lưu ý: test TẠO dữ liệu thật trong database đang kết nối (tên có tiền tố "[KIỂM THỬ]").
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const ExcelJS = createRequire(new URL('../../api/package.json', import.meta.url))('exceljs');

const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:4000/api';
const AI_STUB = process.env.AI_STUB_URL ?? 'http://127.0.0.1:18766';
const AI_STUB_KEY = 'sk-stub-key-0001';
const ADMIN_EMAIL = process.env.SMOKE_ADMIN_EMAIL ?? 'admin@satigroup.local';
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD ?? 'SmokeTest2026';
/** Cookie phiên đăng nhập (lấy từ trình duyệt sau khi đăng nhập) – dùng cho các lệnh gọi API chuẩn bị dữ liệu. */
let sessionCookie = '';
const authHeaders = (h = {}) => (sessionCookie ? { ...h, Cookie: sessionCookie } : h);
/** 401 là hợp lệ khi chưa đăng nhập / đăng nhập sai / sau khi đăng xuất. */
let allow401 = true;
/** PDF tối thiểu (chữ Helvetica) – mỗi phần tử là một trang. */
function makePdf(pages) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  pages.forEach((text, i) => {
    const id = 4 + i * 2;
    kids.push(`${id} 0 R`);
    const stream = text ? `BT /F1 14 Tf 72 760 Td (${text}) Tj ET` : '';
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((b, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
/** Gọi API trực tiếp – chỉ dùng để CHUẨN BỊ dữ liệu cho bước giao diện (dự án có dự toán đủ dữ liệu). */
const call = async (method, path, body) => {
  const r = await fetch(`${API}${path}`, { method, headers: authHeaders(body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status}: ${text}`);
  return text ? JSON.parse(text) : null;
};
/** Bấm nút xuất và chờ trình duyệt tải file; trả về nội dung file. */
const expectDownload = async (click, ext) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), click()]);
  const name = dl.suggestedFilename();
  if (!name.endsWith(`.${ext}`)) throw new Error(`Tên file tải về không đúng định dạng: ${name}`);
  const buf = readFileSync(await dl.path());
  if (buf.length < 1000) throw new Error(`File ${name} quá nhỏ (${buf.length} byte)`);
  const magic = ext === 'pdf' ? '%PDF' : 'PK';
  if (buf.subarray(0, magic.length).toString('latin1') !== magic) throw new Error(`File ${name} không phải ${ext}`);
  return { name, buf };
};
/** Chọn option của <select> theo một phần chữ hiển thị. */
const selectByText = async (select, text) => {
  const value = await select.locator('option', { hasText: text }).first().getAttribute('value');
  if (value === null) throw new Error(`Không thấy lựa chọn “${text}”`);
  await select.selectOption(value);
};
const shots = process.argv[2] ?? join(tmpdir(), 'sati-ui-shots');
mkdirSync(shots, { recursive: true });
const stamp = Date.now().toString().slice(-6);
const results = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(['✓', name]);
  } catch (e) {
    results.push(['✗', name, e.message.split('\n')[0]]);
    throw e;
  }
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
const consoleErrors = [];
// Ngoại lệ duy nhất: GET /projects/:id/boq (hoặc /estimate) trả 404 khi dự án CHƯA có BOQ/dự toán (trạng thái hợp lệ, trang hiển thị nút “Tạo …”).
const expected404 = (url) => /\/api\/projects\/[0-9a-f-]+\/(boq|estimate)$/.test(url);
// Ngoại lệ Sprint 6: gửi tài liệu MẬT lần đầu trả 409 (yêu cầu xác nhận) – giao diện hiện hộp thoại xác nhận.
// Sprint 7: AI soạn nháp phương án với tài liệu mật cũng trả 409 lần đầu.
const expected409 = (url) => /\/api\/ai\/conversations\/[0-9a-f-]+\/messages$/.test(url) || /\/api\/projects\/[0-9a-f-]+\/design-options\/ai-draft$/.test(url);
const expectedErr = (url, status) => (allow401 && (status === undefined || status === 401) && /\/api\/auth\/(me|login)$/.test(url)) || (status === undefined || status === 404 ? expected404(url) : false) || ((status === undefined || status === 409) && expected409(url));
page.on('console', (m) => m.type() === 'error' && !expectedErr(m.location().url) && consoleErrors.push(m.text() + ' @ ' + m.location().url));
page.on('response', (r) => r.status() >= 400 && !expectedErr(r.url(), r.status()) && consoleErrors.push(`HTTP ${r.status()} ${r.url()}`));

try {
  await step('Chưa đăng nhập → chuyển về trang đăng nhập', async () => {
    await page.goto(`${BASE}/projects`);
    await page.waitForURL(/\/login\?next=%2Fprojects/);
  });

  await step('Đăng nhập (hoặc tạo quản trị viên đầu tiên); sai mật khẩu bị từ chối', async () => {
    const { setupRequired } = await call('GET', '/auth/status');
    if (setupRequired) {
      await page.getByText('Thiết lập lần đầu').waitFor();
      await page.locator('input[name="fullName"]').fill('Quản trị hệ thống');
      await page.locator('input[name="email"]').fill(ADMIN_EMAIL);
      await page.locator('input[name="password"]').fill('ngan');
      await page.getByRole('button', { name: 'Tạo tài khoản quản trị' }).click();
      await page.getByText('Mật khẩu tối thiểu').waitFor(); // kiểm tra phía trình duyệt
      await page.locator('input[name="password"]').fill(ADMIN_PASSWORD);
      await page.locator('input[name="confirm"]').fill(ADMIN_PASSWORD);
      await page.screenshot({ path: join(shots, '00-thiet-lap-quan-tri.png') });
      await page.getByRole('button', { name: 'Tạo tài khoản quản trị' }).click();
    } else {
      await page.locator('input[name="email"]').fill(ADMIN_EMAIL);
      await page.locator('input[name="password"]').fill(ADMIN_PASSWORD + 'sai');
      await page.getByRole('button', { name: 'Đăng nhập' }).click();
      await page.getByText('Email hoặc mật khẩu không đúng').waitFor();
      await page.screenshot({ path: join(shots, '00-dang-nhap.png') });
      await page.locator('input[name="password"]').fill(ADMIN_PASSWORD);
      await page.getByRole('button', { name: 'Đăng nhập' }).click();
    }
    await page.waitForURL(`${BASE}/projects`);
    const c = (await page.context().cookies()).find((x) => x.name === 'sati_session');
    if (!c?.httpOnly) throw new Error('Không có cookie phiên HttpOnly');
    sessionCookie = `${c.name}=${c.value}`;
    if (await page.evaluate(() => document.cookie.includes('sati_session'))) throw new Error('JavaScript đọc được cookie phiên');
    allow401 = false;
  });

  await step('Mở trang Tổng quan', async () => {
    await page.goto(BASE);
    await page.getByRole('heading', { name: 'Tổng quan' }).waitFor();
    await page.getByText('Tổng số dự án').waitFor();
    await page.screenshot({ path: join(shots, '01-tong-quan.png'), fullPage: true });
  });

  const customerName = `[KIỂM THỬ] Công ty TNHH Thử nghiệm ${stamp}`;
  await step('Tạo khách hàng qua form', async () => {
    await page.getByRole('link', { name: 'Khách hàng' }).click();
    await page.getByRole('button', { name: '+ Thêm khách hàng' }).click();
    await page.getByLabel('Thêm khách hàng').getByRole('textbox').first().fill(customerName);
    await page.getByRole('button', { name: 'Lưu' }).click();
    await page.getByRole('heading', { name: customerName }).waitFor();
  });

  await step('Thêm người liên hệ', async () => {
    await page.getByRole('button', { name: '+ Thêm' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('textbox').first().fill('Trần Thị Kiểm Thử');
    await dlg.getByRole('checkbox').check();
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await page.getByRole('cell', { name: /Trần Thị Kiểm Thử/ }).waitFor();
  });

  await step('Validation: báo lỗi khi bỏ trống tên dự án', async () => {
    await page.goto(`${BASE}/projects/new`);
    await page.getByRole('button', { name: 'Tạo dự án' }).click();
    await page.getByText('Nhập tên dự án').waitFor();
  });

  const projectName = `[KIỂM THỬ] Cải tạo văn phòng ${stamp}`;
  await step('Tạo dự án với ngân sách định dạng Việt Nam', async () => {
    const form = page.locator('form');
    await form.locator('input[name="name"]').fill(projectName);
    const sel = form.locator('select[name="customerId"]');
    const value = await sel.locator('option', { hasText: customerName }).getAttribute('value');
    await sel.selectOption(value);
    await form.locator('select[name="contactId"]').selectOption({ index: 1 });
    await form.locator('input[name="location"]').fill('Khánh Hòa');
    await form.locator('input[name="projectGroup"]').fill('Nội thất + M&E');
    await form.locator('input[name="managerName"]').fill('Người kiểm thử');
    await form.locator('input[name="budgetVnd"]').fill('2.900.000.000');
    await form.locator('input[name="areaM2"]').fill('350,5');
    await form.locator('input[name="startDate"]').fill('2026-12-01');
    await form.locator('input[name="expectedEndDate"]').fill('2027-01-15');
    await page.screenshot({ path: join(shots, '02-tao-du-an.png'), fullPage: true });
    await page.getByRole('button', { name: 'Tạo dự án' }).click();
    await page.getByRole('heading', { name: projectName }).waitFor();
    await page.getByText('2.900.000.000 ₫').waitFor();
    await page.getByText('350,5 m²').waitFor();
  });

  await step('Tải lên tài liệu tên tiếng Việt', async () => {
    // Truyền nội dung trực tiếp (Chrome headless không nhận đường dẫn file có ký tự Unicode qua CDP).
    await page.locator('select').first().selectOption('DRAWING');
    await page.locator('input[type="file"]').first().setInputFiles({
      name: `Bản vẽ mặt bằng ${stamp}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4 kiểm thử ${stamp}`),
    });
    await page.getByText(`Đã tải lên “Bản vẽ mặt bằng ${stamp}.pdf”.`).waitFor();
    await page.getByRole('cell', { name: new RegExp(`Bản vẽ mặt bằng ${stamp}`) }).waitFor();
  });

  await step('Tải lên Excel và xem cấu trúc (cần document-processor)', async () => {
    const xlsx = readFileSync(new URL('../../../services/document-processor/tests/fixtures/boq_sample.xlsx', import.meta.url));
    await page.locator('select').first().selectOption('BOQ');
    await page.locator('input[type="file"]').first().setInputFiles({ name: `Báo giá mẫu ${stamp}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx });
    await page.getByText(`Đã tải lên “Báo giá mẫu ${stamp}.xlsx”.`).waitFor();
    await page.getByTitle('Xem cấu trúc Excel').first().click();
    await page.getByText('Sheet “Bao gia”').waitFor();
    await page.getByText('Giá thị trường – chỉ tham khảo, KHÔNG phải giá nhập').first().waitFor();
    await page.screenshot({ path: join(shots, '03b-cau-truc-excel.png'), fullPage: true });
    await page.getByRole('button', { name: 'Đóng' }).click();
  });

  await step('Import Excel: mapping cột → xem trước, phát hiện #REF!', async () => {
    const xlsx = readFileSync(new URL('../../../services/document-processor/tests/fixtures/import_sample.xlsx', import.meta.url));
    await page.locator('select').first().selectOption('BOQ');
    await page.locator('input[type="file"]').first().setInputFiles({ name: `Mẫu import ${stamp}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx });
    await page.getByText(`Đã tải lên “Mẫu import ${stamp}.xlsx”.`).waitFor();
    await page.getByRole('row', { name: new RegExp(`Mẫu import ${stamp}`) }).getByRole('link', { name: 'Import' }).click();
    await page.getByText('Mapping cột – sheet “Bao gia”').waitFor();
    await page.getByLabel('Vai trò cột J').selectOption('note');
    await page.screenshot({ path: join(shots, '06-import-mapping.png'), fullPage: true });
    await page.getByRole('button', { name: 'Xem trước & kiểm tra lỗi' }).click();
    await page.getByRole('heading', { name: 'Xem trước import' }).waitFor();
    await page.getByText(/#REF!/).first().waitFor();
    await page.getByText('Loa hộp 40W MẪU-540').first().waitFor();
    await page.screenshot({ path: join(shots, '07-import-xem-truoc.png'), fullPage: true });
  });

  await step('Import Excel: xác nhận (giá nhập đã gồm VAT 8%)', async () => {
    await page.getByText('Giá nhập trong file đã gồm VAT').click();
    await page.getByPlaceholder('vd. 8').fill('8');
    await page.getByRole('button', { name: 'Xác nhận import…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
    await page.getByText('Kết quả:').waitFor();
    await page.screenshot({ path: join(shots, '08-import-ket-qua.png'), fullPage: true });
    await page.getByRole('button', { name: '← Dự án' }).click();
    await page.getByText('Lịch sử import Excel').waitFor();
  });

  await step('Đổi trạng thái sang "Đã nhập thông tin"', async () => {
    await page.getByRole('button', { name: 'Đổi trạng thái' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.locator('select').selectOption('INFORMATION_COMPLETED');
    await dlg.getByRole('button', { name: 'Xác nhận' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByText('Dự án mới → Đã nhập thông tin').waitFor();
    await page.screenshot({ path: join(shots, '03-chi-tiet-du-an.png'), fullPage: true });
  });

  await step('Tìm kiếm dự án theo tên khách hàng', async () => {
    await page.goto(`${BASE}/projects`);
    await page.getByLabel('Tìm kiếm').fill(`Thử nghiệm ${stamp}`);
    await page.getByRole('link', { name: projectName }).waitFor();
    await page.screenshot({ path: join(shots, '04-danh-sach-du-an.png'), fullPage: true });
  });

  await step('Dữ liệu còn sau khi tải lại trang', async () => {
    await page.reload();
    await page.getByLabel('Tìm kiếm').fill(stamp);
    await page.getByRole('link', { name: projectName }).waitFor();
  });

  const supplierName = `[KIỂM THỬ] NCC Thiết bị ${stamp}`;
  await step('Tạo nhà cung cấp', async () => {
    await page.goto(`${BASE}/suppliers`);
    await page.getByRole('button', { name: '+ Thêm nhà cung cấp' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('textbox').first().fill(supplierName);
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await page.getByRole('heading', { name: supplierName }).waitFor();
  });

  const materialName = `[KIỂM THỬ] Switch PoE 24 cổng ${stamp}`;
  await step('Tạo vật tư trong thư viện', async () => {
    await page.getByRole('link', { name: 'Thư viện vật tư' }).click();
    await page.getByRole('button', { name: '+ Thêm vật tư' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('textbox').first().fill(materialName);
    await dlg.locator('select').first().selectOption({ label: 'Cái' });
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await page.getByRole('heading', { name: materialName }).waitFor();
    await page.getByText('Chưa có giá').waitFor();
  });

  await step('Nhập báo giá NCC: xem giá vốn tính trước khi lưu', async () => {
    await page.getByRole('button', { name: '+ Báo giá NCC' }).click();
    const dlg = page.getByRole('dialog');
    const sel = dlg.locator('select').first();
    await sel.selectOption(await sel.locator('option', { hasText: supplierName }).getAttribute('value'));
    await dlg.getByLabel('Đơn giá NCC báo').fill('10.800.000');
    await dlg.getByText('Giá NCC báo đã gồm VAT').click();
    await dlg.getByLabel('Thuế suất VAT').fill('8');
    await dlg.getByTestId('unit-cost').filter({ hasText: '10.000.000 ₫' }).waitFor();
    await page.screenshot({ path: join(shots, '09-bao-gia-ncc.png'), fullPage: true });
    await dlg.getByRole('button', { name: 'Lưu báo giá' }).click();
    await page.getByRole('link', { name: supplierName }).waitFor();
    await page.getByText('Có giá', { exact: true }).waitFor();
    await page.screenshot({ path: join(shots, '10-chi-tiet-vat-tu.png'), fullPage: true });
  });

  await step('Trang Quản lý giá vốn và cảnh báo vật tư chưa có giá', async () => {
    await page.goto(`${BASE}/cost`);
    await page.getByText('Phương pháp tính giá vốn').waitFor();
    await page.getByPlaceholder('Tìm vật tư...').fill(stamp);
    await page.getByRole('link', { name: materialName }).waitFor();
    await page.goto(BASE);
    await page.getByText(/Vật tư chưa có giá: \d+/).waitFor();
  });

  await step('BOQ: mở từ trang dự án và tạo bảng BOQ', async () => {
    await page.goto(`${BASE}/projects`);
    await page.getByLabel('Tìm kiếm').fill(stamp);
    await page.getByRole('link', { name: projectName }).click();
    await page.getByRole('heading', { name: projectName }).waitFor();
    await page.getByRole('link', { name: 'Bóc tách BOQ' }).last().click();
    await page.getByRole('button', { name: 'Tạo bảng BOQ' }).click();
    await page.getByText('Chưa có nhóm nào.').waitFor();
  });

  await step('BOQ: thêm nhóm theo bộ môn', async () => {
    await page.getByRole('button', { name: 'Nhóm', exact: true }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Bộ môn').selectOption({ label: 'Hạ tầng mạng và CNTT' });
    await dlg.getByLabel('Tên nhóm').fill('Mạng LAN tầng 1');
    await dlg.getByRole('button', { name: 'Thêm nhóm' }).click();
    await page.getByTestId('boq-cat-NETWORK_IT.01').waitFor();
  });

  await step('BOQ: công thức Dài × Rộng × hệ số 1,10 phải xác nhận hệ số', async () => {
    await page.getByRole('button', { name: 'Dòng', exact: true }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Tên hạng mục').fill('Sàn nâng kỹ thuật');
    await dlg.getByLabel('Đơn vị tính').fill('m2');
    await dlg.getByLabel('Công thức').selectOption('L_W');
    await dlg.getByLabel('Dài', { exact: true }).fill('100');
    await dlg.getByLabel('Rộng', { exact: true }).fill('35');
    await dlg.getByLabel('Hệ số', { exact: true }).fill('1,10');
    await dlg.getByRole('button', { name: 'Lưu dòng' }).click();
    await dlg.getByRole('alert').filter({ hasText: /xác nhận/ }).waitFor();
    await dlg.getByLabel('Xác nhận hệ số').check();
    await dlg.getByRole('button', { name: 'Lưu dòng' }).click();
    await dlg.waitFor({ state: 'detached' });
    const row = page.getByTestId('boq-row-BOQ-0001');
    await row.getByText('3.850', { exact: true }).waitFor();
    await row.getByText('100 × 35 × 1.1 = 3850').waitFor();
  });

  await step('BOQ: thêm dòng lấy giá vốn từ thư viện vật tư', async () => {
    await page.getByRole('button', { name: 'Dòng', exact: true }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Tìm vật tư').fill(stamp);
    await dlg.getByRole('button', { name: new RegExp(`Switch PoE 24 cổng ${stamp}`) }).click();
    await dlg.getByLabel('Khối lượng').fill('2');
    await dlg.getByRole('button', { name: 'Lưu dòng' }).click();
    await dlg.waitFor({ state: 'detached' });
    const row = page.getByTestId('boq-row-BOQ-0002');
    await row.getByText('20.000.000 ₫').waitFor();
    await row.getByText('Thư viện').waitFor();
  });

  await step('BOQ: sửa nhanh ô khối lượng và đơn giá vốn (kiểu Excel)', async () => {
    const row = page.getByTestId('boq-row-BOQ-0001');
    await row.locator('td[data-field="quantity"]').click();
    await page.getByLabel('Sửa quantity').fill('4.000');
    await page.getByLabel('Sửa quantity').press('Enter');
    await row.getByText('4.000', { exact: true }).waitFor();
    await row.locator('td[data-field="unitCost"]').click();
    await page.getByLabel('Sửa unitCost').fill('450.000');
    await page.getByLabel('Sửa unitCost').press('Enter');
    await page.getByLabel('Nguồn giá vốn nhập tay').fill('Báo giá NCC sàn nâng 20/11/2026');
    await page.getByRole('button', { name: 'Lưu giá vốn' }).click();
    await row.getByText('1.800.000.000 ₫').waitFor();
    await page.getByTestId('boq-total').filter({ hasText: '1.820.000.000 ₫' }).waitFor();
    await page.getByTestId('boq-cat-total-NETWORK_IT.01').filter({ hasText: '1.820.000.000 ₫' }).waitFor();
  });

  await step('BOQ: dán nhiều dòng từ Excel', async () => {
    await page.getByRole('button', { name: 'Dán từ Excel' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Dữ liệu dán').fill('Tên\tĐVT\tKL\tĐơn giá\nCáp Cat6 UTP\tm\t3.500\t8.500\nNhân công kéo cáp\tm\t3.500\t');
    await dlg.getByLabel('Nguồn giá dán').fill('Bảng giá nội bộ 11/2026');
    await dlg.getByRole('button', { name: 'Thêm 2 dòng' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByTestId('boq-row-BOQ-0003').getByText('29.750.000 ₫').waitFor();
    await page.getByTestId('boq-row-BOQ-0004').getByText('Chưa có').waitFor();
  });

  await step('BOQ: tạo dòng từ dữ liệu import Excel đã xác nhận', async () => {
    await page.getByRole('button', { name: 'Tạo từ import Excel' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Bộ môn import').selectOption({ label: 'Hệ thống M&E và ELV' });
    await dlg.getByRole('button', { name: 'Tạo dòng BOQ' }).click();
    await dlg.getByText(/Đã tạo \d+ dòng/).waitFor();
    await dlg.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.getByRole('cell', { name: 'Hệ thống M&E và ELV' }).waitFor();
  });

  await step('BOQ: truy vết nguồn dòng import (file, sheet, số dòng)', async () => {
    const loa = page.locator('tr[data-testid^="boq-row-"]', { hasText: 'Loa hộp 40W' }).first();
    await loa.getByRole('button', { name: /Truy vết/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText('Import Excel', { exact: true }).waitFor();
    await dlg.getByText(/Dòng 5/).waitFor();
    await page.screenshot({ path: join(shots, '12-boq-truy-vet.png'), fullPage: true });
    await dlg.getByRole('button', { name: 'Đóng' }).click();
  });

  await step('BOQ: duyệt & khóa dòng – không sửa được ô đã khóa', async () => {
    await page.getByLabel('Chọn BOQ-0001').check();
    await page.getByRole('button', { name: /Duyệt & khóa \(1\)/ }).click();
    await page.getByText('Đã duyệt và khóa 1 dòng.').waitFor();
    const row = page.getByTestId('boq-row-BOQ-0001');
    await row.getByLabel('Đã duyệt').waitFor();
    await row.locator('td[data-field="quantity"]').click();
    if (await page.getByLabel('Sửa quantity').count()) throw new Error('Ô đã khóa vẫn mở để sửa');
  });

  await step('BOQ: lưu phiên bản và xem lại', async () => {
    await page.getByRole('button', { name: /^Phiên bản/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Ghi chú phiên bản').fill('Bản kiểm thử');
    await dlg.getByRole('button', { name: 'Lưu phiên bản' }).click();
    await dlg.getByRole('cell', { name: 'R1', exact: true }).waitFor();
    await dlg.getByRole('button', { name: 'Xem' }).click();
    await dlg.getByText('Nội dung phiên bản R1').waitFor();
    await dlg.getByRole('cell', { name: 'Sàn nâng kỹ thuật' }).waitFor();
    await dlg.getByRole('button', { name: 'Đóng' }).click();
    await page.screenshot({ path: join(shots, '11-boq.png'), fullPage: true });
    await page.goto(`${BASE}/boq`);
    await page.getByRole('link', { name: new RegExp(projectName.replace(/[[\]]/g, '\\$&')) }).waitFor();
  });

  await step('Thuế VAT: khai báo thuế suất trong Cài đặt (không có sẵn)', async () => {
    await page.goto(`${BASE}/settings`);
    await page.getByRole('button', { name: '+ Thêm thuế suất' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Mã thuế suất').fill(`V8-${stamp}`);
    await dlg.getByLabel('Tên thuế suất').fill('VAT 8% kiểm thử');
    await dlg.getByLabel('Thuế suất %').fill('8');
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByRole('cell', { name: `V8-${stamp}` }).waitFor();
  });

  await step('Dự toán: mở từ trang dự án và tạo dự toán', async () => {
    await page.goto(`${BASE}/projects`);
    await page.getByLabel('Tìm kiếm').fill(stamp);
    await page.getByRole('link', { name: projectName }).click();
    await page.getByRole('heading', { name: projectName }).waitFor();
    await page.getByRole('link', { name: 'Dự toán', exact: true }).last().click();
    await page.getByRole('button', { name: 'Tạo dự toán' }).click();
    await page.getByRole('heading', { name: 'Dự toán nội bộ' }).waitFor();
    await page.getByTestId('estimate-warnings').getByText(/chưa có giá bán/).first().waitFor();
  });

  await step('Dự toán: margin 20% → giá bán = giá thành / (1 − 20%)', async () => {
    await page.getByLabel('Margin mục tiêu').fill('20');
    await page.getByRole('button', { name: 'Lưu cấu hình' }).click();
    const sum = page.getByTestId('estimate-summary');
    await sum.getByText(/% \/ 20%$/).waitFor();
  });

  await step('Dự toán: thêm chi phí gián tiếp, xóa có xác nhận', async () => {
    await page.getByRole('tab', { name: 'Chi phí' }).click();
    await page.getByRole('button', { name: '+ Thêm khoản gián tiếp' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Loại chi phí').selectOption('PROJECT_MANAGEMENT');
    await dlg.getByLabel('Tên khoản').fill('Quản lý dự án kiểm thử');
    await dlg.getByLabel('Số tiền').fill('1.000.000');
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByRole('cell', { name: 'Quản lý dự án kiểm thử', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Xóa Quản lý dự án kiểm thử' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xóa' }).click();
    await page.getByRole('cell', { name: 'Quản lý dự án kiểm thử', exact: true }).waitFor({ state: 'detached' });
  });

  await step('Dự toán: VAT theo loại dòng, giá bán nhập tay phải có lý do', async () => {
    await page.getByRole('tab', { name: 'Cấu hình margin & VAT' }).click();
    await page.getByLabel('VAT loại Vật tư', { exact: true }).selectOption({ label: `V8-${stamp} – VAT 8% kiểm thử` });
    await page.getByRole('tab', { name: 'Chi tiết dòng' }).click();
    await page.getByRole('cell', { name: new RegExp(`^V8-${stamp}`) }).first().waitFor();
    await page.getByRole('button', { name: 'Sửa giá bán BOQ-0002' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Đơn giá bán nhập tay').fill('12.000.000');
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await dlg.getByText('Nhập lý do khi nhập tay đơn giá bán').waitFor();
    await dlg.getByLabel('Lý do giá').fill('Giá chào cạnh tranh');
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByText('Lý do giá: Giá chào cạnh tranh').waitFor();
    await page.screenshot({ path: join(shots, '12-du-toan.png'), fullPage: true });
  });

  await step('Dự toán: báo cáo lợi nhuận và bản khách hàng (không lộ giá vốn)', async () => {
    await page.getByRole('tab', { name: 'Báo cáo lợi nhuận' }).click();
    await page.getByText('Theo nhà cung cấp').waitFor();
    await page.getByRole('tab', { name: 'Bản khách hàng' }).click();
    const t = page.getByTestId('customer-table');
    await t.getByText('Tổng thanh toán').or(page.getByText('Tổng thanh toán')).first().waitFor();
    const text = (await t.innerText()).toLowerCase();
    for (const bad of ['giá vốn', 'giá thành', 'lợi nhuận', 'margin']) if (text.includes(bad)) throw new Error(`Bản khách hàng chứa “${bad}”`);
    await page.screenshot({ path: join(shots, '13-ban-khach-hang.png'), fullPage: true });
  });

  await step('Dự toán: lưu phiên bản R1, không duyệt phải ghi lý do', async () => {
    await page.getByRole('tab', { name: 'Phiên bản & duyệt' }).click();
    await page.getByLabel('Ghi chú phiên bản').fill('Dự toán kiểm thử');
    await page.getByRole('button', { name: 'Lưu phiên bản R1' }).click();
    await page.getByText('Dự toán kiểm thử').waitFor();
    await page.getByRole('button', { name: 'Không duyệt' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Lý do không duyệt').fill('Cần bổ sung VAT cho nhân công');
    await dlg.getByRole('button', { name: 'Xác nhận không duyệt' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByText(/Cần bổ sung VAT cho nhân công/).waitFor();
  });

  await step('Danh sách dự toán, phân tích lợi nhuận, dashboard tài chính', async () => {
    await page.goto(`${BASE}/estimates`);
    await page.getByRole('link', { name: new RegExp(projectName.replace(/[[\]]/g, '\\$&')) }).waitFor();
    await page.goto(`${BASE}/profit`);
    await page.getByRole('link', { name: new RegExp(projectName.replace(/[[\]]/g, '\\$&')) }).first().waitFor();
    await page.goto(`${BASE}/`);
    await page.getByText('Tổng giá trị dự toán').waitFor();
    const v = await page.getByText('Tổng giá trị dự toán').locator('..').innerText();
    if (!/\d.*₫/.test(v)) throw new Error(`Dashboard chưa hiển thị giá trị dự toán: ${v}`);
  });

  await step('Thư viện định mức: tạo, xác nhận', async () => {
    await page.goto(`${BASE}/norms`);
    await page.getByRole('button', { name: '+ Thêm định mức' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Mã định mức').fill(`DM-${stamp}`);
    await dlg.getByLabel('Tên định mức').fill('Cáp mạng cho 1 điểm');
    await dlg.getByLabel('Giá trị định mức').fill('35');
    await dlg.getByLabel('Đơn vị kết quả').fill('m');
    await dlg.getByLabel('Đơn vị cơ sở').fill('điểm');
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await dlg.waitFor({ state: 'detached' });
    const row = page.getByRole('row', { name: new RegExp(`DM-${stamp}`) });
    await row.getByText('Chưa xác nhận').waitFor();
    await row.getByRole('button', { name: 'Xác nhận' }).click();
    await page.getByRole('dialog').getByLabel('Người xác nhận').fill('Kỹ sư kiểm thử');
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
    await row.getByText('Đã xác nhận').waitFor();
  });

  // ───────── Sprint 7: đơn giá nhân công ─────────
  await step('Đơn giá nhân công: tạo (bắt buộc nguồn), xác nhận, dùng trong BOQ', async () => {
    await page.goto(`${BASE}/labor-rates`);
    await page.getByRole('button', { name: '+ Thêm đơn giá' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Mã đơn giá').fill(`NC-${stamp}`);
    await dlg.getByLabel('Tên đơn giá').fill('Thợ điện bậc 3.5/7 (kiểm thử)');
    await dlg.getByLabel('Đơn giá nhân công').fill('450.000');
    await dlg.getByLabel('Đơn vị tính').fill('công');
    await dlg.getByLabel('Nguồn tham chiếu').fill('Báo giá đội thi công (kiểm thử)');
    await dlg.getByRole('button', { name: 'Lưu' }).click();
    await dlg.waitFor({ state: 'detached' });
    const row = page.getByRole('row', { name: new RegExp(`NC-${stamp}`) });
    await row.getByText('Chưa xác nhận').waitFor();
    await row.getByRole('button', { name: 'Xác nhận' }).click();
    await page.getByRole('dialog').getByLabel('Người xác nhận').fill('Kỹ sư kiểm thử');
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
    await row.getByText('Đã xác nhận').waitFor();
    await page.goto(`${BASE}/boq`);
    await page.getByRole('link', { name: new RegExp(projectName.replace(/[[\]]/g, '\\$&')) }).click();
    await page.getByRole('button', { name: 'Dòng', exact: true }).click();
    const d2 = page.getByRole('dialog');
    await d2.getByLabel('Loại dòng').selectOption('LABOR');
    await d2.getByLabel('Tên hạng mục').fill('Nhân công đi dây (kiểm thử)');
    await d2.getByLabel('Khối lượng').fill('10');
    await d2.getByLabel('Nguồn giá vốn').selectOption('LABOR_RATE');
    await selectByText(d2.getByLabel('Đơn giá nhân công'), `NC-${stamp} v1`);
    await d2.getByRole('button', { name: 'Lưu dòng' }).click();
    await d2.waitFor({ state: 'detached' });
    const r = page.getByRole('row', { name: /Nhân công đi dây \(kiểm thử\)/ });
    await r.getByText('4.500.000 ₫').waitFor();
    await r.getByText('Đơn giá NC').waitFor();
  });

  // ───────── Sprint 5: thông tin doanh nghiệp, xuất file, báo giá ─────────
  let testLogo = false;
  await step('Thông tin doanh nghiệp: lưu; logo PNG (tải lên, gỡ có xác nhận)', async () => {
    await page.goto(`${BASE}/settings`);
    const name = page.getByLabel('Tên công ty (bắt buộc)');
    await name.waitFor();
    if (!(await name.inputValue())) throw new Error('Chưa có tên công ty');
    await page.getByRole('button', { name: 'Lưu thông tin' }).click(); // lưu lại đúng giá trị hiện có, không đổi dữ liệu thật
    await page.getByText('Đã lưu thông tin doanh nghiệp').waitFor();
    if (await page.getByText('Chưa có logo').isVisible()) {
      testLogo = true;
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      await page.getByLabel('Chọn logo').setInputFiles({ name: 'logo-kiem-thu.png', mimeType: 'image/png', buffer: png });
      await page.getByAltText('Logo công ty').waitFor();
    }
    await page.screenshot({ path: join(shots, '05-cai-dat.png'), fullPage: true });
  });

  const qProject = `[KIỂM THỬ] Dự án báo giá ${stamp}`;
  let qProjectId;
  await step('Chuẩn bị (qua API): dự án có BOQ + dự toán đủ giá, VAT', async () => {
    qProjectId = (await call('POST', '/projects', { name: qProject })).id;
    await call('POST', `/projects/${qProjectId}/boq`, {});
    const disc = (await call('GET', '/disciplines')).find((d) => d.code === 'NETWORK_IT');
    const cat = await call('POST', `/projects/${qProjectId}/boq/categories`, { disciplineId: disc.id, name: 'Thiết bị mạng' });
    await call('POST', `/projects/${qProjectId}/boq/items`, {
      categoryId: cat.id, itemType: 'MATERIAL', name: 'Switch 24 cổng (kiểm thử)', unitName: 'Cái', formulaType: 'MANUAL', formulaParams: { quantity: '2' },
      factorConfirmed: false, costSource: 'MANUAL', unitCost: '8000000', costNote: 'Giá kiểm thử',
    });
    const e = await call('POST', `/projects/${qProjectId}/estimate`);
    await call('PUT', `/projects/${qProjectId}/estimate/settings`, { expectedVersion: e.version, targetMargin: '0.2', contingencyMode: 'NONE' });
    const vat = (await call('GET', '/tax-rates')).find((t) => t.code === `V8-${stamp}`);
    await call('PUT', `/projects/${qProjectId}/estimate/tax-rules`, { scope: 'ITEM_TYPE', targetKey: 'MATERIAL', taxRateId: vat.id });
  });

  await step('BOQ: xuất Excel nội bộ (tải file thật)', async () => {
    await page.goto(`${BASE}/projects/${qProjectId}/boq`);
    const box = page.getByTestId('export-boq');
    await expectDownload(() => box.getByRole('button', { name: /Excel/ }).click(), 'xlsx');
    await box.getByText(/Đã xuất: BOQ_/).waitFor();
  });

  await step('Dự toán: lưu R1, duyệt nội bộ, xuất dự toán nội bộ PDF', async () => {
    await page.goto(`${BASE}/projects/${qProjectId}/estimate`);
    await page.getByRole('tab', { name: 'Phiên bản & duyệt' }).click();
    await page.getByRole('button', { name: 'Lưu phiên bản R1' }).click();
    await page.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await page.getByText('Đã duyệt nội bộ', { exact: true }).waitFor();
    const box = page.getByTestId('export-estimate');
    const f = await expectDownload(() => box.getByRole('button', { name: /PDF/ }).click(), 'pdf');
    if (!f.name.startsWith('DuToanNoiBo_')) throw new Error(f.name);
    await page.screenshot({ path: join(shots, '14-du-toan-xuat-file.png'), fullPage: true });
  });

  await step('Báo giá: tạo từ R1 đã duyệt; giá sao chép nguyên, không có giá vốn', async () => {
    await page.getByRole('button', { name: 'Tạo báo giá từ R1' }).click();
    await page.getByRole('heading', { name: /^Báo giá BG-/ }).waitFor();
    const totals = await page.getByTestId('quotation-totals').innerText();
    // 2 × 8.000.000 = 16.000.000 giá vốn → giá bán 20.000.000 → VAT 8% 1.600.000 → 21.600.000
    if (!totals.includes('21.600.000')) throw new Error(`Tổng thanh toán sai: ${totals}`);
    const body = (await page.locator('main').innerText()).toLowerCase();
    for (const bad of ['giá vốn', 'lợi nhuận', '16.000.000', 'margin']) if (body.includes(bad)) throw new Error(`Trang báo giá chứa “${bad}”`);
  });

  await step('Báo giá: nhập điều khoản, xuất bản nháp Word', async () => {
    await page.getByLabel('Kính gửi').fill('Công ty khách hàng kiểm thử');
    await page.getByLabel('Điều khoản thanh toán').fill('Tạm ứng 30%, thanh toán phần còn lại khi nghiệm thu (kiểm thử)');
    await page.getByLabel('Hiệu lực').fill('30');
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await page.getByRole('button', { name: 'Lưu', exact: true }).and(page.locator(':disabled')).waitFor();
    const f = await expectDownload(() => page.getByTestId('export-draft').getByRole('button', { name: /Word/ }).click(), 'docx');
    if (!f.name.includes('_NHAP')) throw new Error(f.name);
  });

  await step('Báo giá: phát hành L1 (bất biến), xuất PDF gửi khách', async () => {
    await page.getByRole('button', { name: 'Phát hành L1' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Ghi chú phát hành').fill('Gửi khách lần 1');
    await dlg.getByRole('button', { name: 'Xác nhận phát hành' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByText(/Đã phát hành bản L1/).waitFor();
    if (await page.getByLabel('Kính gửi').isEditable()) throw new Error('Báo giá đã phát hành vẫn sửa được');
    const f = await expectDownload(() => page.getByTestId('export-L1').getByRole('button', { name: /PDF/ }).click(), 'pdf');
    if (!f.name.includes('_L1')) throw new Error(f.name);
    await page.screenshot({ path: join(shots, '15-bao-gia.png'), fullPage: true });
  });

  await step('Báo cáo: lịch sử file tách nội bộ / gửi khách hàng', async () => {
    await page.getByRole('link', { name: 'Báo cáo' }).click();
    await page.getByRole('heading', { name: 'Báo cáo & file đã xuất' }).waitFor();
    const internal = page.getByTestId('internal-exports');
    const customer = page.getByTestId('customer-exports');
    await internal.getByText(/^DuToanNoiBo_/).first().waitFor();
    await internal.getByText(/^BOQ_/).first().waitFor();
    await customer.getByText(/_L1_[0-9-]+\.pdf$/).first().waitFor();
    if (await customer.getByText(/^(BOQ_|DuToanNoiBo_)/).count()) throw new Error('File nội bộ nằm trong danh sách gửi khách hàng');
    await page.screenshot({ path: join(shots, '16-bao-cao.png'), fullPage: true });
    await page.getByRole('link', { name: 'Báo giá' }).click();
    await page.getByRole('row', { name: new RegExp(qProject.replace(/[[\]]/g, '\\$&')) }).getByText('Đã phát hành · L1').waitFor();
  });

  if (testLogo) {
    await step('Gỡ logo kiểm thử (hộp thoại xác nhận)', async () => {
      await page.goto(`${BASE}/settings`);
      await page.getByRole('button', { name: 'Gỡ logo' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Gỡ logo' }).click();
      await page.getByText('Chưa có logo').waitFor();
    });
  }

  // ───────── Sprint 6: Tích hợp AI (máy chủ AI GIẢ LẬP – không phải AI thật) ─────────
  let aiRestore = null;
  let aiProjectId;
  try {
    await step('Cấu hình AI: lưu API Key (mã hóa), bật Groq, kiểm tra kết nối', async () => {
      const stubOk = await fetch(`${AI_STUB}/health`).then((r) => r.ok).catch(() => false);
      if (!stubOk) throw new Error(`Chưa chạy máy chủ AI giả lập tại ${AI_STUB} (node apps/api/test/ai-stub-server.js 18766)`);
      const before = await call('GET', '/ai/providers');
      if (!before.encryptionConfigured) throw new Error('API chưa có APP_ENCRYPTION_KEY');
      const g = before.providers.find((p) => p.code === 'GROQ');
      aiRestore = { groq: { enabled: g.enabled, baseUrl: g.baseUrl, monthlyTokenLimit: g.monthlyTokenLimit, blockOverLimit: g.blockOverLimit }, hadKey: g.hasApiKey, routing: before.routing };
      if (g.hasApiKey) throw new Error('Groq đã có API Key thật trong database này – không chạy bước AI để tránh ghi đè');
      await page.goto(`${BASE}/ai-config`);
      // Sprint 9b: thẻ Anthropic Claude có sẵn, mặc định tắt, địa chỉ API chính thức
      const an = page.getByTestId('provider-ANTHROPIC');
      await an.getByText('Anthropic Claude').first().waitFor();
      if ((await an.getByLabel('Địa chỉ API Anthropic Claude').inputValue()) !== 'https://api.anthropic.com') throw new Error('Địa chỉ API mặc định của Anthropic sai');
      const card = page.getByTestId('provider-GROQ');
      await card.getByLabel('Địa chỉ API Groq').fill(`${AI_STUB}/oa/v1`);
      await card.getByLabel('API Key Groq').fill(AI_STUB_KEY);
      await card.getByRole('button', { name: 'Lưu key' }).click();
      await card.getByText('…0001').waitFor();
      if ((await card.getByLabel('API Key Groq').inputValue()) !== '') throw new Error('Ô API Key chưa được xóa sau khi lưu');
      await card.getByLabel('Bật Groq').check();
      await card.getByRole('button', { name: 'Lưu cấu hình' }).click();
      await card.getByText('Đang bật').waitFor();
      await card.getByRole('button', { name: 'Kiểm tra kết nối' }).click();
      await card.getByText(/Kết nối thành công – 4 model/).waitFor();
      const html = await page.content();
      if (html.includes(AI_STUB_KEY)) throw new Error('API Key xuất hiện trên trang');
    });

    await step('Cấu hình AI: đánh dấu model đọc ảnh, định tuyến model + dự phòng', async () => {
      const card = page.getByTestId('provider-GROQ');
      await card.getByRole('button', { name: 'Sửa stub-vision' }).click();
      const dlg = page.getByRole('dialog');
      await dlg.getByLabel('Đọc ảnh (vision)').check();
      await dlg.getByRole('button', { name: 'Lưu' }).click();
      await dlg.waitFor({ state: 'detached' });
      await card.getByRole('row', { name: /stub-vision/ }).getByText('Ảnh').waitFor();
      await page.getByLabel('Model mặc định').selectOption({ label: 'Groq · stub-ratelimit' });
      await page.getByLabel('Model dự phòng 1').selectOption({ label: 'Groq · stub-chat' });
      await page.getByLabel('Model đọc ảnh').selectOption({ label: 'Groq · stub-vision' });
      await page.getByRole('button', { name: 'Lưu định tuyến' }).click();
      await page.getByText('Đã lưu').waitFor();
      await page.screenshot({ path: join(shots, '17-cau-hinh-ai.png'), fullPage: true });
    });

    await step('Trợ lý AI: hỏi đáp, model chính lỗi 429 → tự chuyển dự phòng', async () => {
      const proj = await call('POST', '/projects', { name: `[KIỂM THỬ] Dự án AI ${stamp}`, scopeOfWork: 'Thi công mạng LAN 120 điểm, 2 tủ rack' });
      aiProjectId = proj.id;
      await call('POST', `/projects/${proj.id}/boq`, {});
      const ds = await call('GET', '/disciplines');
      const net = ds.find((d) => d.code === 'NET') ?? ds[0];
      await call('POST', `/projects/${proj.id}/boq/categories`, { disciplineId: net.id, name: 'Mạng' });
      const fd = new FormData();
      fd.append('file', new Blob([makePdf(['YEU CAU: 120 diem mang Cat6, 2 tu rack 42U', ''])], { type: 'application/pdf' }), 'Yeu cau khach hang.pdf');
      fd.append('isConfidential', 'true');
      fd.append('category', 'CUSTOMER_REQUEST');
      const up = await fetch(`${API}/projects/${proj.id}/documents`, { method: 'POST', body: fd, headers: authHeaders() });
      if (!up.ok) throw new Error(`Tải PDF lỗi ${up.status}`);
      await page.goto(`${BASE}/projects/${proj.id}`);
      await page.getByRole('link', { name: 'Trợ lý AI' }).click();
      await page.getByLabel('Tiêu đề hội thoại').fill('Khảo sát mạng');
      await page.getByRole('button', { name: 'Tạo hội thoại' }).click();
      await page.getByRole('heading', { name: 'Khảo sát mạng' }).waitFor();
      await page.getByLabel('Nội dung gửi AI').fill('Dự án gồm những gì?');
      await page.getByRole('button', { name: 'Gửi' }).click();
      await page.getByText('STUB trả lời: Dự án gồm những gì?').waitFor();
      await page.getByText(/Đã thử: stub-ratelimit ✗ RATE_LIMIT → stub-chat ✓/).waitFor();
    });

    await step('Trợ lý AI: phân tích hồ sơ MẬT – bắt buộc xác nhận, kết quả đánh dấu nguồn', async () => {
      await page.getByLabel('Gửi kèm Yeu cau khach hang').check();
      await page.getByLabel('Loại yêu cầu').selectOption('ANALYZE');
      await page.getByLabel('Nội dung gửi AI').fill('Phân tích yêu cầu khách hàng');
      await page.getByRole('button', { name: 'Gửi' }).click();
      const dlg = page.getByRole('dialog', { name: 'Gửi tài liệu mật ra AI bên ngoài?' });
      await dlg.getByText(/Groq/).waitFor();
      await dlg.getByRole('button', { name: 'Tôi xác nhận gửi' }).click();
      const analysis = page.getByTestId('ai-analysis');
      await analysis.getByText(/Hồ sơ nêu: YEU CAU: 120 diem mang Cat6/).waitFor();
      await analysis.getByText('Lấy từ hồ sơ · trang 1').waitFor();
      await analysis.getByText('Câu hỏi cần khảo sát').waitFor();
      await page.getByText(/Trang 2 không có lớp chữ/).first().waitFor();
    });

    await step('Trợ lý AI: đề xuất BOQ chờ duyệt → duyệt thành dòng BOQ không giá', async () => {
      await page.getByLabel('Loại yêu cầu').selectOption('BOQ_SUGGEST');
      await page.getByLabel('Nội dung gửi AI').fill('Đề xuất hạng mục mạng');
      await page.getByRole('button', { name: 'Gửi' }).click();
      await page.getByRole('dialog', { name: 'Gửi tài liệu mật ra AI bên ngoài?' }).getByRole('button', { name: 'Tôi xác nhận gửi' }).click();
      const sug = page.getByTestId('ai-suggestions');
      await sug.getByText('Đề xuất BOQ chờ duyệt (3)').or(page.getByText('Đề xuất BOQ chờ duyệt (3)')).first().waitFor();
      await sug.getByText(/AI ghi khối lượng nhưng không nêu cơ sở – đã bỏ/).waitFor();
      if (await sug.getByText(/12000|12\.000/).count()) throw new Error('Đề xuất có giá');
      await page.screenshot({ path: join(shots, '18-tro-ly-ai.png'), fullPage: true });
      const row = sug.locator('div.rounded', { hasText: 'Tủ rack 42U' }).first();
      await row.getByRole('button', { name: 'Duyệt → BOQ' }).click();
      const dlg = page.getByRole('dialog', { name: 'Duyệt đề xuất → dòng BOQ (Nháp)' });
      await dlg.getByLabel('Cơ sở khối lượng').fill('Hồ sơ yêu cầu trang 1: 2 tủ rack 42U');
      await dlg.getByRole('button', { name: 'Thêm vào BOQ' }).click();
      await dlg.waitFor({ state: 'detached' });
      await sug.getByText('Đã thêm vào BOQ').waitFor();
      await page.getByRole('link', { name: 'Mở BOQ' }).click();
      await page.getByText('Tủ rack 42U').first().waitFor();
    });

    // ───────── Sprint 7: phương án thiết kế (AI GIẢ LẬP), 11.1 / 11.5, OCR ─────────
    await step('Phương án thiết kế: AI soạn nháp từ hồ sơ MẬT (xác nhận), không có giá', async () => {
      const ds = await call('GET', '/disciplines');
      await call('POST', `/projects/${aiProjectId}/boq/categories`, { disciplineId: ds.find((d) => d.code === 'NETWORK_IT').id, name: 'Mạng (phương án)' });
      await page.goto(`${BASE}/projects/${aiProjectId}`);
      await page.getByRole('main').getByRole('link', { name: 'Phương án thiết kế' }).click();
      await page.getByRole('button', { name: 'AI soạn nháp' }).click();
      const dlg = page.getByRole('dialog', { name: 'AI soạn nháp phương án thiết kế' });
      await dlg.getByLabel('Bộ môn').selectOption({ label: 'Hạ tầng mạng và CNTT' });
      await dlg.getByLabel('Tên phương án').fill('Mạng LAN 2 tầng');
      await dlg.getByLabel('Yêu cầu cho AI').fill('Đề xuất phương án mạng theo hồ sơ');
      await dlg.getByLabel('Gửi kèm Yeu cau khach hang').check();
      await dlg.getByRole('button', { name: 'Gửi cho AI' }).click();
      await page.getByRole('dialog', { name: 'Gửi tài liệu mật ra AI bên ngoài?' }).getByRole('button', { name: 'Tôi xác nhận gửi' }).click();
      const detail = page.getByTestId('design-detail');
      await detail.getByTestId('design-status').getByText('AI soạn nháp').waitFor();
      await detail.getByText(/Hồ sơ nêu: YEU CAU: 120 diem mang Cat6/).waitFor();
      await detail.getByTestId('design-items').getByText('Tủ rack 42U').waitFor();
      if (await detail.getByText(/12\.?000/).count()) throw new Error('Phương án có giá');
      await page.screenshot({ path: join(shots, '19-phuong-an-ai.png'), fullPage: true });
    });

    await step('Phương án: gửi duyệt; không duyệt phải ghi lý do; sửa → R2; duyệt ghi tên', async () => {
      const detail = page.getByTestId('design-detail');
      await detail.getByRole('button', { name: 'Gửi duyệt' }).click();
      await detail.getByTestId('design-status').getByText('Chờ duyệt').waitFor();
      await detail.getByRole('button', { name: 'Duyệt / Không duyệt' }).click();
      let dlg = page.getByRole('dialog');
      await dlg.getByLabel('Người duyệt').fill('Trưởng phòng kỹ thuật');
      await dlg.getByRole('button', { name: 'Không duyệt' }).click();
      await dlg.getByText(/Ghi lý do không duyệt/).waitFor();
      await dlg.getByLabel('Ghi chú duyệt').fill('Thiếu khối lượng cáp');
      await dlg.getByRole('button', { name: 'Không duyệt' }).click();
      await dlg.waitFor({ state: 'detached' });
      await detail.getByTestId('design-status').getByText('Không duyệt').waitFor();
      await detail.getByRole('button', { name: /Sửa \(tạo phiên bản mới\)/ }).click();
      dlg = page.getByRole('dialog');
      await dlg.getByLabel('Khối lượng 1', { exact: true }).fill('2400');
      await dlg.getByRole('button', { name: 'Lưu phiên bản mới' }).click();
      await dlg.getByText(/chưa ghi cơ sở/).waitFor();
      await dlg.getByLabel('Cơ sở khối lượng 1').fill('Bóc từ bản vẽ mặt bằng (kiểm thử)');
      await dlg.getByLabel('Ghi chú phiên bản').fill('Bổ sung khối lượng cáp');
      await dlg.getByRole('button', { name: 'Lưu phiên bản mới' }).click();
      await dlg.waitFor({ state: 'detached' });
      await detail.getByTestId('design-status').getByText('Chờ duyệt').waitFor();
      await detail.getByTestId('design-items').getByText('2.400').waitFor();
      await detail.getByRole('button', { name: 'Duyệt / Không duyệt' }).click();
      dlg = page.getByRole('dialog');
      await dlg.getByLabel('Người duyệt').fill('Trưởng phòng kỹ thuật');
      await dlg.getByRole('button', { name: 'Duyệt', exact: true }).click();
      await dlg.waitFor({ state: 'detached' });
      await detail.getByTestId('design-status').getByText('Đã duyệt').waitFor();
      await detail.getByTestId('design-approvals').getByText(/Duyệt.*R2 · Trưởng phòng kỹ thuật/).waitFor();
    });

    await step('Phương án: chuyển sang BOQ (không giá); xuất thuyết minh 11.1 Word, kế hoạch thi công 11.5 PDF', async () => {
      const detail = page.getByTestId('design-detail');
      await detail.getByRole('button', { name: 'Chuyển sang BOQ' }).click();
      const dlg = page.getByRole('dialog');
      await selectByText(dlg.getByLabel('Nhóm BOQ'), 'Mạng (phương án)');
      await dlg.getByRole('button', { name: 'Chuyển sang BOQ' }).click();
      await dlg.waitFor({ state: 'detached' });
      await detail.getByTestId('design-approvals').getByText(/Chuyển sang BOQ/).waitFor();
      if (await detail.getByRole('button', { name: 'Chuyển sang BOQ' }).count()) throw new Error('Vẫn chuyển BOQ lần 2 được');
      const f = await expectDownload(() => detail.getByTestId('export-proposal').getByRole('button', { name: /Word/ }).click(), 'docx');
      if (!f.name.startsWith('ThuyetMinhKyThuat_')) throw new Error(f.name);
      const p = await expectDownload(() => page.getByTestId('export-plan').getByRole('button', { name: /PDF/ }).click(), 'pdf');
      if (!p.name.startsWith('KeHoachThiCong_')) throw new Error(p.name);
      await page.screenshot({ path: join(shots, '20-phuong-an-duyet.png'), fullPage: true });
      await page.goto(`${BASE}/projects/${aiProjectId}/boq`);
      const row = page.getByRole('row', { name: /Cáp mạng Cat6 UTP/ });
      await row.getByText('2.400', { exact: true }).waitFor();
    });

    await step('OCR: AI soạn nháp dùng chữ nhận dạng từ ảnh scan (không cần model đọc ảnh)', async () => {
      const png = readFileSync(new URL('../../api/test/fixtures/ocr-sample.png', import.meta.url));
      const fd = new FormData();
      fd.append('file', new Blob([png], { type: 'image/png' }), 'ban-ve-scan.png');
      fd.append('isConfidential', 'false');
      fd.append('category', 'DRAWING');
      const up = await fetch(`${API}/projects/${aiProjectId}/documents`, { method: 'POST', body: fd, headers: authHeaders() });
      if (!up.ok) throw new Error(`Tải ảnh lỗi ${up.status}`);
      await page.goto(`${BASE}/projects/${aiProjectId}/design`);
      await page.getByRole('button', { name: 'AI soạn nháp' }).click();
      const dlg = page.getByRole('dialog', { name: 'AI soạn nháp phương án thiết kế' });
      await dlg.getByLabel('Bộ môn').selectOption({ label: 'Hệ thống điện' });
      await dlg.getByLabel('Tên phương án').fill('Cấp điện theo bản vẽ scan');
      await dlg.getByLabel('Yêu cầu cho AI').fill('Theo bản vẽ scan');
      await dlg.getByLabel('Gửi kèm ban-ve-scan').check();
      await dlg.getByLabel('Cách gửi').selectOption('OCR');
      await dlg.getByRole('button', { name: 'Gửi cho AI' }).click();
      const detail = page.getByTestId('design-detail');
      await detail.getByText(/ban-ve-scan\.png \(v1\) · OCR/).waitFor();
      await detail.getByText(/OCR – có thể sai/).waitFor();
      await detail.getByTestId('engineering-checks').getByText(/tiết diện dây/).waitFor();
    });

    await step('Nhật ký sử dụng AI ghi cả lần lỗi và lần dự phòng', async () => {
      await page.goto(`${BASE}/ai-config`);
      await page.getByText('RATE_LIMIT').first().waitFor();
      await page.getByText('dự phòng').first().waitFor();
    });
  } finally {
    // Trả cấu hình AI về như trước khi kiểm thử (không để provider trỏ vào máy chủ giả lập)
    if (aiRestore) {
      await call('PUT', '/ai/routing', aiRestore.routing.primaryModelId ? aiRestore.routing : { primaryModelId: null, fallbackModelIds: [], visionModelId: null }).catch(() => call('PUT', '/ai/routing', { primaryModelId: null, fallbackModelIds: [], visionModelId: null }));
      if (!aiRestore.hadKey) await call('DELETE', '/ai/providers/GROQ/key').catch(() => {});
      await call('PUT', '/ai/providers/GROQ', { ...aiRestore.groq, enabled: false }).catch(() => {});
    }
  }

  let cadProjectId;
  await step('Bản vẽ CAD: tải DXF, phân tích trên máy chủ (block, chiều dài, diện tích, chữ)', async () => {
    const p = await call('POST', '/projects', { name: `[KIỂM THỬ] Bản vẽ CAD ${stamp}`, scopeOfWork: 'Điện, mạng theo bản vẽ DXF' });
    cadProjectId = p.id;
    await call('POST', `/projects/${p.id}/boq`, {});
    const ds = await call('GET', '/disciplines');
    await call('POST', `/projects/${p.id}/boq/categories`, { disciplineId: ds.find((d) => d.code === 'ELECTRICAL').id, name: 'Điện (bản vẽ)' });
    await call('POST', `/projects/${p.id}/boq/categories`, { disciplineId: ds.find((d) => d.code === 'NETWORK_IT').id, name: 'Mạng (bản vẽ)' });
    await page.goto(`${BASE}/projects/${p.id}`);
    const dxf = readFileSync(new URL('../../api/test/fixtures/cad_sample.dxf', import.meta.url));
    await page.locator('select').first().selectOption('DRAWING');
    await page.locator('input[type="file"]').first().setInputFiles({ name: `Mặt bằng điện ${stamp}.dxf`, mimeType: 'application/dxf', buffer: dxf });
    await page.getByText(`Đã tải lên “Mặt bằng điện ${stamp}.dxf”.`).waitFor();
    await page.getByRole('link', { name: 'Phân tích', exact: true }).click();
    await page.getByRole('heading', { name: 'Phân tích bản vẽ CAD' }).waitFor();
    await page.getByRole('button', { name: new RegExp(`Phân tích Mặt bằng điện ${stamp}`) }).click();
    await page.getByText('Đơn vị: mm').waitFor();
    await page.getByRole('cell', { name: 'O_CAM', exact: true }).waitFor();
    await page.getByTestId('cad-warnings').getByText(/BÊN TRONG block/).waitFor();
    await page.getByRole('tab', { name: /^Diện tích/ }).click();
    await page.getByRole('cell', { name: '20', exact: true }).waitFor();
    await page.getByRole('tab', { name: /^Chữ/ }).click();
    await page.getByRole('cell', { name: 'PHÒNG KHÁCH' }).waitFor();
    await page.screenshot({ path: join(shots, '22-ban-ve-cad.png'), fullPage: true });
  });

  await step('Bản vẽ CAD: chọn số liệu → dòng BOQ nháp (máy chủ tính khối lượng, ghi nguồn, cảnh báo điện)', async () => {
    await page.getByRole('tab', { name: /^Đếm block/ }).click();
    await page.getByLabel('Chọn Block "O_CAM" · layer E_DIEN').check();
    await page.getByRole('tab', { name: /^Chiều dài/ }).click();
    await page.getByLabel('Chọn Chiều dài · layer TUONG').check();
    await page.getByRole('button', { name: /Đưa 2 số liệu vào BOQ/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Đưa số liệu bản vẽ vào BOQ' });
    await dlg.getByLabel('Tên hạng mục 1').fill('Ổ cắm đôi 3 chấu');
    await selectByText(dlg.getByLabel('Nhóm 1'), 'Điện (bản vẽ)');
    await dlg.getByLabel('Tên hạng mục 2').fill('Ống luồn dây mạng');
    await selectByText(dlg.getByLabel('Nhóm 2'), 'Mạng (bản vẽ)');
    await dlg.getByLabel('Hệ số 2').fill('1,1');
    await dlg.getByRole('checkbox', { name: 'xác nhận' }).nth(1).check();
    await dlg.getByRole('cell', { name: '7,7 m', exact: true }).waitFor();
    await page.screenshot({ path: join(shots, '23-ban-ve-sang-boq.png'), fullPage: true });
    await dlg.getByRole('button', { name: /Tạo 2 dòng BOQ/ }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.getByText('Đã tạo 2 dòng BOQ').waitFor();
    await page.getByRole('cell', { name: 'Ổ cắm đôi 3 chấu' }).waitFor();
    const boq = await call('GET', `/projects/${cadProjectId}/boq`);
    const socket = boq.items.find((i) => i.name === 'Ổ cắm đôi 3 chấu');
    const conduit = boq.items.find((i) => i.name === 'Ống luồn dây mạng');
    if (Number(socket.quantity) !== 3 || Number(conduit.quantity) !== 7.7) throw new Error(`Khối lượng sai: ${socket.quantity} / ${conduit.quantity}`);
    if (socket.status !== 'DRAFT' || socket.unitCost !== null || socket.sourceType !== 'DRAWING') throw new Error('Dòng BOQ phải là nháp, không giá, nguồn bản vẽ');
    if (!/Kỹ sư điện phải tính toán/.test(socket.note)) throw new Error('Thiếu cảnh báo kỹ sư điện');
    await page.goto(`${BASE}/projects/${cadProjectId}/boq`);
    await page.getByRole('row', { name: /Ống luồn dây mạng/ }).getByText('7,7', { exact: true }).waitFor();
  });

  await step('Thư viện vật tư: nhập hàng loạt từ Excel (file mẫu, xem trước, trùng mã bỏ qua, xác nhận)', async () => {
    const tpl = await fetch(`${API}/library-imports/material/template`, { headers: authHeaders() });
    if (!tpl.ok || !(tpl.headers.get('content-type') ?? '').includes('spreadsheetml')) throw new Error('Không tải được file mẫu vật tư');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await tpl.arrayBuffer());
    const ws = wb.getWorksheet('Dữ liệu');
    ws.addRow([`XL-${stamp}-1`, `Cáp quang XL ${stamp} (MẪU)`, 'm', '', 'NETWORK_IT', 'Commscope', 'OM3']);
    ws.addRow([`XL-${stamp}-1`, `Trùng mã XL ${stamp}`, 'm']);
    ws.addRow(['', `Thiếu đơn vị XL ${stamp}`, '']);
    ws.addRow(['', `Hộp phối quang XL ${stamp} (MẪU)`, 'Cái']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    await page.goto(`${BASE}/materials`);
    await page.getByTestId('library-import-material').click();
    await page.getByLabel('File Excel').setInputFiles({ name: `Vật tư ${stamp}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buf });
    await page.getByRole('button', { name: 'Xem trước' }).click();
    const sum = page.getByTestId('library-import-summary');
    await sum.getByText('2 tạo mới').waitFor();
    await sum.getByText('2 lỗi').waitFor();
    await page.getByTestId('import-row-3').getByText('Trùng mã với dòng 2 trong file').waitFor();
    await page.getByText('Sẽ nhập 2 dòng').waitFor();
    await page.screenshot({ path: join(shots, '60-nhap-vat-tu-excel.png'), fullPage: true });
    await page.getByRole('button', { name: 'Xác nhận nhập' }).click();
    await page.getByTestId('library-import-done').getByText(/Đã nhập xong: 2 tạo mới/).waitFor();
    await page.getByRole('button', { name: 'Đóng' }).last().click();
    await page.getByPlaceholder(/Tìm theo tên/).fill(`XL ${stamp}`);
    await page.getByText(`Cáp quang XL ${stamp} (MẪU)`).waitFor();
    await page.getByText(`Hộp phối quang XL ${stamp} (MẪU)`).waitFor();
  });

  await step('Định mức / đơn giá nhân công / nhà cung cấp: có nút nhập Excel và tải được file mẫu', async () => {
    for (const [url, kind] of [['/norms', 'norm'], ['/labor-rates', 'labor-rate'], ['/suppliers', 'supplier']]) {
      await page.goto(`${BASE}${url}`);
      await page.getByTestId(`library-import-${kind}`).click();
      await page.getByRole('link', { name: 'file mẫu' }).waitFor();
      const href = await page.getByRole('link', { name: 'file mẫu' }).getAttribute('href');
      const r = await fetch(href, { headers: authHeaders() });
      if (!r.ok) throw new Error(`Không tải được file mẫu ${kind}`);
      await page.keyboard.press('Escape');
    }
  });

  await step('BOQ: chưa có import đã xác nhận → hướng dẫn từng bước + nút đến Hồ sơ và bản vẽ', async () => {
    const p = await call('POST', '/projects', { name: `Dự án chưa import ${stamp} (MẪU)` });
    await call('POST', `/projects/${p.id}/boq`, {});
    await page.goto(`${BASE}/projects/${p.id}/boq`);
    await page.getByRole('button', { name: 'Tạo từ import Excel' }).click();
    const box = page.getByTestId('from-import-empty');
    await box.getByText('Dự án chưa có phiên import Excel nào đã xác nhận.').waitFor();
    await box.getByText(/Bấm nút/).waitFor();
    await box.getByRole('button', { name: 'Đến mục Hồ sơ và bản vẽ' }).click();
    await page.waitForURL(new RegExp(`/projects/${p.id}#ho-so$`));
    await page.getByText('Hồ sơ và bản vẽ').first().waitFor();
  });

  await step('Sidebar: mọi module đã triển khai, mở được Phương án thiết kế / Đơn giá nhân công', async () => {
    await page.goto(`${BASE}/`);
    const nav = page.getByRole('navigation');
    if (await nav.getByText(/^S\d+$/).count()) throw new Error('Còn module đánh dấu chưa triển khai');
    await nav.getByRole('link', { name: 'Phương án thiết kế' }).click();
    await page.getByRole('heading', { name: 'Phương án thiết kế' }).waitFor();
    await nav.getByRole('link', { name: 'Đơn giá nhân công' }).click();
    await page.getByRole('heading', { name: 'Thư viện đơn giá nhân công' }).waitFor();
  });

  await step('Trang cài đặt hiển thị health check', async () => {
    await page.goto(`${BASE}/settings`);
    await page.getByText('Cơ sở dữ liệu PostgreSQL').waitFor();
  });

  const viewerEmail = `xem${stamp}@kiemthu.local`;
  const viewerTemp = `TamThoi${stamp}a`;
  await step('Người dùng: tạo tài khoản vai trò “Chỉ xem” với mật khẩu tạm; xem ma trận quyền', async () => {
    await page.goto(`${BASE}/users`);
    await page.getByRole('heading', { name: 'Người dùng & phân quyền' }).waitFor();
    await page.getByText('backup.run', { exact: true }).waitFor(); // dòng quyền sao lưu trong ma trận
    await page.getByRole('button', { name: 'Thêm người dùng' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.locator('input[name="fullName"]').fill(`[KIỂM THỬ] Người xem ${stamp}`);
    await dlg.locator('input[name="email"]').fill(viewerEmail);
    await dlg.locator('input[name="password"]').fill('ngan');
    await dlg.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await dlg.getByText('Chọn ít nhất một vai trò').waitFor();
    await dlg.getByText('Mật khẩu tối thiểu 10 ký tự').waitFor();
    await dlg.locator('input[name="password"]').fill(viewerTemp);
    await dlg.getByRole('checkbox', { name: 'Chỉ xem' }).check();
    await dlg.getByRole('button', { name: 'Tạo tài khoản' }).click();
    const row = page.locator(`tr[data-email="${viewerEmail}"]`);
    await row.getByText('Chờ đổi mật khẩu tạm').waitFor();
    await page.screenshot({ path: join(shots, '25-nguoi-dung.png'), fullPage: true });
  });

  await step('Người dùng mới: buộc đổi mật khẩu tạm; vai trò “Chỉ xem” không thấy và không mở được chức năng quản trị', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
    try {
      const p2 = await ctx.newPage();
      await p2.goto(`${BASE}/login`);
      await p2.locator('input[name="email"]').fill(viewerEmail);
      await p2.locator('input[name="password"]').fill(viewerTemp);
      await p2.getByRole('button', { name: 'Đăng nhập' }).click();
      await p2.waitForURL(/\/account\?required=1/);
      await p2.getByText('Bạn đang dùng mật khẩu tạm').waitFor();
      await p2.locator('input[name="currentPassword"]').fill(viewerTemp);
      await p2.locator('input[name="newPassword"]').fill(`MoiDoi${stamp}xyz`);
      await p2.locator('input[name="confirm"]').fill(`MoiDoi${stamp}xyz`);
      await p2.getByRole('button', { name: 'Đổi mật khẩu' }).click();
      await p2.waitForURL(`${BASE}/`);
      const nav = p2.getByRole('navigation');
      await nav.getByRole('link', { name: 'Quản lý dự án' }).waitFor();
      for (const hidden of ['Người dùng & phân quyền', 'Sao lưu dữ liệu', 'Cấu hình AI']) {
        if (await nav.getByRole('link', { name: hidden }).count()) throw new Error(`Vai trò Chỉ xem vẫn thấy “${hidden}”`);
      }
      await p2.goto(`${BASE}/users`);
      await p2.getByText('Bạn không có quyền thực hiện thao tác này').first().waitFor();
      await p2.screenshot({ path: join(shots, '26-chi-xem-bi-tu-choi.png'), fullPage: true });
    } finally {
      await ctx.close();
    }
  });

  await step('Sao lưu: tạo bản sao lưu có ghi chú, kiểm tra toàn vẹn SHA-256, xóa có xác nhận', async () => {
    await page.goto(`${BASE}/backups`);
    await page.getByRole('heading', { name: 'Sao lưu dữ liệu' }).waitFor();
    const note = `[KIỂM THỬ] Sao lưu ${stamp}`;
    await page.locator('input[name="note"]').fill(note);
    await page.getByRole('button', { name: 'Sao lưu ngay' }).click();
    await page.getByText(/Đã tạo bản sao lưu sati-backup-/).waitFor({ timeout: 60000 });
    const row = page.locator('tr', { hasText: note });
    await row.waitFor();
    const name = await row.getAttribute('data-backup');
    await row.getByRole('button', { name: `Kiểm tra ${name}` }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText('Bản sao lưu nguyên vẹn, dùng được để phục hồi.').waitFor({ timeout: 60000 });
    await dlg.getByText('SHA-256 database.dump').waitFor();
    await page.screenshot({ path: join(shots, '27-sao-luu.png'), fullPage: true });
    await page.keyboard.press('Escape');
    await row.getByRole('button', { name: `Xóa ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xóa bản sao lưu' }).click();
    await page.locator(`tr[data-backup="${name}"]`).waitFor({ state: 'detached' });
  });

  await step('Đăng xuất: phiên bị thu hồi, mở lại trang bị chuyển về đăng nhập', async () => {
    allow401 = true;
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await page.waitForURL(/\/login/);
    const r = await fetch(`${API}/projects`, { headers: authHeaders() });
    if (r.status !== 401) throw new Error(`Cookie cũ vẫn dùng được sau đăng xuất (HTTP ${r.status})`);
    await page.goto(`${BASE}/projects`);
    await page.waitForURL(/\/login\?next=/);
  });

  await step('Không có lỗi console trên trình duyệt', async () => {
    if (consoleErrors.length) throw new Error(consoleErrors.join(' | '));
  });
} catch {
  await page.screenshot({ path: join(shots, 'loi.png'), fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  for (const r of results) console.log(r.join(' '));
  console.log(`Ảnh chụp: ${shots}`);
  const failed = results.some((r) => r[0] === '✗');
  process.exit(failed ? 1 : 0);
}
