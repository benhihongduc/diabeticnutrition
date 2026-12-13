// MODULE 5 – Phân bổ ĐVCĐ vào 3 bữa (PDF tr. 7, 17–22, hàm distributeMealsAndDrugWarnings).
// Khác mã mẫu: dùng "phần dư lớn nhất" để TỔNG CÁC BỮA LUÔN = TỔNG NGÀY (mã mẫu dùng phần dư cho bữa tối
// rồi chặn ≥0 nên có thể sai tổng khi số ĐVCĐ nhỏ, ví dụ 0,5). Tỷ lệ mục tiêu giữ đúng theo tài liệu.
import { ref } from './sourceMeta';
import { sumUnits, type ExchangeResult, type Warning } from './exchange';

export const MEAL_REF = ref('7, 17–22', 'distributeMealsAndDrugWarnings – phân bổ bữa');
export const MEAL_ENERGY_SHARE = { sang: 0.35, trua: 0.3, toi: 0.35 } as const;
export type MealKey = 'sang' | 'trua' | 'toi';
export type GroupKey = 'nguCoc' | 'thitCa' | 'rauCu' | 'traiCay' | 'sua' | 'dauMo';
export const GROUP_LABEL: Record<GroupKey, string> = {
  nguCoc: 'Ngũ cốc, khoai củ', thitCa: 'Thịt, cá, trứng, đậu', rauCu: 'Rau củ quả', traiCay: 'Trái cây', sua: 'Sữa & chế phẩm', dauMo: 'Dầu, mỡ, hạt có dầu',
};

// weights theo [sáng, trưa, tối]; step = bước chia (0,5 ĐVCĐ hoặc 0,1 ĐVCĐ như mã mẫu)
const RULES: Record<GroupKey, { weights: [number, number, number]; step: number }> = {
  nguCoc: { weights: [1 / 3, 1 / 3, 1 / 3], step: 0.5 },
  thitCa: { weights: [0.35, 0.3, 0.35], step: 0.5 },
  dauMo: { weights: [0.35, 0.3, 0.35], step: 0.5 },
  rauCu: { weights: [0.15, 0.425, 0.425], step: 0.1 },
  traiCay: { weights: [0, 0.5, 0.5], step: 0.5 },
  sua: { weights: [0, 0.4, 0.6], step: 0.1 },
};

export function apportion(total: number, weights: number[], step: number): number[] {
  const n = Math.round(total / step);
  const quotas = weights.map((w) => w * n);
  const out = quotas.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  const order = quotas.map((q, i) => ({ i, f: q - Math.floor(q), w: weights[i] }))
    .filter((x) => x.w > 0).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i]++;
  return out.map((s) => Math.round(s * step * 100) / 100);
}

export type MealPlan = {
  meals: Record<MealKey, { label: string; targetEnergyShare: number; units: Record<GroupKey, number>;
    actual: { glucid: number; protein: number; lipid: number; kcal: number }; actualEnergyShare: number | null }>;
  totalsMatch: boolean;
  warnings: Warning[];
  snacks: { status: 'pending_expert'; message: string };
};

export function distributeMeals(ex: ExchangeResult): MealPlan {
  const warnings: Warning[] = [];
  if (ex.status === 'infeasible') warnings.push({ code: 'infeasible_source', message: 'Khẩu phần ngày không khả thi (có nhu cầu âm); phân bổ bên dưới chỉ để minh họa, không dùng như thực đơn hợp lệ.' });
  const keys: MealKey[] = ['sang', 'trua', 'toi'];
  const per: Record<MealKey, Record<GroupKey, number>> = { sang: {} as never, trua: {} as never, toi: {} as never };
  (Object.keys(RULES) as GroupKey[]).forEach((g) => {
    const total = ex.units[g];
    const grid = RULES[g].step;
    if (Math.abs(total / grid - Math.round(total / grid)) > 1e-9) warnings.push({ code: 'off_grid', message: `${GROUP_LABEL[g]}: ${total} ĐVCĐ không chia hết theo bước ${grid}.` });
    const parts = apportion(total, RULES[g].weights, grid);
    keys.forEach((k, i) => { per[k][g] = parts[i]; });
  });
  const labels = { sang: 'Bữa sáng', trua: 'Bữa trưa', toi: 'Bữa tối' } as const;
  const o = { grainProtein: 2, proteinLipid: ex.proteinLipidPerUnit };
  const meals = {} as MealPlan['meals'];
  keys.forEach((k) => { meals[k] = { label: labels[k], targetEnergyShare: MEAL_ENERGY_SHARE[k], units: per[k],
    actual: sumUnits({ ...per[k], duongNgot: 0 }, o), actualEnergyShare: null }; });
  const totalKcal = keys.reduce((a, k) => a + meals[k].actual.kcal, 0);
  keys.forEach((k) => { meals[k].actualEnergyShare = totalKcal > 0 ? Math.round((meals[k].actual.kcal / totalKcal) * 1000) / 10 : null; });
  const totalsMatch = (Object.keys(RULES) as GroupKey[]).every((g) =>
    Math.abs(keys.reduce((a, k) => a + per[k][g], 0) - ex.units[g]) < 1e-9);
  if (ex.fixed.sugar > 0) warnings.push({ code: 'sugar_not_allocated', message: 'Thực phẩm ngọt không được chia vào bữa (tài liệu không có quy tắc).' });
  return { meals, totalsMatch, warnings,
    snacks: { status: 'pending_expert', message: 'Bữa phụ (1–2 bữa cho người dùng insulin/SU): tài liệu nêu khả năng nhưng KHÔNG có thuật toán/tỷ lệ phân bổ. Chưa kích hoạt, chờ chuyên gia xác nhận.' } };
}
