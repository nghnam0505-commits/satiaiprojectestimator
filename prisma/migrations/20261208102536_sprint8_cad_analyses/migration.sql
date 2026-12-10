-- AlterTable
ALTER TABLE "boq_item_sources" ADD COLUMN     "cad_analysis_id" UUID;

-- CreateTable
CREATE TABLE "cad_analyses" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "document_version_no" INTEGER NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "source_format" VARCHAR(10) NOT NULL,
    "unit_name" VARCHAR(20),
    "to_meter" DECIMAL(18,9),
    "result" JSONB NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cad_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cad_analyses_project_id_created_at_idx" ON "cad_analyses"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "cad_analyses_document_id_document_version_no_idx" ON "cad_analyses"("document_id", "document_version_no");

-- CreateIndex
CREATE INDEX "boq_item_sources_cad_analysis_id_idx" ON "boq_item_sources"("cad_analysis_id");

-- AddForeignKey
ALTER TABLE "boq_item_sources" ADD CONSTRAINT "boq_item_sources_cad_analysis_id_fkey" FOREIGN KEY ("cad_analysis_id") REFERENCES "cad_analyses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cad_analyses" ADD CONSTRAINT "cad_analyses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cad_analyses" ADD CONSTRAINT "cad_analyses_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "project_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Kết quả phân tích bản vẽ chỉ ghi thêm (không sửa/xóa) – phân tích lại tạo bản ghi mới
CREATE TRIGGER cad_analyses_append_only BEFORE UPDATE OR DELETE ON "cad_analyses"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();

ALTER TABLE "cad_analyses" ADD CONSTRAINT "cad_analyses_version_positive" CHECK ("document_version_no" >= 1);
ALTER TABLE "cad_analyses" ADD CONSTRAINT "cad_analyses_to_meter_positive" CHECK ("to_meter" IS NULL OR "to_meter" > 0);
