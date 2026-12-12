import { useState } from 'react';
import { CalendarPlus, Check, Circle, Clock3, Pill, Plus, Trash2, X } from 'lucide-react';
import type { Reminder, PlanEntry, Profile } from '../lib/types';
import { MEAL_LABEL } from '../lib/types';
import { downloadIcs, type CalendarReminder } from '../lib/calendar';

type Props = {
  reminders: Reminder[];
  plan: PlanEntry[];
  profile: Profile | null;
  onAddReminder: (r: { title: string; reminder_type: Reminder['reminder_type']; time_of_day: string }) => Promise<void>;
  onToggleReminder: (r: Reminder) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
  onMarkMedStatus: (r: Reminder, status: 'taken' | 'missed') => Promise<void>;
  onToggleMeal: (entry: PlanEntry) => Promise<void>;
};

const typeLabel: Record<Reminder['reminder_type'], string> = {
  meal: 'Bữa ăn', medication: 'Uống thuốc', activity: 'Vận động',
  appointment: 'Tái khám', lab: 'Xét nghiệm', weight: 'Cân nặng',
};

// Chuyển lịch nhắc thành sự kiện lịch (.ics): lặp hằng ngày, có chuông nhắc đúng giờ.
// Điện thoại báo theo ứng dụng Lịch sẵn có (Apple Calendar, Google Calendar...), không phụ thuộc website.
const toCal = (r: Reminder): CalendarReminder => ({
  id: r.id,
  title: r.title,
  time_of_day: r.time_of_day,
  description: `${typeLabel[r.reminder_type]}${r.detail ? ` · ${r.detail}` : ''}. Tạo từ lịch nhắc Bữa Lành — nhớ đối chiếu với chỉ dẫn của bác sĩ/dinh dưỡng viên.`,
});

