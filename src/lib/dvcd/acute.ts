// Năng lượng khi có bệnh lý cấp tính. Nguồn: văn bản bổ sung do chủ dự án cung cấp (13/12/2026),
// công thức TE = BEE × (1,2 + % bệnh + % triệu chứng). CHƯA có trang trong PDF 40 trang (PDF tr. 2 chỉ nêu công thức, không có số).
// DÀNH CHO CHUYÊN GIA: không đưa vào giao diện người bệnh (bệnh cấp tính ở người ĐTĐ cần bác sĩ điều chỉnh điều trị).
import { ref } from './sourceMeta';

export const ACUTE_REF = ref('văn bản bổ sung (ngoài PDF)', 'Hệ số tăng so với CHCB khi bệnh cấp tính', 'pending_expert');
export const ACUTE_SEDENTARY_FACTOR = 1.2;

export const ACUTE_DISEASES = {
  minor_surgery: { label: 'Phẫu thuật nhỏ', min: 0.1, max: 0.3 },
  infection: { label: 'Nhiễm trùng', min: 0.3, max: 0.3 },
  fracture: { label: 'Gãy xương', min: 0.3, max: 0.3 },
  major_surgery: { label: 'Phẫu thuật lớn', min: 0.5, max: 0.5 },
  polytrauma: { label: 'Đa chấn thương', min: 0.7, max: 0.7 },
  sepsis: { label: 'Nhiễm trùng huyết', min: 0.7, max: 0.9 },
  severe_burn: { label: 'Bỏng nặng', min: 0.9, max: 1.1 },
} as const;
export type AcuteDisease = keyof typeof ACUTE_DISEASES;
export const FEVER_PER_C = 0.1; // mỗi 1°C trên 37°C
export const DYSPNEA = 0.1;
export const SEIZURE_RANGE = { min: 1, max: 5 }; // 100–500%
export const RECOVERY_RANGE = { min: 0.2, max: 0.3 }; // cộng thêm 20–30% năng lượng khẩu phần

export type AcuteInput = {
  disease?: AcuteDisease;
  diseasePct?: number; // BẮT BUỘC nếu tài liệu cho khoảng (min≠max): chuyên gia chọn, hệ thống không lấy trung bình
  bodyTempC?: number;
  hasDyspnea?: boolean;
  hasSeizures?: boolean; // nếu true mà chưa có seizurePct ⇒ cần chuyên gia chọn mức
  seizurePct?: number; // 1–5; chuyên gia chọn
  recoveryPct?: number; // 0,2–0,3; chuyên gia chọn
};
export type AcuteResult = {
  status: 'ok' | 'needs_selection' | 'invalid';
  kcal: number | null; kcalRange: { min: number; max: number } | null;
  breakdown: { sedentary: number; disease: number | null; symptom: number | null; recovery: number | null };
  messages: string[];
  requiresClinician: true;
};

const r1 = (n: number): number => Math.round(n * 10) / 10;
const inRange = (v: number, r: { min: number; max: number }): boolean => v >= r.min - 1e-9 && v <= r.max + 1e-9;

export function calculateAcuteIllnessEnergy(beeKcal: number, c: AcuteInput = {}): AcuteResult {
  const messages: string[] = [];
  const bd: AcuteResult['breakdown'] = { sedentary: ACUTE_SEDENTARY_FACTOR, disease: null, symptom: null, recovery: null };
  const fail = (m: string, status: AcuteResult['status'] = 'invalid'): AcuteResult => ({ status, kcal: null, kcalRange: null, breakdown: bd, messages: [...messages, m], requiresClinician: true });
  if (!(beeKcal > 0)) return fail('Thiếu CHCB.');

  // Phần bệnh lý + triệu chứng, mỗi mục có thể là khoảng [lo, hi]
  let lo = 0, hi = 0;
  let needs = false;
  if (c.disease) {
    const d = ACUTE_DISEASES[c.disease];
    if (d.min === d.max) { lo += d.min; hi += d.min; bd.disease = d.min; }
    else if (c.diseasePct == null) { needs = true; lo += d.min; hi += d.max; messages.push(`${d.label}: tài liệu cho khoảng ${d.min * 100}–${d.max * 100}%. Cần chuyên gia chọn mức cụ thể.`); }
    else if (!inRange(c.diseasePct, d)) return fail(`${d.label}: mức ${c.diseasePct * 100}% nằm ngoài khoảng ${d.min * 100}–${d.max * 100}%.`);
    else { lo += c.diseasePct; hi += c.diseasePct; bd.disease = c.diseasePct; }
  }
  let sym = 0;
  if (c.bodyTempC != null && c.bodyTempC > 37) sym += (c.bodyTempC - 37) * FEVER_PER_C;
  if (c.hasDyspnea) sym += DYSPNEA;
  let symLo = sym, symHi = sym;
  if (c.hasSeizures || c.seizurePct !== undefined) {
    if (c.seizurePct == null) { needs = true; symLo += SEIZURE_RANGE.min; symHi += SEIZURE_RANGE.max; messages.push('Co giật/lăn lộn: khoảng 100–500%. Cần chuyên gia chọn mức cụ thể.'); }
    else if (!inRange(c.seizurePct, SEIZURE_RANGE)) return fail('Mức tăng do co giật phải trong 100–500%.');
    else { symLo += c.seizurePct; symHi += c.seizurePct; sym += c.seizurePct; }
  }
  bd.symptom = needs ? null : r1(sym * 1000) / 1000;
  lo += symLo; hi += symHi;

  let mulLo = 1, mulHi = 1;
  if (c.recoveryPct !== undefined) {
    if (!inRange(c.recoveryPct, RECOVERY_RANGE)) return fail('Mức cộng thêm giai đoạn phục hồi phải trong 20–30%.');
    mulLo = mulHi = 1 + c.recoveryPct; bd.recovery = c.recoveryPct;
    messages.push('Giai đoạn phục hồi được hiểu là nhân năng lượng với (1 + %); cách hiểu này cần chuyên gia xác nhận.');
  }
  const teLo = beeKcal * (ACUTE_SEDENTARY_FACTOR + lo) * mulLo, teHi = beeKcal * (ACUTE_SEDENTARY_FACTOR + hi) * mulHi;
  if (needs) return { status: 'needs_selection', kcal: null, kcalRange: { min: r1(teLo), max: r1(teHi) }, breakdown: bd, messages, requiresClinician: true };
  return { status: 'ok', kcal: r1(teLo), kcalRange: null, breakdown: bd, messages, requiresClinician: true };
}
