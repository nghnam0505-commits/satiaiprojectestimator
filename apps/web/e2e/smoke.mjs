/**
 * Kiểm thử thao tác thực tế trên trình duyệt (UI smoke test) – Sprint 1 + Sprint 2.
 * Yêu cầu: API (4000), Web (3000) đang chạy, có Chrome/Chromium.
 * Chạy: CHROME_PATH=/usr/bin/google-chrome node e2e/smoke.mjs [thư-mục-ảnh]
 * Lưu ý: test TẠO dữ liệu thật trong database đang kết nối (tên có tiền tố "[KIỂM THỬ]").
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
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
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text() + ' @ ' + m.location().url));
page.on('response', (r) => r.status() >= 400 && consoleErrors.push(`HTTP ${r.status()} ${r.url()}`));

try {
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

  await step('Module chưa triển khai hiển thị thông báo trung thực', async () => {
    await page.goto(`${BASE}/modules/boq`);
    await page.getByText('Module này chưa được triển khai.').waitFor();
  });

  await step('Trang cài đặt hiển thị health check', async () => {
    await page.goto(`${BASE}/settings`);
    await page.getByText('Cơ sở dữ liệu PostgreSQL').waitFor();
    await page.screenshot({ path: join(shots, '05-cai-dat.png'), fullPage: true });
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
