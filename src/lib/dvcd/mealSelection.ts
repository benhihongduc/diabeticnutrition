// Chọn món cho từng bữa, tính ĐVCĐ còn lại và muối. Dựa trên văn bản bổ sung nhưng đã chỉnh để tuân thủ quy tắc dự án:
// hàm thuần (không đổi đối tượng đầu vào), thiếu dữ liệu = null (không thay bằng 0), chỉ lưu bằng Supabase (không localStorage).
import { ref } from './sourceMeta';
import { MAX_SALT_GRAMS, SALT_EXCHANGE_UNITS } from './salt';
import { isProcessed, type FoodItem } from './foodData';

export const SELECTION_REF = ref('văn bản bổ sung (ngoài PDF)', 'addDishToMeal / evaluateFullPlanSalt', 'pending_expert');
// Văn bản bổ sung xếp bánh mì vào thực phẩm chứa muối ẩn (PDF ghi bánh mì là "ăn liền", không phải "chế biến").
export const EXTRA_HIDDEN_SALT_IDS: readonly string[] = ['banh_mi'];
// 2.000 mg Na ≈ 5 g muối (PDF tr. 29–32) ⇒ 400 mg Na/g muối; chỉ dùng khi nhập được sodiumMgPer100g từ nguồn được duyệt.
export const SODIUM_MG_PER_G_SALT = 400;

const GROUP_KEY = { ngu_coc: 'nguCoc', thit_ca_trung_dau: 'thitCa', rau_cu_qua: 'rauCu', trai_cay: 'traiCay', sua: 'sua', dau_mo_bo: 'dauMo', thuc_pham_ngot: 'duongNgot' } as const;
export type UnitKey = (typeof GROUP_KEY)[keyof typeof GROUP_KEY];
export type MealKey5 = 'sang' | 'phu_chieu' | 'trua' | 'toi' | 'phu_toi';

export type SelectedItem = {
  foodId: string; name: string; groupId: string; subGroupId: string; state: string | null;
  units: number; grams: number; unitLabel: string;
  glucidG: number | null; proteinG: number | null; lipidG: number | null;
  kcal: number | null; kcalDerived: boolean; // true: tính từ 4/4/9 vì bảng không ghi kcal
  sodiumMg: number | null; hasHiddenSalt: boolean;
};
export type MealDoc = { targetUnits: Partial<Record<UnitKey, number>>; selectedItems: SelectedItem[] };
export type PlanDoc = {
  date: string; targetKcal: number | null; snackCount: 0 | 1 | 2;
  seasonings: { muoiG: number; botCanhG: number; nuocMamMl: number };
  meals: Partial<Record<MealKey5, MealDoc>>;
};
export type AddResult = { plan: PlanDoc; remaining: Partial<Record<UnitKey, number>>; warnings: string[] };

const r1 = (n: number): number => Math.round(n * 10) / 10;

export function addDishToMeal(plan: PlanDoc, mealKey: MealKey5, food: FoodItem, units: number, sodiumMgPer100g: number | null = null): AddResult {
  const meal = plan.meals[mealKey];
  if (!meal) throw new Error(`Không có bữa '${mealKey}'`);
  if (!Number.isFinite(units) || units <= 0) throw new Error('Số ĐVCĐ phải lớn hơn 0.');
  const warnings: string[] = [];
  const key = GROUP_KEY[food.groupId as keyof typeof GROUP_KEY];
  if (!key) throw new Error(`Nhóm '${food.groupId}' không hợp lệ.`);
  if (meal.targetUnits[key] === undefined) warnings.push(`Bữa này không có chỉ tiêu cho nhóm ${food.groupName}.`);
  const m = food.macrosPerUnit;
  const grams = Math.round(units * food.gramsPerUnit * 10) / 10;
  const derived = m != null && m.kcal == null;
  const item: SelectedItem = {
    foodId: food.id, name: food.name, groupId: food.groupId, subGroupId: food.subGroupId, state: food.state, units, grams, unitLabel: food.unitLabel,
    glucidG: m ? r1(units * m.glucid) : null, proteinG: m ? r1(units * m.protein) : null, lipidG: m ? r1(units * m.lipid) : null,
    kcal: m ? Math.round(units * (m.kcal ?? m.glucid * 4 + m.protein * 4 + m.lipid * 9)) : null, kcalDerived: derived,
    sodiumMg: sodiumMgPer100g != null ? Math.round((grams / 100) * sodiumMgPer100g) : null,
    hasHiddenSalt: isProcessed(food) || EXTRA_HIDDEN_SALT_IDS.includes(food.id),
  };
  if (!m) warnings.push(`${food.name}: chưa có dữ liệu dinh dưỡng (không tính vào tổng).`);
  const next: PlanDoc = { ...plan, meals: { ...plan.meals, [mealKey]: { ...meal, selectedItems: [...meal.selectedItems, item] } } };
  const remaining = getMealRemainingUnits(next.meals[mealKey]!);
  (Object.entries(remaining) as [UnitKey, number][]).forEach(([k, v]) => { if (v < 0) warnings.push(`Vượt chỉ tiêu ${k}: ${v} ĐVCĐ.`); });
  return { plan: next, remaining, warnings };
}