export default function Reminders({ reminders, plan, profile, onAddReminder, onToggleReminder, onDeleteReminder, onMarkMedStatus, onToggleMeal }: Props) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<Reminder['reminder_type']>('medication');
  const [time, setTime] = useState('07:30');
  const [medTimes, setMedTimes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);

  const add = async (): Promise<void> => {
    if (!title.trim()) return;
    setBusy(true);
    await onAddReminder({ title: title.trim(), reminder_type: type, time_of_day: time });
    setTitle('');
    setBusy(false);
  };

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Lịch nhắc</h1>
        <p>Nhắc uống thuốc theo giờ bạn khai báo. Website không tự đổi liều hay giờ uống thuốc của bạn.</p>
      </header>

      <section className="card-soft">
        <h3><Clock3 size={17} /> Lịch trong ngày</h3>
        {reminders.length > 0 && (
          <div className="calendar-bulk">
            <button className="ghost-button small" onClick={() => downloadIcs(reminders.map(toCal))}>
              <CalendarPlus size={15} /> Thêm tất cả vào Lịch điện thoại
            </button>
            <p className="empty-note">iPhone: sau khi bấm, mở file vừa tải và chọn "Thêm tất cả". Android: chọn ứng dụng Lịch. Nhắc sẽ lặp lại mỗi ngày và báo chuông đúng giờ.</p>
          </div>
        )}
        {plan.length === 0 && reminders.length === 0 && <p className="empty-note">Chưa có lịch nào hôm nay.</p>}
        <ul className="reminder-list">
          {plan.map((entry: PlanEntry) => (
            <li key={entry.id}>
              <span className="reminder-time">{MEAL_LABEL[entry.meal_type]}</span>
              <div className="reminder-copy"><strong>{entry.dish_name}</strong><p>Khẩu phần: {entry.portion}</p></div>
              <button className={`check-button ${entry.done ? 'checked' : ''}`} onClick={() => onToggleMeal(entry)}
                aria-label={entry.done ? 'Bỏ đánh dấu' : 'Đánh dấu đã ăn'}>
                {entry.done ? <Check size={16} /> : <Circle size={14} />}
              </button>
            </li>
          ))}
          {reminders.map((r: Reminder) => (
            <li key={r.id}>
              <span className="reminder-time">{r.time_of_day.slice(0, 5)}</span>
              <div className="reminder-copy">
                <strong>{r.title}</strong>
                <p>{typeLabel[r.reminder_type]}{r.detail ? ` · ${r.detail}` : ''}</p>
              </div>
              {r.reminder_type === 'medication' ? (
                <div className="med-status-actions">
                  <button
                    className={`pill-button ${r.status_today === 'taken' ? 'pill-taken' : ''}`}
                    onClick={() => void onMarkMedStatus(r, 'taken')}
                    aria-pressed={r.status_today === 'taken'}>
                    <Check size={14} /> Đã uống
                  </button>
                  <button
                    className={`pill-button ${r.status_today === 'missed' ? 'pill-missed' : ''}`}
                    onClick={() => void onMarkMedStatus(r, 'missed')}
                    aria-pressed={r.status_today === 'missed'}>
                    <X size={14} /> Bỏ lỡ
                  </button>
                </div>
              ) : (
                <button className={`check-button ${r.done_today ? 'checked' : ''}`} onClick={() => onToggleReminder(r)}
                  aria-label={r.done_today ? 'Bỏ đánh dấu đã làm' : 'Đánh dấu đã làm'}>
                  {r.done_today ? <Check size={16} /> : <Circle size={14} />}
                </button>
              )}
              <button className="icon-plain gcal-link" onClick={() => downloadIcs([toCal(r)], 'nhac-bua-lanh.ics')}
                title="Thêm vào Lịch điện thoại — điện thoại sẽ báo chuông theo lịch này"
                aria-label={`Thêm ${r.title} vào Lịch điện thoại`}>
                <CalendarPlus size={16} />
              </button>
              <button className="icon-plain" onClick={() => onDeleteReminder(r.id)} aria-label="Xóa lịch nhắc"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card-soft">
        <h3><Pill size={17} /> Nhắc uống thuốc từ danh sách đã khai báo</h3>
        {!profile?.medications || profile.medications.length === 0 ? (
          <p className="empty-note">Chưa có thuốc nào trong trang Cá nhân. Hãy khai báo thuốc đang dùng (theo đơn bác sĩ) rồi quay lại đây để tạo nhắc nhanh.</p>
        ) : (
          <ul className="med-list">
            {profile.medications.map((m, i) => {
              const medTitle = `Uống ${m.name}${m.dose ? ` ${m.dose}` : ''}`;
              const exists = reminders.some((r) => r.reminder_type === 'medication' && r.title === medTitle);
              return (
                <li key={i} className="med-reminder-row">
                  <div className="reminder-copy">
                    <strong>{m.name}</strong>
                    <p>{[m.group, m.dose, m.times].filter(Boolean).join(' · ') || 'Chưa có chi tiết'}</p>
                  </div>
                  {exists ? (
                    <span className="pill pill-ok">Đã có nhắc</span>
                  ) : (
                    <>
                      <input type="time" value={medTimes[i] ?? '08:00'}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMedTimes({ ...medTimes, [i]: e.target.value })} />
                      <button className="ghost-button small" disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          await onAddReminder({ title: medTitle, reminder_type: 'medication', time_of_day: medTimes[i] ?? '08:00' });
                          setBusy(false);
                        }}>
                        <Plus size={14} /> Tạo nhắc
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="empty-note">Giờ nhắc do bạn chọn — không phải giờ uống theo đơn. Hãy đối chiếu với chỉ dẫn của bác sĩ.</p>
      </section>

      <section className="card-soft">
        <h3><Plus size={17} /> Thêm lịch nhắc</h3>
        <div className="field-grid">
          <label className="field"><span>Việc cần nhắc</span>
            <input value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} placeholder="VD: Uống Metformin" /></label>
          <label className="field"><span>Loại</span>
            <select value={type} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setType(e.target.value as Reminder['reminder_type'])}>
              {Object.entries(typeLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          <label className="field"><span>Giờ</span>
            <input type="time" value={time} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTime(e.target.value)} /></label>
        </div>
        <button className="primary-button" onClick={add} disabled={busy || !title.trim()}>Thêm vào lịch</button>
        <p className="empty-note">Bấm biểu tượng lịch cạnh mỗi lịch nhắc (hoặc nút "Thêm tất cả vào Lịch điện thoại") để đưa vào ứng dụng Lịch; điện thoại sẽ báo chuông kể cả khi không mở website. Nếu sau này bạn đổi giờ hoặc xóa nhắc ở đây, hãy cập nhật lại trong ứng dụng Lịch.</p>
      </section>

      <section className="safety-note">
        <div className="safety-mark">i</div>
        <p><strong>Lưu ý an toàn:</strong> Không tự thay đổi liều thuốc. Nếu thấy mệt, run tay hoặc vã mồ hôi, hãy kiểm tra đường huyết và liên hệ nhân viên y tế.</p>
      </section>

      {profile?.research_code && (
        <p className="empty-note">Mã nghiên cứu của bạn: <strong>{profile.research_code}</strong> (dùng khi trao đổi với nhóm nghiên cứu, không chứa thông tin cá nhân).</p>
      )}
    </div>
  );
}
