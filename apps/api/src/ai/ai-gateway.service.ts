import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AI_PROVIDERS } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { adapters, AI_ERROR_TEXT, AiCallError, type AiChatRequest, type AiErrorCode } from './adapters';
import { AiConfigService } from './ai-config.service';

type ModelRow = Prisma.AiModelGetPayload<{ include: { provider: true } }>;

export interface AiAttempt { provider: string; model: string; ok: boolean; errorCode?: string; message?: string; usageLogId?: string }
export interface AiGatewayResult {
  text: string;
  providerCode: ModelRow['provider']['code'];
  modelId: string;
  usageLogId: string;
  isFallback: boolean;
  attempts: AiAttempt[];
  warnings: string[];
}
export interface AiCallInput {
  task: string;
  projectId?: string | null;
  conversationId?: string | null;
  userId?: string | null;
  needsVision: boolean;
  request: Omit<AiChatRequest, 'json'> & { json: boolean };
}

/** Ước tính chi phí (USD) theo giá người dùng nhập cho model; null khi chưa nhập giá hoặc thiếu số token. */
export function estimateCost(m: { priceInPerMTok: Prisma.Decimal | null; priceOutPerMTok: Prisma.Decimal | null }, inTok: number | null, outTok: number | null): Prisma.Decimal | null {
  if (m.priceInPerMTok === null || m.priceOutPerMTok === null || inTok === null || outTok === null) return null;
  return m.priceInPerMTok.mul(inTok).add(m.priceOutPerMTok.mul(outTok)).div(1_000_000).toDecimalPlaces(6);
}

/**
 * Cổng gọi AI: chọn model theo cấu hình định tuyến, kiểm tra hạn mức, gọi provider,
 * tự chuyển sang model dự phòng khi lỗi, ghi nhật ký MỌI lần gọi (thành công hay lỗi).
 */
@Injectable()
export class AiGatewayService {
  constructor(private readonly prisma: PrismaService, private readonly config: AiConfigService) {}

