// MODULE 6 – Bộ lọc & ưu tiên nguồn đạm (PDF tr. 23–33, getConvertedLowFatProteins).
import { ref } from './sourceMeta';
import { FOODS, LOW_FAT_MACROS, SUBGROUP_META, isProcessed, type FoodItem } from './foodData';

export const PROTEIN_REF = ref('23–33', 'getConvertedLowFatProteins + recommendedPriority');
export const RED_MEAT_NOTE = 'Thịt đỏ: chỉ nên ăn tối đa 350–500 g thịt đã nấu chín mỗi tuần.';
export const HIDDEN_SALT_NOTE = 'Chứa muối ẩn (chế biến sẵn): cần giảm bớt gia vị chấm/nêm trong ngày để tổng muối < 5 g/ngày.';

export type ProteinBadge = 'uu_tien' | 'han_che' | 'che_bien_san' | 'muoi_an' | 'thit_do';
export const BADGE_LABEL: Record<ProteinBadge, string> = {
  uu_tien: 'Ưu tiên lựa chọn', han_che: 'Hạn chế sử dụng', che_bien_san: 'Thực phẩm chế biến sẵn', muoi_an: 'Cảnh báo muối ẩn', thit_do: 'Lưu ý thịt đỏ',
};

export type ConvertedProtein = {
  id: string; name: string; category: string | null; state: string | null; subGroupId: string;
  units: number; totalGrams: number; displayAmount: string; unit: 'g' | 'ml';
  nutrition: { proteinG: number; lipidG: number | null; kcal: number | null };
  hasHiddenSalt: boolean; badges: ProteinBadge[]; warningBadge: string | null; priority: number | null;
};

const PROTEIN_GROUP = 'thit_ca_trung_dau';
const unitOf = (f: FoodItem): 'g' | 'ml' => (f.unitLabel.trim().startsWith('ml') ? 'ml' : 'g');

// Lọc theo category (chỉ nhóm đạm ÍT BÉO có category), sắp theo recommendedPriority tăng dần (ổn định = giữ thứ tự gốc).
export function getConvertedLowFatProteins(proteinUnits: number, categoryFilter = 'all'): ConvertedProtein[] {
  const items = FOODS.filter((f) => f.subGroupId === 'beo_it' && f.category && (categoryFilter === 'all' || f.category === categoryFilter))
    .map((f, i) => ({ f, i })).sort((a, b) => (a.f.recommendedPriority! - b.f.recommendedPriority!) || a.i - b.i);
  return items.map(({ f }) => convertProtein(f, proteinUnits));
}

// Mọi phân nhóm đạm (để thay thế khi người dùng chọn thực phẩm có lipid khác mức đại diện).
export function convertProtein(f: FoodItem, units: number): ConvertedProtein {
  const m = f.macrosPerUnit ?? SUBGROUP_META[f.subGroupId]?.macrosPerUnit ?? LOW_FAT_MACROS;
  const processed = isProcessed(f);
  const redMeat = f.category === 'thit_do_nac' && !processed;
  const badges: ProteinBadge[] = [];
  if (f.recommendedPriority === 1) badges.push('uu_tien');
  if (f.subGroupId === 'beo_nhieu' || f.subGroupId === 'beo_rat_nhieu') badges.push('han_che');
  if (processed) badges.push('che_bien_san', 'muoi_an');
  if (redMeat) badges.push('thit_do');
  const grams = Math.round(units * f.gramsPerUnit);
  return {
    id: f.id, name: f.name, category: f.category, state: f.state, subGroupId: f.subGroupId, units, totalGrams: grams,
    displayAmount: `${grams} ${f.unitLabel}`, unit: unitOf(f),
    nutrition: { proteinG: Math.round(units * m.protein * 10) / 10, lipidG: Math.round(units * m.lipid * 10) / 10, kcal: m.kcal != null ? Math.round(units * m.kcal) : null },
    hasHiddenSalt: processed, badges, priority: f.recommendedPriority,
    warningBadge: processed ? HIDDEN_SALT_NOTE : redMeat ? RED_MEAT_NOTE : null,
  };
}

export const proteinSubGroupFoods = (sub: string): FoodItem[] => FOODS.filter((f) => f.groupId === PROTEIN_GROUP && f.subGroupId === sub);
