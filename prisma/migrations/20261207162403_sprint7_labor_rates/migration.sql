-- AlterEnum
ALTER TYPE "BoqCostSource" ADD VALUE 'LABOR_RATE';

-- AlterTable
ALTER TABLE "boq_items" ADD COLUMN     "labor_rate_id" UUID;

-- CreateTable
CREATE TABLE "labor_rates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(255) NOT NULL,
    "trade" VARCHAR(150),
    "unit" VARCHAR(50) NOT NULL,
    "rate" DECIMAL(20,4) NOT NULL,
    "reference_source" TEXT NOT NULL,
    "effective_from" DATE,
    "scope" TEXT,
    "confirmed_by" VARCHAR(150),
    "confirmed_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "labor_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "labor_rates_code_version_key" ON "labor_rates"("code", "version");

-- AddForeignKey
ALTER TABLE "boq_items" ADD CONSTRAINT "boq_items_labor_rate_id_fkey" FOREIGN KEY ("labor_rate_id") REFERENCES "labor_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Đơn giá nhân công không âm
ALTER TABLE "labor_rates" ADD CONSTRAINT "labor_rates_rate_non_negative" CHECK ("rate" >= 0);

-- Không ghi đè đơn giá: chỉ được đổi trạng thái (xác nhận, ngừng dùng), ghi chú; không xóa
CREATE OR REPLACE FUNCTION sati_labor_rate_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'labor_rates: không được xóa đơn giá nhân công (chỉ ngừng dùng)';
  END IF;
  IF NEW.code IS DISTINCT FROM OLD.code OR NEW.version IS DISTINCT FROM OLD.version OR NEW.rate IS DISTINCT FROM OLD.rate
     OR NEW.unit IS DISTINCT FROM OLD.unit OR NEW.reference_source IS DISTINCT FROM OLD.reference_source THEN
    RAISE EXCEPTION 'labor_rates: không được sửa mã, phiên bản, đơn giá, đơn vị, nguồn – hãy tạo phiên bản mới';
  END IF;
  IF OLD.confirmed_at IS NOT NULL AND NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at THEN
    RAISE EXCEPTION 'labor_rates: không được sửa thông tin xác nhận';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER labor_rates_guard BEFORE UPDATE OR DELETE ON "labor_rates"
  FOR EACH ROW EXECUTE FUNCTION sati_labor_rate_guard();
