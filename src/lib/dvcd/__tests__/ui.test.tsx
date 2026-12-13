import { describe, it, expect, vi } from 'vitest';

vi.mock('../../data', () => ({ fetchDrugGroups: vi.fn(async () => []) }));
vi.mock('../planStore', () => ({ saveMealPlan: vi.fn(async () => ({ ok: true })), loadMealPlan: vi.fn(async () => null) }));
import { renderToString } from 'react-dom/server';
import DvcdPlanner from '../../../components/DvcdPlanner';
import type { Profile } from '../../types';

// Hồ sơ kiểm thử minh họa (không phải người bệnh thật).
const base = { study_group: 'intervention', gender: 'nam', age: 45, weight_kg: 72, height_cm: 170, target_weight_kg: 68 } as unknown as Profile;

describe('DvcdPlanner (render)', () => {
  it('nhóm can thiệp: hiện các phần, nội dung chờ chuyên gia KHÔNG lộ ra', () => {
    const html = renderToString(<DvcdPlanner profile={base} />);
    expect(html).toContain('Hồ sơ và nhu cầu năng lượng');
    expect(html).toContain('Nhắc đứng dậy sau 30 phút');
    expect(html).toContain('30:00');
    expect(html).not.toContain('Mang theo nguồn glucose nhanh'); // mục chờ xác nhận
    expect(html).not.toContain('Ngừng tập ngay nếu');
    expect(html).toContain('không thay thế chỉ định của bác sĩ'); // thông tin thuốc kèm cảnh báo
  });
  it('nhóm đối chứng bị chặn', () => {
    const html = renderToString(<DvcdPlanner profile={{ ...base, study_group: 'control' }} />);
    expect(html).toContain('chỉ dành cho nhóm can thiệp'); expect(html).not.toContain('Hồ sơ và nhu cầu năng lượng');
  });
  it('thiếu hồ sơ: không bịa số, hiện "Chưa có dữ liệu"', () => {
    const html = renderToString(<DvcdPlanner profile={{ study_group: 'intervention' } as unknown as Profile} />);
    expect(html).toContain('Chưa có dữ liệu'); expect(html).not.toContain('Phân bổ vào 3 bữa chính');
  });
});
