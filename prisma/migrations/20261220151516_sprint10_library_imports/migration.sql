-- CreateEnum
CREATE TYPE "LibraryImportKind" AS ENUM ('MATERIAL', 'SUPPLIER', 'NORM', 'LABOR_RATE');

-- CreateEnum
CREATE TYPE "LibraryImportStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "library_import_batches" (
    "id" UUID NOT NULL,
    "kind" "LibraryImportKind" NOT NULL,
    "status" "LibraryImportStatus" NOT NULL DEFAULT 'DRAFT',
    "file_name" VARCHAR(255) NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "sheet_name" VARCHAR(100) NOT NULL,
    "header_row" INTEGER NOT NULL,
    "mapping" JSONB NOT NULL,
    "rows" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "result" JSONB,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(6),

    CONSTRAINT "library_import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "library_import_batches_kind_created_at_idx" ON "library_import_batches"("kind", "created_at");
