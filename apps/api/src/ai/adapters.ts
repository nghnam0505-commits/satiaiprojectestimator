/**
 * Provider Adapter – mỗi nhà cung cấp một adapter, cùng một giao diện.
 * OpenAI, Groq, Ollama dùng chuẩn OpenAI-compatible (/models, /chat/completions); Gemini dùng REST generateContent;
 * Anthropic Claude dùng SDK chính thức (anthropic-adapter.ts).
 */
export type AiPart = { type: 'text'; text: string } | { type: 'image'; mime: string; data: string };
export interface AiChatRequest {
  system: string;
  messages: { role: 'user' | 'assistant'; parts: AiPart[] }[];
  json: boolean;
  maxTokens: number;
  temperature: number;
}
export interface AiChatResult { text: string; inputTokens: number | null; outputTokens: number | null }
export interface AiRemoteModel { id: string; name?: string | null; contextWindow?: number | null }
export interface AiProviderConn { code: 'ANTHROPIC' | 'GEMINI' | 'GROQ' | 'OLLAMA' | 'OPENAI'; baseUrl: string; apiKey: string | null; timeoutMs: number }

export type AiErrorCode = 'AUTH' | 'QUOTA' | 'RATE_LIMIT' | 'TIMEOUT' | 'NETWORK' | 'SERVER' | 'BAD_REQUEST' | 'BAD_RESPONSE' | 'NOT_CONFIGURED' | 'OVER_LIMIT' | 'NO_VISION';
export const AI_ERROR_TEXT: Record<AiErrorCode, string> = {
  AUTH: 'API Key không hợp lệ hoặc không có quyền',
  QUOTA: 'Hết hạn mức (quota) của nhà cung cấp',
  RATE_LIMIT: 'Gọi quá nhanh – nhà cung cấp giới hạn tần suất',
  TIMEOUT: 'Hết thời gian chờ phản hồi',
  NETWORK: 'Không kết nối được tới nhà cung cấp',
  SERVER: 'Nhà cung cấp đang lỗi',
  BAD_REQUEST: 'Yêu cầu không hợp lệ với model này',
  BAD_RESPONSE: 'Phản hồi không đọc được',
  NOT_CONFIGURED: 'Provider chưa bật hoặc chưa có API Key',
  OVER_LIMIT: 'Vượt hạn mức token/tháng đã cấu hình',
  NO_VISION: 'Model không hỗ trợ đọc ảnh',
};

export class AiCallError extends Error {
  constructor(public code: AiErrorCode, detail?: string, public httpStatus?: number) {
    super(detail ? `${AI_ERROR_TEXT[code]}: ${detail}` : AI_ERROR_TEXT[code]);
  }
}

/** Không để lộ key trong thông báo lỗi trả về từ provider */
export function redact(text: string, apiKey: string | null): string {
  let t = text.slice(0, 800);
  if (apiKey) t = t.split(apiKey).join('***');
  return t.replace(/(key=)[^&\s"]+/gi, '$1***').replace(/(Bearer\s+)[A-Za-z0-9._-]+/g, '$1***');
}

async function http(conn: AiProviderConn, url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(conn.timeoutMs) });
  } catch (e) {
    const err = e as Error;
    if (err.name === 'TimeoutError' || err.name === 'AbortError') throw new AiCallError('TIMEOUT');
    throw new AiCallError('NETWORK', redact(err.message, conn.apiKey));
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      const j = JSON.parse(text) as { error?: { message?: string; status?: string } | string };
      msg = typeof j.error === 'string' ? j.error : j.error?.message ?? text;
    } catch { /* giữ nguyên chuỗi */ }
    msg = redact(msg, conn.apiKey);
    if (res.status === 401 || res.status === 403) throw new AiCallError('AUTH', msg, res.status);
    if (res.status === 429) throw new AiCallError(/quota|exhaust|billing|insufficient/i.test(msg) ? 'QUOTA' : 'RATE_LIMIT', msg, res.status);
    if (res.status >= 500) throw new AiCallError('SERVER', msg, res.status);
    throw new AiCallError('BAD_REQUEST', msg, res.status);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AiCallError('BAD_RESPONSE', 'không phải JSON');
  }
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

// ───────── OpenAI-compatible (OpenAI, Groq, Ollama) ─────────
function oaHeaders(conn: AiProviderConn): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(conn.apiKey ? { Authorization: `Bearer ${conn.apiKey}` } : {}) };
}

