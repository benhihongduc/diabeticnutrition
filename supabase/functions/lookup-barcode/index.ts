const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

// Only the official Open Food Facts host is fetched, so a caller cannot aim
// the function at an arbitrary URL.
const ALLOWED_HOST = 'world.openfoodfacts.org';

function isEanUpc(code: string): boolean {
  return /^[0-9]{8,13}$/.test(code);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const barcode = String(body.barcode ?? '').trim();
    if (!isEanUpc(barcode)) {
      return new Response(JSON.stringify({ error: 'Mã vạch không hợp lệ' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const url = new URL(`https://${ALLOWED_HOST}/api/v2/product/${encodeURIComponent(barcode)}.json`);
    url.searchParams.set('fields', 'product_name,product_name_vi,serving_size,nutriments');
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'BuaLanh/1.0 (research app)' } });
    if (!r.ok) {
      return new Response(JSON.stringify({ error: 'Dịch vụ tra cứu đang lỗi' }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const data = await r.json();
    if (data.status === 0 || !data.product) {
      return new Response(JSON.stringify({ found: false }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const p = data.product;
    const n = p.nutriments ?? {};
    const per100 = (k: string): number | null => {
      const v = n[k];
      const num = Number(v);
      return Number.isFinite(num) && num >= 0 ? Math.round(num * 10) / 10 : null;
    };
    const kcal100 = per100('energy-kcal_100g') ?? (n.energy_100g ? Math.round(Number(n.energy_100g) / 4.184) : null);

    return new Response(JSON.stringify({
      found: true,
      barcode,
      name: p.product_name_vi || p.product_name || 'Sản phẩm chưa có tên',
      servingLabel: typeof p.serving_size === 'string' && p.serving_size.trim() ? p.serving_size.trim().slice(0, 60) : null,
      // All values are per 100 g/ml — the app labels them as such.
      caloriesPer100g: kcal100,
      carbsPer100g: per100('carbohydrates_100g'),
      proteinPer100g: per100('proteins_100g'),
      fatPer100g: per100('fat_100g'),
      sugarPer100g: per100('sugars_100g'),
      source: 'openfoodfacts',
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (_err) {
    return new Response(JSON.stringify({ error: 'Lỗi máy chủ' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
