import { useEffect, useState } from 'react';
import { Bell, CalendarDays, CheckCircle2, RefreshCw, Repeat, Send, Utensils, X, MessageSquare, BarChart3 } from 'lucide-react';
import type { Dish, PlanEntry, DiaryEntry, Profile } from '../lib/types';
import { MEAL_LABEL, CATEGORY_LABEL, glycemicImpact } from '../lib/types';
import { calcTarget, proposePlan, MEAL_CATEGORIES } from '../lib/mealplanner';
import { supabase } from '../lib/supabaseClient';

const diaryBuckets = (diary: DiaryEntry[]): [string, number][] => {
  const m = new Map<string, number>();
  diary.forEach((d) => {
    const key = d.eaten_at.slice(0, 10);
    m.set(key, (m.get(key) ?? 0) + 1);
  });
  return [...m.entries()];
};

const MEAL_CATEGORIES_MATCH = (dish: Dish, meal: PlanEntry['meal_type']): boolean =>
  MEAL_CATEGORIES[meal].includes(dish.category);

type Props = {
  profile: Profile | null;
  dishes: Dish[];
  plan: PlanEntry[];
  diary: DiaryEntry[];
  onAddToPlan: (dish: Dish, mealType: PlanEntry['meal_type']) => Promise<void>;
};

type ReviewStatus = 'pending' | 'approved' | 'changes_requested';

type ReviewRow = {
  id: string;
  plan_date: string;
  status: ReviewStatus;
  note: string | null;
  created_at: string;
};

type ChatMsg = {
  id: string;
  sender_role: 'patient' | 'admin';
  body: string;
  created_at: string;
};

