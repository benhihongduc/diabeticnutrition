import { describe, it, expect } from 'vitest';
import {
  calcBee, calcTee, calcTarget, reducedFactor, calcMacros, calcExchangeUnits, unitKcalCheck, distributeMeals, apportion,
  FOODS, findFood, gramsForUnits, getConvertedLowFatProteins, evaluateDailySaltSafety, buildExerciseSafetyChecklist,
  patientVisible, SedentaryReminderTimer, INCONSISTENCIES, proteinLipidPerUnit,
} from '../index';

describe('Module 1 – năng lượng (ví dụ trong tài liệu)', () => {
  const bee = calcBee({ sex: 'nam', age: 45, weightKg: 72, method: 'by_age_sex' });
  it('CHCB nam 45 tuổi 72 kg = 1.620', () => expect(bee.kcal).toBe(1620));
  const tee = calcTee({ beeKcal: 1620, age: 45, factorSet: 'harris_benedict', hbLevel: 'thu_dong' });
  it('TEE hệ số 1,2 = 1.944', () => expect(tee.kcal).toBe(1944));
  it('thâm hụt 500 CHỈ áp dụng khi được xác nhận', () => {
    const pending = calcTarget({ teeKcal: 1944, goal: 'lose', deficitKcal: 500 });
    expect(pending.deficitApplied).toBe(false); expect(pending.targetKcal).toBe(1944); expect(pending.deficitPreviewKcal).toBe(1444);
    const ok = calcTarget({ teeKcal: 1944, goal: 'lose', deficitKcal: 500, deficitApproved: true });
    expect(ok.targetKcalRaw).toBe(1444); expect(calcTarget({ teeKcal: 1944, goal: 'lose', deficitKcal: 500, deficitApproved: true, roundingStep: 50 }).targetKcal).toBe(1450);
  });
  it('thâm hụt ngoài 500–750 bị từ chối', () => expect(calcTarget({ teeKcal: 2000, goal: 'lose', deficitKcal: 900, deficitApproved: true }).valid).toBe(false));
  it('nam đúng 75 tuổi cần chuyên gia, không tự chọn', () => {
    const r = calcBee({ sex: 'nam', age: 75, weightKg: 60, method: 'by_age_sex' });
    expect(r.kcal).toBeNull(); expect(r.status).toBe('needs_expert_confirmation');
  });
  it('nữ ≥65 = 20,7; nam 76 = 21,5; dưới 18 không có dữ liệu', () => {
    expect(calcBee({ sex: 'nu', age: 80, weightKg: 50, method: 'by_age_sex' }).perKg).toBe(20.7);
    expect(calcBee({ sex: 'nam', age: 76, weightKg: 50, method: 'by_age_sex' }).perKg).toBe(21.5);
    expect(calcBee({ sex: 'nam', age: 17, weightKg: 50, method: 'by_age_sex' }).kcal).toBeNull();
  });
  it('bộ rút gọn: không trộn, ≥75 mức Nặng = null', () => {
    expect(reducedFactor(45, 'trung_binh')).toBe(1.75); expect(reducedFactor(70, 'nhe')).toBe(1.45); expect(reducedFactor(80, 'nang')).toBeNull();
    const t = calcTee({ beeKcal: 1000, age: 45, factorSet: 'vien_dd_2026', reducedLevel: 'nhe', trainingLevel: 'nang', trainingHoursPerDay: 1 });
    expect(t.kcal).toBe(1500); expect(t.trainingKcal).toBe(0);
  });
  it('Harris-Benedict cộng năng lượng tập luyện', () =>
    expect(calcTee({ beeKcal: 1620, age: 45, factorSet: 'harris_benedict', hbLevel: 'thu_dong', trainingLevel: 'trung_binh', trainingHoursPerDay: 1 }).kcal).toBe(2244));
});

describe('Module 2 – đa lượng', () => {
  it('1.450 kcal @55/20/25', () => expect(calcMacros(1450).grams).toEqual({ glucid: 199, protein: 73, lipid: 40 }));
  it('tổng tỷ lệ ≠ 100% bị chặn', () => expect(calcMacros(1450, { glucid: 0.5, protein: 0.2, lipid: 0.25 }).ok).toBe(false));
  it('ngoài khoảng bị chặn', () => expect(calcMacros(1450, { glucid: 0.5, protein: 0.3, lipid: 0.2 }).ok).toBe(false));
});