  /** Danh sách model sẽ thử theo thứ tự. Khi cần đọc ảnh: model vision trước, chỉ giữ model được đánh dấu hỗ trợ ảnh. */
  async chain(needsVision: boolean): Promise<ModelRow[]> {
    const r = await this.config.getRouting();
    const ids = needsVision
      ? [r.visionModelId, r.primaryModelId, ...r.fallbackModelIds]
      : [r.primaryModelId, ...r.fallbackModelIds];
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) throw new BadRequestException('Chưa chọn model mặc định – vào “Cấu hình AI” để bật provider và chọn model');
    const rows = await this.prisma.aiModel.findMany({ where: { id: { in: unique } }, include: { provider: true } });
    const ordered = unique.map((id) => rows.find((m) => m.id === id)).filter((m): m is ModelRow => !!m);
    const usable = ordered.filter((m) => m.isActive && m.provider.enabled && (!needsVision || m.supportsVision));
    if (!usable.length) {
      throw new BadRequestException(needsVision
        ? 'Không có model đang bật nào được đánh dấu hỗ trợ đọc ảnh (vision). Chọn “Model đọc ảnh” trong Cấu hình AI, hoặc gửi tài liệu ở chế độ chữ.'
        : 'Các model trong cấu hình định tuyến đều đang tắt (provider hoặc model) – kiểm tra Cấu hình AI');
    }
    return usable;
  }

  /** Provider bên ngoài (gửi dữ liệu ra Internet) nằm trong chuỗi gọi */
  async externalProviders(needsVision: boolean): Promise<string[]> {
    const chain = await this.chain(needsVision);
    return [...new Set(chain.filter((m) => AI_PROVIDERS[m.provider.code].external).map((m) => AI_PROVIDERS[m.provider.code].name))];
  }

  async call(input: AiCallInput): Promise<AiGatewayResult> {
    const chain = await this.chain(input.needsVision);
    const attempts: AiAttempt[] = [];
    const warnings: string[] = [];
    let attemptNo = 0;
    for (const m of chain) {
      attemptNo++;
      const isFallback = attemptNo > 1;
      const p = m.provider;
      // Hạn mức token/tháng do người dùng đặt (không giả định quota miễn phí của nhà cung cấp)
      if (p.monthlyTokenLimit !== null) {
        const used = await this.config.usedTokens(p.code);
        if (BigInt(used) >= p.monthlyTokenLimit) {
          if (p.blockOverLimit) {
            const log = await this.log(input, m, { status: 'ERROR', errorCode: 'OVER_LIMIT', errorMessage: `${AI_ERROR_TEXT.OVER_LIMIT} (${used}/${p.monthlyTokenLimit})`, latencyMs: 0, attemptNo, isFallback });
            attempts.push({ provider: p.code, model: m.modelId, ok: false, errorCode: 'OVER_LIMIT', message: AI_ERROR_TEXT.OVER_LIMIT, usageLogId: log.id });
            continue;
          }
          warnings.push(`${p.name}: đã dùng ${used.toLocaleString('vi-VN')} token, vượt hạn mức ${p.monthlyTokenLimit.toLocaleString('vi-VN')} token/tháng đã cấu hình`);
        }
      }
      const started = Date.now();
      try {
        const res = await adapters.chat(this.config.conn(p), m.modelId, { ...input.request, json: input.request.json && m.supportsJson });
        const total = res.inputTokens !== null || res.outputTokens !== null ? (res.inputTokens ?? 0) + (res.outputTokens ?? 0) : null;
        const log = await this.log(input, m, {
          status: 'SUCCESS', latencyMs: Date.now() - started, attemptNo, isFallback,
          inputTokens: res.inputTokens, outputTokens: res.outputTokens, totalTokens: total,
          estimatedCost: estimateCost(m, res.inputTokens, res.outputTokens),
        });
        attempts.push({ provider: p.code, model: m.modelId, ok: true, usageLogId: log.id });
        return { text: res.text, providerCode: p.code, modelId: m.modelId, usageLogId: log.id, isFallback, attempts, warnings: [...new Set(warnings)] };
      } catch (e) {
        const code: AiErrorCode | 'UNKNOWN' = e instanceof AiCallError ? e.code : 'UNKNOWN';
        const message = (e as Error).message.slice(0, 1000);
        const log = await this.log(input, m, { status: 'ERROR', errorCode: code, errorMessage: message, latencyMs: Date.now() - started, attemptNo, isFallback });
        attempts.push({ provider: p.code, model: m.modelId, ok: false, errorCode: code, message, usageLogId: log.id });
        // Lỗi nào cũng thử model kế tiếp (khác model / khác provider có thể vẫn chạy được)
      }
    }
    const detail = attempts.map((a) => `${a.provider}/${a.model}: ${a.message}`).join(' | ');
    throw new ServiceUnavailableException({ message: `Không gọi được AI (đã thử ${attempts.length} model). ${detail}`.slice(0, 2000), attempts, warnings });
  }

  private log(
    input: AiCallInput, m: ModelRow,
    d: { status: 'SUCCESS' | 'ERROR'; errorCode?: string; errorMessage?: string; latencyMs: number; attemptNo: number; isFallback: boolean; inputTokens?: number | null; outputTokens?: number | null; totalTokens?: number | null; estimatedCost?: Prisma.Decimal | null },
  ) {
    return this.prisma.aiUsageLog.create({
      data: {
        providerCode: m.provider.code, modelId: m.modelId, task: input.task, projectId: input.projectId ?? null, conversationId: input.conversationId ?? null,
        status: d.status, errorCode: d.errorCode ?? null, errorMessage: d.errorMessage ?? null,
        inputTokens: d.inputTokens ?? null, outputTokens: d.outputTokens ?? null, totalTokens: d.totalTokens ?? null,
        latencyMs: d.latencyMs, estimatedCost: d.estimatedCost ?? null, attemptNo: d.attemptNo, isFallback: d.isFallback, createdBy: input.userId ?? null,
      },
    });
  }
}
