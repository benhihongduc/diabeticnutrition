import { describe, it, expect } from 'vitest';
import {
  calculateAcuteIllnessEnergy, distributeMealsWithSnacks, calcMacros, calcExchangeUnits, findFood,
  addDishToMeal, removeDishFromMeal, getMealRemainingUnits, sumMeal, evaluateFullPlanSalt, type PlanDoc,
} from '../index';

describe('Bệnh lý cấp tính', () => {
  it('nhiễm trùng + sốt 38°C: 1620 × (1,2+0,3+0,1) = 2592', () => {
    const r = calculateAcuteIllnessEnergy(1620, { disease: 'infection', bodyTempC: 38 });
    expect(r.status).toBe('ok'); expect(r.kcal).toBe(2592); expect(r.requiresClinician).toBe(true);
  });
  it('khoảng giá trị: KHÔNG lấy trung bình; yêu cầu chọn mức', () => {
    const r = calculateAcuteIllnessEnergy(1000, { disease: 'sepsis' });
    expect(r.status).toBe('needs_selection'); expect(r.kcal).toBeNull(); expect(r.kcalRange).toEqual({ min: 1900, max: 2100 });
  });
  it('mức chọn ngoài khoảng bị từ chối; trong khoảng được tính', () => {
    expect(calculateAcuteIllnessEnergy(1000, { disease: 'minor_surgery', diseasePct: 0.5 }).status).toBe('invalid');
    expect(calculateAcuteIllnessEnergy(1000, { disease: 'minor_surgery', diseasePct: 0.2 }).kcal).toBe(1400);
  });
  it('phục hồi 20–30% và co giật cần chọn mức', () => {
    expect(calculateAcuteIllnessEnergy(1000, { recoveryPct: 0.25 }).kcal).toBe(1500);
    expect(calculateAcuteIllnessEnergy(1000, { recoveryPct: 0.5 }).status).toBe('invalid');
    expect(calculateAcuteIllnessEnergy(1000, { hasSeizures: true }).status).toBe('needs_selection');
  });
});

describe('Bữa phụ (chờ chuyên gia)', () => {
  const ex = calcExchangeUnits(calcMacros(1450).grams!);
  it('tổng các bữa = tổng ngày cho 0/1/2 bữa phụ, và luôn gắn pending_expert', () => {
    ([0, 1, 2] as const).forEach((n) => {
      const p = distributeMealsWithSnacks(ex, n); expect(p.totalsMatch).toBe(true); expect(p.status).toBe('pending_expert');
      expect(Object.keys(p.meals).length).toBe(3 + n);
    });
  });
  it('0 bữa phụ trùng kết quả distributeMeals ở trái cây/sữa', () => {
    const p = distributeMealsWithSnacks(ex, 0);
    expect(p.meals.sang!.traiCay).toBe(0); expect(p.meals.trua!.sua).toBeCloseTo(ex.units.sua * 0.4, 5);
  });
  it('2 bữa phụ chỉ chuyển 0,5 ngũ cốc khi tổng ≥ 3; số nhỏ không âm', () => {
    const small = { ...ex, units: { ...ex.units, nguCoc: 2 } };
    expect(distributeMealsWithSnacks(small, 2).meals.phu_toi!.nguCoc).toBe(0);
    const tiny = { ...ex, units: { ...ex.units, nguCoc: 0.5, thitCa: 0.5, dauMo: 0.5 } };
    const t = distributeMealsWithSnacks(tiny, 2); expect(t.totalsMatch).toBe(true);
    Object.values(t.meals).forEach((m) => Object.values(m!).forEach((v) => expect(v).toBeGreaterThanOrEqual(0)));
  });
});