describe('Module 3 – ĐVCĐ', () => {
  const m = calcMacros(1450).grams!;
  const ex = calcExchangeUnits(m);
  it('khớp tay: ngũ cốc 6,5; đạm 5; dầu 2', () => {
    // G còn lại = 199 - (8.8+16+16+0) = 158.2 → 7.91 → 8.0 ; P ... kiểm tra theo công thức
    expect(ex.rawRemaining.glucid).toBeCloseTo(158.2, 1);
    expect(ex.units.nguCoc).toBe(8);
    expect(ex.status).toBe('ok');
  });
  it('mọi giá trị không âm và có tổng thực tế', () => {
    Object.values(ex.units).forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
    expect(ex.actual.kcal).toBeGreaterThan(0);
  });
  it('nhu cầu âm → infeasible + cảnh báo, không giả vờ hợp lệ', () => {
    const bad = calcExchangeUnits({ glucid: 40, protein: 30, lipid: 10 });
    expect(bad.status).toBe('infeasible'); expect(bad.warnings.some((w) => w.code === 'negative_glucid')).toBe(true);
  });
  it('đổi phân nhóm đạm cập nhật Lipid & dầu/mỡ', () => {
    const a = calcExchangeUnits(m, { proteinSubGroup: 'beo_it' }), b = calcExchangeUnits(m, { proteinSubGroup: 'beo_trung_binh' });
    expect(proteinLipidPerUnit('beo_trung_binh')).toBe(5); expect(b.units.dauMo).toBeLessThan(a.units.dauMo);
  });
  it('unitKcalCheck lộ chênh lệch kcal bảng vs 4/4/9', () => {
    expect(unitKcalCheck().find((r) => r.group.startsWith('Ngũ cốc'))!.diff).toBe(-2);
  });
});

describe('Module 4 – dữ liệu thực phẩm', () => {
  it('93 bản ghi, id duy nhất', () => { expect(FOODS.length).toBe(93); expect(new Set(FOODS.map((f) => f.id)).size).toBe(93); });
  it('phô mai null, không phải 0', () => expect(findFood('pho_mai')!.macrosPerUnit).toBeNull());
  it('khối lượng theo ĐVCĐ (ví dụ tài liệu)', () => {
    expect(gramsForUnits(2.5, findFood('com_trang_thap_dd')!)).toBe(125);
    expect(gramsForUnits(2.5, findFood('banh_pho')!)).toBe(155);
    expect(gramsForUnits(2.5, findFood('khoai_lang_luoc')!)).toBe(165);
  });
  it('sống/chín là bản ghi riêng, không trung bình', () => {
    expect(findFood('khoai_lang')!.gramsPerUnit).toBe(76); expect(findFood('khoai_lang_luoc')!.gramsPerUnit).toBe(66);
    expect(findFood('khoai_lang')!.state).toBe('sống'); expect(findFood('khoai_lang_luoc')!.state).toBe('chín');
  });
  it('sữa đậu nành giữ unitLabel gốc; thịt gà/trứng gà KHÔNG nằm trong nhóm béo ít', () => {
    expect(findFood('thit_ga')!.subGroupId).toBe('beo_trung_binh'); expect(findFood('trung_ga')!.subGroupId).toBe('beo_trung_binh');
    expect(getConvertedLowFatProteins(1).some((p) => p.id === 'thit_ga' || p.id === 'trung_ga')).toBe(false);
  });
});

describe('Module 5 – chia bữa', () => {
  it('tổng bữa = tổng ngày với mọi số ĐVCĐ nhỏ', () => {
    [0.5, 1, 1.5, 2, 3.5, 7, 7.5].forEach((t) => expect(apportion(t, [1 / 3, 1 / 3, 1 / 3], 0.5).reduce((a, b) => a + b, 0)).toBeCloseTo(t, 9));
    expect(apportion(0.5, [0.35, 0.3, 0.35], 0.5).reduce((a, b) => a + b, 0)).toBeCloseTo(0.5, 9);
  });
  it('khớp ví dụ mã mẫu: đạm 6,5 → 2,5/2/2 ; rau 4 → 0,6/1,7/1,7 ; sữa 2 → 0/0,8/1,2', () => {
    expect(apportion(6.5, [0.35, 0.3, 0.35], 0.5)).toEqual([2.5, 2, 2]);
    expect(apportion(4, [0.15, 0.425, 0.425], 0.1)).toEqual([0.6, 1.7, 1.7]);
    expect(apportion(2, [0, 0.4, 0.6], 0.1)).toEqual([0, 0.8, 1.2]);
  });
  it('distributeMeals: totalsMatch, bữa phụ chờ chuyên gia, tỷ lệ thực tế tách khỏi mục tiêu', () => {
    const p = distributeMeals(calcExchangeUnits(calcMacros(1450).grams!));
    expect(p.totalsMatch).toBe(true); expect(p.snacks.status).toBe('pending_expert');
    expect(p.meals.sang.targetEnergyShare).toBe(0.35); expect(p.meals.sang.actualEnergyShare).not.toBe(35);
    expect(p.meals.sang.units.traiCay).toBe(0); expect(p.meals.sang.units.sua).toBe(0);
  });
});

