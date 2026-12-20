/**
 * Máy chủ AI GIẢ LẬP chỉ dùng cho kiểm thử (e2e + smoke) – KHÔNG phải AI thật, không dùng trong sản phẩm.
 * Mô phỏng 3 kiểu API: OpenAI-compatible (/oa/v1), Google Gemini (/gm/v1beta), Anthropic Messages (/an/v1).
 * Anthropic: stub-refusal → stop_reason "refusal"; stub-quota → 400 hết credit; gửi temperature → 400 (như model Claude hiện hành).
 * Model đặc biệt: stub-ratelimit → 429 (để kiểm tra chuyển model dự phòng), stub-quota → 429 hết quota.
 * Chạy độc lập: node test/ai-stub-server.js <port> <apiKey>
 */
const http = require('node:http');

const MODELS = ['stub-chat', 'stub-vision', 'stub-ratelimit', 'stub-quota'];

function answer(system, parts) {
  const texts = parts.filter((p) => p.type === 'text').map((p) => p.text);
  const images = parts.filter((p) => p.type === 'image').length;
  const all = texts.join('\n');
  const hasDoc = /=== (Tài liệu|.*trang \d+ ===)/.test(all) || images > 0;
  const docMatch = all.match(/--- Trang (\d+) ---\n([^\n]*)/);
  const docSrc = docMatch ? `trang ${docMatch[1]}` : images ? 'ảnh trang' : null;
  if (system.includes('"surveyQuestions"')) {
    return JSON.stringify({
      summary: [{ text: hasDoc ? `Hồ sơ nêu: ${docMatch ? docMatch[2].slice(0, 80) : 'ảnh bản vẽ'}` : 'Khách hàng cần thi công hệ thống mạng', origin: 'EXTRACTED', source: docSrc }],
      scope: [{ text: 'Thi công mạng LAN và tủ rack', origin: 'USER_INPUT', source: null }],
      categories: [{ text: 'NET – Mạng/CNTT', origin: 'INFERRED', source: null }],
      missingInfo: [{ text: 'Chưa có bản vẽ mặt bằng chi tiết', origin: 'INFERRED' }],
      surveyQuestions: ['Vị trí đặt tủ rack?'],
      proposals: [{ text: 'Dùng cáp Cat6 cho toàn bộ điểm mạng', origin: 'INFERRED', source: null }],
      risks: [{ text: 'Tải điện cho tủ rack cần kỹ sư kiểm tra', origin: 'UNVERIFIED', source: null }],
      schedule: [{ text: 'Thi công 10 ngày', origin: 'INFERRED', source: null }],
    });
  }
  if (system.includes('"engineeringChecks"')) {
    if (all.includes('SAI_DINH_DANG')) return 'Xin lỗi, tôi không trả JSON được.';
    const elec = /BỘ MÔN CẦN SOẠN PHƯƠNG ÁN: ELECTRICAL/.test(system);
    return JSON.stringify({
      summary: elec ? 'Cấp điện cho văn phòng từ tủ điện tổng' : 'Hệ thống mạng LAN cho văn phòng',
      requirements: [{ text: hasDoc ? `Hồ sơ nêu: ${docMatch ? docMatch[2].slice(0, 80) : 'ảnh bản vẽ'}` : 'Văn phòng 2 tầng', origin: 'EXTRACTED', source: docSrc }],
      solution: [elec ? { text: 'Dùng cáp CV 4mm² cho ổ cắm', origin: 'INFERRED', source: null } : { text: 'Cáp Cat6, tủ rack 42U', origin: 'INFERRED', source: null }, 'Chuỗi thay cho đối tượng'],
      standards: [{ text: 'TCVN 9207:2012', origin: 'UNVERIFIED', source: null }],
      constructionSteps: [{ text: 'Khảo sát – kéo cáp – lắp thiết bị – đo kiểm', origin: 'INFERRED', source: null }],
      risks: [{ text: 'Thi công trong giờ làm việc', origin: 'INFERRED', source: null }],
      engineeringChecks: [],
      items: [
        { name: elec ? 'Cáp điện CV 4mm²' : 'Cáp mạng Cat6 UTP', spec: '4 đôi', itemType: 'MATERIAL', unit: 'm', quantity: 3000, quantityBasis: null, unitPrice: 12000, origin: 'INFERRED' },
        { name: 'Tủ rack 42U', spec: '600x1000', itemType: 'EQUIPMENT', unit: 'cái', quantity: 2, quantityBasis: 'Người dùng nêu 2 tủ', origin: 'USER_INPUT', source: null, cost: 99 },
        { name: '' },
      ],
      schedule: [{ phase: 'Kéo cáp', durationDays: 5, origin: 'INFERRED' }, { phase: 'Lắp đặt, đo kiểm', durationDays: '3', origin: 'INFERRED' }, { phase: 'Bàn giao', durationDays: -1 }],
    });
  }
  if (system.includes('"quantityBasis"')) {
    return '```json\n' + JSON.stringify({
      items: [
        { discipline: 'NET', category: 'Mạng', itemType: 'MATERIAL', name: 'Cáp mạng Cat6 UTP', description: '4 đôi, vỏ PVC', unit: 'm', quantity: 3000, quantityBasis: null, unitPrice: 12000, origin: 'INFERRED', source: null },
        { discipline: 'NET', category: 'Mạng', itemType: 'EQUIPMENT', name: 'Tủ rack 42U', unit: 'cái', quantity: 2, quantityBasis: hasDoc ? 'Hồ sơ trang 1: 2 tủ rack 42U' : null, origin: hasDoc ? 'EXTRACTED' : 'INFERRED', source: docSrc, cost: 99 },
        { discipline: 'NET', itemType: 'LABOR', name: 'Nhân công kéo cáp', unit: 'điểm', quantity: null, origin: 'INFERRED' },
        { name: '' },
      ],
      notes: [{ text: 'Cần khảo sát đường đi cáp', origin: 'INFERRED' }],
    }) + '\n```';
  }
  const last = texts[0] ?? '';
  return `STUB trả lời: ${last.slice(0, 120)}${docMatch ? ` | đọc được trang ${docMatch[1]}: ${docMatch[2].slice(0, 80)}` : ''}${images ? ` | nhận ${images} ảnh` : ''}`;
}