describe('Chọn món & muối', () => {
  const base = (): PlanDoc => ({ date: '2026-12-12', targetKcal: 1450, snackCount: 0, seasonings: { muoiG: 0.5, botCanhG: 1.5, nuocMamMl: 5 },
    meals: { sang: { targetUnits: { nguCoc: 2.5, thitCa: 2 }, selectedItems: [] } } });
  it('không đổi đối tượng đầu vào; tính còn lại; 2,5 ĐVCĐ bánh phở = 155 g', () => {
    const p = base(); const r = addDishToMeal(p, 'sang', findFood('banh_pho')!, 2.5);
    expect(p.meals.sang!.selectedItems.length).toBe(0); expect(r.plan.meals.sang!.selectedItems[0].grams).toBe(155);
    expect(r.remaining).toEqual({ nguCoc: 0, thitCa: 2 });
  });
  it('vượt chỉ tiêu: giữ số âm và cảnh báo', () => {
    const r = addDishToMeal(base(), 'sang', findFood('com_trang')!, 3);
    expect(r.remaining.nguCoc).toBe(-0.5); expect(r.warnings.some((w) => w.includes('Vượt'))).toBe(true);
  });
  it('phô mai (null): không thành 0/NaN, không tính vào tổng, có cảnh báo', () => {
    const p = base(); p.meals.sang!.targetUnits.sua = 1;
    const r = addDishToMeal(p, 'sang', findFood('pho_mai')!, 1);
    const it = r.plan.meals.sang!.selectedItems[0];
    expect(it.kcal).toBeNull(); expect(it.glucidG).toBeNull(); expect(sumMeal(r.plan.meals.sang!).incompleteItems).toEqual(['Phô mai']);
  });
  it('sữa (bảng không ghi kcal): kcal tính từ G/P/L, ghi rõ kcalDerived, không NaN', () => {
    const p = base(); p.meals.sang!.targetUnits.sua = 2;
    const it = addDishToMeal(p, 'sang', findFood('sua_tuoi_khong_duong')!, 2).plan.meals.sang!.selectedItems[0];
    expect(it.kcal).toBe(129); expect(it.kcalDerived).toBe(true);
  });
  it('số ĐVCĐ không hợp lệ bị từ chối; xóa món hoạt động', () => {
    expect(() => addDishToMeal(base(), 'sang', findFood('gao')!, 0)).toThrow();
    expect(() => addDishToMeal(base(), 'sang', findFood('gao')!, NaN)).toThrow();
    const r = addDishToMeal(base(), 'sang', findFood('gao')!, 1);
    expect(getMealRemainingUnits(removeDishFromMeal(r.plan, 'sang', 0).meals.sang!).nguCoc).toBe(2.5);
  });
  it('muối: chả lụa không có Natri → muối ẩn chưa đo, KHÔNG kết luận an toàn', () => {
    const r = addDishToMeal(base(), 'sang', findFood('cha_lua')!, 2);
    const s = evaluateFullPlanSalt(r.plan);
    expect(s.fromSeasoningsG).toBe(2.5); expect(s.hasUnmeasuredHiddenSalt).toBe(true); expect(s.unmeasuredItems).toEqual(['Chả lụa']);
    expect(s.totalSaltKnown).toBe(false); expect(s.status).toBe('CHUA_DU_DU_LIEU');
  });
  it('muối: có sodiumMgPer100g thì cộng vào; bánh mì được coi có muối ẩn theo văn bản bổ sung', () => {
    const r = addDishToMeal(base(), 'sang', findFood('banh_mi')!, 1, 500); // số 500 là giá trị thử nghiệm minh họa
    const s = evaluateFullPlanSalt(r.plan);
    expect(r.plan.meals.sang!.selectedItems[0].hasHiddenSalt).toBe(true); expect(s.fromFoodSodiumMg).toBe(190);
    expect(s.totalSaltKnown).toBe(true);
  });
  it('muối vượt ngưỡng nhận biết kể cả khi chưa đủ dữ liệu', () => {
    const p = base(); p.seasonings = { muoiG: 5, botCanhG: 0, nuocMamMl: 0 };
    expect(evaluateFullPlanSalt(p).status).toBe('VUOT_NGUONG');
  });
});
