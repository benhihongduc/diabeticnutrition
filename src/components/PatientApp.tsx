import { useEffect, useState } from 'react';
import {
  Activity, BarChart3, BookOpen, Camera, ClipboardList, Clock3, Droplets, History, Leaf, LogOut, Menu, Pill, Salad, ScanBarcode, User, Utensils, X,
} from 'lucide-react';
import type { Profile, Dish, Reminder, PlanEntry, DiaryEntry, ScanResult } from '../lib/types';
import { calcBmi, fetchMedicationRules, screenMedications } from '../lib/data';
import { activityMinutesTarget, waterMlTarget } from '../lib/mealplanner';
import { saveActivityLog, deleteActivityLog, fetchActivityLogs, todayIso, type ActivityLog } from '../lib/fit';
import type { MedicationRule } from '../lib/types';
import MealPlanner from './MealPlanner';
import ScanMeal from './ScanMeal';
import BarcodeScan from './BarcodeScan';
import DishBank from './DishBank';
import Reminders from './Reminders';
import ScanHistory from './ScanHistory';
import SurveyTab from './SurveyTab';
import { supabase } from '../lib/supabaseClient';

async function fetchSurveyScores(): Promise<{ dics: number | null; sdsca: number | null }> {
  const { data } = await supabase
    .from('survey_responses')
    .select('instrument, score')
    .eq('study_point', 'T0');
  const out = { dics: null as number | null, sdsca: null as number | null };
  for (const r of data ?? []) {
    if (r.instrument === 'DICS' && r.score != null) out.dics = Number(r.score);
    if (r.instrument === 'SDSCA' && r.score != null) out.sdsca = Number(r.score);
  }
  return out;
}

type Tab = 'overview' | 'planner' | 'scan' | 'scanhistory' | 'barcode' | 'bank' | 'diary' | 'reminders' | 'survey' | 'profile';

type Props = {
  profile: Profile | null;
  dishes: Dish[];
  reminders: Reminder[];
  plan: PlanEntry[];
  diary: DiaryEntry[];
  onSignOut: () => Promise<void>;
  onAddToPlan: (dish: Dish, mealType: PlanEntry['meal_type']) => Promise<void>;
  onToggleMeal: (entry: PlanEntry) => Promise<void>;
  onSaveDish: (draft: Partial<Dish> & { name: string; category: string }) => Promise<void>;
  onDeleteDish: (id: string) => Promise<void>;
  onDuplicate: (dish: Dish) => Promise<void>;
  onAddReminder: (r: { title: string; reminder_type: Reminder['reminder_type']; time_of_day: string }) => Promise<void>;
  onToggleReminder: (r: Reminder) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
  onMarkMedStatus: (r: Reminder, status: 'taken' | 'missed') => Promise<void>;
  onSaveScanDiary: (r: ScanResult) => Promise<void>;
  onSaveProfile: (patch: Partial<Profile>) => Promise<void>;
};

const today = (): string => new Date().toISOString().slice(0, 10);

