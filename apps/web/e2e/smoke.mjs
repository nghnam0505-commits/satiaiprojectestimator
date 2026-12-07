/**
 * Kiểm thử thao tác thực tế trên trình duyệt (UI smoke test) – Sprint 1 → Sprint 5.
 * Yêu cầu: API (4000), Web (3000) đang chạy, có Chrome/Chromium.
 * Chạy: CHROME_PATH=/usr/bin/google-chrome node e2e/smoke.mjs [thư-mục-ảnh]
 * Lưu ý: test TẠO dữ liệu thật trong database đang kết nối (tên có tiền tố "[KIỂM THỬ]").
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:4000/api';
/** Gọi API trực tiếp – chỉ dùng để CHUẨN BỊ dữ liệu cho bước giao diện (dự án có dự toán đủ dữ liệu). */
const call = async (method, path, body) => {
  const r = await fetch(`${API}${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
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
page.on('console', (m) => m.type() === 'error' && !expected404(m.location().url) && consoleErrors.push(m.text() + ' @ ' + m.location().url));
page.on('response', (r) => r.status() >= 400 && !(r.status() === 404 && expected404(r.url())) && consoleErrors.push(`HTTP ${r.status()} ${r.url()}`));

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

  await step('Module chưa triển khai hiển thị thông báo trung thực', async () => {
    await page.goto(`${BASE}/modules/ai-config`);
    await page.getByText('Module này chưa được triển khai.').waitFor();
  });

  await step('Trang cài đặt hiển thị health check', async () => {
    await page.goto(`${BASE}/settings`);
    await page.getByText('Cơ sở dữ liệu PostgreSQL').waitFor();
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
