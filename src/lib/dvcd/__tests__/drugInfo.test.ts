import { describe, it, expect } from 'vitest';
import { formatValue, isDraft, pickTitle, prettyLabel, splitChildren, visibleFields } from '../../drugInfoFormat';

describe('drugInfoFormat', () => {
  it('thiếu dữ liệu → "Chưa có dữ liệu", không đổi thành 0; 0 thật vẫn là 0', () => {
    expect(formatValue(null)).toBe('Chưa có dữ liệu'); expect(formatValue(undefined)).toBe('Chưa có dữ liệu'); expect(formatValue('')).toBe('Chưa có dữ liệu');
    expect(formatValue(0)).toBe('0'); expect(formatValue(false)).toBe('Không'); expect(formatValue(true)).toBe('Có');
  });
  it('mảng và đối tượng', () => {
    expect(formatValue(['a', 'b'])).toBe('a, b'); expect(formatValue([])).toBe('Chưa có dữ liệu');
    expect(formatValue({ egfr_min: 30 })).toBe('Egfr min: 30');
  });
  it('ẩn cột kỹ thuật, giữ cột nội dung, bỏ qua cột đã làm tiêu đề', () => {
    const f = visibleFields({ id: 'x', group_id: 'g', approved: true, created_at: 't', ten_nhom: 'Metformin', luu_y: 'Uống cùng bữa ăn', lieu: null }, ['ten_nhom']);
    expect(f).toEqual([['Luu y', 'Uống cùng bữa ăn'], ['Lieu', 'Chưa có dữ liệu']]);
  });
  it('tiêu đề: ưu tiên cột tên; dự phòng khi không có chuỗi', () => {
    expect(pickTitle({ note: 'abc', name: 'Insulin' }, 'F')).toEqual({ key: 'name', title: 'Insulin' });
    expect(pickTitle({ group_number: 3 }, 'Nhóm thuốc 1').title).toBe('Nhóm thuốc 1');
  });
  it('tách hoạt chất con; nhận diện bản nháp; không lộ HTML (chỉ chuỗi)', () => {
    const { group, children } = splitChildren({ id: 1, name: 'A', hoat_chat_dtd: [{ name: 'x' }] });
    expect(children.length).toBe(1); expect('hoat_chat_dtd' in group).toBe(false);
    expect(isDraft({ approved: false })).toBe(true); expect(isDraft({ approved: true })).toBe(false);
    expect(formatValue('<script>alert(1)</script>')).toBe('<script>alert(1)</script>'); // React tự escape khi render
    expect(prettyLabel('ngưỡng_egfr')).toBe('Ngưỡng egfr');
  });
});