export default function PatientApp(props: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [navOpen, setNavOpen] = useState(false);
  const [surveyScores, setSurveyScores] = useState<{ dics: number | null; sdsca: number | null } | null>(null);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[] | null>(null);
  const [actDate, setActDate] = useState(todayIso());
  const [actSteps, setActSteps] = useState('');
  const [actMinutes, setActMinutes] = useState('');
  const [actBusy, setActBusy] = useState(false);
  const [actError, setActError] = useState<string | null>(null);
  const [actSaved, setActSaved] = useState(false);
  const date = today();

  const loadActivityLogs = (): void => {
    fetchActivityLogs(7)
      .then(setActivityLogs)
      .catch(() => setActivityLogs([]));
  };

  useEffect(() => {
    if (tab === 'overview') {
      void fetchSurveyScores().then(setSurveyScores);
      loadActivityLogs();
    }
  }, [tab]);

  const openEditDay = (log: ActivityLog): void => {
    setActDate(log.log_date);
    setActSteps(log.steps != null ? String(log.steps) : '');
    setActMinutes(log.active_minutes != null ? String(log.active_minutes) : '');
    setActSaved(false);
    setActError(null);
  };

  const handleSaveActivity = async (): Promise<void> => {
    setActError(null);
    setActSaved(false);
    const stepsRaw = actSteps.trim();
    const minRaw = actMinutes.trim();
    const steps = stepsRaw === '' ? null : Number(stepsRaw);
    const minutes = minRaw === '' ? null : Number(minRaw);
    if (steps === null && minutes === null) {
      setActError('Hãy nhập số bước chân hoặc số phút vận động (hoặc cả hai).');
      return;
    }
    if ((steps != null && (!Number.isInteger(steps) || steps < 0 || steps > 200000))
      || (minutes != null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440))) {
      setActError('Số liệu không hợp lệ. Bước chân từ 0–200.000, phút vận động từ 0–1440.');
      return;
    }
    try {
      setActBusy(true);
      await saveActivityLog({ date: actDate, steps, activeMinutes: minutes });
      setActSaved(true);
      setActSteps('');
      setActMinutes('');
      loadActivityLogs();
    } catch (e) {
      setActError(e instanceof Error ? e.message : 'Không lưu được số liệu vận động.');
    } finally {
      setActBusy(false);
    }
  };

  const handleDeleteActivity = async (logDate: string): Promise<void> => {
    if (!window.confirm('Xóa số liệu vận động ngày này? Hành động này không thể hoàn tác.')) return;
    try {
      await deleteActivityLog(logDate);
      loadActivityLogs();
    } catch (e) {
      setActError(e instanceof Error ? e.message : 'Không xóa được số liệu vận động.');
    }
  };

  const chartDays = (() => {
    const byDate = new Map((activityLogs ?? []).map((l) => [l.log_date, l]));
    const out: { key: string; label: string; steps: number | null; minutes: number | null; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = d.toISOString().slice(0, 10);
      const v = byDate.get(k);
      out.push({
        key: k,
        label: d.toLocaleDateString('vi-VN', { weekday: 'short' }),
        steps: v?.steps ?? null,
        minutes: v?.active_minutes ?? null,
        isToday: i === 0,
      });
    }
    return out;
  })();
  const loggedDays = chartDays.filter((d) => d.steps != null || d.minutes != null).length;
  const avgSteps = loggedDays > 0
    ? Math.round(chartDays.reduce((a, d) => a + (d.steps ?? 0), 0) / loggedDays)
    : null;
  const avgMinutes = loggedDays > 0
    ? Math.round(chartDays.reduce((a, d) => a + (d.minutes ?? 0), 0) / loggedDays)
    : null;

  const doneCount = props.plan.filter((p: PlanEntry) => p.done).length;
  const totalKcal = props.plan.reduce((a, p: PlanEntry) => a + (p.calories ?? 0) * p.portion, 0);
  const nextMeal = props.plan.find((p: PlanEntry) => !p.done);
  const activityMin = activityMinutesTarget(props.profile);
  const waterMl = waterMlTarget(props.profile);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${navOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-block">
          <div className="brand-mark"><Leaf size={22} strokeWidth={2.5} /></div>
          <div>
            <p className="brand-name">Bữa Lành</p>
            <p className="brand-subtitle">Dinh dưỡng cá thể hóa</p>
          </div>
          <button className="icon-plain mobile-only sidebar-close" onClick={() => setNavOpen(false)} aria-label="Đóng menu"><X size={18} /></button>
        </div>
        <nav className="main-nav">
          {([
            ['overview', 'Tổng quan', <Activity size={19} key="i" />],
            ['planner', 'Thực đơn', <Utensils size={19} key="i" />],
            ['scan', 'Quét nhanh bữa ăn', <Camera size={19} key="i" />],
            ['scanhistory', 'Lịch sử quét', <History size={19} key="i" />],
            ['barcode', 'Quét mã vạch', <ScanBarcode size={19} key="i" />],
            ['bank', 'Ngân hàng món ăn', <Salad size={19} key="i" />],
            ['diary', 'Nhật ký', <BookOpen size={19} key="i" />],
            ['reminders', 'Lịch nhắc', <Clock3 size={19} key="i" />],
            ['survey', 'Bảng hỏi', <ClipboardList size={19} key="i" />],
            ['profile', 'Cá nhân', <User size={19} key="i" />],
          ] as [Tab, string, React.ReactNode][]).map(([key, label, icon]) => (
            <button key={key} className={`nav-item ${tab === key ? 'nav-item-active' : ''}`} onClick={() => { setTab(key); setNavOpen(false); }}>
              {icon}<span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="settings-link" onClick={props.onSignOut}><LogOut size={18} /> Đăng xuất</button>
        </div>
      </aside>

      <main className="main-content">
        <button
          className="menu-trigger mobile-only"
          onClick={() => setNavOpen(true)}
          aria-label={navOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={navOpen}
        >
          {navOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        {navOpen && <button className="sidebar-backdrop mobile-only" onClick={() => setNavOpen(false)} aria-label="Đóng menu" />}
        <div className="page-wrap">
          {tab === 'overview' && (
            <div className="page-stack">
              <header className="page-head">
                <h1>Chào {props.profile?.display_name || 'bạn'},</h1>
                <p>Mỗi lựa chọn nhỏ hôm nay là một bước tiến cho sức khỏe ngày mai.</p>
              </header>
              <section className="metric-grid">
                <div className="metric-card card-soft">
                  <div className="metric-icon"><Salad size={18} /></div>
                  <div className="metric-copy">
                    <span>Bữa hôm nay</span>
                    <strong>{doneCount}/{props.plan.length} đã ăn</strong>
                    <small>{nextMeal ? `Tiếp theo: ${nextMeal.dish_name}` : 'Hoàn thành kế hoạch hôm nay.'}</small>
                  </div>
                </div>
                <div className="metric-card card-soft">
                  <div className="metric-icon icon-blue"><Activity size={18} /></div>
                  <div className="metric-copy">
                    <span>Năng lượng kế hoạch</span>
                    <strong>{Math.round(totalKcal)} <small>kcal</small></strong>
                    <small>Theo thực đơn đã chọn hôm nay.</small>
                  </div>
                </div>
                <div className="metric-card card-soft">
                  <div className="metric-icon icon-orange"><BookOpen size={18} /></div>
                  <div className="metric-copy">
                    <span>Nhật ký</span>
                    <strong>{props.diary.length} <small>bữa đã ghi</small></strong>
                    <small>Ghi bữa ăn để nhóm nghiên cứu theo dõi tiến độ.</small>
                  </div>
                </div>
                <div className="metric-card card-soft">
                  <div className="metric-icon icon-blue"><Activity size={18} /></div>
                  <div className="metric-copy">
                    <span>Vận động hôm nay</span>
                    <strong>{activityMin != null ? `${activityMin} phút` : 'chưa đủ dữ liệu'}</strong>
                    <small>Mục tiêu tham khảo — đều đặn mỗi ngày, tránh ngồi lâu một chỗ.</small>
                  </div>
                </div>
                <div className="metric-card card-soft">
                  <div className="metric-icon"><Droplets size={18} /></div>
                  <div className="metric-copy">
                    <span>Nước uống ước tính</span>
                    <strong>{waterMl != null ? `${(waterMl / 1000).toLocaleString('vi-VN')} lít` : 'chưa đủ dữ liệu'}</strong>
                    <small>Tham khảo theo cân nặng. Nếu bác sĩ đã hạn chế nước, hãy theo hướng dẫn của bác sĩ.</small>
                  </div>
                </div>
              </section>
              <section className="card-soft">
                <h3><Activity size={17} /> Vận động 7 ngày gần nhất</h3>
                <p className="empty-note">
                  Tự ghi số bước chân và phút vận động mỗi ngày (xem số trên điện thoại hoặc đồng hồ của bạn).
                  Google Fit đã ngừng nhận ứng dụng mới nên ứng dụng dùng nhập tay — đơn giản và không cần kết nối.
                </p>
                <div className="fit-form">
                  <label className="fit-field">
                    <span>Ngày</span>
                    <input type="date" value={actDate} max={todayIso()} onChange={(e) => { setActDate(e.target.value); setActSaved(false); }} />
                  </label>
                  <label className="fit-field">
                    <span>Số bước chân</span>
                    <input
                      type="number" inputMode="numeric" min={0} step={1}
                      placeholder="VD: 6000"
                      value={actSteps}
                      onChange={(e) => { setActSteps(e.target.value); setActSaved(false); }}
                    />
                  </label>
                  <label className="fit-field">
                    <span>Phút vận động</span>
                    <input
                      type="number" inputMode="numeric" min={0} step={1}
                      placeholder="VD: 30"
                      value={actMinutes}
                      onChange={(e) => { setActMinutes(e.target.value); setActSaved(false); }}
                    />
                  </label>
                  <button className="primary-button" onClick={handleSaveActivity} disabled={actBusy}>
                    {actBusy ? 'Đang lưu…' : 'Lưu số liệu'}
                  </button>
                </div>
                {actSaved && <p className="empty-note">Đã lưu số liệu vận động. Cùng ngày nhập lại sẽ ghi đè số cũ.</p>}
                {actError && <p className="empty-note note-severe">{actError}</p>}
                {chartDays.some((d) => d.steps != null || d.minutes != null) && (
                  <>
                    <div className="scan-history-chart">
                      {chartDays.map((d) => (
                        <div key={d.key} className="scan-history-col">
                          <div className="scan-history-barwrap">
                            <div
                              className={`scan-history-bar${d.isToday ? ' is-today' : ''}`}
                              style={{ height: d.steps != null ? `${Math.max(4, Math.round((d.steps / Math.max(1, ...chartDays.map((x) => x.steps ?? 0)))) * 100)}%` : '4px', opacity: d.steps != null ? 1 : 0.25 }}
                            />
                          </div>
                          <span className="scan-history-kcal">{d.steps != null ? d.steps.toLocaleString('vi-VN') : '—'}</span>
                          <span className={`scan-history-day${d.isToday ? ' is-today' : ''}`}>{d.label}</span>
                        </div>
                      ))}
                    </div>
                    <p className="empty-note">
                      Cột là số bước chân mỗi ngày, “—” là ngày chưa nhập.
                      {avgSteps != null && ` Trung bình những ngày có nhập: ${avgSteps.toLocaleString('vi-VN')} bước/ngày.`}
                    </p>
                    <div className="scan-history-chart">
                      {chartDays.map((d) => (
                        <div key={d.key} className="scan-history-col">
                          <div className="scan-history-barwrap">
                            <div
                              className={`scan-history-bar bar-minutes${d.isToday ? ' is-today' : ''}`}
                              style={{ height: d.minutes != null ? `${Math.max(4, Math.round((d.minutes / Math.max(1, ...chartDays.map((x) => x.minutes ?? 0)))) * 100)}%` : '4px', opacity: d.minutes != null ? 1 : 0.25 }}
                            />
                          </div>
                          <span className="scan-history-kcal">{d.minutes != null ? `${d.minutes}′` : '—'}</span>
                          <span className={`scan-history-day${d.isToday ? ' is-today' : ''}`}>{d.label}</span>
                        </div>
                      ))}
                    </div>
                    <p className="empty-note">
                      Cột là phút vận động mỗi ngày (“′” = phút), “—” là ngày chưa nhập.
                      {avgMinutes != null && ` Trung bình những ngày có nhập: ${avgMinutes} phút/ngày.`}
                      {activityMin != null && ` Mục tiêu tham khảo: ${activityMin} phút/ngày.`}
                    </p>
                  </>
                )}
                {activityLogs == null ? (
                  <p className="empty-note">Đang tải dữ liệu vận động…</p>
                ) : activityLogs.length === 0 ? (
                  <p className="empty-note">
                    Chưa có số liệu nào. Nhập ngày gần nhất phía trên — mất vài giây mỗi ngày là đủ theo dõi tiến độ.
                  </p>
                ) : (
                  <ul className="fit-log-list">
                    {activityLogs.map((log) => (
                      <li key={log.log_date} className="fit-log-row">
                        <span className="fit-log-date">
                          {new Date(`${log.log_date}T00:00:00`).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })}
                        </span>
                        <span className="fit-log-value">
                          {log.steps != null ? `${log.steps.toLocaleString('vi-VN')} bước` : '— bước'}
                        </span>
                        <span className="fit-log-value">
                          {log.active_minutes != null ? `${log.active_minutes} phút` : '— phút'}
                        </span>
                        <span className="fit-log-actions">
                          <button className="pill-button" onClick={() => openEditDay(log)}>Sửa</button>
                          <button className="pill-button pill-missed" onClick={() => void handleDeleteActivity(log.log_date)}>Xóa</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="empty-note">
                  Mục tiêu vận động tham khảo: {activityMin != null ? `${activityMin} phút/ngày` : 'chưa đủ dữ liệu hồ sơ'}.
                  Số liệu tự ghi — chỉ tham khảo, không phải chỉ đo y khoa.
                </p>
              </section>
              <button className="primary-button big" onClick={() => setTab('scan')}>
                <Camera size={18} /> Quét nhanh bữa ăn
              </button>
              <section className="card-soft">
                <h3><BarChart3 size={17} /> Điểm bảng hỏi (mốc đầu — T0)</h3>
                {(surveyScores?.dics == null && surveyScores?.sdsca == null) ? (
                  <p className="empty-note">
                    Bạn chưa làm bảng hỏi nào. Vào tab “Bảng hỏi” để trả lời — điểm sẽ hiện ở đây sau khi lưu.
                  </p>
                ) : (
                  <>
                    <div className="survey-score-chart">
                      {[['DICS', surveyScores?.dics] as const, ['SDSCA', surveyScores?.sdsca] as const].map(([label, score]) => (
                        <div key={label} className="survey-score-col">
                          <div className="survey-score-barwrap">
                            <div
                              className="survey-score-bar"
                              style={{ height: score != null ? `${Math.max(4, score)}%` : '4px', opacity: score != null ? 1 : 0.25 }}
                            />
                          </div>
                          <span className="survey-score-value">{score != null ? score : '—'}</span>
                          <span className="survey-score-label">{label}</span>
                        </div>
                      ))}
                    </div>
                    <p className="empty-note">Thang 0–100 (tự quy từ câu trả lời). Bản nháp chờ chuyên gia chốt cách tính — chưa phải kết quả nghiên cứu.</p>
                  </>
                )}
              </section>
              <p className="empty-note">Mã nghiên cứu: <strong>{props.profile?.research_code ?? 'chưa kích hoạt'}</strong></p>
            </div>
          )}

          {tab === 'planner' && (
            <MealPlanner
              profile={props.profile}
              dishes={props.dishes}
              plan={props.plan}
              diary={props.diary}
              onAddToPlan={props.onAddToPlan}
            />
          )}

          {tab === 'scan' && <ScanMeal palmCm={props.profile?.palm_cm ?? null} onSaveDiary={props.onSaveScanDiary} />}

          {tab === 'scanhistory' && <ScanHistory diary={props.diary} canEdit={props.profile?.study_group !== 'control'} />}

          {tab === 'barcode' && <BarcodeScan onSaved={() => { /* đã lưu trong hàm con */ }} />}

          {tab === 'bank' && (
            <DishBank
              dishes={props.dishes}
              plan={props.plan}
              profile={props.profile}
              canEdit={props.profile?.study_group === 'intervention'}
              onAddToPlan={props.onAddToPlan}
              onSaveDish={props.onSaveDish}
              onDeleteDish={props.onDeleteDish}
              onDuplicate={props.onDuplicate}
            />
          )}

          {tab === 'diary' && (
            <div className="page-stack">
              <header className="page-head"><h1>Nhật ký</h1><p>Lịch sử bữa ăn đã ghi, kể cả ước lượng từ quét nhanh.</p></header>
              {props.diary.length === 0 && <p className="empty-note">Chưa có bữa ăn nào trong nhật ký.</p>}
              <ul className="diary-list">
                {props.diary.map((d: DiaryEntry) => (
                  <li key={d.id} className="card-soft">
                    <div className="diary-head">
                      <strong>{new Date(d.eaten_at).toLocaleString('vi-VN')}</strong>
                      {d.status && <span className={`pill ${d.status === 'fit' ? 'pill-ok' : d.status === 'adjust' ? 'pill-warn' : 'pill-muted'}`}>
                        {d.status === 'fit' ? 'Phù hợp' : d.status === 'adjust' ? 'Cần điều chỉnh' : 'Chưa đủ dữ liệu'}
                      </span>}
                    </div>
                    <p>
                      {d.total_calories != null ? `${d.total_calories} kcal` : 'kcal: chưa có'}
                      {d.hand_placed != null && ` · ${d.hand_placed ? 'có đặt bàn tay' : 'không đặt bàn tay'}`}
                      {d.ai_saw_hand != null && ` · AI ${d.ai_saw_hand ? 'thấy' : 'không thấy'} bàn tay`}
                      {d.palm_cm != null && ` · số đo ${d.palm_cm} cm`}
                    </p>
                    {d.notes && <p className="scan-history-note">{d.notes}</p>}
                    {d.symptom_note && <p className="scan-history-note note-severe">Triệu chứng: {d.symptom_note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'survey' && <SurveyTab />}

          {tab === 'reminders' && (
            <Reminders
              reminders={props.reminders}
              plan={props.plan}
              profile={props.profile}
              onAddReminder={props.onAddReminder}
              onToggleReminder={props.onToggleReminder}
              onDeleteReminder={props.onDeleteReminder}
              onMarkMedStatus={props.onMarkMedStatus}
              onToggleMeal={props.onToggleMeal}
            />
          )}

          {tab === 'profile' && (
            <ProfileTab profile={props.profile} onSave={props.onSaveProfile} />
          )}
        </div>
      </main>
    </div>
  );
}

function ProfileTab({ profile, onSave }: { profile: Profile | null; onSave: (patch: Partial<Profile>) => Promise<void> }) {
  const [age, setAge] = useState(profile?.age?.toString() ?? '');
  const [gender, setGender] = useState(profile?.gender ?? '');
  const [height, setHeight] = useState(profile?.height_cm?.toString() ?? '');
  const [weight, setWeight] = useState(profile?.weight_kg?.toString() ?? '');
  const [targetWeight, setTargetWeight] = useState(profile?.target_weight_kg?.toString() ?? '');
  const [activity, setActivity] = useState(profile?.activity_level ?? '');
  const [diabetesDuration, setDiabetesDuration] = useState(profile?.diabetes_duration ?? '');
  const [hba1c, setHba1c] = useState(profile?.hba1c_initial?.toString() ?? '');
  const [comorbidities, setComorbidities] = useState(profile?.comorbidities ?? '');
  const [hypertension, setHypertension] = useState(profile?.hypertension ?? false);
  const [hypoglycemia, setHypoglycemia] = useState(profile?.hypoglycemia_history ?? false);
  const [palm, setPalm] = useState(profile?.palm_cm?.toString() ?? '');
  const [allergies, setAllergies] = useState(profile?.allergies ?? '');
  const [dietRestrictions, setDietRestrictions] = useState(profile?.diet_restrictions ?? '');
  const [budget, setBudget] = useState(profile?.daily_budget_vnd?.toString() ?? '');
  const [meds, setMeds] = useState(profile?.medications ?? []);
  const [newMed, setNewMed] = useState({ name: '', group: '', dose: '', times: '' });
  const [rules, setRules] = useState<MedicationRule[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void fetchMedicationRules().then(setRules);
  }, []);

  const bmi = calcBmi(height.trim() === '' ? null : Number(height), weight.trim() === '' ? null : Number(weight));
  const medWarnings = screenMedications(meds, rules);

  const addMed = (): void => {
    if (!newMed.name.trim()) return;
    setMeds([...meds, { ...newMed, name: newMed.name.trim() }]);
    setNewMed({ name: '', group: '', dose: '', times: '' });
  };

  const save = async (): Promise<void> => {
    const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));
    await onSave({
      age: num(age),
      gender: gender || null,
      height_cm: num(height),
      weight_kg: num(weight),
      target_weight_kg: num(targetWeight),
      activity_level: activity || null,
      diabetes_duration: diabetesDuration || null,
      hba1c_initial: num(hba1c),
      comorbidities: comorbidities || null,
      hypertension,
      hypoglycemia_history: hypoglycemia,
      palm_cm: palm.trim() === '' ? null : Math.min(14, Math.max(4, Number(palm))),
      allergies: allergies || null,
      diet_restrictions: dietRestrictions || null,
      daily_budget_vnd: num(budget),
      medications: meds,
    });
    setSaved(true);
  };

  return (
    <div className="page-stack">
      <header className="page-head"><h1>Cá nhân</h1><p>Thông tin giúp cá thể hóa thực đơn. Ô trống nghĩa là chưa khai báo.</p></header>
      {medWarnings.length > 0 && (
        <section className="card-soft med-warnings">
          <h3><Pill size={17} /> Lưu ý thuốc – bữa ăn (theo đơn thuốc bạn khai báo)</h3>
          <ul>
            {medWarnings.map((r) => (
              <li key={r.id} className={`med-warn med-warn-${r.severity}`}>
                <strong>{r.drug_group}:</strong> {r.rule_text}
                {r.source && <small> · Nguồn: {r.source}</small>}
              </li>
            ))}
          </ul>
          <p className="empty-note">Đây chỉ là gợi ý tham khảo. Không tự đổi liều hay giờ uống thuốc — hãy hỏi bác sĩ hoặc dược sĩ.</p>
        </section>
      )}
      <section className="card-soft">
        <h3>Thông tin cơ bản</h3>
        <div className="field-grid">
          <label className="field"><span>Tuổi</span><input type="number" value={age} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAge(e.target.value)} /></label>
          <label className="field"><span>Giới tính</span>
            <select value={gender} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setGender(e.target.value)}>
              <option value="">Chưa khai báo</option>
              <option value="nam">Nam</option>
              <option value="nu">Nữ</option>
            </select></label>
          <label className="field"><span>Chiều cao (cm)</span><input type="number" value={height} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHeight(e.target.value)} /></label>
          <label className="field"><span>Cân nặng (kg)</span><input type="number" value={weight} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWeight(e.target.value)} /></label>
          <label className="field"><span>Mục tiêu cân nặng (kg)</span><input type="number" value={targetWeight} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTargetWeight(e.target.value)} /></label>
          <label className="field"><span>Mức vận động</span>
            <select value={activity} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setActivity(e.target.value)}>
              <option value="">Chưa khai báo</option>
              <option value="it">Ít vận động</option>
              <option value="trung-binh">Vừa phải</option>
              <option value="nhieu">Nhiều</option>
            </select></label>
          <label className="field"><span>Ngân sách/ngày (nghìn đồng)</span><input type="number" value={budget} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBudget(e.target.value)} /></label>
          <div className="field"><span>BMI</span>
            <p className="bmi-value">{bmi != null ? `${bmi}` : 'chưa đủ dữ liệu'}</p>
          </div>
        </div>
      </section>
      <section className="card-soft">
        <h3>Bệnh lý & số liệu xét nghiệm</h3>
        <div className="field-grid">
          <label className="field"><span>Thời gian mắc ĐTĐ típ 2</span>
            <input value={diabetesDuration} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDiabetesDuration(e.target.value)} placeholder="VD: 3 năm" /></label>
          <label className="field"><span>HbA1c ban đầu (%)</span><input type="number" step="0.1" value={hba1c} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHba1c(e.target.value)} /></label>
          <label className="field"><span>Bệnh kèm theo</span>
            <input value={comorbidities} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setComorbidities(e.target.value)} placeholder="VD: mỡ máu cao" /></label>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={hypertension} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHypertension(e.target.checked)} />
          <span>Có tăng huyết áp</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={hypoglycemia} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHypoglycemia(e.target.checked)} />
          <span>Đã từng bị hạ đường huyết</span>
        </label>
      </section>
      <section className="card-soft">
        <h3>Thuốc đang dùng (theo đơn bác sĩ)</h3>
        {meds.length === 0 && <p className="empty-note">Chưa nhập thuốc nào.</p>}
        {meds.length > 0 && (
          <ul className="med-list">
            {meds.map((m, i) => (
              <li key={i}>
                <strong>{m.name}</strong>
                {m.group && ` · ${m.group}`}
                {m.dose && ` · ${m.dose}`}
                {m.times && ` · ${m.times}`}
                <button onClick={() => setMeds(meds.filter((_, j) => j !== i))}>Xóa</button>
              </li>
            ))}
          </ul>
        )}
        <div className="field-grid">
          <label className="field"><span>Tên thuốc</span>
            <input value={newMed.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMed({ ...newMed, name: e.target.value })} placeholder="VD: Metformin" /></label>
          <label className="field"><span>Nhóm thuốc</span>
            <input value={newMed.group} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMed({ ...newMed, group: e.target.value })} placeholder="VD: Biguanide" /></label>
          <label className="field"><span>Liều theo đơn</span>
            <input value={newMed.dose} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMed({ ...newMed, dose: e.target.value })} placeholder="VD: 500 mg" /></label>
          <label className="field"><span>Thời điểm uống</span>
            <input value={newMed.times} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMed({ ...newMed, times: e.target.value })} placeholder="VD: sau ăn sáng" /></label>
        </div>
        <button className="ghost-button" onClick={addMed} disabled={!newMed.name.trim()}>Thêm thuốc</button>
        <p className="empty-note">Website không tự đổi liều hay giờ uống. Mọi thay đổi thuốc phải theo chỉ định của bác sĩ.</p>
      </section>
      <section className="card-soft">
        <h3>Đo bàn tay (tùy chọn)</h3>
        <p className="empty-note">Đo bề ngang 4 ngón tay khép bằng thước, từ 4 đến 14 cm. Số đo giúp ước lượng khẩu phần chính xác hơn.</p>
        <label className="field"><span>Bề ngang 4 ngón (cm)</span>
          <input type="number" min="4" max="14" step="0.1" value={palm}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPalm(e.target.value)} placeholder="Ví dụ: 8.5" /></label>
      </section>
      <section className="card-soft">
        <h3>Dị ứng & hạn chế</h3>
        <label className="field"><span>Dị ứng thực phẩm</span>
          <input value={allergies} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAllergies(e.target.value)} placeholder="VD: tôm, đậu phộng" /></label>
        <label className="field"><span>Hạn chế dinh dưỡng do nhân viên y tế chỉ định</span>
          <input value={dietRestrictions} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDietRestrictions(e.target.value)} placeholder="VD: ăn giảm mặn" /></label>
      </section>
      {saved && <p className="ok-note">Đã lưu thông tin.</p>}
      <button className="primary-button" onClick={save}>Lưu thông tin</button>
    </div>
  );
}
