-- CreateEnum
CREATE TYPE "DesignStatus" AS ENUM ('AI_DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "BoqSourceType" ADD VALUE 'DESIGN';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ExportDocType" ADD VALUE 'TECHNICAL_PROPOSAL';
ALTER TYPE "ExportDocType" ADD VALUE 'CONSTRUCTION_PLAN';

-- CreateTable
CREATE TABLE "design_options" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "discipline_id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "status" "DesignStatus" NOT NULL DEFAULT 'AI_DRAFT',
    "current_revision_no" INTEGER NOT NULL DEFAULT 1,
    "approved_revision_no" INTEGER,
    "transferred_revision_no" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "design_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "design_revisions" (
    "id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "source" VARCHAR(10) NOT NULL,
    "provider_code" "AiProviderCode",
    "model_id" VARCHAR(150),
    "usage_log_id" UUID,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "note" VARCHAR(1000),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "design_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "design_approvals" (
    "id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "approver_name" VARCHAR(150),
    "note" VARCHAR(2000),
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "design_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "design_options_project_id_deleted_at_idx" ON "design_options"("project_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "design_options_project_id_code_key" ON "design_options"("project_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "design_revisions_option_id_revision_no_key" ON "design_revisions"("option_id", "revision_no");

-- CreateIndex
CREATE INDEX "design_approvals_option_id_created_at_idx" ON "design_approvals"("option_id", "created_at");

-- AddForeignKey
ALTER TABLE "design_options" ADD CONSTRAINT "design_options_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_options" ADD CONSTRAINT "design_options_discipline_id_fkey" FOREIGN KEY ("discipline_id") REFERENCES "disciplines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_revisions" ADD CONSTRAINT "design_revisions_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "design_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_approvals" ADD CONSTRAINT "design_approvals_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "design_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phiên bản phương án và lịch sử duyệt chỉ ghi thêm
CREATE TRIGGER design_revisions_append_only BEFORE UPDATE OR DELETE ON "design_revisions"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();
CREATE TRIGGER design_approvals_append_only BEFORE UPDATE OR DELETE ON "design_approvals"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();

ALTER TABLE "design_options" ADD CONSTRAINT "design_options_revision_positive" CHECK ("current_revision_no" >= 1);
