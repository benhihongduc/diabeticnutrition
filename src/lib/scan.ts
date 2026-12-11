import type { ScanItem, ScanResult } from './types';

/*
Ước lượng kcal bằng AI giả lập chạy ngay trong trình duyệt (để kiểm thử luồng
giao diện khi chưa cấu hình khóa AI thật). Kết quả luôn là ƯỚC ĐOÁN: hiển thị
khoảng ± nửa phần và độ chắc thấp. Luồng AI thật sẽ chạy qua hàm máy chủ
`scan-meal`; khi khóa chưa có, giao diện dùng bản mô phỏng này và ghi rõ
"mô phỏng" cho người dùng thấy.
*/

const SAMPLE_DISHES: { keys: string[]; kcalPerPortion: number; name: string }[] = [
  { keys: ['com', 'rice'], kcalPerPortion: 200, name: 'Cơm' },
  { keys: ['pho', 'bun', 'hu tieu', 'mi'], kcalPerPortion: 350, name: 'Món nước' },
  { keys: ['ca', 'fish'], kcalPerPortion: 180, name: 'Cá' },
  { keys: ['thit', 'ga', 'bo', 'pork', 'meat'], kcalPerPortion: 220, name: 'Thịt' },
  { keys: ['rau', 'veg'], kcalPerPortion: 60, name: 'Rau' },
  { keys: ['trung', 'egg'], kcalPerPortion: 90, name: 'Trứng' },
  { keys: ['dau', 'tofu'], kcalPerPortion: 120, name: 'Đậu phụ' },
];

const round = (n: number): number => Math.round(n / 5) * 5;

export function simulateScan(fileName: string, palmCm: number | null, hasHandHint: boolean): ScanResult {
  const stem = fileName.replace(/\.[a-z0-9]+$/i, '');
  const words = stem.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const matched = SAMPLE_DISHES.filter((d) => d.keys.some((k) => words.some((w) => w.includes(k))));
  const dishes = matched.length > 0 ? matched : [SAMPLE_DISHES[1]];
  const items: ScanItem[] = dishes.slice(0, 3).map((d) => {
    const portion = 1;
    const kcal = round(d.kcalPerPortion * portion);
    const half = round(d.kcalPerPortion / 2);
    return {
      name: d.name,
      kcal,
      kcalLow: kcal - half,
      kcalHigh: kcal + half,
      portion,
      confidence: hasHandHint ? (palmCm ? 'sure' : 'medium') : 'unsure',
    };
  });
  const totalKcal = items.reduce((a, i) => a + i.kcal, 0);
  return {
    simulated: true,
    sawHand: hasHandHint,
    handWarning: hasHandHint ? undefined : 'Không thấy bàn tay trong ảnh (mô phỏng). Đặt xòe bàn tay cạnh đĩa để ước lượng chính xác hơn.',
    items,
    totalKcal,
    totalLow: items.reduce((a, i) => a + i.kcalLow, 0),
    totalHigh: items.reduce((a, i) => a + i.kcalHigh, 0),
  };
}

/*
Gọi hàm máy chủ `scan-meal` (AI thật). Máy chủ trả { simulated:false, ... }
khi có cấu hình AI; nếu khóa chưa cấu hình trả 501 và ta rơi về mô phỏng.
*/
export async function requestScan(imageDataUrl: string, palmCm: number | null): Promise<ScanResult> {
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/scan-meal`;
  const headers = {
    Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  };
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ image: imageDataUrl, palmCm }),
  });
  if (response.status === 501) throw new Error('scan-not-configured');
  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    // Máy chủ trả kèm upstreamStatus/upstreamError khi AI lỗi — hiển thị để chẩn đoán.
    if (errBody?.upstreamError) {
      throw new Error(`Lỗi dịch vụ AI (mã HTTP ${errBody.upstreamStatus ?? response.status}): ${errBody.upstreamError}`);
    }
    throw new Error(`${errBody?.error ?? 'Không quét được ảnh'} (mã HTTP ${response.status})`);
  }
  const body = await response.json();
  if (typeof body?.totalKcal !== 'number' || !Array.isArray(body?.items)) {
    throw new Error('unexpected scan response');
  }
  return body as ScanResult;
}
