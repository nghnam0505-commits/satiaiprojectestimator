-- CreateEnum
CREATE TYPE "AiProviderCode" AS ENUM ('GEMINI', 'GROQ', 'OLLAMA', 'OPENAI');

-- CreateEnum
CREATE TYPE "AiCallStatus" AS ENUM ('SUCCESS', 'ERROR');

-- CreateEnum
CREATE TYPE "AiMessageRole" AS ENUM ('USER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "AiSuggestionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "ai_providers" (
    "id" UUID NOT NULL,
    "code" "AiProviderCode" NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "base_url" VARCHAR(500) NOT NULL,
    "api_key_encrypted" TEXT,
    "api_key_last4" VARCHAR(8),
    "api_key_updated_at" TIMESTAMPTZ(6),
    "monthly_token_limit" BIGINT,
    "block_over_limit" BOOLEAN NOT NULL DEFAULT false,
    "last_test_at" TIMESTAMPTZ(6),
    "last_test_ok" BOOLEAN,
    "last_test_message" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_models" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "model_id" VARCHAR(150) NOT NULL,
    "display_name" VARCHAR(200),
    "supports_vision" BOOLEAN NOT NULL DEFAULT false,
    "supports_json" BOOLEAN NOT NULL DEFAULT false,
    "supports_reasoning" BOOLEAN NOT NULL DEFAULT false,
    "context_window" INTEGER,
    "price_in_per_mtok" DECIMAL(12,4),
    "price_out_per_mtok" DECIMAL(12,4),
    "capability_verified" BOOLEAN NOT NULL DEFAULT false,
    "source" VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_prompt_templates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(200) NOT NULL,
    "system_prompt" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_prompt_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_logs" (
    "id" UUID NOT NULL,
    "provider_code" "AiProviderCode" NOT NULL,
    "model_id" VARCHAR(150) NOT NULL,
    "task" VARCHAR(50) NOT NULL,
    "project_id" UUID,
    "conversation_id" UUID,
    "status" "AiCallStatus" NOT NULL,
    "error_code" VARCHAR(50),
    "error_message" VARCHAR(1000),
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "total_tokens" INTEGER,
    "latency_ms" INTEGER NOT NULL,
    "estimated_cost" DECIMAL(14,6),
    "attempt_no" INTEGER NOT NULL DEFAULT 1,
    "is_fallback" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "role" "AiMessageRole" NOT NULL,
    "task" VARCHAR(50) NOT NULL DEFAULT 'CHAT',
    "content" TEXT NOT NULL,
    "result" JSONB,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "provider_code" "AiProviderCode",
    "model_id" VARCHAR(150),
    "usage_log_id" UUID,
    "status" VARCHAR(20) NOT NULL DEFAULT 'OK',
    "error_message" VARCHAR(1000),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_suggestions" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "kind" VARCHAR(30) NOT NULL DEFAULT 'BOQ_ITEM',
    "status" "AiSuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB NOT NULL,
    "boq_item_id" UUID,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_providers_code_key" ON "ai_providers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ai_models_provider_id_model_id_key" ON "ai_models"("provider_id", "model_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_prompt_templates_code_version_key" ON "ai_prompt_templates"("code", "version");

-- CreateIndex
CREATE INDEX "ai_usage_logs_created_at_idx" ON "ai_usage_logs"("created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_provider_code_created_at_idx" ON "ai_usage_logs"("provider_code", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_project_id_idx" ON "ai_usage_logs"("project_id");

-- CreateIndex
CREATE INDEX "ai_conversations_project_id_deleted_at_idx" ON "ai_conversations"("project_id", "deleted_at");

-- CreateIndex
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_suggestions_project_id_status_idx" ON "ai_suggestions"("project_id", "status");

-- AddForeignKey
ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "ai_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "ai_messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Nhật ký gọi AI và lịch sử hội thoại: chỉ ghi thêm (dùng lại hàm của Sprint 4)
CREATE TRIGGER ai_usage_logs_append_only BEFORE UPDATE OR DELETE ON "ai_usage_logs"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();
CREATE TRIGGER ai_messages_append_only BEFORE UPDATE OR DELETE ON "ai_messages"
FOR EACH ROW EXECUTE FUNCTION sati_block_append_only_change();

-- Hạn mức token không âm
ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_limit_non_negative" CHECK ("monthly_token_limit" IS NULL OR "monthly_token_limit" > 0);
