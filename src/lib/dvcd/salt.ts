// MODULE 7 – Muối, gia vị, nước uống (PDF tr. 16–17, 29–33, evaluateDailySaltSafety).
import { ref } from './sourceMeta';
import { SALT_ITEMS, WATER } from './foodData';

export const SALT_REF = ref('16–17, 29–33', 'SALT_EXCHANGE_UNITS + evaluateDailySaltSafety');
export const SALT_EXCHANGE_UNITS: Record<string, { name: string; amountPerUnit: number; unit: 'g' | 'ml' }> = Object.fromEntries(
  SALT_ITEMS.items.map((i) => [i.id === 'muoi' ? 'muoi' : i.id, { name: i.name, amountPerUnit: i.gramsPerUnit, unit: i.unitLabel as 'g' | 'ml' }]),
);
export const MAX_SALT_GRAMS = 5; // < 5 g muối/ngày (tương đương < 2.000 mg Na theo tài liệu)

// Trạng thái. KHÔNG có 'AN_TOAN' (mã mẫu có): chỉ gia vị mới được ước tính, muối ẩn/Natri thực phẩm chưa biết.
export type SaltStatus = 'VUOT_NGUONG' | 'CAN_GIAM_GIA_VI' | 'GIA_VI_DUOI_NGUONG_CHUA_DU_DU_LIEU';
export type SaltResult = {
  seasoningSaltGrams: number; maxRecommendedSaltGrams: number; hasHiddenSaltFoods: boolean;
  hiddenSaltFoodNames: string[]; totalSaltKnown: false; status: SaltStatus; message: string; invalidKeys: string[];
};

export function evaluateDailySaltSafety(
  selectedDishes: { name: string; hasHiddenSalt?: boolean }[] = [],
  seasonings: Record<string, number> = {},
): SaltResult {
  let s = 0;
  const invalidKeys: string[] = [];
  for (const [k, amt] of Object.entries(seasonings)) {
    if (!SALT_EXCHANGE_UNITS[k] || !Number.isFinite(amt) || amt < 0) { invalidKeys.push(k); continue; }
    s += amt / SALT_EXCHANGE_UNITS[k].amountPerUnit;
  }
  s = Math.round(s * 100) / 100;
  const hidden = selectedDishes.filter((d) => d.hasHiddenSalt);
  const names = hidden.map((d) => d.name);
  let status: SaltStatus = 'GIA_VI_DUOI_NGUONG_CHUA_DU_DU_LIEU';
  let message = `Gia vị nêm/chấm tương đương ${s} g muối (ngưỡng tài liệu: < ${MAX_SALT_GRAMS} g muối/ngày hay < 2.000 mg Na). Đây CHƯA phải tổng muối cả khẩu phần: hàm lượng Natri của thực phẩm chưa được xác định, nên chưa thể kết luận an toàn.`;
  if (s >= MAX_SALT_GRAMS) { status = 'VUOT_NGUONG'; message = `Chỉ riêng gia vị nêm/chấm đã tương đương ${s} g muối, đạt/vượt ngưỡng < ${MAX_SALT_GRAMS} g muối/ngày.`; }
  else if (hidden.length && s >= 3) { status = 'CAN_GIAM_GIA_VI'; message = `Gia vị tương đương ${s} g muối, cộng muối ẩn từ món chế biến sẵn (${names.join(', ')}; chưa có số liệu Natri). Nên giảm nước chấm/gia vị để tổng muối < ${MAX_SALT_GRAMS} g/ngày.`; }
  else if (hidden.length) message += ` Có thực phẩm chế biến sẵn (${names.join(', ')}) chứa muối ẩn.`;
  return { seasoningSaltGrams: s, maxRecommendedSaltGrams: MAX_SALT_GRAMS, hasHiddenSaltFoods: hidden.length > 0, hiddenSaltFoodNames: names, totalSaltKnown: false, status, message, invalidKeys };
}

// Nước uống: mức tham chiếu người trưởng thành 8–12 ĐV × 200 ml (tr. 16–17). KHÔNG là mức bắt buộc.
export const waterReference = (): { minMl: number; maxMl: number; note: string } => {
  const [lo, hi] = WATER.recommendedUnitsAdult.split('-').map(Number);
  return { minMl: lo * WATER.mlPerUnit, maxMl: hi * WATER.mlPerUnit,
    note: 'Mức tham chiếu cho người trưởng thành trong tài liệu, không phải mức bắt buộc. Người cần hạn chế dịch (ví dụ suy tim, bệnh thận) phải theo hướng dẫn của bác sĩ.' };
};
