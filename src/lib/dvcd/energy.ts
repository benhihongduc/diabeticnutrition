// MODULE 1 – Năng lượng cá thể hóa (PDF tr. 1–2).
import { ref } from './sourceMeta';

export type Sex = 'nam' | 'nu';
export type BeeMethod = 'by_age_sex' | 'quick_24';
export type FactorSet = 'harris_benedict' | 'vien_dd_2026';
export type HbLevel = 'thu_dong' | 'nhe' | 'trung_binh' | 'nang_dong' | 'rat_tich_cuc';
export type ReducedLevel = 'nhe' | 'trung_binh' | 'nang';
export type TrainingLevel = 'nhe' | 'trung_binh' | 'nang';

export const BEE_REF = ref('1', 'Bảng CHCB theo tuổi/giới (kcal/kg/ngày)', 'pending_expert', 'Viện Dinh dưỡng 2026');
export const QUICK_REF = ref('1', 'BEE nhanh 24 kcal/kg/ngày', 'pending_expert');
export const HB_REF = ref('1', 'Hệ số HĐTL chi tiết (Harris-Benedict)', 'pending_expert');
export const REDUCED_REF = ref('1', 'Hệ số HĐTL rút gọn theo tuổi', 'pending_expert', 'Viện Dinh dưỡng 2026');
export const DEFICIT_REF = ref('2', 'Thâm hụt 500–750 kcal/ngày', 'pending_expert', 'ADA 2025');

type Band = { min: number; max: number; perKg: number };
const BEE_TABLE: Record<Sex, Band[]> = {
  nam: [
    { min: 18, max: 29, perKg: 23.7 }, { min: 30, max: 49, perKg: 22.5 },
    { min: 50, max: 64, perKg: 21.8 }, { min: 65, max: 74, perKg: 21.6 },
    { min: 76, max: Infinity, perKg: 21.5 }, // tài liệu ghi "> 75": đúng 75 tuổi KHÔNG được định nghĩa
  ],
  nu: [
    { min: 18, max: 29, perKg: 22.1 }, { min: 30, max: 49, perKg: 21.9 },
    { min: 50, max: 64, perKg: 20.7 }, { min: 65, max: Infinity, perKg: 20.7 },
  ],
};

export type BeeResult = {
  method: BeeMethod;
  kcal: number | null;
  perKg: number | null;
  status: 'ok' | 'needs_expert_confirmation' | 'no_data';
  note: string;
};

export function calcBee(input: { sex: Sex; age: number; weightKg: number; method: BeeMethod }): BeeResult {
  const { sex, age, weightKg, method } = input;
  if (!(weightKg > 0) || !Number.isFinite(age)) return { method, kcal: null, perKg: null, status: 'no_data', note: 'Thiếu cân nặng hoặc tuổi.' };
  if (method === 'quick_24') {
    return { method, kcal: round1(weightKg * 24), perKg: 24, status: 'ok',
      note: 'Ước tính nhanh 24 kcal/kg/ngày; tài liệu lưu ý mức này đại diện chủ yếu cho nam 20–29 tuổi.' };
  }
  if (age < 18) return { method, kcal: null, perKg: null, status: 'no_data', note: 'Bảng CHCB trong tài liệu chỉ có từ 18 tuổi.' };
  if (sex === 'nam' && age === 75) {
    return { method, kcal: null, perKg: null, status: 'needs_expert_confirmation',
      note: 'Nam đúng 75 tuổi không thuộc khoảng nào trong bảng (65–74 và "> 75"). Cần chuyên gia xác nhận; hệ thống không tự chọn.' };
  }
  const band = BEE_TABLE[sex].find((b) => age >= b.min && age <= b.max);
  if (!band) return { method, kcal: null, perKg: null, status: 'no_data', note: 'Không có khoảng tuổi phù hợp trong bảng.' };
  return { method, kcal: round1(weightKg * band.perKg), perKg: band.perKg, status: 'ok', note: `Cân nặng × ${band.perKg} kcal/kg/ngày.` };
}

export const HB_FACTORS: Record<HbLevel, { factor: number; label: string; example: string }> = {
  thu_dong: { factor: 1.2, label: 'Thụ động', example: 'Nhân viên văn phòng, tài xế, thợ may, ngồi/đứng một chỗ lâu' },
  nhe: { factor: 1.375, label: 'Nhẹ', example: 'Điều dưỡng, hộ lý, nội trợ (chỉ nấu ăn), đi lại nhẹ nhàng' },
  trung_binh: { factor: 1.55, label: 'Trung bình', example: 'Phục vụ nhà hàng, vệ sinh, giữ trẻ, nội trợ (gồm dọn dẹp)' },
  nang_dong: { factor: 1.725, label: 'Năng động', example: 'Thợ hồ, nông dân, nghề mộc' },
  rat_tich_cuc: { factor: 1.9, label: 'Rất tích cực', example: 'Vận động viên, phu bốc xếp' },
};
export const TRAINING_KCAL_PER_HOUR: Record<TrainingLevel, number> = { nhe: 200, trung_binh: 300, nang: 400 };

