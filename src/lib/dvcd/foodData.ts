// Nguồn dữ liệu thực phẩm DUY NHẤT cho mọi module.
// foodData.generated.json được trích bằng script trực tiếp từ JSON trong PDF
// (tr. 8–17 và 23–28), không gõ tay. Thiếu dữ liệu = null (không thay bằng 0).
import raw from './foodData.generated.json';
import { ref } from './sourceMeta';

export type Macros = { glucid: number; protein: number; lipid: number; kcal?: number };

export type FoodItem = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  subGroupId: string;
  subGroupName: string;
  gramsPerUnit: number;
  unitLabel: string;
  state: string | null;
  macrosPerUnit: Macros | null; // null = "Chưa có dữ liệu"
  macrosSource: 'item' | 'subGroup' | 'none';
  category: string | null; // chỉ có ở bảng đạm ít béo (tr. 23–28)
  recommendedPriority: number | null;
  nameLowFatTable: string | null; // tên khác nhau giữa 2 bảng của tài liệu (giữ nguyên cả hai)
};

export const FOODS = raw.foods as unknown as FoodItem[];
export const GROUP_META = raw.groupMeta as Record<string, { groupName: string; recommendedUnitsAdult: string; calciumPerUnitMg?: number }>;
export const SUBGROUP_META = raw.subGroupMeta as Record<string, { subGroupName: string; macrosPerUnit: Macros }>;
export const FILTER_CATEGORIES = raw.filterCategories as { id: string; label: string }[];
export const LOW_FAT_MACROS = raw.lowFatMacros as Macros;
export const SALT_ITEMS = raw.salt;
export const WATER = raw.water as { groupName: string; recommendedUnitsAdult: string; mlPerUnit: number };

export const FOOD_SOURCE = ref('8–17, 23–28', 'JSON: foodGroups + nhóm đạm ít béo', 'pending_expert', 'ĐVCĐ & Tháp dinh dưỡng Việt Nam 2025');

export const foodsByGroup = (groupId: string): FoodItem[] => FOODS.filter((f) => f.groupId === groupId);
export const foodsBySubGroup = (subGroupId: string): FoodItem[] => FOODS.filter((f) => f.subGroupId === subGroupId);
export const findFood = (id: string): FoodItem | undefined => FOODS.find((f) => f.id === id);

export const isProcessed = (f: Pick<FoodItem, 'state'>): boolean => f.state === 'chế biến';

// Khối lượng = số ĐVCĐ × khối lượng 1 ĐVCĐ (tr. 7, 17). Không suy hao hụt chế biến.
export const gramsForUnits = (units: number, food: Pick<FoodItem, 'gramsPerUnit'>): number =>
  Math.round(units * food.gramsPerUnit * 10) / 10;

// Đơn vị hiển thị: tài liệu ghi "g" hoặc "ml" trong unitLabel; giữ nguyên, không đổi g<->ml.
export const unitSymbol = (f: Pick<FoodItem, 'unitLabel'>): 'g' | 'ml' => (f.unitLabel.trim().startsWith('ml') ? 'ml' : 'g');
