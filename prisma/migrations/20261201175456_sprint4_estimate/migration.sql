-- CreateEnum
CREATE TYPE "NormType" AS ENUM ('MATERIAL', 'LABOR', 'CONSUMABLE', 'WASTE', 'CONSTRUCTION');

-- CreateEnum
CREATE TYPE "TaxKind" AS ENUM ('STANDARD', 'ZERO', 'EXEMPT');

-- CreateEnum
CREATE TYPE "EstimateStatus" AS ENUM ('DRAFT', 'INTERNAL_APPROVED');

-- CreateEnum
CREATE TYPE "ContingencyMode" AS ENUM ('NONE', 'AMOUNT', 'RATE');

-- CreateEnum
CREATE TYPE "ContingencyBase" AS ENUM ('DIRECT', 'DIRECT_AND_INDIRECT');

-- CreateEnum
CREATE TYPE "ProjectCostKind" AS ENUM ('DIRECT', 'INDIRECT');

-- CreateEnum
CREATE TYPE "ProjectCostCategory" AS ENUM ('MACHINERY', 'DIRECT_TRANSPORT', 'SUBCONTRACT', 'OTHER_DIRECT', 'SURVEY', 'DESIGN', 'PROJECT_MANAGEMENT', 'SUPERVISION', 'TRAVEL', 'ACCOMMODATION', 'SITE_OFFICE', 'SAFETY', 'ACCEPTANCE', 'WARRANTY', 'OTHER_INDIRECT');

-- CreateEnum
CREATE TYPE "CostMode" AS ENUM ('AMOUNT', 'RATE');

-- CreateEnum
CREATE TYPE "CostRateBase" AS ENUM ('BOQ_DIRECT', 'DIRECT_TOTAL');

-- CreateEnum
CREATE TYPE "MarginScope" AS ENUM ('DISCIPLINE', 'CATEGORY');

-- CreateEnum
CREATE TYPE "TaxRuleScope" AS ENUM ('ITEM_TYPE', 'DISCIPLINE', 'CATEGORY');

-- AlterTable
ALTER TABLE "boq_items" ADD COLUMN     "norm_id" UUID;

-- CreateTable
CREATE TABLE "norms" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(255) NOT NULL,
    "norm_type" "NormType" NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "unit" VARCHAR(50) NOT NULL,
    "base_unit" VARCHAR(50) NOT NULL,
    "scope" TEXT,
    "reference_source" TEXT,
    "confirmed_by" VARCHAR(150),
    "confirmed_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "norms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "kind" "TaxKind" NOT NULL,
    "rate" DECIMAL(7,6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimates" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "target_margin" DECIMAL(7,6),
    "discount_rate" DECIMAL(7,6),
    "discount_amount" DECIMAL(20,0),
    "contingency_mode" "ContingencyMode" NOT NULL DEFAULT 'NONE',
    "contingency_rate" DECIMAL(7,6),
    "contingency_amount" DECIMAL(20,0),
    "contingency_base" "ContingencyBase",
    "contingency_note" TEXT,
    "note" TEXT,
    "status" "EstimateStatus" NOT NULL DEFAULT 'DRAFT',
    "approved_revision_no" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "current_revision_no" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_costs" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "kind" "ProjectCostKind" NOT NULL,
    "category" "ProjectCostCategory" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "discipline_id" UUID,
    "mode" "CostMode" NOT NULL,
    "amount" DECIMAL(20,0),
    "rate" DECIMAL(7,6),
    "base" "CostRateBase",
    "note" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "project_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "margin_rules" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "scope" "MarginScope" NOT NULL,
    "target_id" UUID NOT NULL,
    "margin" DECIMAL(7,6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "margin_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_tax_rules" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "scope" "TaxRuleScope" NOT NULL,
    "target_key" VARCHAR(60) NOT NULL,
    "tax_rate_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "estimate_tax_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_items" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "boq_item_id" UUID NOT NULL,
    "unit_sell_price" DECIMAL(20,0),
    "tax_rate_id" UUID,
    "note" TEXT,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "estimate_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_revisions" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "note" TEXT,
    "boq_revision_no" INTEGER,
    "snapshot" JSONB NOT NULL,
    "total_cost" DECIMAL(22,0) NOT NULL,
    "selling_price" DECIMAL(22,0) NOT NULL,
    "profit" DECIMAL(22,0) NOT NULL,
    "actual_margin" DECIMAL(9,6),
    "target_margin" DECIMAL(7,6),
    "vat_total" DECIMAL(22,0) NOT NULL,
    "total_payment" DECIMAL(22,0) NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_approvals" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "note" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "norms_code_version_key" ON "norms"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "tax_rates_code_key" ON "tax_rates"("code");

-- CreateIndex
CREATE UNIQUE INDEX "estimates_project_id_key" ON "estimates"("project_id");

-- CreateIndex
CREATE INDEX "project_costs_estimate_id_idx" ON "project_costs"("estimate_id");

-- CreateIndex
CREATE UNIQUE INDEX "margin_rules_estimate_id_scope_target_id_key" ON "margin_rules"("estimate_id", "scope", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_tax_rules_estimate_id_scope_target_key_key" ON "estimate_tax_rules"("estimate_id", "scope", "target_key");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_items_estimate_id_boq_item_id_key" ON "estimate_items"("estimate_id", "boq_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_revisions_estimate_id_revision_no_key" ON "estimate_revisions"("estimate_id", "revision_no");

-- AddForeignKey
ALTER TABLE "boq_items" ADD CONSTRAINT "boq_items_norm_id_fkey" FOREIGN KEY ("norm_id") REFERENCES "norms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_costs" ADD CONSTRAINT "project_costs_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_costs" ADD CONSTRAINT "project_costs_discipline_id_fkey" FOREIGN KEY ("discipline_id") REFERENCES "disciplines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_tax_rules" ADD CONSTRAINT "estimate_tax_rules_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_tax_rules" ADD CONSTRAINT "estimate_tax_rules_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_boq_item_id_fkey" FOREIGN KEY ("boq_item_id") REFERENCES "boq_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_revisions" ADD CONSTRAINT "estimate_revisions_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_approvals" ADD CONSTRAINT "estimate_approvals_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_approvals" ADD CONSTRAINT "estimate_approvals_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "estimate_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phiên bản dự toán và lịch sử duyệt chỉ được ghi thêm (Phần 12.10: không xóa lịch sử dự toán)
CREATE OR REPLACE FUNCTION sati_block_append_only_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% là bảng chỉ thêm (append-only): không được % dữ liệu', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_estimate_revisions_append_only
BEFORE UPDATE OR DELETE ON estimate_revisions
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();

CREATE TRIGGER trg_estimate_approvals_append_only
BEFORE UPDATE OR DELETE ON estimate_approvals
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();

-- Thuế suất: rate bắt buộc khi STANDARD (>0), = 0 khi ZERO, NULL khi EXEMPT
ALTER TABLE tax_rates ADD CONSTRAINT tax_rates_kind_rate_check CHECK (
  (kind = 'STANDARD' AND rate > 0 AND rate <= 1) OR (kind = 'ZERO' AND rate = 0) OR (kind = 'EXEMPT' AND rate IS NULL)
);