// null = tài liệu không có hệ số (ví dụ ≥ 75 tuổi mức "Nặng").
export function reducedFactor(age: number, level: ReducedLevel): number | null {
  if (!Number.isFinite(age) || age < 18) return null;
  const t = age <= 64 ? { nhe: 1.5, trung_binh: 1.75, nang: 2.0 }
    : age <= 74 ? { nhe: 1.45, trung_binh: 1.7, nang: 1.95 }
    : { nhe: 1.4, trung_binh: 1.65, nang: null as number | null };
  return t[level];
}

export type TeeInput = {
  beeKcal: number; age: number; factorSet: FactorSet;
  hbLevel?: HbLevel; reducedLevel?: ReducedLevel;
  trainingLevel?: TrainingLevel; trainingHoursPerDay?: number;
};
export type TeeResult = { kcal: number | null; factor: number | null; trainingKcal: number; factorSet: FactorSet; formula: string; note: string };

// Không trộn 2 bộ hệ số. E tập luyện chỉ thuộc bộ Harris-Benedict (tài liệu chỉ nêu +200/300/400 ở bộ này).
export function calcTee(i: TeeInput): TeeResult {
  if (i.factorSet === 'harris_benedict') {
    if (!i.hbLevel) return { kcal: null, factor: null, trainingKcal: 0, factorSet: i.factorSet, formula: '', note: 'Chưa chọn mức hoạt động.' };
    const factor = HB_FACTORS[i.hbLevel].factor;
    const training = i.trainingLevel && i.trainingHoursPerDay && i.trainingHoursPerDay > 0
      ? TRAINING_KCAL_PER_HOUR[i.trainingLevel] * i.trainingHoursPerDay : 0;
    const kcal = i.beeKcal * factor + training;
    return { kcal: round1(kcal), factor, trainingKcal: training, factorSet: i.factorSet,
      formula: `${round1(i.beeKcal)} × ${factor}${training ? ` + ${training} (tập luyện)` : ''}`,
      note: training ? '' : 'Chưa cộng năng lượng tập luyện (chưa nhập giờ tập).' };
  }
  if (!i.reducedLevel) return { kcal: null, factor: null, trainingKcal: 0, factorSet: i.factorSet, formula: '', note: 'Chưa chọn mức hoạt động.' };
  const factor = reducedFactor(i.age, i.reducedLevel);
  if (factor == null) return { kcal: null, factor: null, trainingKcal: 0, factorSet: i.factorSet, formula: '', note: 'Tài liệu không có hệ số cho nhóm tuổi/mức hoạt động này. Cần chuyên gia xác nhận.' };
  return { kcal: round1(i.beeKcal * factor), factor, trainingKcal: 0, factorSet: i.factorSet,
    formula: `${round1(i.beeKcal)} × ${factor}`, note: 'Bộ rút gọn đã bao gồm hoạt động; không cộng thêm năng lượng tập luyện.' };
}

export const DEFICIT_MIN = 500;
export const DEFICIT_MAX = 750;

export type TargetInput = {
  teeKcal: number; goal: 'maintain' | 'lose';
  deficitKcal?: number; // 500–750
  deficitApproved?: boolean; // chỉ true khi chuyên gia xác nhận điều kiện an toàn
  roundingStep?: 0 | 50 | 100;
};
export type TargetResult = {
  maintainKcal: number; targetKcalRaw: number; targetKcal: number;
  deficitApplied: boolean; deficitPreviewKcal: number | null; messages: string[]; valid: boolean;
};

export function calcTarget(i: TargetInput): TargetResult {
  const messages: string[] = [];
  let valid = true;
  let applied = false;
  let preview: number | null = null;
  let raw = i.teeKcal;
  if (i.goal === 'lose') {
    const d = i.deficitKcal ?? DEFICIT_MIN;
    if (d < DEFICIT_MIN || d > DEFICIT_MAX) { valid = false; messages.push(`Mức thâm hụt phải trong khoảng ${DEFICIT_MIN}–${DEFICIT_MAX} kcal/ngày.`); }
    else if (i.deficitApproved) { raw = i.teeKcal - d; applied = true; }
    else { preview = round1(i.teeKcal - d); messages.push('Thâm hụt năng lượng CHƯA được áp dụng: cần chuyên gia xác nhận điều kiện an toàn. Đang hiển thị năng lượng duy trì; số dưới đây chỉ để tham khảo.'); }
  }
  const step = i.roundingStep ?? 0;
  const target = step ? Math.round(raw / step) * step : round1(raw);
  if (target <= 0) { valid = false; messages.push('Năng lượng mục tiêu không hợp lệ.'); }
  return { maintainKcal: round1(i.teeKcal), targetKcalRaw: round1(raw), targetKcal: target, deficitApplied: applied, deficitPreviewKcal: preview, messages, valid };
}

// Tài liệu chỉ nói dùng chiều cao "để tính BMI phân loại thể trạng" nhưng KHÔNG nêu ngưỡng ⇒ chỉ tính BMI, không phân loại.
export function calcBmi(heightCm: number, weightKg: number): number | null {
  if (!(heightCm > 0) || !(weightKg > 0)) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
