import { execSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Chuẩn bị database kiểm thử riêng (DATABASE_URL_TEST) – KHÔNG chạy trên database thật.
 * Áp dụng migration, xóa dữ liệu nghiệp vụ, seed dữ liệu nền.
 */
export default async function globalSetup() {
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const envFile = path.join(repoRoot, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('Thiếu DATABASE_URL_TEST (database riêng cho kiểm thử)');
  if (url === process.env.DATABASE_URL) throw new Error('DATABASE_URL_TEST không được trùng DATABASE_URL');
  const env = { ...process.env, DATABASE_URL: url };
  execSync('npx prisma migrate deploy', { cwd: repoRoot, env, stdio: 'pipe' });
  execSync(
    `npx prisma db execute --stdin --schema prisma/schema.prisma`,
    {
      cwd: repoRoot, env, stdio: ['pipe', 'pipe', 'pipe'],
      input:
        'TRUNCATE cad_analyses, design_approvals, design_revisions, design_options, labor_rates, ai_suggestions, ai_messages, ai_conversations, ai_usage_logs, ai_models, ai_providers, ai_prompt_templates, export_logs, quotation_revisions, quotation_items, quotation_headers, estimate_approvals, estimate_revisions, estimate_items, estimate_tax_rules, margin_rules, project_costs, estimates, tax_rates, norms, boq_approvals, boq_item_sources, boq_items, boq_categories, boq_revisions, boq_sheets, disciplines, import_rows, import_batches, material_price_history, supplier_quotes, material_suppliers, unit_conversions, ' +
        'materials, material_brands, suppliers, units, material_categories, audit_logs, document_versions, project_documents, project_status_history, project_settings, project_members, projects, contacts, customers, code_sequences RESTART IDENTITY CASCADE; DELETE FROM system_settings WHERE key LIKE \'company%\' OR key LIKE \'ai%\';',
    },
  );
  execSync('npx tsx prisma/seed/seed.ts', { cwd: repoRoot, env, stdio: 'pipe' });
}
