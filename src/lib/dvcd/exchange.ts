// MODULE 3 – Tính số ĐVCĐ từ G/P/L (PDF tr. 3–7, hàm calculateDiabetesNutrition).
import { ref } from './sourceMeta';
import { SUBGROUP_META, type Macros } from './foodData';

export const EXCHANGE_REF = ref('3–7', 'Thuật toán 4 bước + calculateDiabetesNutrition');

// Giá trị dinh dưỡng đại diện của 1 ĐVCĐ (tr. 3–4, 7–16). kcal = giá trị ghi trong bảng ĐVCĐ.
export const UNIT_MACROS = {
  grain: { glucid: 20, protein: 2, lipid: 0, kcal: 90 } as Macros, // ngũ cốc & khoai củ
  veg: { glucid: 4, protein: 2, lipid: 0, kcal: 25 } as Macros,
  fruit: { glucid: 8, protein: 1, lipid: 0, kcal: 35 } as Macros,
  sugar: { glucid: 5, protein: 0, lipid: 0, kcal: 20 } as Macros,
  oil: { glucid: 0, protein: 0, lipid: 5, kcal: 45 } as Macros,
  dairy: { glucid: 4.4, protein: 3.2, lipid: 3.8 } as Macros, // sữa tươi không đường; bảng không ghi kcal
};

export type FixedUnits = { dairy: number; veg: number; fruit: number; sugar: number };
// Mặc định của mã mẫu (tr. 5): sữa 2, rau 4, trái cây 2, ngọt 0.
// Khác với khuyến nghị 3–4 ĐVCĐ sữa (tr. 3) ⇒ xem mục rà soát #1.
export const DEFAULT_FIXED_UNITS: FixedUnits = { dairy: 2, veg: 4, fruit: 2, sugar: 0 };

export const roundHalf = (n: number): number => Math.round(n * 2) / 2;

export type ProteinSubGroup = 'beo_it' | 'beo_trung_binh' | 'beo_nhieu' | 'beo_rat_nhieu';
export type ExchangeOptions = {
  fixed?: FixedUnits;
  proteinSubGroup?: ProteinSubGroup; // quyết định lipid đi kèm 1 ĐVCĐ đạm (2,5 / 5 / 7,5 / 10 g)
  grainProteinPerUnit?: number; // tài liệu dùng 2 g (xem mục #4 nếu chọn sản phẩm chế biến từ khoai củ = 0 g)
};
export type Warning = { code: string; message: string };

export type ExchangeResult = {
  status: 'ok' | 'infeasible';
  fixed: FixedUnits;
  units: { nguCoc: number; thitCa: number; rauCu: number; traiCay: number; sua: number; dauMo: number; duongNgot: number };
  rawRemaining: { glucid: number; protein: number; lipid: number }; // còn lại TRƯỚC làm tròn, có thể âm
  rawUnits: { nguCoc: number; thitCa: number; dauMo: number };
  actual: { glucid: number; protein: number; lipid: number; kcal: number };
  target: { glucid: number; protein: number; lipid: number; kcal: number };
  deviation: { glucid: number; protein: number; lipid: number; kcal: number };
  proteinLipidPerUnit: number;
  warnings: Warning[];
};

export function proteinLipidPerUnit(sg: ProteinSubGroup): number {
  return SUBGROUP_META[sg].macrosPerUnit.lipid;
}

