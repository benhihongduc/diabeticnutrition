import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

const PROMPT = (palmCm: number | null): string => `Bạn là trợ lý dinh dưỡng. Ảnh là một bữa ăn chụp từ trên xuống, có thể có bàn tay xòe (4 ngón khép) đặt cạnh đĩa/bát để so cỡ khẩu phần.${palmCm ? ` Bề ngang 4 ngón tay của người dùng là ${palmCm} cm, dùng nó để so cỡ.` : ' Người dùng không cung cấp số đo bàn tay, so với cỡ bàn tay người lớn thông thường và ghi độ chắc thấp hơn.'}
Trả về DUY NHẤT một JSON (không chữ ngoài JSON) theo mẫu:
{"sawHand": true|false, "items": [{"name": "tên món", "portion": 1.0, "kcal": số, "confidence": "sure"|"medium"|"unsure"}]}
- kcal là kcal của từng món theo phần bạn thấy.
- "sawHand" là false nếu bạn không thấy bàn tay trong ảnh.
- Đây chỉ là ƯỚC ĐOÁN, không khẳng định chính xác.`;

// Gọi AI: khóa bắt đầu bằng sk-ant- là Anthropic (trả phí), còn lại là Google Gemini (có gói miễn phí).
function callAI(key: string, model: string, mime: string, data: string, prompt: string): Promise<Response> {
  const signal = AbortSignal.timeout(45000);
  if (key.startsWith('sk-ant-')) {
    return fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        max_tokens: 1500,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: mime, data } },
          { type: 'text', text: prompt },
        ] }],
      }),
    });
  }
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: mime, data } }, { text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  try {
    const { image, palmCm } = await req.json();
    const match = typeof image === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image) : null;
    if (!match) {
      return new Response(JSON.stringify({ error: 'Ảnh không hợp lệ' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    // Khóa AI: ưu tiên secret môi trường, dự phòng vào khóa Admin lưu trong bảng ai_settings.
    let key = Deno.env.get('ANTHROPIC_API_KEY') || Deno.env.get('GEMINI_API_KEY') || null;
    let model = Deno.env.get('AI_MODEL') || '';
    if (!key) {
      const svc = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      );
      const { data: rows } = await svc.from('ai_settings').select('key, value').in('key', ['anthropic_api_key', 'ai_model']);
      const kv = new Map((rows ?? []).map((r: { key: string; value: string }) => [r.key, r.value]));
      key = kv.get('anthropic_api_key') ?? null;
      if (kv.get('ai_model')) model = kv.get('ai_model')!;
    }
    if (!key) {
      return new Response(JSON.stringify({ error: 'Chưa cấu hình AI' }), { status: 501, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    // Mô hình mặc định theo nhà cung cấp; bỏ qua tên mô hình của nhà cung cấp khác còn lưu lại.
    const isClaude = key.startsWith('sk-ant-');
    if (!model || model.startsWith('claude') !== isClaude) model = isClaude ? 'claude-sonnet-4-5' : 'gemini-3.8-flash';
    const pc = Number(palmCm);
    const r = await callAI(key, model, match[1], match[2], PROMPT(Number.isFinite(pc) && pc >= 4 && pc <= 14 ? pc : null));
    if (!r.ok) {
      console.error('AI error', r.status, (await r.text()).slice(0, 500));
      return new Response(JSON.stringify({ error: 'Dịch vụ nhận diện đang lỗi' }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const body = await r.json();
    const parts: { text?: string; thought?: boolean }[] = (isClaude ? body.content : body.candidates?.[0]?.content?.parts) || [];
    const text = parts.filter((c) => !c.thought).map((c) => c.text || '').join('');
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < 0) {
      return new Response(JSON.stringify({ error: 'Không đọc được kết quả nhận diện' }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const parsed = JSON.parse(text.slice(start, end + 1));
    const items = Array.isArray(parsed.items) ? parsed.items.map((i: { name?: string; portion?: number; kcal?: number; confidence?: string }) => ({
      name: String(i.name ?? 'Món'),
      portion: Number(i.portion) || 1,
      kcal: Math.round(Number(i.kcal) || 0),
      kcalLow: Math.round((Number(i.kcal) || 0) * 0.75),
      kcalHigh: Math.round((Number(i.kcal) || 0) * 1.25),
      confidence: i.confidence === 'sure' || i.confidence === 'medium' ? i.confidence : 'unsure',
    })) : [];
    const totalKcal = items.reduce((a: number, i: { kcal: number }) => a + i.kcal, 0);
    const result = {
      simulated: false,
      sawHand: Boolean(parsed.sawHand),
      handWarning: parsed.sawHand ? undefined : 'Không thấy bàn tay trong ảnh. Hãy đặt xòe bàn tay cạnh đĩa rồi chụp lại để ước lượng chính xác hơn.',
      items,
      totalKcal,
      totalLow: Math.round(totalKcal * 0.75),
      totalHigh: Math.round(totalKcal * 1.25),
    };
    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (_err) {
    return new Response(JSON.stringify({ error: 'Lỗi máy chủ' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