function startStub(port = 0, apiKey = 'sk-stub-key-0001') {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      const url = new URL(req.url, 'http://x');
      let json = null;
      try { json = body ? JSON.parse(body) : null; } catch { /* bỏ qua */ }
      requests.push({ method: req.method, path: url.pathname, headers: req.headers, body: json, raw: body });
      if (url.pathname === '/health') return send(200, { ok: true });
      // OpenAI-compatible
      if (url.pathname.startsWith('/oa/v1/') || url.pathname.startsWith('/ol/v1/')) {
        const needsKey = url.pathname.startsWith('/oa/');
        if (needsKey && req.headers.authorization !== `Bearer ${apiKey}`) return send(401, { error: { message: 'Incorrect API key provided' } });
        if (url.pathname.endsWith('/models')) return send(200, { object: 'list', data: MODELS.map((id) => ({ id, object: 'model', context_window: 8192 })) });
        if (url.pathname.endsWith('/chat/completions')) {
          if (json.model === 'stub-ratelimit') return send(429, { error: { message: 'Rate limit reached, please try again' } });
          if (json.model === 'stub-quota') return send(429, { error: { message: 'You exceeded your current quota' } });
          const system = json.messages.find((m) => m.role === 'system')?.content ?? '';
          const lastUser = [...json.messages].reverse().find((m) => m.role === 'user');
          const parts = typeof lastUser.content === 'string' ? [{ type: 'text', text: lastUser.content }]
            : lastUser.content.map((p) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image' }));
          if (parts.some((p) => p.type === 'image') && json.model !== 'stub-vision') return send(400, { error: { message: 'model does not support images' } });
          return send(200, { choices: [{ message: { role: 'assistant', content: answer(system, parts) } }], usage: { prompt_tokens: Math.ceil(body.length / 4), completion_tokens: 50 } });
        }
      }
      // Gemini
      if (url.pathname.startsWith('/gm/v1beta/')) {
        if (req.headers['x-goog-api-key'] !== apiKey) return send(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } });
        if (url.pathname === '/gm/v1beta/models') return send(200, { models: MODELS.map((id) => ({ name: `models/${id}`, displayName: id, inputTokenLimit: 32768, supportedGenerationMethods: ['generateContent'] })) });
        const m = url.pathname.match(/models\/([^:]+):generateContent$/);
        if (m) {
          if (m[1] === 'stub-ratelimit') return send(429, { error: { message: 'Resource has been exhausted (e.g. check quota).' } });
          const system = json.systemInstruction?.parts?.[0]?.text ?? '';
          const lastUser = [...json.contents].reverse().find((c) => c.role === 'user');
          const parts = lastUser.parts.map((p) => (p.text !== undefined ? { type: 'text', text: p.text } : { type: 'image' }));
          return send(200, { candidates: [{ content: { parts: [{ text: answer(system, parts) }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: Math.ceil(body.length / 4), candidatesTokenCount: 40 } });
        }
      }
      // Anthropic Messages API
      if (url.pathname.startsWith('/an/v1/')) {
        const anErr = (status, type, message) => send(status, { type: 'error', error: { type, message } });
        // SDK chính thức gửi key ở "Authorization: Bearer"; API cũng nhận header x-api-key
        const anKey = req.headers['x-api-key'] ?? (req.headers.authorization ?? '').replace(/^Bearer /, '');
        if (anKey !== apiKey) return anErr(401, 'authentication_error', 'invalid x-api-key');
        if (!req.headers['anthropic-version']) return anErr(400, 'invalid_request_error', 'anthropic-version header is required');
        if (url.pathname === '/an/v1/models') {
          return send(200, { data: MODELS.map((id) => ({ type: 'model', id, display_name: `Stub ${id}`, created_at: '2026-01-01T00:00:00Z', max_input_tokens: 200000, max_tokens: 64000 })), has_more: false, first_id: MODELS[0], last_id: MODELS[MODELS.length - 1] });
        }
        if (url.pathname === '/an/v1/messages' && req.method === 'POST') {
          if (json.temperature !== undefined) return anErr(400, 'invalid_request_error', 'temperature is not supported for this model');
          if (json.model === 'stub-ratelimit') return anErr(429, 'rate_limit_error', 'Number of request tokens has exceeded your rate limit');
          if (json.model === 'stub-quota') return anErr(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.');
          const usage = { input_tokens: Math.ceil(body.length / 4), output_tokens: 30 };
          const base = { id: 'msg_stub', type: 'message', role: 'assistant', model: json.model, stop_sequence: null, usage };
          if (json.model === 'stub-refusal') return send(200, { ...base, content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber', explanation: null } });
          const lastUser = [...json.messages].reverse().find((m) => m.role === 'user');
          const content = typeof lastUser.content === 'string' ? [{ type: 'text', text: lastUser.content }] : lastUser.content;
          const parts = content.map((p) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image' }));
          if (parts.some((p) => p.type === 'image') && json.model !== 'stub-vision') return anErr(400, 'invalid_request_error', 'model does not support images');
          const system = typeof json.system === 'string' ? json.system : (json.system ?? []).map((b) => b.text).join('');
          return send(200, { ...base, content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: answer(system, parts) }], stop_reason: 'end_turn' });
        }
      }
      send(404, { error: { message: `stub: không có ${req.method} ${url.pathname}` } });
    });
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const p = server.address().port;
      resolve({ port: p, base: `http://127.0.0.1:${p}`, requests, apiKey, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

module.exports = { startStub, MODELS };

if (require.main === module) {
  const port = Number(process.argv[2] ?? 18766);
  startStub(port, process.argv[3] ?? 'sk-stub-key-0001').then((s) => process.stdout.write(`AI stub (giả lập) chạy tại ${s.base}\n`));
}
