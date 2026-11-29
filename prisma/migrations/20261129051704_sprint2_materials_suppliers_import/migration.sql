-- CreateEnum
CREATE TYPE "CostBasis" AS ENUM ('EX_VAT', 'INC_VAT', 'DELIVERED_SITE', 'WAREHOUSE', 'WITH_SHIPPING');

-- CreateEnum
CREATE TYPE "QuoteSource" AS ENUM ('MANUAL', 'IMPORT');

-- CreateEnum
CREATE TYPE "PriceType" AS ENUM ('PURCHASE', 'MARKET_REFERENCE', 'AWARDED_BID_REFERENCE', 'SELLING_REFERENCE');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ImportRowDecision" AS ENUM ('CREATE_NEW', 'LINK_EXISTING', 'SKIP');

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_conversions" (
    "id" UUID NOT NULL,
    "from_unit_id" UUID NOT NULL,
    "to_unit_id" UUID NOT NULL,
    "material_id" UUID,
    "factor" DECIMAL(18,6) NOT NULL,
    "note" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_conversions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "parent_id" UUID,
    "discipline_code" VARCHAR(30),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "material_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_brands" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materials" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(500) NOT NULL,
    "normalized_name" VARCHAR(500) NOT NULL,
    "category_id" UUID,
    "discipline_code" VARCHAR(30),
    "brand_id" UUID,
    "model" VARCHAR(150),
    "specification" TEXT,
    "origin" VARCHAR(100),
    "unit_id" UUID NOT NULL,
    "description" TEXT,
    "image_path" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "tax_code" VARCHAR(20),
    "address" VARCHAR(500),
    "phone" VARCHAR(30),
    "email" VARCHAR(150),
    "contact_name" VARCHAR(150),
    "payment_terms" VARCHAR(500),
    "delivery_terms" VARCHAR(500),
    "warranty_terms" VARCHAR(500),
    "note" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_suppliers" (
    "material_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "supplier_sku" VARCHAR(100),
    "lead_time_days" INTEGER,
    "warranty_months" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_suppliers_pkey" PRIMARY KEY ("material_id","supplier_id")
);