export async function oaListModels(conn: AiProviderConn): Promise<AiRemoteModel[]> {
  const body = (await http(conn, `${trimSlash(conn.baseUrl)}/models`, { headers: oaHeaders(conn) })) as { data?: { id: string; context_window?: number }[] };
  if (!Array.isArray(body.data)) throw new AiCallError('BAD_RESPONSE', 'thiếu danh sách model');
  return body.data.map((m) => ({ id: m.id, contextWindow: typeof m.context_window === 'number' ? m.context_window : null }));
}

export async function oaChat(conn: AiProviderConn, model: string, req: AiChatRequest): Promise<AiChatResult> {
  const messages = [
    { role: 'system', content: req.system },
    ...req.messages.map((m) => ({
      role: m.role,
      content: m.parts.every((p) => p.type === 'text')
        ? m.parts.map((p) => (p as { text: string }).text).join('\n\n')
        : m.parts.map((p) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } })),
    })),
  ];
  const payload: Record<string, unknown> = { model, messages, max_tokens: req.maxTokens, temperature: req.temperature };
  if (req.json) payload.response_format = { type: 'json_object' };
  const body = (await http(conn, `${trimSlash(conn.baseUrl)}/chat/completions`, { method: 'POST', headers: oaHeaders(conn), body: JSON.stringify(payload) })) as {
    choices?: { message?: { content?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = body.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new AiCallError('BAD_RESPONSE', 'không có nội dung trả lời');
  return { text, inputTokens: body.usage?.prompt_tokens ?? null, outputTokens: body.usage?.completion_tokens ?? null };
}

// ───────── Google Gemini (REST v1beta) ─────────
function gmHeaders(conn: AiProviderConn): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(conn.apiKey ? { 'x-goog-api-key': conn.apiKey } : {}) };
}

export async function gmListModels(conn: AiProviderConn): Promise<AiRemoteModel[]> {
  const body = (await http(conn, `${trimSlash(conn.baseUrl)}/models?pageSize=200`, { headers: gmHeaders(conn) })) as {
    models?: { name: string; displayName?: string; inputTokenLimit?: number; supportedGenerationMethods?: string[] }[];
  };
  if (!Array.isArray(body.models)) throw new AiCallError('BAD_RESPONSE', 'thiếu danh sách model');
  return body.models
    .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => ({ id: m.name.replace(/^models\//, ''), name: m.displayName ?? null, contextWindow: m.inputTokenLimit ?? null }));
}

export async function gmChat(conn: AiProviderConn, model: string, req: AiChatRequest): Promise<AiChatResult> {
  const payload = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: req.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: m.parts.map((p) => (p.type === 'text' ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } })),
    })),
    generationConfig: { maxOutputTokens: req.maxTokens, temperature: req.temperature, ...(req.json ? { responseMimeType: 'application/json' } : {}) },
  };
  const body = (await http(conn, `${trimSlash(conn.baseUrl)}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: gmHeaders(conn), body: JSON.stringify(payload) })) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    promptFeedback?: { blockReason?: string };
  };
  if (body.promptFeedback?.blockReason) throw new AiCallError('BAD_REQUEST', `nội dung bị chặn (${body.promptFeedback.blockReason})`);
  const text = (body.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  if (!text.trim()) throw new AiCallError('BAD_RESPONSE', `không có nội dung trả lời${body.candidates?.[0]?.finishReason ? ` (${body.candidates[0].finishReason})` : ''}`);
  return { text, inputTokens: body.usageMetadata?.promptTokenCount ?? null, outputTokens: body.usageMetadata?.candidatesTokenCount ?? null };
}

export const adapters = {
  listModels: async (conn: AiProviderConn) => {
    if (conn.code === 'ANTHROPIC') return (await import('./anthropic-adapter')).anListModels(conn);
    return conn.code === 'GEMINI' ? gmListModels(conn) : oaListModels(conn);
  },
  chat: async (conn: AiProviderConn, model: string, req: AiChatRequest) => {
    if (conn.code === 'ANTHROPIC') return (await import('./anthropic-adapter')).anChat(conn, model, req);
    return conn.code === 'GEMINI' ? gmChat(conn, model, req) : oaChat(conn, model, req);
  },
};

/** Lấy khối JSON từ câu trả lời (model có thể bọc trong ```json … ```). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch { /* bỏ qua */ }
    }
    return null;
  }
}
