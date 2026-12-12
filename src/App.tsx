import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabaseClient';
import type { Dish, DishPhoto, DishVersion, DiaryEntry, Invite, PlanEntry, Profile, Reminder, ScanResult } from './lib/types';
import { fetchDishPhotos, fetchDishVersions, fetchDishes, fetchPlan, fetchProfile, fetchReminders, loadSession, bankVersion, type Session } from './lib/data';
import AuthScreen from './components/AuthScreen';
import PatientApp from './components/PatientApp';
import AdminApp from './components/AdminApp';

const typeText: Record<string, string> = {
  meal: 'Bữa ăn', medication: 'Uống thuốc', activity: 'Vận động',
  appointment: 'Tái khám', lab: 'Xét nghiệm', weight: 'Cân nặng',
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [dishes, setDishes] = useState<(Dish & { photos: DishPhoto[]; versions: DishVersion[] })[]>([]);
  const [photos, setPhotos] = useState<DishPhoto[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [plan, setPlan] = useState<PlanEntry[]>([]);
  const [diary, setDiary] = useState<DiaryEntry[]>([]);
  const [participants, setParticipants] = useState<{ research_code: string | null; study_group: string; created_at: string; diaries: number; plan_entries: number }[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [bankV, setBankV] = useState('1');
  const [notice, setNotice] = useState<string | null>(null);
  const notifiedRef = useRef<Set<string>>(new Set());

  const today = new Date().toISOString().slice(0, 10);

  const reloadAll = useCallback(async (s: Session | null): Promise<void> => {
    if (!s) return;
    const [p, d, ph, v, bv] = await Promise.all([
      fetchProfile(s.userId),
      fetchDishes(),
      fetchDishPhotos(),
      fetchDishVersions(),
      bankVersion(),
    ]);
    setProfile(p);
    setDishes((d ?? []).map((dish: Dish) => ({
      ...dish,
      photos: (ph ?? []).filter((x: DishPhoto) => x.dish_id === dish.id),
      versions: (v ?? []).filter((x: DishVersion) => x.dish_id === dish.id),
    })));
    setPhotos(ph ?? []);
    setBankV(bv);
    if (p?.role === 'admin') {
      const { data: parts } = await supabase.rpc('admin_list_participants');
      setParticipants(parts ?? []);
      const { data: inv } = await supabase.from('study_invites').select('*').order('created_at', { ascending: false }).limit(200);
      setInvites(inv ?? []);
    } else {
      const [r, pl, dl] = await Promise.all([
        fetchReminders(),
        fetchPlan(today),
        supabase.from('food_diary').select('*').order('eaten_at', { ascending: false }).limit(60),
      ]);
      setReminders(r ?? []);
      setPlan(pl ?? []);
      setDiary(dl.data ?? []);
    }
  }, [today]);

  useEffect(() => {
    loadSession().then(async (s) => {
      setSession(s);
      await reloadAll(s);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event: unknown, newSession: import('@supabase/supabase-js').Session | null) => {
      const s: Session | null = newSession ? { userId: newSession.user.id, email: newSession.user.email ?? '' } : null;
      setSession(s);
      if (!s) { setProfile(null); setDishes([]); setReminders([]); setPlan([]); setDiary([]); setParticipants([]); }
      else void reloadAll(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [reloadAll]);

  // Nhắc ngay trên trình duyệt/điện thoại khi trang đang mở: kiểm tra mỗi phút,
  // hiện thông báo hệ thống ở đúng khung giờ nhắc (một lần mỗi giờ, mỗi ngày).
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    const tick = (): void => {
      const now = new Date();
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const dayKey = now.toISOString().slice(0, 10);
      for (const r of reminders) {
        const key = `${dayKey}-${r.id}-${hm}`;
        if (r.time_of_day.slice(0, 5) === hm && !notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          if ('Notification' in window && Notification.permission === 'granted') {
            const n = new Notification('Nhắc từ Bữa Lành', { body: `${r.title} (${typeText[r.reminder_type] ?? ''})`.trim(), tag: key });
            n.onclick = (): void => { window.focus(); n.close(); };
          }
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [reminders]);

  const signOut = async (): Promise<void> => {
    await supabase.auth.signOut();
  };

  const saveProfile = async (patch: Partial<Profile>): Promise<void> => {
    if (!session) return;
    const { error } = await supabase.from('profiles').update(patch).eq('id', session.userId);
    setNotice(error ? 'Không lưu được thông tin. Hãy thử lại.' : 'Đã lưu thông tin.');
    await reloadAll(session);
  };

  const addToPlan = async (dish: Dish, mealType: PlanEntry['meal_type']): Promise<void> => {
    await supabase.from('meal_plan_entries').insert({
      plan_date: today,
      meal_type: mealType,
      dish_id: dish.id,
      dish_name: dish.name,
      portion: 1,
      calories: dish.calories,
      carbs: dish.carbs,
      protein: dish.protein,
      fat: dish.fat,
      fiber: dish.fiber,
      price_vnd: dish.price_vnd,
      portion_guide: '1 phần',
    });
    if (session) await reloadAll(session);
  };

  const toggleMeal = async (entry: PlanEntry): Promise<void> => {
    await supabase.from('meal_plan_entries').update({ done: !entry.done }).eq('id', entry.id);
    if (session) await reloadAll(session);
  };

  const saveDish = async (draft: Partial<Dish> & { name: string; category: string }): Promise<void> => {
    const num = (v: unknown): number | null => (v === '' || v == null ? null : Number(v));
    const values = {
      name: draft.name,
      category: draft.category,
      description: draft.description ?? null,
      calories: num(draft.calories),
      carbs: num(draft.carbs),
      protein: num(draft.protein),
      fat: num(draft.fat),
      fiber: num(draft.fiber),
      gi: num(draft.gi),
      source: draft.source ?? null,
      meal_types: draft.meal_types ?? [],
    };
    if (draft.id) {
      const { error } = await supabase.from('dishes').update(values).eq('id', draft.id);
      setNotice(error ? 'Không lưu được thay đổi. Món đã chuyên gia duyệt thì không tự sửa được.' : 'Đã lưu thay đổi cho món.');
    } else {
      const { error } = await supabase.from('dishes').insert({ ...values, approved: false, created_by: session?.userId });
      setNotice(error ? 'Không thêm được món. Hãy thử lại.' : 'Đã thêm món mới (trạng thái nháp).');
    }
    await supabase.rpc('bump_bank_version');
    if (session) await reloadAll(session);
  };

  const deleteDish = async (id: string): Promise<void> => {
    const { error } = await supabase.from('dishes').delete().eq('id', id);
    setNotice(error ? 'Không xóa được món. Món đã chuyên gia duyệt thì không tự xóa được.' : 'Đã xóa món.');
    if (!error) await supabase.rpc('bump_bank_version');
    if (session) await reloadAll(session);
  };

  const duplicateDish = async (dish: Dish): Promise<void> => {
    const { id: _id, created_at: _c, approved: _a, retired: _r, ...rest } = dish;
    await supabase.from('dishes').insert({ ...rest, name: `${dish.name} (bản sao)`, created_by: session?.userId });
    if (session) await reloadAll(session);
  };

  const addReminder = async (r: { title: string; reminder_type: Reminder['reminder_type']; time_of_day: string }): Promise<void> => {
    await supabase.from('reminders').insert({ ...r });
    if (session) await reloadAll(session);
  };

  const toggleReminder = async (r: Reminder): Promise<void> => {
    await supabase.from('reminders').update({ done_today: !r.done_today }).eq('id', r.id);
    if (session) await reloadAll(session);
  };

  const deleteReminder = async (id: string): Promise<void> => {
    await supabase.from('reminders').delete().eq('id', id);
    if (session) await reloadAll(session);
  };

  const markMedStatus = async (r: Reminder, status: 'taken' | 'missed'): Promise<void> => {
    await supabase.from('reminders').update({ status_today: r.status_today === status ? null : status }).eq('id', r.id);
    if (session) await reloadAll(session);
  };

  const saveScanDiary = async (r: ScanResult): Promise<void> => {
    const totals = r.items.reduce((a, i) => ({
      kcal: a.kcal + i.kcal, carbs: a.carbs, protein: a.protein, fat: a.fat, fiber: a.fiber,
    }), { kcal: 0, carbs: 0, protein: 0, fat: 0, fiber: 0 });
    await supabase.from('food_diary').insert({
      meal_type: 'snack',
      notes: 'Quét nhanh bữa ăn (ước đoán)',
      status: r.sawHand ? 'adjust' : 'insufficient',
      hand_placed: true,
      ai_saw_hand: r.sawHand,
      palm_cm: null,
      total_calories: Math.round((r.totalLow + r.totalHigh) / 2),
    });
    if (session) await reloadAll(session);
  };

  if (!ready) {
    return <div className="auth-wrap"><p className="empty-note">Đang tải…</p></div>;
  }

  if (!session || !profile) {
    return <AuthScreen onSignedIn={() => { void reloadAll(session); }} />;
  }

  if (profile.must_change_password) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <h2>Đổi mật khẩu tạm</h2>
          <p className="empty-note">Bạn đang dùng mật khẩu tạm do nhóm nghiên cứu cấp. Hãy đặt mật khẩu mới (tối thiểu 8 ký tự) để tiếp tục.</p>
          <ChangePassword
            onDone={async () => {
              await supabase.rpc('clear_must_change_password');
              if (session) await reloadAll(session);
            }}
          />
        </div>
      </div>
    );
  }

  if (profile.role === 'admin') {
    return (
      <>
        {notice && <p className="ok-note global-notice">{notice}</p>}
        <AdminApp
          profile={profile}
          dishes={dishes}
          participants={participants}
          invites={invites}
          bankVersion={bankV}
          onSignOut={signOut}
          onReload={() => { void reloadAll(session); }}
        />
      </>
    );
  }

  return (
    <>
      {notice && <p className="ok-note global-notice">{notice}</p>}
      {profile.study_group === 'control' && (
        <p className="warn-note global-notice">Bạn đang ở nhóm đối chứng: chức năng xây dựng thực đơn và quét nhanh AI chưa được mở trong thời gian nghiên cứu.</p>
      )}
      <PatientApp
        profile={profile}
        dishes={dishes}
        reminders={reminders}
        plan={plan}
        diary={diary}
        onSignOut={signOut}
        onAddToPlan={addToPlan}
        onToggleMeal={toggleMeal}
        onSaveDish={saveDish}
        onDeleteDish={deleteDish}
        onDuplicate={duplicateDish}
        onAddReminder={addReminder}
        onToggleReminder={toggleReminder}
        onDeleteReminder={deleteReminder}
        onSaveScanDiary={saveScanDiary}
        onMarkMedStatus={markMedStatus}
        onSaveProfile={saveProfile}
      />
    </>
  );
}

function ChangePassword({ onDone }: { onDone: () => Promise<void> }) {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password: pass });
    setBusy(false);
    if (err) { setError('Không đổi được mật khẩu. Hãy thử mật khẩu khác mạnh hơn.'); return; }
    setDone(true);
    await onDone();
  };

  if (done) return <p className="ok-note">Đã đổi mật khẩu. Đang chuyển tiếp…</p>;
  return (
    <>
      <input type="password" value={pass} placeholder="Mật khẩu mới (tối thiểu 8 ký tự)"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPass(e.target.value)} className="field-input" />
      {error && <p className="form-error">{error}</p>}
      <button className="primary-button" onClick={submit} disabled={busy || pass.length < 8}>Đặt mật khẩu mới</button>
    </>
  );
}
