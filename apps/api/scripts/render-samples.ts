/**
 * Dựng bộ FILE MẪU CHUẨN (mẫu SatiGroup v1) từ dữ liệu mẫu 17.4/17.5 – để xem bố cục, không phải số liệu thật.
 * Chạy: pnpm --filter @sati/api exec tsx scripts/render-samples.ts <thư-mục-đích>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { buildBoqDoc, buildInternalEstimateDoc, buildQuotationDoc } from '../src/exports/builders';
import type { DocModel } from '../src/exports/doc-model';
import { renderDocx } from '../src/exports/render-docx';
import { renderPdf } from '../src/exports/render-pdf';
import { renderXlsx } from '../src/exports/render-xlsx';
import { sampleBoq, sampleEstimate, sampleQuotation, templateCompany } from '../src/exports/sample-data';

async function main() {
  const out = path.resolve(process.argv[2] ?? 'mau-chuan');
  mkdirSync(out, { recursive: true });
  const docs: [string, DocModel][] = [
    ['MAU_BaoGia_KhachHang', buildQuotationDoc(sampleQuotation, templateCompany, null)],
    ['MAU_BaoGia_KhachHang_BanNhap', buildQuotationDoc({ ...sampleQuotation, status: 'DRAFT', revisionNo: null }, templateCompany, null)],
    ['MAU_DuToan_NoiBo', buildInternalEstimateDoc(sampleEstimate, { revisionNo: 2, createdAt: new Date('2026-12-07T08:00:00+07:00'), note: 'Phiên bản mẫu', approval: 'Đã duyệt nội bộ' }, templateCompany, null)],
    ['MAU_BOQ_NoiBo', buildBoqDoc(sampleBoq, templateCompany, null, new Date('2026-12-07T08:00:00+07:00'))],
  ];
  for (const [name, m] of docs) {
    if (name.endsWith('BanNhap')) {
      writeFileSync(path.join(out, `${name}.pdf`), await renderPdf(m));
      continue;
    }
    writeFileSync(path.join(out, `${name}.xlsx`), await renderXlsx(m));
    writeFileSync(path.join(out, `${name}.docx`), await renderDocx(m));
    writeFileSync(path.join(out, `${name}.pdf`), await renderPdf(m));
  }
  process.stdout.write(`Đã tạo file mẫu tại ${out}\n`);
}
main().catch((e) => { console.error(e); process.exit(1); });
