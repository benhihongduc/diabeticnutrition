import { useState } from 'react';
import { AlertTriangle, BarChart3, Check, Eye, Pencil, Plus, Search, Star } from 'lucide-react';
import type { Dish, PlanEntry } from '../lib/types';
import { CATEGORY_LABEL, giLabel, glycemicImpact, MEAL_LABEL } from '../lib/types';
import { searchDishes } from '../lib/data';
import { calcTarget } from '../lib/mealplanner';
import type { Profile } from '../lib/types';

type Props = {
  dishes: Dish[];
  plan: PlanEntry[];
  profile: Profile | null;
  onAddToPlan: (dish: Dish, mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack') => Promise<void>;
  canEdit: boolean;
  onSaveDish: (draft: Partial<Dish> & { name: string; category: string }) => Promise<void>;
  onDeleteDish: (id: string) => Promise<void>;
  onDuplicate: (dish: Dish) => Promise<void>;
};

const emptyDraft = { name: '', category: 'mon-gia-dinh', meal_types: [] as string[], calories: '', carbs: '', protein: '', fat: '', fiber: '', gi: '', source: '', description: '' };

export default function DishBank({ dishes, plan, profile, onAddToPlan, canEdit, onSaveDish, onDeleteDish, onDuplicate }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [detail, setDetail] = useState<Dish | null>(null);
  const [editing, setEditing] = useState<typeof emptyDraft & { id?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = searchDishes(dishes.filter((d: Dish) => !d.retired), query, category);

  const startEdit = (dish: Dish | null): void => {
    setError(null);
    if (!dish) { setEditing({ ...emptyDraft }); return; }
    setEditing({
      id: dish.id,
      name: dish.name,
      category: dish.category,
      meal_types: [...(dish.meal_types ?? [])],
      description: dish.description ?? '',
      calories: dish.calories?.toString() ?? '',
      carbs: dish.carbs?.toString() ?? '',
      protein: dish.protein?.toString() ?? '',
      fat: dish.fat?.toString() ?? '',
      fiber: dish.fiber?.toString() ?? '',
      gi: dish.gi?.toString() ?? '',
      source: dish.source ?? '',
    });
  };

  const saveEdit = async (): Promise<void> => {
    if (!editing || !editing.name.trim()) { setError('Cần tên món.'); return; }
    const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));
    await onSaveDish({
      ...(editing.id ? { id: editing.id } : {}),
      name: editing.name.trim(),
      category: editing.category,
      meal_types: editing.meal_types,
      description: editing.description || null,
      calories: num(editing.calories),
      carbs: num(editing.carbs),
      protein: num(editing.protein),
      fat: num(editing.fat),
      fiber: num(editing.fiber),
      gi: num(editing.gi),
      source: editing.source || null,
    });
    setEditing(null);
  };

  const deleteDish = async (dish: Dish): Promise<void> => {
    const ok = window.confirm(`Xóa món "${dish.name}" khỏi danh sách đã lưu? Thao tác không thể hoàn tác.`);
    if (!ok) return;
    await onDeleteDish(dish.id);
  };

  const previewTotal = editing ? {
    kcal: Number(editing.calories) || 0,
    carbs: Number(editing.carbs) || 0,
    protein: Number(editing.protein) || 0,
    fat: Number(editing.fat) || 0,
    fiber: Number(editing.fiber) || 0,
  } : null;

  const planTotals = plan.reduce((a, p) => ({
    kcal: a.kcal + (p.calories ?? 0) * p.portion,
    carbs: a.carbs + (p.carbs ?? 0) * p.portion,
    protein: a.protein + (p.protein ?? 0) * p.portion,
    fat: a.fat + (p.fat ?? 0) * p.portion,
    fiber: a.fiber + (p.fiber ?? 0) * p.portion,
  }), { kcal: 0, carbs: 0, protein: 0, fat: 0, fiber: 0 });
  const macroMax = Math.max(1, planTotals.carbs, planTotals.protein, planTotals.fat);
  const macroBars = [
    { label: 'Carb', grams: planTotals.carbs, color: 'macro-carbs' },
    { label: 'Đạm', grams: planTotals.protein, color: 'macro-protein' },
    { label: 'Béo', grams: planTotals.fat, color: 'macro-fat' },
  ];
  const target = calcTarget(profile);
  const pct = (actual: number, goal: number | undefined): number | null =>
    goal && goal > 0 ? Math.min(120, Math.round((actual / goal) * 100)) : null;
  const progressRows = [
    { label: 'Năng lượng', unit: 'kcal', actual: Math.round(planTotals.kcal), goal: target?.kcal, round: false },
    { label: 'Carb', unit: 'g', actual: Math.round(planTotals.carbs), goal: target?.carbs, round: true },
    { label: 'Đạm', unit: 'g', actual: Math.round(planTotals.protein), goal: target?.protein, round: true },
    { label: 'Béo', unit: 'g', actual: Math.round(planTotals.fat), goal: target?.fat, round: true },
    { label: 'Xơ', unit: 'g', actual: Math.round(planTotals.fiber), goal: target?.fiber, round: true },
  ];
  const overRows = progressRows
    .filter((r) => r.goal != null && r.goal > 0 && r.actual > r.goal)
    .map((r) => `${r.label.toLowerCase()} ${r.actual}${r.unit} (mục tiêu ${r.goal}${r.unit})`);

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Ngân hàng món ăn</h1>
        <p>Món có dấu sao đã được chuyên gia thẩm định. Ô trống nghĩa là chưa có dữ liệu, không phải số 0.</p>
      </header>

      <section className="bank-toolbar card-soft">
        <label className="search-box">
          <Search size={17} />
          <input value={query} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)} placeholder="Tìm món, ví dụ: cơm gạo lứt" />
        </label>
        <select value={category} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setCategory(e.target.value)}>
          <option value="">Tất cả nhóm</option>
          {Object.entries(CATEGORY_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {canEdit && <button className="primary-button" onClick={() => startEdit(null)}><Plus size={17} /> Thêm món</button>}
      </section>

      <section className="card-soft">
        <h3><BarChart3 size={17} /> Dinh dưỡng thực đơn hôm nay</h3>
        {plan.length === 0 && (
          <p className="empty-note">Chưa chọn món nào cho hôm nay. Bấm "Xem chi tiết" ở một món bên dưới rồi chọn bữa để thêm vào thực đơn — biểu đồ sẽ hiện ở đây.</p>
        )}
        {plan.length > 0 && (
          <>
            <div className="modal-summary">
              <span><strong>{Math.round(planTotals.kcal)}</strong> kcal</span>
              <span>Carb <strong>{Math.round(planTotals.carbs)} g</strong></span>
              <span>Đạm <strong>{Math.round(planTotals.protein)} g</strong></span>
              <span>Béo <strong>{Math.round(planTotals.fat)} g</strong></span>
              <span>Xơ <strong>{Math.round(planTotals.fiber)} g</strong></span>
            </div>
            <div className="macro-chart" role="img" aria-label="Biểu đồ tổng carb, đạm, béo của thực đơn hôm nay">
              {macroBars.map((m) => (
                <div key={m.label} className="macro-col">
                  <div className="macro-barwrap">
                    <span className={`macro-bar ${m.color}`} style={{ height: `${Math.max(3, (m.grams / macroMax) * 100)}%` }}
                      title={`${m.label}: ${Math.round(m.grams)} g`} />
                  </div>
                  <strong>{m.grams > 0 ? `${Math.round(m.grams)} g` : '—'}</strong>
                  <small>{m.label}</small>
                </div>
              ))}
            </div>
            <div className="macro-progress">
              {progressRows.map((r) => {
                const p = pct(r.actual, r.goal);
                const over = p != null && p > 100;
                return (
                  <div key={r.label} className={`macro-progress-row ${over ? 'row-over' : ''}`}>
                    <span className="macro-progress-label">{r.label}{over && <AlertTriangle size={13} className="over-icon" />}</span>
                    <div className="macro-progress-track">
                      <span className={`macro-progress-fill ${over ? 'over' : ''}`}
                        style={{ width: `${p ?? 0}%` }} />
                    </div>
                    <span className="macro-progress-value">
                      {r.actual}{r.unit}{r.goal != null ? ` / ${r.goal}${r.unit}` : ''}
                    </span>
                    <span className={`macro-progress-pct ${over ? 'pct-over' : ''}`}>{p != null ? `${p}%` : '—'}</span>
                  </div>
                );
              })}
            </div>
            {(() => {
              const dishesById = new Map(dishes.map((d) => [d.id, d]));
              const items = plan
                .map((p) => {
                  const d = p.dish_id ? dishesById.get(p.dish_id) : undefined;
                  return d ? { name: d.name, gi: d.gi, carbs: (p.carbs ?? d.carbs) } : null;
                })
                .filter((x): x is { name: string; gi: number | null; carbs: number | null } => x != null);
              const fast = items.filter((x) => glycemicImpact(x.gi, x.carbs).tone === 'high');
              if (items.length === 0) return null;
              return (
                <p className={fast.length > 0 ? 'warn-note' : 'ok-note'}>
                  <AlertTriangle size={15} />
                  {fast.length > 0
                    ? <>Món có thể làm đường huyết tăng nhanh trong thực đơn hôm nay: <strong>{fast.map((x) => x.name).join(' · ')}</strong>. Cân nhắc ăn kèm rau/xơ hoặc giảm khẩu phần các món này — chỉ là gợi ý tham khảo, không phải số đo đường huyết.</>
                    : 'Các món trong thực đơn hôm nay đa phần giúp đường huyết tăng từ từ hoặc vừa — chỉ là ước lượng theo GI và carb, không phải số đo đường huyết.'}
                </p>
              );
            })()}
            {overRows.length > 0 && (
              <p className="warn-note"><AlertTriangle size={15} /> Đã vượt mục tiêu ngày: <strong>{overRows.join(' · ')}</strong>. Cân nhắc đổi món nhẹ hơn cho bữa còn lại hoặc giảm khẩu phần — chỉ là gợi ý, không thay hướng dẫn của bác sĩ/dinh dưỡng viên.</p>
            )}
            <p className="empty-note">Mục tiêu khuyến nghị tính từ hồ sơ của bạn (tuổi, chiều cao, cân nặng, mức vận động) — công thức tham khảo <strong>chưa được chuyên gia thẩm định</strong>. Thanh vượt 100% là đã vượt mục tiêu. Thiếu dữ liệu hồ sơ thì không hiện mục tiêu (—).</p>
            <p className="empty-note">Tính từ các món đã chọn vào thực đơn hôm nay ({plan.length} món), nhân khẩu phần. Thiếu dữ liệu dinh dưỡng của món thì phần đó không được cộng — không bịa số. Số liệu tham khảo, không phải chỉ định lâm sàng.</p>
          </>
        )}
      </section>

      <div className="dish-grid">
        {filtered.map((dish: Dish) => (
          <article className="dish-card card-soft" key={dish.id}>
            <div className="dish-card-head">
              <div>
                <h3>{dish.name}{dish.approved && <Star size={14} className="star-approved" />}</h3>
                <p>{CATEGORY_LABEL[dish.category] ?? dish.category}</p>
              </div>
            </div>
            <div className="dish-nutri">
              <span>{dish.calories != null ? `${dish.calories} kcal` : 'kcal: chưa có'}</span>
              <span>{dish.carbs != null ? `${dish.carbs} g carb` : 'carb: chưa có'}</span>
              <span>{giLabel(dish.gi)}</span>
            </div>
            {(() => {
              const gi = dish.gi;
              const impact = glycemicImpact(dish.gi, dish.carbs);
              return (
                <span className={`pill ${impact.tone === 'high' ? 'pill-high' : impact.tone === 'warn' ? 'pill-warn' : impact.tone === 'ok' ? 'pill-ok' : 'pill-muted'}`}>
                  {impact.label}{gi != null ? ` · GI ${gi}` : ''}
                </span>
              );
            })()}
            <div className="dish-actions">
              <button onClick={() => setDetail(dish)}><Eye size={15} /> Xem chi tiết</button>
              {canEdit && (
                <>
                  {!dish.approved && (
                    <>
                      <button onClick={() => startEdit(dish)}><Pencil size={15} /> Sửa</button>
                      <button onClick={() => void deleteDish(dish)}>Xóa</button>
                    </>
                  )}
                  <button onClick={() => void onDuplicate(dish)}>Nhân bản</button>
                </>
              )}
            </div>
          </article>
        ))}
        {filtered.length === 0 && <p className="empty-note">Không có món nào khớp tìm kiếm.</p>}
      </div>

      {detail && (
        <div className="modal-backdrop" onClick={() => setDetail(null)}>
          <div className="portion-modal" onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setDetail(null)} aria-label="Đóng"><Eye size={17} /></button>
            <div className="modal-body">
              <h2>{detail.name}</h2>
              <p className="modal-intro">{detail.description ?? 'Chưa có mô tả.'}</p>
              <div className="modal-summary">
                <span>{detail.calories != null ? `${detail.calories} kcal` : 'kcal: chưa có'}</span>
                <span>{detail.carbs != null ? `${detail.carbs} g carb` : 'carb: chưa có'}</span>
                <span>{detail.protein != null ? `${detail.protein} g đạm` : 'đạm: chưa có'}</span>
                <span>{detail.fat != null ? `${detail.fat} g béo` : 'béo: chưa có'}</span>
                <span>{detail.fiber != null ? `${detail.fiber} g xơ` : 'xơ: chưa có'}</span>
              </div>
              <p className="modal-intro">{giLabel(detail.gi)}{detail.gi_source ? ` · nguồn: ${detail.gi_source}` : ''}</p>
              {(() => {
                const impact = glycemicImpact(detail.gi, detail.carbs);
                return (
                  <p className="modal-intro">
                    <span className={`pill ${impact.tone === 'high' ? 'pill-high' : impact.tone === 'warn' ? 'pill-warn' : impact.tone === 'ok' ? 'pill-ok' : 'pill-muted'}`}>
                      {impact.label}
                    </span>
                    {' '}— ước lượng theo GI và lượng carb của món, cho biết mức tăng đường huyết có thể nhanh hay chậm. Chỉ tham khảo, không phải số đo đường huyết.
                  </p>
                );
              })()}
              {detail.source && <p className="modal-intro">Nguồn số liệu: {detail.source}</p>}
              <h3>Thêm vào hôm nay</h3>
              <div className="add-row">
                {(Object.keys(MEAL_LABEL) as ('breakfast' | 'lunch' | 'dinner' | 'snack')[]).map((mt) => (
                  <button key={mt} className="ghost-button small"
                    onClick={() => { onAddToPlan(detail, mt).then(() => setDetail(null)); }}>
                    <Plus size={14} /> {MEAL_LABEL[mt]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="portion-modal" onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setEditing(null)} aria-label="Đóng"><Plus size={17} className="rotate-45" /></button>
            <div className="modal-body">
              <h2>{editing.id ? 'Sửa món' : 'Thêm món mới'}</h2>
              {previewTotal && <p className="modal-intro">Xem trước: {previewTotal.kcal} kcal · {previewTotal.carbs} g carb · {previewTotal.protein} g đạm · {previewTotal.fat} g béo · {previewTotal.fiber} g xơ</p>}
              <label className="field"><span>Tên món</span>
                <input value={editing.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, name: e.target.value })} /></label>
              <label className="field"><span>Nhóm</span>
                <select value={editing.category} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEditing({ ...editing, category: e.target.value })}>
                  {Object.entries(CATEGORY_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
              <div className="field-grid">
                {(['calories', 'carbs', 'protein', 'fat', 'fiber', 'gi'] as const).map((key) => (
                  <label className="field" key={key}>
                    <span>{{ calories: 'kcal', carbs: 'Carb (g)', protein: 'Đạm (g)', fat: 'Béo (g)', fiber: 'Xơ (g)', gi: 'GI' }[key]}</span>
                    <input type="number" min="0" value={editing[key]} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, [key]: e.target.value })} />
                  </label>
                ))}
              </div>
              <label className="field"><span>Nguồn số liệu (bắt buộc ghi nếu nhập mới)</span>
                <input value={editing.source} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, source: e.target.value })} placeholder="VD: Bảng thành phần thực phẩm VN 2017" /></label>
              <label className="field"><span>Bữa ăn phù hợp</span>
                <div className="check-row-group">
                  {(Object.keys(MEAL_LABEL) as ('breakfast' | 'lunch' | 'dinner' | 'snack')[]).map((mt) => (
                    <label className="check-row" key={mt}>
                      <input type="checkbox" checked={editing.meal_types.includes(mt)}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({
                          ...editing,
                          meal_types: e.target.checked
                            ? [...editing.meal_types, mt]
                            : editing.meal_types.filter((m) => m !== mt),
                        })} />
                      <span>{MEAL_LABEL[mt]}</span>
                    </label>
                  ))}
                </div>
              </label>
              <label className="field"><span>Mô tả / ghi chú</span>
                <input value={editing.description} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, description: e.target.value })} /></label>
              <p className="modal-intro">{editing.id ? 'Lưu thay đổi sẽ cập nhật đúng món này, không tạo món mới.' : 'Món mới ở trạng thái nháp — chuyên gia duyệt rồi mới hiện cho người bệnh.'}</p>
              {error && <p className="form-error">{error}</p>}
              <div className="row-actions">
                <button className="primary-button" onClick={saveEdit}><Check size={17} /> Lưu thay đổi</button>
                <button className="ghost-button" onClick={() => setEditing(null)}>Hủy</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {plan.length > 0 && (
        <p className="empty-note">Đang có {plan.length} món trong thực đơn hôm nay. Xem chi tiết ở tab Tổng quan hoặc Thực đơn.</p>
      )}
    </div>
  );
}