-- CreateTable
CREATE TABLE "supplier_quotes" (
    "id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "supplier_id" UUID,
    "unit_id" UUID NOT NULL,
    "quote_date" DATE NOT NULL,
    "valid_until" DATE,
    "purchase_price" DECIMAL(20,4) NOT NULL,
    "price_includes_vat" BOOLEAN NOT NULL,
    "vat_rate" DECIMAL(9,6),
    "discount_mode" VARCHAR(10),
    "discount_value" DECIMAL(20,6),
    "shipping_per_unit" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "shipping_included_in_price" BOOLEAN NOT NULL DEFAULT false,
    "cost_basis" "CostBasis" NOT NULL,
    "unit_cost" DECIMAL(20,4) NOT NULL,
    "cost_breakdown" JSONB NOT NULL,
    "lead_time_days" INTEGER,
    "payment_terms" VARCHAR(500),
    "warranty_months" INTEGER,
    "quoted_brand" VARCHAR(100),
    "quoted_model" VARCHAR(150),
    "quoted_origin" VARCHAR(100),
    "document_version_id" UUID,
    "source_type" "QuoteSource" NOT NULL DEFAULT 'MANUAL',
    "import_batch_id" UUID,
    "note" TEXT,
    "is_voided" BOOLEAN NOT NULL DEFAULT false,
    "voided_reason" VARCHAR(500),
    "voided_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_price_history" (
    "id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "supplier_quote_id" UUID,
    "price_type" "PriceType" NOT NULL,
    "unit_price" DECIMAL(20,4) NOT NULL,
    "unit_cost" DECIMAL(20,4),
    "effective_date" DATE NOT NULL,
    "source" VARCHAR(500) NOT NULL,
    "import_batch_id" UUID,
    "note" VARCHAR(1000),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "document_id" UUID NOT NULL,
    "document_version_no" INTEGER NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "sheet_name" VARCHAR(100) NOT NULL,
    "header_row" INTEGER NOT NULL,
    "data_start_row" INTEGER NOT NULL,
    "data_end_row" INTEGER,
    "column_mapping" JSONB NOT NULL,
    "options" JSONB NOT NULL DEFAULT '{}',
    "summary" JSONB NOT NULL DEFAULT '{}',
    "status" "ImportStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_rows" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "merged_rows" INTEGER[],
    "line_no" VARCHAR(30),
    "parent_line_no" VARCHAR(30),
    "is_group" BOOLEAN NOT NULL DEFAULT false,
    "raw" JSONB NOT NULL,
    "parsed" JSONB NOT NULL,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "matched_material_id" UUID,
    "match_reason" VARCHAR(100),
    "decision" "ImportRowDecision" NOT NULL DEFAULT 'SKIP',
    "result_material_id" UUID,

    CONSTRAINT "import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "units_code_key" ON "units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "unit_conversions_from_unit_id_to_unit_id_material_id_key" ON "unit_conversions"("from_unit_id", "to_unit_id", "material_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_categories_code_key" ON "material_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "material_brands_name_key" ON "material_brands"("name");

-- CreateIndex
CREATE UNIQUE INDEX "materials_code_key" ON "materials"("code");

-- CreateIndex
CREATE INDEX "materials_normalized_name_idx" ON "materials"("normalized_name");

-- CreateIndex
CREATE INDEX "materials_category_id_idx" ON "materials"("category_id");

-- CreateIndex
CREATE INDEX "materials_deleted_at_idx" ON "materials"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");

-- CreateIndex
CREATE INDEX "suppliers_name_idx" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "supplier_quotes_material_id_quote_date_idx" ON "supplier_quotes"("material_id", "quote_date");

-- CreateIndex
CREATE INDEX "supplier_quotes_supplier_id_idx" ON "supplier_quotes"("supplier_id");

-- CreateIndex
CREATE INDEX "material_price_history_material_id_effective_date_idx" ON "material_price_history"("material_id", "effective_date");

-- CreateIndex
CREATE INDEX "import_batches_project_id_idx" ON "import_batches"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_rows_batch_id_row_number_key" ON "import_rows"("batch_id", "row_number");

-- AddForeignKey
ALTER TABLE "unit_conversions" ADD CONSTRAINT "unit_conversions_from_unit_id_fkey" FOREIGN KEY ("from_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_conversions" ADD CONSTRAINT "unit_conversions_to_unit_id_fkey" FOREIGN KEY ("to_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_conversions" ADD CONSTRAINT "unit_conversions_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_categories" ADD CONSTRAINT "material_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "material_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "material_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "material_brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_suppliers" ADD CONSTRAINT "material_suppliers_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_suppliers" ADD CONSTRAINT "material_suppliers_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quotes_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quotes_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quotes_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_quotes" ADD CONSTRAINT "supplier_quotes_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_price_history" ADD CONSTRAINT "material_price_history_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_price_history" ADD CONSTRAINT "material_price_history_supplier_quote_id_fkey" FOREIGN KEY ("supplier_quote_id") REFERENCES "supplier_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Bảo toàn lịch sử giá: chỉ cho phép INSERT ──
CREATE OR REPLACE FUNCTION sati_block_price_history_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'material_price_history là bảng chỉ thêm (append-only): không được % dữ liệu', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_price_history_append_only
  BEFORE UPDATE OR DELETE ON "material_price_history"
  FOR EACH ROW EXECUTE FUNCTION sati_block_price_history_change();

-- ── Báo giá NCC: không sửa giá trị, chỉ được hủy (void) ──
CREATE OR REPLACE FUNCTION sati_guard_supplier_quote() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Không được xóa báo giá nhà cung cấp, hãy hủy (void)';
  END IF;
  IF (to_jsonb(NEW) - 'is_voided' - 'voided_reason' - 'voided_at') <> (to_jsonb(OLD) - 'is_voided' - 'voided_reason' - 'voided_at') THEN
    RAISE EXCEPTION 'Không được sửa báo giá nhà cung cấp, hãy hủy và tạo báo giá mới';
  END IF;
  IF OLD.is_voided AND NOT NEW.is_voided THEN
    RAISE EXCEPTION 'Không thể khôi phục báo giá đã hủy';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_supplier_quote_guard
  BEFORE UPDATE OR DELETE ON "supplier_quotes"
  FOR EACH ROW EXECUTE FUNCTION sati_guard_supplier_quote();