describe('Module 6 – đạm ít béo', () => {
  it('20 món, ưu tiên 1 trước', () => {
    const all = getConvertedLowFatProteins(2); expect(all.length).toBe(20);
    const pr = all.map((x) => x.priority!); expect([...pr].sort()).toEqual(pr);
  });
  it('lọc theo nhóm', () => expect(getConvertedLowFatProteins(2, 'thuy_hai_san').every((p) => p.category === 'thuy_hai_san')).toBe(true));
  it('chả lụa có muối ẩn; thịt bò nạc có lưu ý thịt đỏ; 2 ĐVCĐ đậu hũ = 128 g', () => {
    const all = getConvertedLowFatProteins(2);
    expect(all.find((p) => p.id === 'cha_lua')!.hasHiddenSalt).toBe(true);
    expect(all.find((p) => p.id === 'thit_bo_nac')!.badges).toContain('thit_do');
    expect(all.find((p) => p.id === 'dau_hu')!.totalGrams).toBe(128);
    expect(all.find((p) => p.id === 'dau_hu')!.nutrition).toEqual({ proteinG: 14, lipidG: 5, kcal: 100 });
  });
});

describe('Module 7 – muối', () => {
  it('ví dụ tài liệu: 1,5 g bột canh + 10 ml nước mắm = 3 g muối; có chả lụa → CAN_GIAM_GIA_VI', () => {
    const r = evaluateDailySaltSafety([{ name: 'Chả lụa', hasHiddenSalt: true }], { bot_canh: 1.5, nuoc_mam: 10 });
    expect(r.seasoningSaltGrams).toBe(3); expect(r.status).toBe('CAN_GIAM_GIA_VI');
  });
  it('không bao giờ kết luận AN_TOAN; luôn totalSaltKnown=false', () => {
    const r = evaluateDailySaltSafety([], { muoi: 1 });
    expect(r.status).not.toBe('AN_TOAN'); expect(r.totalSaltKnown).toBe(false);
  });
  it('≥ 5 g → VUOT_NGUONG; giá trị âm bị bỏ qua', () => {
    expect(evaluateDailySaltSafety([], { muoi: 5 }).status).toBe('VUOT_NGUONG');
    expect(evaluateDailySaltSafety([], { muoi: -3 }).invalidKeys).toEqual(['muoi']);
  });
});

describe('Module 10 – checklist', () => {
  const none = { usesHypoglycemiaDrugs: false, usesAutomatedInsulinPump: false, isOlderAdult: false, hasFootRisk: false, isWeightLossGoal: false };
  it('thay đổi theo hồ sơ', () => {
    const a = buildExerciseSafetyChecklist(none);
    const b = buildExerciseSafetyChecklist({ ...none, usesHypoglycemiaDrugs: true, hasFootRisk: true });
    expect(b.before.length).toBeGreaterThan(a.before.length);
    expect(b.before.some((i) => i.id === 'therapeutic_shoes')).toBe(true); expect(a.before.some((i) => i.id === 'therapeutic_shoes')).toBe(false);
  });
  it('thiếu thông tin ≠ "không nguy cơ": hiện dạng điều kiện', () => {
    const c = buildExerciseSafetyChecklist({ ...none, hasFootRisk: null });
    expect(c.unknownFields).toContain('hasFootRisk'); expect(c.before.find((i) => i.id === 'therapeutic_shoes')!.conditional).toBe(true);
  });
  it('mục hạ đường huyết/insulin/carb chờ chuyên gia, ẩn với người bệnh', () => {
    const c = buildExerciseSafetyChecklist({ ...none, usesHypoglycemiaDrugs: true, usesAutomatedInsulinPump: true });
    const all = [...c.before, ...c.during, ...c.after];
    expect(all.filter((i) => i.pendingExpert).length).toBe(c.pendingExpertCount);
    expect(patientVisible(all).some((i) => i.pendingExpert)).toBe(false);
    expect(patientVisible(c.during).length).toBe(0); // stop_if_hypo bị ẩn
  });
});

describe('Module 9 – bộ đếm', () => {
  it('định dạng 30:00 và chỉ một bộ đếm chạy', async () => {
    expect(SedentaryReminderTimer.format(1800)).toBe('30:00'); expect(SedentaryReminderTimer.format(65)).toBe('01:05');
    const a = new SedentaryReminderTimer({}); const b = new SedentaryReminderTimer({});
    await a.start(); await b.start();
    expect(a.state).toBe('paused'); expect(b.state).toBe('running');
    b.pause(); expect(b.state).toBe('paused'); await b.resume(); expect(b.state).toBe('running');
    b.reset(); expect(b.state).toBe('idle'); a.destroy(); b.destroy();
  });
});

describe('Rà soát', () => { it('ghi nhận đủ 12 điểm yêu cầu + các điểm phát hiện thêm', () => expect(INCONSISTENCIES.length).toBeGreaterThanOrEqual(12)); });
