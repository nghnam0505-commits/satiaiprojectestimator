-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'ISSUED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ExportDocType" AS ENUM ('BOQ', 'INTERNAL_ESTIMATE', 'QUOTATION');

-- CreateEnum
CREATE TYPE "ExportFormat" AS ENUM ('XLSX', 'DOCX', 'PDF');

-- CreateTable
CREATE TABLE "quotation_headers" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "estimate_revision_id" UUID NOT NULL,
    "estimate_revision_no" INTEGER NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "recipient_name" VARCHAR(255),
    "recipient_address" TEXT,
    "attention_to" VARCHAR(255),
    "quote_date" DATE NOT NULL,
    "validity_days" INTEGER,
    "payment_terms" TEXT,
    "delivery_terms" TEXT,
    "warranty_terms" TEXT,
    "other_terms" TEXT,
    "note" TEXT,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "current_revision_no" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "subtotal" DECIMAL(22,0) NOT NULL,
    "discount" DECIMAL(22,0) NOT NULL,
    "after_discount" DECIMAL(22,0) NOT NULL,
    "vat_total" DECIMAL(22,0) NOT NULL,
    "total_payment" DECIMAL(22,0) NOT NULL,
    "vat_by_rate" JSONB NOT NULL,
    "issued_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "quotation_headers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_items" (
    "id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "discipline_name" VARCHAR(150) NOT NULL,
    "category_name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "brand" VARCHAR(150),
    "model" VARCHAR(150),
    "origin" VARCHAR(150),
    "unit_name" VARCHAR(50),
    "quantity" DECIMAL(18,4) NOT NULL,
    "unit_price" DECIMAL(20,0) NOT NULL,
    "amount" DECIMAL(22,0) NOT NULL,
    "tax_code" VARCHAR(30),
    "tax_rate" DECIMAL(7,6),

    CONSTRAINT "quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_revisions" (
    "id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "total_payment" DECIMAL(22,0) NOT NULL,
    "note" TEXT,
    "issued_by" UUID,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotation_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "export_logs" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "doc_type" "ExportDocType" NOT NULL,
    "format" "ExportFormat" NOT NULL,
    "ref_id" UUID,
    "ref_revision_no" INTEGER,
    "is_draft" BOOLEAN NOT NULL DEFAULT false,
    "is_confidential" BOOLEAN NOT NULL DEFAULT false,
    "file_name" VARCHAR(255) NOT NULL,
    "storage_path" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "totals" JSONB,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "export_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quotation_headers_code_key" ON "quotation_headers"("code");

-- CreateIndex
CREATE INDEX "quotation_headers_project_id_idx" ON "quotation_headers"("project_id");

-- CreateIndex
CREATE INDEX "quotation_headers_status_idx" ON "quotation_headers"("status");

-- CreateIndex
CREATE INDEX "quotation_items_quotation_id_sort_order_idx" ON "quotation_items"("quotation_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "quotation_revisions_quotation_id_revision_no_key" ON "quotation_revisions"("quotation_id", "revision_no");

-- CreateIndex
CREATE INDEX "export_logs_project_id_created_at_idx" ON "export_logs"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "export_logs_doc_type_idx" ON "export_logs"("doc_type");

-- AddForeignKey
ALTER TABLE "quotation_headers" ADD CONSTRAINT "quotation_headers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_headers" ADD CONSTRAINT "quotation_headers_estimate_revision_id_fkey" FOREIGN KEY ("estimate_revision_id") REFERENCES "estimate_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotation_headers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_revisions" ADD CONSTRAINT "quotation_revisions_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotation_headers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "export_logs" ADD CONSTRAINT "export_logs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Bản phát hành báo giá và lịch sử xuất file: chỉ ghi thêm (dùng lại hàm của Sprint 4)
CREATE TRIGGER quotation_revisions_append_only BEFORE UPDATE OR DELETE ON "quotation_revisions"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();
CREATE TRIGGER export_logs_append_only BEFORE UPDATE OR DELETE ON "export_logs"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();

-- Tiền và số lượng báo giá không âm
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_non_negative" CHECK ("quantity" >= 0 AND "unit_price" >= 0 AND "amount" >= 0);
