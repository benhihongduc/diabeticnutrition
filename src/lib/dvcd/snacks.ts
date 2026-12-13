// Phân bổ bữa phụ (0–2). Nguồn: văn bản bổ sung (ngoài PDF). Chính văn bản nêu: tài liệu KHÔNG quy định tỷ lệ cho bữa phụ;
// quy tắc dưới đây là phương án THIẾT KẾ đề xuất ⇒ trạng thái pending_expert, KHÔNG nối vào giao diện người bệnh.
// Khác bản mẫu: dùng apportion() nên tổng các bữa luôn bằng tổng ngày.
import { ref } from './sourceMeta';
import { apportion, type GroupKey } from './meals';
import type { ExchangeResult } from './exchange';

export const SNACK_REF = ref('văn bản bổ sung (ngoài PDF); PDF tr. 7 chỉ nêu "1–2 bữa phụ"', 'Phân bổ bữa phụ', 'pending_expert');
export const SNACK_ALGORITHM_ENABLED_FOR_PATIENTS = false;

export type SnackMealKey = 'sang' | 'trua' | 'phu_chieu' | 'toi' | 'phu_toi';
export type SnackPlan = {
  status: 'pending_expert'; snackCount: 0 | 1 | 2;
  meals: Partial<Record<SnackMealKey, Record<GroupKey, number>>>;
  totalsMatch: boolean; notes: string[];
};
const empty = (): Record<GroupKey, number> => ({ nguCoc: 0, thitCa: 0, rauCu: 0, traiCay: 0, sua: 0, dauMo: 0 });

export function distributeMealsWithSnacks(ex: ExchangeResult, snackCount: 0 | 1 | 2): SnackPlan {
  const u = ex.units;
  const m: Record<SnackMealKey, Record<GroupKey, number>> = { sang: empty(), trua: empty(), phu_chieu: empty(), toi: empty(), phu_toi: empty() };
  const notes: string[] = ['Phương án bữa phụ là đề xuất thiết kế, chưa được chuyên gia xác nhận.'];
  const set = (g: GroupKey, keys: SnackMealKey[], w: number[], step: number, total = u[g]) => {
    apportion(total, w, step).forEach((v, i) => { m[keys[i]][g] = v; });
  };
  set('thitCa', ['sang', 'trua', 'toi'], [0.35, 0.3, 0.35], 0.5);
  set('dauMo', ['sang', 'trua', 'toi'], [0.35, 0.3, 0.35], 0.5);
  set('rauCu', ['sang', 'trua', 'toi'], [0.15, 0.425, 0.425], 0.1);

  let snackGrain = 0;
  if (snackCount === 2 && u.nguCoc >= 3) snackGrain = 0.5; // theo văn bản bổ sung: chuyển 0,5 ĐVCĐ ngũ cốc sang phụ tối khi tổng ≥ 3
  set('nguCoc', ['sang', 'trua', 'toi'], [1 / 3, 1 / 3, 1 / 3], 0.5, u.nguCoc - snackGrain);
  m.phu_toi.nguCoc = snackGrain;

  if (snackCount === 0) {
    set('traiCay', ['trua', 'toi'], [0.5, 0.5], 0.5);
    set('sua', ['trua', 'toi'], [0.4, 0.6], 0.1);
  } else if (snackCount === 1) {
    m.phu_chieu.traiCay = u.traiCay;
    set('sua', ['phu_chieu', 'toi'], [0.5, 0.5], 0.1);
  } else {
    m.phu_chieu.traiCay = u.traiCay;
    set('sua', ['phu_chieu', 'phu_toi'], [0.5, 0.5], 0.1);
  }
  const used: SnackMealKey[] = snackCount === 0 ? ['sang', 'trua', 'toi'] : snackCount === 1 ? ['sang', 'trua', 'phu_chieu', 'toi'] : ['sang', 'trua', 'phu_chieu', 'toi', 'phu_toi'];
  const meals: SnackPlan['meals'] = {};
  used.forEach((k) => { meals[k] = m[k]; });
  const totalsMatch = (Object.keys(empty()) as GroupKey[]).every((g) => Math.abs(used.reduce((a, k) => a + m[k][g], 0) - u[g]) < 1e-9);
  if (u.duongNgot > 0) notes.push('Thực phẩm ngọt không được phân bổ (chưa có quy tắc).');
  return { status: 'pending_expert', snackCount, meals, totalsMatch, notes };
}
