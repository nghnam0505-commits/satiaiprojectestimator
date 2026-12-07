-- CreateEnum
CREATE TYPE "BoqSheetStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED');

-- CreateEnum
CREATE TYPE "BoqItemType" AS ENUM ('MATERIAL', 'EQUIPMENT', 'LABOR', 'CONSUMABLE', 'SERVICE', 'WORK_PACKAGE');

-- CreateEnum
CREATE TYPE "BoqFormulaType" AS ENUM ('MANUAL', 'L_W', 'L_W_H', 'QTY_X_POSITIONS', 'POINTS_X_NORM', 'DRAWING');

-- CreateEnum
CREATE TYPE "BoqCostSource" AS ENUM ('NONE', 'LIBRARY_QUOTE', 'MANUAL');

-- CreateEnum
CREATE TYPE "BoqItemStatus" AS ENUM ('DRAFT', 'APPROVED');

-- CreateEnum
CREATE TYPE "BoqSourceType" AS ENUM ('MANUAL', 'EXCEL_IMPORT', 'DRAWING', 'AI_SUGGESTION');

-- CreateTable
CREATE TABLE "disciplines" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disciplines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boq_sheets" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "status" "BoqSheetStatus" NOT NULL DEFAULT 'DRAFT',
    "current_revision_no" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "next_item_no" INTEGER NOT NULL DEFAULT 1,
    "note" TEXT,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "boq_sheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boq_categories" (
    "id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "discipline_id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "boq_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boq_items" (
    "id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "item_type" "BoqItemType" NOT NULL DEFAULT 'MATERIAL',
    "material_id" UUID,
    "name" VARCHAR(500) NOT NULL,
    "description" TEXT,
    "brand" VARCHAR(100),
    "model" VARCHAR(150),
    "origin" VARCHAR(100),
    "unit_name" VARCHAR(50),
    "quantity" DECIMAL(18,4),
    "formula_type" "BoqFormulaType" NOT NULL DEFAULT 'MANUAL',
    "formula_params" JSONB NOT NULL DEFAULT '{}',
    "factor" DECIMAL(10,4),
    "factor_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "formula_text" VARCHAR(500),
    "unit_cost" DECIMAL(20,4),
    "cost_amount" DECIMAL(22,0),
    "cost_source" "BoqCostSource" NOT NULL DEFAULT 'NONE',
    "supplier_quote_id" UUID,
    "cost_note" VARCHAR(500),
    "source_type" "BoqSourceType" NOT NULL DEFAULT 'MANUAL',
    "note" TEXT,
    "status" "BoqItemStatus" NOT NULL DEFAULT 'DRAFT',
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "boq_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boq_item_sources" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "source_type" "BoqSourceType" NOT NULL,
    "document_id" UUID,
    "document_version_no" INTEGER,
    "file_name" VARCHAR(255),
    "sheet_or_page" VARCHAR(100),
    "layer" VARCHAR(100),
    "reference" VARCHAR(255),
    "import_row_id" UUID,
    "method" VARCHAR(100) NOT NULL,
    "confidence" DECIMAL(5,4),
    "verification_status" VARCHAR(20) NOT NULL DEFAULT 'UNVERIFIED',
    "note" VARCHAR(1000),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boq_item_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boq_approvals" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "note" VARCHAR(1000),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boq_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boq_revisions" (
    "id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "note" VARCHAR(1000),
    "snapshot" JSONB NOT NULL,
    "total_cost" DECIMAL(22,0) NOT NULL,
    "item_count" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boq_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "disciplines_code_key" ON "disciplines"("code");

-- CreateIndex
CREATE UNIQUE INDEX "boq_sheets_project_id_key" ON "boq_sheets"("project_id");

-- CreateIndex
CREATE INDEX "boq_categories_sheet_id_idx" ON "boq_categories"("sheet_id");

-- CreateIndex
CREATE INDEX "boq_items_category_id_idx" ON "boq_items"("category_id");

-- CreateIndex
CREATE INDEX "boq_items_material_id_idx" ON "boq_items"("material_id");

-- CreateIndex
CREATE UNIQUE INDEX "boq_items_sheet_id_code_key" ON "boq_items"("sheet_id", "code");

-- CreateIndex
CREATE INDEX "boq_item_sources_item_id_idx" ON "boq_item_sources"("item_id");

-- CreateIndex
CREATE INDEX "boq_approvals_item_id_idx" ON "boq_approvals"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "boq_revisions_sheet_id_revision_no_key" ON "boq_revisions"("sheet_id", "revision_no");

-- AddForeignKey
ALTER TABLE "boq_sheets" ADD CONSTRAINT "boq_sheets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_categories" ADD CONSTRAINT "boq_categories_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "boq_sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_categories" ADD CONSTRAINT "boq_categories_discipline_id_fkey" FOREIGN KEY ("discipline_id") REFERENCES "disciplines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_items" ADD CONSTRAINT "boq_items_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "boq_sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_items" ADD CONSTRAINT "boq_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "boq_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_items" ADD CONSTRAINT "boq_items_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_item_sources" ADD CONSTRAINT "boq_item_sources_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "boq_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_approvals" ADD CONSTRAINT "boq_approvals_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "boq_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boq_revisions" ADD CONSTRAINT "boq_revisions_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "boq_sheets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phiên bản BOQ chỉ được ghi thêm (Phần 12.10: không xóa lịch sử dự toán)
CREATE OR REPLACE FUNCTION sati_block_boq_revision_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'boq_revisions là bảng chỉ thêm (append-only): không được % dữ liệu', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_boq_revisions_append_only
BEFORE UPDATE OR DELETE ON boq_revisions
FOR EACH ROW EXECUTE FUNCTION sati_block_boq_revision_change();