export const removeDishFromMeal = (plan: PlanDoc, mealKey: MealKey5, index: number): PlanDoc => {
  const meal = plan.meals[mealKey];
  if (!meal) return plan;
  return { ...plan, meals: { ...plan.meals, [mealKey]: { ...meal, selectedItems: meal.selectedItems.filter((_, i) => i !== index) } } };
};

// Âm = vượt chỉ tiêu (được giữ nguyên để cảnh báo, không đưa về 0).
export function getMealRemainingUnits(meal: MealDoc): Partial<Record<UnitKey, number>> {
  const used: Partial<Record<UnitKey, number>> = {};
  for (const it of meal.selectedItems) {
    const k = GROUP_KEY[it.groupId as keyof typeof GROUP_KEY];
    if (k) used[k] = (used[k] ?? 0) + it.units;
  }
  const out: Partial<Record<UnitKey, number>> = {};
  (Object.keys(meal.targetUnits) as UnitKey[]).forEach((k) => { out[k] = r1((meal.targetUnits[k] ?? 0) - (used[k] ?? 0)); });
  return out;
}

export function sumMeal(meal: MealDoc): { glucidG: number; proteinG: number; lipidG: number; kcal: number; incompleteItems: string[] } {
  let g = 0, p = 0, l = 0, k = 0;
  const incomplete: string[] = [];
  for (const it of meal.selectedItems) {
    if (it.glucidG == null || it.proteinG == null || it.lipidG == null || it.kcal == null) { incomplete.push(it.name); continue; }
    g += it.glucidG; p += it.proteinG; l += it.lipidG; k += it.kcal;
  }
  return { glucidG: r1(g), proteinG: r1(p), lipidG: r1(l), kcal: k, incompleteItems: incomplete };
}

export type FullSalt = {
  fromSeasoningsG: number; fromFoodSodiumMg: number; totalEstimatedSaltG: number; totalSaltKnown: boolean;
  hasUnmeasuredHiddenSalt: boolean; unmeasuredItems: string[];
  status: 'VUOT_NGUONG' | 'CAN_GIAM_GIA_VI' | 'CHUA_DU_DU_LIEU' | 'DUOI_NGUONG_THEO_DU_LIEU_DA_NHAP'; message: string;
};

export function evaluateFullPlanSalt(plan: PlanDoc): FullSalt {
  const s = plan.seasonings;
  const seasoning = Math.max(0, s.muoiG) / SALT_EXCHANGE_UNITS.muoi.amountPerUnit + Math.max(0, s.botCanhG) / SALT_EXCHANGE_UNITS.bot_canh.amountPerUnit + Math.max(0, s.nuocMamMl) / SALT_EXCHANGE_UNITS.nuoc_mam.amountPerUnit;
  let na = 0; const hidden = new Set<string>(); let all = 0, measured = 0;
  for (const meal of Object.values(plan.meals)) for (const it of meal?.selectedItems ?? []) {
    all++;
    if (it.sodiumMg != null) { na += it.sodiumMg; measured++; }
    if (it.hasHiddenSalt && it.sodiumMg == null) hidden.add(it.name);
  }
  const total = Math.round((seasoning + na / SODIUM_MG_PER_G_SALT) * 100) / 100;
  const known = all > 0 && measured === all;
  let status: FullSalt['status'] = known ? 'DUOI_NGUONG_THEO_DU_LIEU_DA_NHAP' : 'CHUA_DU_DU_LIEU';
  let message = `Ước tính từ dữ liệu đã nhập: ${total} g muối (ngưỡng < ${MAX_SALT_GRAMS} g/ngày). ${known ? '' : 'Chưa đủ dữ liệu Natri thực phẩm nên chưa thể kết luận tổng muối cả ngày.'}`;
  if (total >= MAX_SALT_GRAMS) { status = 'VUOT_NGUONG'; message = `Phần muối đã ước tính được là ${total} g, đạt/vượt ngưỡng < ${MAX_SALT_GRAMS} g/ngày.`; }
  else if (hidden.size && total >= 3) { status = 'CAN_GIAM_GIA_VI'; message = `Ước tính ${total} g muối và còn muối ẩn chưa đo (${[...hidden].join(', ')}). Nên giảm gia vị/nước chấm.`; }
  return { fromSeasoningsG: Math.round(seasoning * 100) / 100, fromFoodSodiumMg: Math.round(na), totalEstimatedSaltG: total, totalSaltKnown: known,
    hasUnmeasuredHiddenSalt: hidden.size > 0, unmeasuredItems: [...hidden], status, message };
}
