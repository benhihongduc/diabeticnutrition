import { Camera, History } from 'lucide-react';
import type { DiaryEntry } from '../lib/types';

const dayKey = (iso: string): string => iso.slice(0, 10);

export default function ScanHistory({ diary }: { diary: DiaryEntry[] }) {
  const scans = diary
    .filter((d: DiaryEntry) => d.ai_saw_hand != null)
    .slice()
    .sort((a: DiaryEntry, b: DiaryEntry) => b.eaten_at.localeCompare(a.eaten_at));

  const byDay = new Map<string, { kcal: number; count: number }>();
  for (const s of scans) {
    const k = dayKey(s.eaten_at);
    const prev = byDay.get(k) ?? { kcal: 0, count: 0 };
    byDay.set(k, {
      kcal: prev.kcal + (s.total_calories ?? 0),
      count: prev.count + 1,
    });
  }

  const days: { key: string; label: string; kcal: number; count: number; isToday: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = d.toISOString().slice(0, 10);
    const v = byDay.get(k);
    days.push({
      key: k,
      label: d.toLocaleDateString('vi-VN', { weekday: 'short' }),
      kcal: v?.kcal ?? 0,
      count: v?.count ?? 0,
      isToday: i === 0,
    });
  }
  const maxKcal = Math.max(1, ...days.map((d) => d.kcal));
  const scannedDays = days.filter((d) => d.count > 0).length;
  const avgKcal = scannedDays > 0
    ? Math.round(days.reduce((a, d) => a + d.kcal, 0) / scannedDays)
    : null;

  if (scans.length === 0) {
    return (
      <div className="page-stack">
        <header className="page-head">
          <h1>Lịch sử quét bữa ăn</h1>
          <p>Các lần quét nhanh được lưu tại đây để bạn theo dõi tiến độ ăn uống.</p>
        </header>
        <div className="empty-state card-soft">
          <Camera size={26} />
          <p>Chưa có lần quét nào. Hãy chụp bữa ăn đầu tiên ở tab “Quét nhanh bữa ăn”.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Lịch sử quét bữa ăn</h1>
        <p>Các lần quét nhanh đã lưu, kèm ước lượng năng lượng từng lần. Số liệu chỉ tham khảo.</p>
      </header>

      <section className="card-soft">
        <h3><History size={17} /> Tiến độ 7 ngày gần nhất</h3>
        <div className="scan-history-chart">
          {days.map((d) => (
            <div key={d.key} className="scan-history-col">
              <div className="scan-history-barwrap">
                <div
                  className={`scan-history-bar${d.isToday ? ' is-today' : ''}`}
                  style={{ height: `${Math.max(4, Math.round((d.kcal / maxKcal) * 100))}%` }}
                />
              </div>
              <span className="scan-history-kcal">{d.count > 0 ? `${d.kcal}` : '—'}</span>
              <span className={`scan-history-day${d.isToday ? ' is-today' : ''}`}>{d.label}</span>
            </div>
          ))}
        </div>
        <p className="empty-note">
          Cột là tổng kcal ước tính các lần quét trong ngày (đơn vị kcal), “—” là ngày chưa quét.
          {avgKcal != null && ` Trung bình những ngày có quét: ${avgKcal} kcal/ngày.`}
        </p>
      </section>

      <ul className="diary-list">
        {scans.map((s: DiaryEntry) => (
          <li key={s.id} className="card-soft">
            <div className="diary-head">
              <strong>{new Date(s.eaten_at).toLocaleString('vi-VN')}</strong>
              {s.status && (
                <span className={`pill ${s.status === 'fit' ? 'pill-ok' : s.status === 'adjust' ? 'pill-warn' : 'pill-muted'}`}>
                  {s.status === 'fit' ? 'Phù hợp' : s.status === 'adjust' ? 'Cần điều chỉnh' : 'Chưa đủ dữ liệu'}
                </span>
              )}
            </div>
            <p>
              {s.total_calories != null ? `${s.total_calories} kcal` : 'kcal: chưa có'}
              {s.ai_saw_hand != null && ` · AI ${s.ai_saw_hand ? 'thấy' : 'không thấy'} bàn tay`}
              {s.hand_placed != null && ` · ${s.hand_placed ? 'bạn có đặt bàn tay' : 'không đặt bàn tay'}`}
            </p>
            {s.notes && <p className="scan-history-note">{s.notes}</p>}
          </li>
        ))}
      </ul>
      <p className="empty-note">Ước lượng từ quét nhanh chưa phải số đo đã kiểm chứng — hãy so với cảm giác quen thuộc của bạn.</p>
    </div>
  );
}