export default function MealPlanner({ profile, dishes, plan, diary, onAddToPlan }: Props) {
  const [proposal, setProposal] = useState<ReturnType<typeof proposePlan> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swap, setSwap] = useState<{ dayIdx: number; meal: PlanEntry['meal_type']; current: Dish } | null>(null);
  const [shareState, setShareState] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewStatus>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [seenCount, setSeenCount] = useState<number>(() => Number(localStorage.getItem('bl_plan_reviews_seen') ?? '0'));
  const [openChat, setOpenChat] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  const loadReviews = (): void => {
    void supabase
      .from('plan_reviews')
      .select('id, plan_date, status, note, created_at')
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data }) => setReviews((data ?? []) as ReviewRow[]));
  };

  useEffect(() => { loadReviews(); }, []);

  const filteredReviews = reviews
    .filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter))
    .filter((r) => (dateFilter ? r.plan_date === dateFilter : true));

  const newReviewCount = reviews.filter((r) => r.status !== 'pending').length - seenCount > 0
    ? reviews.filter((r) => r.status !== 'pending').length - seenCount
    : 0;

  const markSeen = (): void => {
    const answered = reviews.filter((r) => r.status !== 'pending').length;
    setSeenCount(answered);
    localStorage.setItem('bl_plan_reviews_seen', String(answered));
  };

  const openThread = (reviewId: string): void => {
    if (openChat === reviewId) { setOpenChat(null); return; }
    setOpenChat(reviewId);
    void supabase
      .from('plan_review_messages')
      .select('id, sender_role, body, created_at')
      .eq('review_id', reviewId)
      .order('created_at', { ascending: true })
      .limit(100)
      .then(({ data }) => setMessages((data ?? []) as ChatMsg[]));
  };

  const sendMsg = async (): Promise<void> => {
    const text = chatDraft.trim();
    if (!openChat || !text) return;
    setChatBusy(true);
    const { error: err } = await supabase.from('plan_review_messages').insert({
      review_id: openChat,
      sender_role: 'patient',
      body: text.slice(0, 2000),
    });
    if (!err) setChatDraft('');
    void supabase
      .from('plan_review_messages')
      .select('id, sender_role, body, created_at')
      .eq('review_id', openChat)
      .order('created_at', { ascending: true })
      .limit(100)
      .then(({ data }) => setMessages((data ?? []) as ChatMsg[]));
    setChatBusy(false);
  };

  const target = calcTarget(profile);
  const planKcal = plan.reduce((a, p) => a + (p.calories ?? 0) * p.portion, 0);

  const days7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - (6 - i));
    const key = d.toISOString().slice(0, 10);
    return {
      key,
      label: d.toLocaleDateString('vi-VN', { weekday: 'short' }),
      planned: 0,
      eaten: 0,
    };
  });
  const byKey = new Map(days7.map((d) => [d.key, d]));
  plan.forEach((p) => {
    const d = byKey.get(p.plan_date);
    if (d) d.planned += 1;
  });
  diaryBuckets(diary).forEach(([key, count]) => {
    const d = byKey.get(key);
    if (d) d.eaten = count;
  });
  const maxBars = Math.max(1, ...days7.map((d) => Math.max(d.planned, d.eaten)));

  const generate = (): void => {
    setError(null);
    if (!target) { setError('Cần nhập đủ tuổi, chiều cao, cân nặng ở tab Cá nhân để tính mục tiêu dinh dưỡng.'); return; }
    setProposal(proposePlan(dishes, profile, today));
  };

  const addDay = async (): Promise<void> => {
    if (!proposal) return;
    setBusy(true);
    try {
      const todayEntries = proposal.days[0]?.entries ?? [];
      for (const e of todayEntries) {
        await onAddToPlan(e.dish, e.meal_type);
      }
      setProposal(null);
    } finally {
      setBusy(false);
    }
  };

  const chooseDish = (dish: Dish): void => {
    if (!swap || !proposal) return;
    setProposal({
      ...proposal,
      days: proposal.days.map((d, i) => {
        if (i !== swap.dayIdx) return d;
        return { ...d, entries: d.entries.map((e) => (e.meal_type === swap.meal ? { ...e, dish } : e)) };
      }),
    });
    setSwap(null);
  };

  const swapCandidates = (current: Dish, meal: PlanEntry['meal_type']): Dish[] =>
    dishes
      .filter((x) => x.approved && !x.retired && x.id !== current.id)
      .sort((a, b) => {
        const sameA = MEAL_CATEGORIES_MATCH(a, meal) ? 0 : 1;
        const sameB = MEAL_CATEGORIES_MATCH(b, meal) ? 0 : 1;
        if (sameA !== sameB) return sameA - sameB;
        return Math.abs((a.calories ?? 0) - (current.calories ?? 0)) - Math.abs((b.calories ?? 0) - (current.calories ?? 0));
      })
      .slice(0, 12);

  const shareForReview = async (): Promise<void> => {
    if (!proposal || !hasProposal) return;
    setShareBusy(true);
    setShareState(null);
    try {
      const { error: err } = await supabase.from('plan_reviews').insert({
        plan_date: proposal.days[0].date,
        payload: proposal,
        status: 'pending',
      });
      setShareState(err ? 'Không gửi được. Hãy thử lại.' : 'Đã gửi thực đơn cho chuyên gia. Bạn sẽ nhận được ghi chú sau khi chuyên gia xem.');
      if (!err) loadReviews();
    } finally {
      setShareBusy(false);
    }
  };

  const hasProposal = proposal && proposal.days.length > 0;

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Thực đơn cá thể hóa</h1>
        <p>Gợi ý 7 ngày từ món đã được chuyên gia duyệt, dựa trên hồ sơ của bạn. Bạn hoàn toàn có thể ăn khác thực đơn — đây chỉ là đề nghị.</p>
      </header>

      <section className="card-soft">
        <h3><Utensils size={17} /> Mục tiêu dinh dưỡng của bạn (mỗi ngày)</h3>
        {target ? (
          <div className="modal-summary">
            <span><strong>{target.kcal}</strong> kcal</span>
            <span>Carb <strong>{target.carbs} g</strong></span>
            <span>Đạm <strong>{target.protein} g</strong></span>
            <span>Béo <strong>{target.fat} g</strong></span>
            <span>Xơ <strong>{target.fiber} g</strong></span>
          </div>
        ) : (
          <p className="empty-note">Chưa đủ dữ liệu để tính mục tiêu. Hãy nhập tuổi, chiều cao, cân nặng ở tab Cá nhân.</p>
        )}
        <p className="empty-note">Mục tiêu tính từ công thức tham khảo <strong>chưa được chuyên gia thẩm định</strong> — không dùng làm chỉ định lâm sàng.</p>
      </section>

      <div className="invite-toolbar">
        <button className="primary-button" onClick={generate} disabled={busy}>
          <RefreshCw size={17} /> {hasProposal ? 'Tạo lại thực đơn' : 'Tạo thực đơn 7 ngày'}
        </button>
        {hasProposal && (
          <button className="ghost-button" onClick={addDay} disabled={busy}>
            <Repeat size={17} /> Áp dụng ngày đầu vào hôm nay
          </button>
        )}
        {hasProposal && (
          <button className="ghost-button" onClick={shareForReview} disabled={shareBusy}>
            <Send size={17} /> Gửi chuyên gia duyệt
          </button>
        )}
      </div>
      {shareState && <p className={shareState.startsWith('Đã gửi') ? 'ok-note' : 'form-error'}>{shareState}</p>}
      {error && <p className="form-error">{error}</p>}

      {newReviewCount > 0 && (
        <button className="ghost-button notice-banner" onClick={markSeen}>
          <Bell size={16} /> Bạn có {newReviewCount} phản hồi mới từ chuyên gia — bấm để đánh dấu đã xem.
        </button>
      )}

      {reviews.length > 0 && (
        <section className="card-soft">
          <h3><MessageSquare size={17} /> Kết quả duyệt từ chuyên gia</h3>
          <div className="invite-filter review-filter">
            <button className={statusFilter === 'all' ? 'active' : ''} onClick={() => setStatusFilter('all')}>Tất cả ({reviews.length})</button>
            <button className={statusFilter === 'pending' ? 'active' : ''} onClick={() => setStatusFilter('pending')}>
              Chờ xem ({reviews.filter((r) => r.status === 'pending').length})
            </button>
            <button className={statusFilter === 'approved' ? 'active' : ''} onClick={() => setStatusFilter('approved')}>
              Đã duyệt ({reviews.filter((r) => r.status === 'approved').length})
            </button>
            <button className={statusFilter === 'changes_requested' ? 'active' : ''} onClick={() => setStatusFilter('changes_requested')}>
              Cần chỉnh sửa ({reviews.filter((r) => r.status === 'changes_requested').length})
            </button>
          </div>
          <label className="field"><span>Lọc theo ngày gửi thực đơn áp dụng</span>
            <input type="date" value={dateFilter} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDateFilter(e.target.value)} /></label>
          {dateFilter && (
            <button className="ghost-button small" onClick={() => setDateFilter('')}>Bỏ lọc ngày</button>
          )}
          {filteredReviews.length === 0 && <p className="empty-note">Không có lần gửi nào khớp bộ lọc.</p>}
          <ul className="med-rules-list">
            {filteredReviews.map((r) => (
              <li key={r.id}>
                <div className="med-rule-head">
                  <strong>Gửi ngày {new Date(r.created_at).toLocaleDateString('vi-VN')}</strong>
                  {r.status === 'pending'
                    ? <span className="pill pill-warn">Chờ chuyên gia xem</span>
                    : r.status === 'approved'
                      ? <span className="pill pill-ok"><CheckCircle2 size={13} /> Đã duyệt</span>
                      : <span className="pill pill-warn">Yêu cầu chỉnh sửa</span>}
                </div>
                {r.status === 'approved' && <p className="ok-note" style={{ marginTop: 6 }}>Chuyên gia đã duyệt thực đơn này. Bạn có thể áp dụng yên tâm hơn.</p>}
                {r.status === 'changes_requested' && (r.note
                  ? <p className="med-warn med-warn-warn" style={{ marginTop: 6 }}><strong>Ghi chú của chuyên gia:</strong> {r.note}</p>
                  : <p className="med-warn med-warn-warn" style={{ marginTop: 6 }}>Chuyên gia yêu cầu chỉnh sửa nhưng chưa ghi chú cụ thể. Hãy tạo lại thực đơn và điều chỉnh.</p>)}
                {r.status === 'pending' && r.note && <p><small>Ghi chú: {r.note}</small></p>}
                <button className="ghost-button small" onClick={() => openThread(r.id)}>
                  <MessageSquare size={14} /> {openChat === r.id ? 'Ẩn trao đổi' : 'Nhắn hỏi chuyên gia'}
                </button>
                {openChat === r.id && (
                  <div className="chat-thread">
                    {messages.length === 0 && <p className="empty-note">Chưa có tin nhắn. Hãy hỏi về điểm bạn chưa rõ.</p>}
                    {messages.map((m) => (
                      <div key={m.id} className={`chat-msg ${m.sender_role === 'admin' ? 'chat-msg-admin' : 'chat-msg-patient'}`}>
                        <strong>{m.sender_role === 'admin' ? 'Chuyên gia' : 'Bạn'}</strong>
                        <p>{m.body}</p>
                        <small>{new Date(m.created_at).toLocaleString('vi-VN')}</small>
                      </div>
                    ))}
                    <div className="chat-tips">
                      <strong>Cách hỏi để chuyên gia trả lời nhanh:</strong>
                      <ul>
                        <li>Nêu rõ bữa và món cần chỉnh (VD: "Bữa trưa ngày 1").</li>
                        <li>Mỗi tin nhắn chỉ một câu hỏi.</li>
                        <li>Nói trước nếu bạn đang hạn chế gì (ăn chay, dị ứng, hạ đường huyết…).</li>
                      </ul>
                      <div className="chat-tip-chips">
                        {['Bữa trưa đổi món gì được không?', 'Món này nhiều đường không?', 'Tôi ăn chay — điều chỉnh giúp tôi'].map((tip) => (
                          <button key={tip} className="chat-tip-chip" onClick={() => setChatDraft(tip)}>{tip}</button>
                        ))}
                      </div>
                    </div>
                    <div className="chat-input-row">
                      <input value={chatDraft} maxLength={2000}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setChatDraft(e.target.value)}
                        placeholder="Nhập câu hỏi cho chuyên gia…"
                        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') void sendMsg(); }} />
                      <button className="primary-button" onClick={sendMsg} disabled={chatBusy || !chatDraft.trim()}>
                        <Send size={15} /> Gửi
                      </button>
                    </div>
                    <p className="empty-note">Chuyên gia sẽ trả lời trong giờ làm việc. Với câu hỏi về thuốc, hãy hỏi trực tiếp bác sĩ hoặc dược sĩ.</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasProposal && (
        <div className="week-plan">
          {proposal.days.map((d, dayIdx) => (
            <section className="card-soft" key={d.date}>
              <h3><CalendarDays size={16} /> {new Date(`${d.date}T00:00:00`).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' })}</h3>
              <ul className="reminder-list">
                {d.entries.map((e) => (
                  <li key={`${d.date}-${e.meal_type}`}>
                    <span className="reminder-time">{MEAL_LABEL[e.meal_type]}</span>
                    <div className="reminder-copy">
                      <strong>{e.dish.name}</strong>
                      <p>{CATEGORY_LABEL[e.dish.category] ?? e.dish.category}{e.dish.calories != null ? ` · ${e.dish.calories} kcal` : ''}</p>
                      {(() => {
                        const impact = glycemicImpact(e.dish.gi, e.dish.carbs);
                        return (
                          <span className={`pill ${impact.tone === 'high' ? 'pill-high' : impact.tone === 'warn' ? 'pill-warn' : impact.tone === 'ok' ? 'pill-ok' : 'pill-muted'}`}>
                            {impact.label}
                          </span>
                        );
                      })()}
                    </div>
                    <button className="icon-plain" onClick={() => setSwap({ dayIdx, meal: e.meal_type, current: e.dish })} aria-label="Đổi món khác"><RefreshCw size={15} /></button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {proposal && proposal.skipped.length > 0 && (
        <p className="warn-note">{proposal.skipped.join(' ')}</p>
      )}

      {swap && (
        <div className="modal-backdrop" onClick={() => setSwap(null)}>
          <div className="portion-modal" onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>
            <div className="modal-body">
              <div className="invite-head">
                <h2>Đổi món {MEAL_LABEL[swap.meal].toLowerCase()}</h2>
                <button className="icon-plain" onClick={() => setSwap(null)} aria-label="Đóng"><X size={18} /></button>
              </div>
              <p className="modal-intro">Hiện tại: <strong>{swap.current.name}</strong>. Món cùng nhóm được xếp trước; bạn được chọn bất kỳ món nào đã duyệt.</p>
              <ul className="reminder-list swap-list">
                {swapCandidates(swap.current, swap.meal).map((d) => (
                  <li key={d.id}>
                    <span className="reminder-time">{CATEGORY_LABEL[d.category] ?? d.category}</span>
                    <div className="reminder-copy">
                      <strong>{d.name}</strong>
                      <p>{d.calories != null ? `${d.calories} kcal` : 'Chưa có dữ liệu kcal'}</p>
                    </div>
                    <button className="ghost-button small" onClick={() => chooseDish(d)}>Chọn</button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <section className="card-soft">
        <h3><BarChart3 size={17} /> Tiến độ 7 ngày gần nhất</h3>
        <div className="progress-chart" role="img" aria-label="Biểu đồ số bữa đã ăn trong 7 ngày">
          {days7.map((d) => (
            <div key={d.key} className="progress-col">
              <div className="progress-bars">
                <span className="bar bar-plan" style={{ height: `${(d.planned / maxBars) * 100}%` }} title={`Kế hoạch: ${d.planned} bữa`} />
                <span className="bar bar-done" style={{ height: `${(d.eaten / maxBars) * 100}%` }} title={`Đã ghi: ${d.eaten} bữa`} />
              </div>
              <small>{d.label}</small>
            </div>
          ))}
        </div>
        <p className="empty-note">Cột xanh nhạt: số bữa trong kế hoạch. Cột xanh đậm: số bữa đã ghi nhật ký. Hôm nay: <strong>{plan.filter((p) => p.done).length}/{plan.length}</strong> bữa.</p>
      </section>

      <p className="empty-note">Hôm nay đã có <strong>{plan.length}</strong> món trong thực đơn ({Math.round(planKcal)} kcal). Xem chi tiết ở tab Tổng quan hoặc Lịch nhắc.</p>
    </div>
  );
}
