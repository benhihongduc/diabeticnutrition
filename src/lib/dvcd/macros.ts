// MODULE 2 – Glucid / Protein / Lipid (PDF tr. 2–6).
import { ref } from './sourceMeta';

export const KCAL_PER_G = { glucid: 4, protein: 4, lipid: 9 } as const;
export const MACRO_DEFAULT_RATIOS = { glucid: 0.55, protein: 0.2, lipid: 0.25 }; // mặc định phần mềm (calculateDiabetesNutrition)
export const MACRO_DEFAULT_REF = ref('5', 'calculateDiabetesNutrition – tỷ lệ mặc định 55/20/25', 'software_default');
export const AMDR_REF = ref('2–3', 'AMDR Việt Nam: Glucid 50–65%, Protein 13–20%, Lipid 20–25%', 'pending_expert');
export const AMDR = {
  glucid: { min: 0.5, max: 0.65 }, protein: { min: 0.13, max: 0.2 }, lipid: { min: 0.2, max: 0.25 },
} as const;

export type Ratios = { glucid: number; protein: number; lipid: number };
export type MacroResult = {
  ok: boolean; errors: string[];
  grams: { glucid: number; protein: number; lipid: number } | null;
  kcalByMacro: { glucid: number; protein: number; lipid: number } | null;
  ratios: Ratios;
};

export function calcMacros(targetKcal: number, ratios: Ratios = MACRO_DEFAULT_RATIOS): MacroResult {
  const errors: string[] = [];
  const sum = ratios.glucid + ratios.protein + ratios.lipid;
  if (Math.abs(sum - 1) > 1e-6) errors.push(`Tổng tỷ lệ phải bằng 100% (hiện ${(sum * 100).toFixed(1)}%).`);
  (['glucid', 'protein', 'lipid'] as const).forEach((k) => {
    const r = ratios[k];
    if (r < 0) errors.push(`Tỷ lệ ${k} không được âm.`);
    else if (r < AMDR[k].min - 1e-9 || r > AMDR[k].max + 1e-9)
      errors.push(`Tỷ lệ ${k} ${(r * 100).toFixed(1)}% nằm ngoài khoảng tài liệu nêu (${AMDR[k].min * 100}–${AMDR[k].max * 100}%).`);
  });
  if (!(targetKcal > 0)) errors.push('Năng lượng mục tiêu không hợp lệ.');
  if (errors.length) return { ok: false, errors, grams: null, kcalByMacro: null, ratios };
  // Làm tròn gam như hàm mẫu trong tài liệu (Math.round).
  const grams = {
    glucid: Math.round((targetKcal * ratios.glucid) / KCAL_PER_G.glucid),
    protein: Math.round((targetKcal * ratios.protein) / KCAL_PER_G.protein),
    lipid: Math.round((targetKcal * ratios.lipid) / KCAL_PER_G.lipid),
  };
  return { ok: true, errors, grams, ratios,
    kcalByMacro: { glucid: grams.glucid * 4, protein: grams.protein * 4, lipid: grams.lipid * 9 } };
}
