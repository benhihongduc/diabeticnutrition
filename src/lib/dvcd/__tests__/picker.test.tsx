import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';

vi.mock('../planStore', () => ({ saveMealPlan: vi.fn(async () => ({ ok: true })), loadMealPlan: vi.fn(async () => null) }));

import DvcdMealPicker from '../../../components/DvcdMealPicker';
import { calcMacros, calcExchangeUnits, distributeMeals } from '../index';

const exch = calcExchangeUnits(calcMacros(1450).grams!);
const meals = distributeMeals(exch);

describe('DvcdMealPicker (render)', () => {
  const html = renderToString(<DvcdMealPicker userId="u1" meals={meals} exch={exch} targetKcal={1450} seasonings={{ muoiG: 0, botCanhG: 0, nuocMamMl: 0 }} />);
  it('hiện 3 bữa chính, còn lại theo chỉ tiêu, không có bữa phụ', () => {
    expect(html).toContain('Bữa sáng'); expect(html).toContain('Bữa trưa'); expect(html).toContain('Bữa tối');
    expect(html).not.toContain('Bữa phụ chiều'); expect(html).toContain('Bữa phụ chưa được kích hoạt');
  });
  it('hiện thông điệp muối "chưa đủ dữ liệu", không kết luận an toàn', () => {
    expect(html).toContain('Chưa đủ dữ liệu Natri'); expect(html).not.toContain('AN_TOAN');
  });
  it('nút lưu bật khi có userId, tắt khi không', () => {
    expect(html).toContain('Lưu thực đơn hôm nay');
    const off = renderToString(<DvcdMealPicker userId={null} meals={meals} exch={exch} targetKcal={1450} seasonings={{ muoiG: 0, botCanhG: 0, nuocMamMl: 0 }} />);
    expect(off).toContain('disabled');
  });
});
