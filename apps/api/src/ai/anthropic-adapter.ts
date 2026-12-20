/**
 * Adapter Anthropic Claude – dùng SDK chính thức `@anthropic-ai/sdk` (Messages API).
 * - Không gửi `temperature`: các model Claude hiện hành từ chối tham số này (400).
 * - Model hiện hành luôn "suy nghĩ" (thinking) và phần suy nghĩ tính vào max_tokens ⇒ đặt tối thiểu 16.000.
 * - Model hỗ trợ dự phòng phía máy chủ: bật `fallbacks: "default"` (Claude từ chối vì an toàn → model khác của Anthropic trả lời trong cùng lần gọi).
 * - Không để lộ API Key trong thông báo lỗi.
 */
import Anthropic from '@anthropic-ai/sdk';
import { AiCallError, redact, type AiChatRequest, type AiChatResult, type AiProviderConn, type AiRemoteModel } from './adapters';

/** Model nhận tham số `fallbacks` phía máy chủ (beta server-side-fallback-2026-07-01). */
const SERVER_FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** Phần suy nghĩ của model tính vào max_tokens – đặt đủ để không bị cắt câu trả lời. */
const MIN_MAX_TOKENS = 16000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

const JSON_RULE = '\n\nĐịnh dạng trả lời: CHỈ một đối tượng JSON hợp lệ, không thêm chữ hay ký hiệu ``` bên ngoài.';

function client(conn: AiProviderConn): Anthropic {
  return new Anthropic({
    apiKey: conn.apiKey ?? '',
    // Chỉ dùng key người dùng lưu trong app — không lấy token/hồ sơ đăng nhập từ biến môi trường hay file trên máy chủ
    authToken: null,
    baseURL: conn.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, ''),
    timeout: conn.timeoutMs,
    maxRetries: 1,
  });
}

function mapError(e: unknown, conn: AiProviderConn): AiCallError {
  if (e instanceof AiCallError) return e;
  const msg = redact(e instanceof Error ? e.message : String(e), conn.apiKey);
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new AiCallError('TIMEOUT');
  if (e instanceof Anthropic.APIConnectionError) return new AiCallError('NETWORK', msg);
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new AiCallError('AUTH', msg, e.status);
  if (e instanceof Anthropic.RateLimitError) return new AiCallError('RATE_LIMIT', msg, 429);
  if (e instanceof Anthropic.InternalServerError) return new AiCallError('SERVER', msg, e.status);
  if (e instanceof Anthropic.APIError) {
    // Hết tiền trong tài khoản Anthropic trả 400 "credit balance is too low"
    if (/credit balance|billing|quota/i.test(msg)) return new AiCallError('QUOTA', msg, e.status);
    if (e.status === 529) return new AiCallError('SERVER', msg, 529);
    return new AiCallError('BAD_REQUEST', msg, e.status);
  }
  return new AiCallError('BAD_RESPONSE', msg);
}

export async function anListModels(conn: AiProviderConn): Promise<AiRemoteModel[]> {
  try {
    const out: AiRemoteModel[] = [];
    for await (const m of client(conn).models.list({ limit: 100 })) {
      out.push({ id: m.id, name: m.display_name ?? null, contextWindow: typeof m.max_input_tokens === 'number' ? m.max_input_tokens : null });
    }
    return out;
  } catch (e) {
    throw mapError(e, conn);
  }
}

export async function anChat(conn: AiProviderConn, model: string, req: AiChatRequest): Promise<AiChatResult> {
  const messages: Anthropic.Beta.BetaMessageParam[] = req.messages.map((m) => ({
    role: m.role,
    content: m.parts.map((p): Anthropic.Beta.BetaContentBlockParam => {
      if (p.type === 'text') return { type: 'text', text: p.text };
      if (!IMAGE_TYPES.includes(p.mime as ImageType)) throw new AiCallError('BAD_REQUEST', `Claude không nhận ảnh dạng ${p.mime}`);
      return { type: 'image', source: { type: 'base64', media_type: p.mime as ImageType, data: p.data } };
    }),
  }));
  const fallback = SERVER_FALLBACK_MODELS.has(model);
  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client(conn).beta.messages.create({
      model,
      max_tokens: Math.max(req.maxTokens, MIN_MAX_TOKENS),
      system: req.json ? req.system + JSON_RULE : req.system,
      messages,
      ...(fallback ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    });
  } catch (e) {
    throw mapError(e, conn);
  }
  if (res.stop_reason === 'refusal') {
    const d = res.stop_details as { category?: string | null } | null | undefined;
    throw new AiCallError('BAD_REQUEST', `Claude từ chối yêu cầu${d?.category ? ` (${d.category})` : ''}`);
  }
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  if (!text.trim()) throw new AiCallError('BAD_RESPONSE', `không có nội dung trả lời${res.stop_reason === 'max_tokens' ? ' (hết max_tokens)' : ''}`);
  return { text, inputTokens: res.usage?.input_tokens ?? null, outputTokens: res.usage?.output_tokens ?? null };
}