export function calcExchangeUnits(
  grams: { glucid: number; protein: number; lipid: number },
  opts: ExchangeOptions = {},
): ExchangeResult {
  const fixed = opts.fixed ?? DEFAULT_FIXED_UNITS;
  const sg = opts.proteinSubGroup ?? 'beo_it';
  const pLip = proteinLipidPerUnit(sg);
  const gP = opts.grainProteinPerUnit ?? UNIT_MACROS.grain.protein;
  const U = UNIT_MACROS;
  const warnings: Warning[] = [];
  const neg = (code: string, label: string, v: number, unit: string) =>
    warnings.push({ code, message: `${label}: nhu cầu còn lại âm (${v.toFixed(1)} ${unit}) sau khi trừ các nhóm trước. Khẩu phần cố định không thể đáp ứng mục tiêu — KHÔNG phải thực đơn hợp lệ.` });

  // Bước 1–2: ngũ cốc từ Glucid còn lại
  const carb4 = fixed.dairy * U.dairy.glucid + fixed.veg * U.veg.glucid + fixed.fruit * U.fruit.glucid + fixed.sugar * U.sugar.glucid;
  const remG = grams.glucid - carb4;
  const rawGrain = remG / 20;
  if (remG < 0) neg('negative_glucid', 'Glucid', remG, 'g');
  const grain = remG < 0 ? 0 : roundHalf(rawGrain);

  // Bước 3: đạm từ Protein còn lại
  const prot5 = fixed.dairy * U.dairy.protein + fixed.veg * U.veg.protein + fixed.fruit * U.fruit.protein + grain * gP;
  const remP = grams.protein - prot5;
  const rawProt = remP / 7;
  if (remP < 0) neg('negative_protein', 'Protein', remP, 'g');
  const prot = remP < 0 ? 0 : roundHalf(rawProt);

  // Bước 4: dầu/mỡ từ Lipid còn lại
  const lip6 = fixed.dairy * U.dairy.lipid + prot * pLip;
  const remL = grams.lipid - lip6;
  const rawOil = remL / 5;
  if (remL < 0) neg('negative_lipid', 'Lipid', remL, 'g');
  const oil = remL < 0 ? 0 : roundHalf(rawOil);

  const units = { nguCoc: grain, thitCa: prot, rauCu: fixed.veg, traiCay: fixed.fruit, sua: fixed.dairy, dauMo: oil, duongNgot: fixed.sugar };
  const actual = sumUnits(units, { grainProtein: gP, proteinLipid: pLip });
  const target = { ...grams, kcal: grams.glucid * 4 + grams.protein * 4 + grams.lipid * 9 };
  const deviation = {
    glucid: r1(actual.glucid - grams.glucid), protein: r1(actual.protein - grams.protein),
    lipid: r1(actual.lipid - grams.lipid), kcal: r1(actual.kcal - target.kcal),
  };
  if (Math.abs(deviation.kcal) > 0.05 * target.kcal && !warnings.length)
    warnings.push({ code: 'rounding_deviation', message: `Sau làm tròn 0,5 ĐVCĐ, năng lượng thực tế lệch ${deviation.kcal} kcal so với mục tiêu (>5%).` });
  if (fixed.sugar > 0) warnings.push({ code: 'sugar_not_allocated', message: 'Thực phẩm ngọt >0 ĐVCĐ: tài liệu không có quy tắc chia vào bữa, cần chuyên gia xác nhận.' });
  return {
    status: warnings.some((w) => w.code.startsWith('negative_')) ? 'infeasible' : 'ok',
    fixed, units, rawRemaining: { glucid: r1(remG), protein: r1(remP), lipid: r1(remL) },
    rawUnits: { nguCoc: r1(rawGrain), thitCa: r1(rawProt), dauMo: r1(rawOil) },
    actual, target, deviation, proteinLipidPerUnit: pLip, warnings,
  };
}

// Tổng G/P/L/kcal thực tế từ số ĐVCĐ (kcal tính từ 4/4/9 để đối chiếu mục tiêu).
export function sumUnits(
  u: { nguCoc: number; thitCa: number; rauCu: number; traiCay: number; sua: number; dauMo: number; duongNgot: number },
  o: { grainProtein?: number; proteinLipid: number },
): { glucid: number; protein: number; lipid: number; kcal: number } {
  const M = UNIT_MACROS;
  const glucid = u.nguCoc * M.grain.glucid + u.rauCu * M.veg.glucid + u.traiCay * M.fruit.glucid + u.duongNgot * M.sugar.glucid + u.sua * M.dairy.glucid;
  const protein = u.nguCoc * (o.grainProtein ?? M.grain.protein) + u.thitCa * 7 + u.rauCu * M.veg.protein + u.traiCay * M.fruit.protein + u.sua * M.dairy.protein;
  const lipid = u.thitCa * o.proteinLipid + u.dauMo * M.oil.lipid + u.sua * M.dairy.lipid;
  return { glucid: r1(glucid), protein: r1(protein), lipid: r1(lipid), kcal: r1(glucid * 4 + protein * 4 + lipid * 9) };
}

// Mục rà soát #6: năng lượng ghi trong bảng ĐVCĐ so với tính từ G/P/L.
export function unitKcalCheck(): { group: string; tableKcal: number | null; computedKcal: number; diff: number | null }[] {
  const rows: [string, Macros][] = [
    ['Ngũ cốc & khoai củ', UNIT_MACROS.grain], ['Rau', UNIT_MACROS.veg], ['Trái cây', UNIT_MACROS.fruit],
    ['Thực phẩm ngọt', UNIT_MACROS.sugar], ['Dầu mỡ', UNIT_MACROS.oil], ['Sữa tươi không đường', UNIT_MACROS.dairy],
    ...Object.entries(SUBGROUP_META).map(([id, s]) => [`${s.subGroupName} (${id})`, s.macrosPerUnit] as [string, Macros]),
  ];
  return rows.map(([group, m]) => {
    const c = m.glucid * 4 + m.protein * 4 + m.lipid * 9;
    return { group, tableKcal: m.kcal ?? null, computedKcal: r1(c), diff: m.kcal == null ? null : r1(c - m.kcal) };
  });
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
