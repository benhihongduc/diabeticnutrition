import { useState } from 'react';
import { Check, Eye, Pencil, Plus, Search, Star } from 'lucide-react';
import type { Dish } from '../lib/types';
import { CATEGORY_LABEL, giLabel, MEAL_LABEL } from '../lib/types';
import { searchDishes } from '../lib/data';

type Props = {
  dishes: Dish[];
  plan: { id: string; meal_type: string; dish_name: string; portion: number }[];
  onAddToPlan: (dish: Dish, mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack') => Promise<void>;
  canEdit: boolean;
  onSaveDish: (draft: Partial<Dish> & { name: string; category: string }) => Promise<void>;
  onDuplicate: (dish: Dish) => Promise<void>;
};

const emptyDraft = { name: '', category: 'mon-gia-dinh', calories: '', carbs: '', protein: '', fat: '', fiber: '', gi: '', source: '', description: '' };

export default function DishBank({ dishes, plan, onAddToPlan, canEdit, onSaveDish, onDuplicate }: Props) {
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

  const previewTotal = editing ? {
    kcal: Number(editing.calories) || 0,
    carbs: Number(editing.carbs) || 0,
    protein: Number(editing.protein) || 0,
    fat: Number(editing.fat) || 0,
    fiber: Number(editing.fiber) || 0,
  } : null;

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
            <div className="dish-actions">
              <button onClick={() => setDetail(dish)}><Eye size={15} /> Xem chi tiết</button>
              {canEdit && (
                <>
                  <button onClick={() => startEdit(dish)}><Pencil size={15} /> Sửa</button>
                  <button onClick={() => onDuplicate(dish)}>Nhân bản</button>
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
              <label className="field"><span>Mô tả</span>
                <input value={editing.description} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, description: e.target.value })} /></label>
              <p className="modal-intro">Món mới ở trạng thái nháp — chuyên gia duyệt rồi mới hiện cho người bệnh.</p>
              {error && <p className="form-error">{error}</p>}
              <button className="primary-button" onClick={saveEdit}><Check size={17} /> Lưu</button>
            </div>
          </div>
        </div>
      )}

      {plan.length > 0 && (
        <p className="empty-note">Đang có {plan.length} món trong thực đơn hôm nay.</p>
      )}
    </div>
  );
}
