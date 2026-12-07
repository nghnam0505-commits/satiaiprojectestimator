import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { AiProviderCode, Prisma } from '@prisma/client';
import { AI_PROVIDERS, type AiModelInput, type AiProviderUpdate, type AiRouting } from '@sati/shared-types';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { loadEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { adapters, AiCallError, type AiProviderConn } from './adapters';
import { CryptoService } from './crypto.service';
import { DEFAULT_PROMPTS } from './prompts';

const ROUTING_KEY = 'ai_routing';

export function monthStart(d = new Date()): Date {
  // Tháng theo giờ Việt Nam (UTC+7)
  const vn = new Date(d.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), 1) - 7 * 3600_000);
}

/** Cấu hình AI: provider, API Key (mã hóa), model, định tuyến model, hạn mức, nhật ký sử dụng (Module 11). */
@Injectable()
export class AiConfigService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService, private readonly crypto: CryptoService,
    private readonly audit: AuditService, private readonly currentUser: CurrentUserService,
  ) {}

  /** Tạo sẵn 4 provider (TẮT, chưa có key) và mẫu prompt v1 nếu chưa có – chỉ là cấu hình, không phải dữ liệu nghiệp vụ. */
  async onModuleInit() {
    await this.ensureDefaults();
  }

  async ensureDefaults() {
    await this.prisma.aiProvider.createMany({
      data: (Object.keys(AI_PROVIDERS) as AiProviderCode[]).map((code) => ({ code, name: AI_PROVIDERS[code].name, baseUrl: AI_PROVIDERS[code].defaultBaseUrl })),
      skipDuplicates: true,
    });
    await this.prisma.aiPromptTemplate.createMany({
      data: Object.entries(DEFAULT_PROMPTS).map(([code, p]) => ({ code, version: 1, name: p.name, systemPrompt: p.systemPrompt })),
      skipDuplicates: true,
    });
  }

  // ───────── Provider ─────────
  private present(p: Prisma.AiProviderGetPayload<{ include: { models: true } }>, usedTokens: number) {
    const { apiKeyEncrypted, models, ...rest } = p;
    return {
      ...rest,
      monthlyTokenLimit: p.monthlyTokenLimit?.toString() ?? null,
      hasApiKey: !!apiKeyEncrypted,
      needsKey: AI_PROVIDERS[p.code].needsKey,
      external: AI_PROVIDERS[p.code].external,
      usedTokensThisMonth: usedTokens,
      overLimit: p.monthlyTokenLimit !== null && BigInt(usedTokens) >= p.monthlyTokenLimit,
      models: models.map((m) => this.presentModel(m)),
    };
  }

  presentModel(m: Prisma.AiModelGetPayload<object>) {
    return { ...m, priceInPerMTok: m.priceInPerMTok?.toString() ?? null, priceOutPerMTok: m.priceOutPerMTok?.toString() ?? null };
  }

  async usedTokens(code: AiProviderCode): Promise<number> {
    const r = await this.prisma.aiUsageLog.aggregate({ where: { providerCode: code, createdAt: { gte: monthStart() } }, _sum: { totalTokens: true } });
    return r._sum.totalTokens ?? 0;
  }

  async listProviders() {
    const rows = await this.prisma.aiProvider.findMany({ include: { models: { orderBy: { modelId: 'asc' } } }, orderBy: { code: 'asc' } });
    const out = [];
    for (const p of rows) out.push(this.present(p, await this.usedTokens(p.code)));
    return { providers: out, encryptionConfigured: this.crypto.isConfigured(), routing: await this.getRouting() };
  }

  private async provider(code: string) {
    if (!(code in AI_PROVIDERS)) throw new NotFoundException('Không có provider này');
    const p = await this.prisma.aiProvider.findUnique({ where: { code: code as AiProviderCode } });
    if (!p) throw new NotFoundException('Không có provider này');
    return p;
  }

  async updateProvider(code: string, input: AiProviderUpdate) {
    const p = await this.provider(code);
    const userId = await this.currentUser.getId();
    if (input.enabled && AI_PROVIDERS[p.code].needsKey && !p.apiKeyEncrypted) throw new BadRequestException('Nhập API Key trước khi bật provider');
    await this.prisma.aiProvider.update({
      where: { id: p.id },
      data: { enabled: input.enabled, baseUrl: input.baseUrl, monthlyTokenLimit: input.monthlyTokenLimit === null ? null : BigInt(input.monthlyTokenLimit), blockOverLimit: input.blockOverLimit, updatedBy: userId },
    });
    await this.audit.log({ entityType: 'ai_provider', entityId: p.code, action: 'UPDATE', before: { enabled: p.enabled, baseUrl: p.baseUrl }, after: input, userId });
    return this.listProviders();
  }

  async setKey(code: string, apiKey: string) {
    const p = await this.provider(code);
    if (!AI_PROVIDERS[p.code].needsKey) throw new BadRequestException(`${AI_PROVIDERS[p.code].name} không cần API Key`);
    const userId = await this.currentUser.getId();
    const enc = this.crypto.encrypt(apiKey);
    await this.prisma.aiProvider.update({ where: { id: p.id }, data: { apiKeyEncrypted: enc, apiKeyLast4: apiKey.slice(-4), apiKeyUpdatedAt: new Date(), lastTestOk: null, lastTestMessage: null, updatedBy: userId } });
    // Không ghi giá trị key vào nhật ký
    await this.audit.log({ entityType: 'ai_provider', entityId: p.code, action: 'SET_API_KEY', after: { last4: apiKey.slice(-4) }, userId });
    return this.listProviders();
  }

  async removeKey(code: string) {
    const p = await this.provider(code);
    const userId = await this.currentUser.getId();
    await this.prisma.aiProvider.update({ where: { id: p.id }, data: { apiKeyEncrypted: null, apiKeyLast4: null, apiKeyUpdatedAt: new Date(), enabled: AI_PROVIDERS[p.code].needsKey ? false : p.enabled, updatedBy: userId } });
    await this.audit.log({ entityType: 'ai_provider', entityId: p.code, action: 'REMOVE_API_KEY', userId });
    return this.listProviders();
  }

  /** Thông tin kết nối dùng nội bộ backend (có key đã giải mã) – KHÔNG trả ra API */
  conn(p: { code: AiProviderCode; baseUrl: string; apiKeyEncrypted: string | null }): AiProviderConn {
    return { code: p.code, baseUrl: p.baseUrl, apiKey: p.apiKeyEncrypted ? this.crypto.decrypt(p.apiKeyEncrypted) : null, timeoutMs: loadEnv().AI_TIMEOUT_MS };
  }

  /** Kiểm tra kết nối = gọi danh sách model; cập nhật danh sách model (không tự gán năng lực). */
  async test(code: string) {
    const p = await this.provider(code);
    if (AI_PROVIDERS[p.code].needsKey && !p.apiKeyEncrypted) throw new BadRequestException('Chưa nhập API Key');
    const started = Date.now();
    let ok = false;
    let message: string;
    let count = 0;
    try {
      const models = await adapters.listModels(this.conn(p));
      count = models.length;
      for (const m of models) {
        await this.prisma.aiModel.upsert({
          where: { providerId_modelId: { providerId: p.id, modelId: m.id } },
          create: { providerId: p.id, modelId: m.id, displayName: m.name ?? null, contextWindow: m.contextWindow ?? null, source: 'PROVIDER_LIST' },
          update: { displayName: m.name ?? undefined, contextWindow: m.contextWindow ?? undefined },
        });
      }
      ok = true;
      message = `Kết nối thành công – ${count} model (${Date.now() - started} ms)`;
    } catch (e) {
      message = e instanceof AiCallError ? e.message : `Lỗi: ${(e as Error).message}`;
    }
    await this.prisma.aiProvider.update({ where: { id: p.id }, data: { lastTestAt: new Date(), lastTestOk: ok, lastTestMessage: message.slice(0, 1000) } });
    return { ok, message, models: count };
  }

  // ───────── Model ─────────
  async addModel(code: string, input: AiModelInput) {
    const p = await this.provider(code);
    const exists = await this.prisma.aiModel.findUnique({ where: { providerId_modelId: { providerId: p.id, modelId: input.modelId } } });
    if (exists) throw new BadRequestException('Model đã có trong danh sách');
    const m = await this.prisma.aiModel.create({ data: { ...this.modelData(input), providerId: p.id, modelId: input.modelId, source: 'MANUAL' } });
    return this.presentModel(m);
  }

  private modelData(input: AiModelInput) {
    return {
      displayName: input.displayName, supportsVision: input.supportsVision, supportsJson: input.supportsJson, supportsReasoning: input.supportsReasoning,
      contextWindow: input.contextWindow, priceInPerMTok: input.priceInPerMTok === null ? null : new Prisma.Decimal(input.priceInPerMTok),
      priceOutPerMTok: input.priceOutPerMTok === null ? null : new Prisma.Decimal(input.priceOutPerMTok), capabilityVerified: input.capabilityVerified, isActive: input.isActive,
    };
  }

  async updateModel(id: string, input: AiModelInput) {
    const m = await this.prisma.aiModel.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Không tìm thấy model');
    const userId = await this.currentUser.getId();
    const u = await this.prisma.aiModel.update({ where: { id }, data: this.modelData(input) });
    await this.audit.log({ entityType: 'ai_model', entityId: id, action: 'UPDATE', before: this.presentModel(m), after: input, userId });
    return this.presentModel(u);
  }

  // ───────── Định tuyến model ─────────
  async getRouting(): Promise<AiRouting> {
    const s = await this.prisma.systemSetting.findUnique({ where: { key: ROUTING_KEY } });
    const v = (s?.value ?? {}) as Partial<AiRouting>;
    return { primaryModelId: v.primaryModelId ?? null, fallbackModelIds: v.fallbackModelIds ?? [], visionModelId: v.visionModelId ?? null };
  }

  async setRouting(input: AiRouting) {
    const ids = [input.primaryModelId, input.visionModelId, ...input.fallbackModelIds].filter((x): x is string => !!x);
    const models = await this.prisma.aiModel.findMany({ where: { id: { in: ids } } });
    if (models.length !== new Set(ids).size) throw new BadRequestException('Model không tồn tại');
    if (input.primaryModelId && input.fallbackModelIds.includes(input.primaryModelId)) throw new BadRequestException('Model dự phòng phải khác model mặc định');
    if (input.visionModelId && !models.find((m) => m.id === input.visionModelId)?.supportsVision) throw new BadRequestException('Model đọc ảnh phải được đánh dấu “hỗ trợ ảnh (vision)”');
    const userId = await this.currentUser.getId();
    const value = input as unknown as Prisma.InputJsonValue;
    await this.prisma.systemSetting.upsert({ where: { key: ROUTING_KEY }, create: { key: ROUTING_KEY, value, updatedBy: userId }, update: { value, updatedBy: userId } });
    await this.audit.log({ entityType: 'system_setting', entityId: ROUTING_KEY, action: 'UPDATE', after: input, userId });
    return this.listProviders();
  }

  // ───────── Nhật ký & thống kê ─────────
  async usage(q: { projectId?: string; status?: string; limit?: number }) {
    const where: Prisma.AiUsageLogWhereInput = { ...(q.projectId ? { projectId: q.projectId } : {}), ...(q.status === 'ERROR' || q.status === 'SUCCESS' ? { status: q.status } : {}) };
    const [logs, byProvider] = await Promise.all([
      this.prisma.aiUsageLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: Math.min(q.limit ?? 200, 500) }),
      this.prisma.aiUsageLog.groupBy({
        by: ['providerCode', 'status'], where: { createdAt: { gte: monthStart() } },
        _sum: { inputTokens: true, outputTokens: true, totalTokens: true, estimatedCost: true }, _count: { _all: true },
      }),
    ]);
    return {
      monthStart: monthStart().toISOString(),
      summary: byProvider.map((g) => ({ providerCode: g.providerCode, status: g.status, calls: g._count._all, inputTokens: g._sum.inputTokens ?? 0, outputTokens: g._sum.outputTokens ?? 0, totalTokens: g._sum.totalTokens ?? 0, estimatedCost: g._sum.estimatedCost?.toString() ?? null })),
      logs: logs.map((l) => ({ ...l, estimatedCost: l.estimatedCost?.toString() ?? null })),
    };
  }

  async prompt(code: string): Promise<string> {
    const t = await this.prisma.aiPromptTemplate.findFirst({ where: { code, isActive: true }, orderBy: { version: 'desc' } });
    return t?.systemPrompt ?? DEFAULT_PROMPTS[code]?.systemPrompt ?? DEFAULT_PROMPTS.CHAT.systemPrompt;
  }

  async prompts() {
    return this.prisma.aiPromptTemplate.findMany({ orderBy: [{ code: 'asc' }, { version: 'desc' }] });
  }
}
