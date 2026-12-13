import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Info, Save, Trash2 } from 'lucide-react';
import {
  FOODS, GROUP_LABEL, addDishToMeal, evaluateFullPlanSalt, getMealRemainingUnits, removeDishFromMeal, roundHalf, sumMeal,
  type ExchangeResult, type GroupKey, type MealPlan, type PlanDoc, type SelectedItem,
} from '../lib/dvcd';
import { loadMealPlan, saveMealPlan } from '../lib/dvcd/planStore';

type Main = 'sang' | 'trua' | 'toi';
const MAINS: Main[] = ['sang', 'trua', 'toi'];
const GROUP_ID: Record<GroupKey, string> = { nguCoc: 'ngu_coc', thitCa: 'thit_ca_trung_dau', rauCu: 'rau_cu_qua', traiCay: 'trai_cay', sua: 'sua', dauMo: 'dau_mo_bo' };
const GROUPS = Object.keys(GROUP_ID) as GroupKey[];
const today = (): string => new Date().toISOString().slice(0, 10);
const fmt = (n: number | null): string => (n == null ? 'Chưa có dữ liệu' : String(n));

type Props = {
  userId: string | null; meals: MealPlan; exch: ExchangeResult; targetKcal: number;
  seasonings: { muoiG: number; botCanhG: number; nuocMamMl: number };
};

export default function DvcdMealPicker({ userId, meals, exch, targetKcal, seasonings }: Props) {
  const [picks, setPicks] = useState<Record<Main, SelectedItem[]>>({ sang: [], trua: [], toi: [] });
  const [draft, setDraft] = useState<Record<Main, { group: GroupKey; foodId: string; units: string }>>({
    sang: { group: 'nguCoc', foodId: '', units: '' }, trua: { group: 'nguCoc', foodId: '', units: '' }, toi: { group: 'nguCoc', foodId: '', units: '' } });
  const [msg, setMsg] = useState<Record<Main, string[]>>({ sang: [], trua: [], toi: [] });
  const [saveState, setSaveState] = useState<string | null>(null);

  const plan: PlanDoc = useMemo(() => ({
    date: today(), targetKcal, snackCount: 0, seasonings,
    meals: Object.fromEntries(MAINS.map((k) => [k, { targetUnits: { ...meals.meals[k].units }, selectedItems: picks[k] }])) as PlanDoc['meals'],
  }), [meals, picks, targetKcal, seasonings]);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void loadMealPlan(userId, today()).then((p) => {
      if (!alive || !p) return;
      setPicks({ sang: p.meals.sang?.selectedItems ?? [], trua: p.meals.trua?.selectedItems ?? [], toi: p.meals.toi?.selectedItems ?? [] });
      setSaveState('Đã tải thực đơn đã lưu hôm nay.');
    });
    return () => { alive = false; };
  }, [userId]);

  const add = (k: Main) => {
    const d = draft[k];
    const food = FOODS.find((f) => f.id === d.foodId);
    if (!food) { setMsg({ ...msg, [k]: ['Hãy chọn một món.'] }); return; }
    const rem = getMealRemainingUnits(plan.meals[k]!)[d.group] ?? 0;
    const units = d.units === '' ? (rem > 0 ? rem : 0.5) : Number(d.units);
    try {
      const r = addDishToMeal(plan, k, food, units);
      setPicks({ ...picks, [k]: r.plan.meals[k]!.selectedItems });
      setMsg({ ...msg, [k]: r.warnings });
      setDraft({ ...draft, [k]: { ...d, foodId: '', units: '' } });
    } catch (e) { setMsg({ ...msg, [k]: [e instanceof Error ? e.message : 'Không thêm được món.'] }); }
  };

  const salt = evaluateFullPlanSalt(plan);
  // Cập nhật Lipid thực tế khi chọn đạm/sữa khác mức đại diện → nhu cầu dầu/mỡ còn lại (cùng công thức bước 4 của tài liệu).
  const allItems = MAINS.flatMap((k) => picks[k]);
  const lipidNonOil = allItems.filter((i) => i.groupId !== 'dau_mo_bo' && i.lipidG != null).reduce((a, i) => a + (i.lipidG ?? 0), 0);
  const hasProtein = allItems.some((i) => i.groupId === 'thit_ca_trung_dau');
  const remLipid = exch.target.lipid - lipidNonOil;
  const oilSuggest = remLipid >= 0 ? roundHalf(remLipid / 5) : null;

  const dayTotal = MAINS.map((k) => sumMeal(plan.meals[k]!)).reduce((a, s) => ({ g: a.g + s.glucidG, p: a.p + s.proteinG, l: a.l + s.lipidG, k: a.k + s.kcal }), { g: 0, p: 0, l: 0, k: 0 });

  return (
    <section className="card-soft"><h3>9. Chọn món cho từng bữa</h3>
      <p><small>Chỉ được chọn món trong đúng nhóm thực phẩm. Khối lượng = số ĐVCĐ × khối lượng 1 ĐVCĐ. Nhóm có thành phần khác nhau (ví dụ các nhóm béo của đạm) sẽ làm tổng dinh dưỡng thay đổi. Thực phẩm cùng ĐVCĐ có thể khác nhau về đáp ứng đường huyết.</small></p>
      {MAINS.map((k) => {
        const rem = getMealRemainingUnits(plan.meals[k]!);
        const d = draft[k];
        const s = sumMeal(plan.meals[k]!);
        const options = FOODS.filter((f) => f.groupId === GROUP_ID[d.group]);
        return (
          <div key={k} style={{ borderTop: '1px solid #dfe8e2', paddingTop: 10, marginTop: 10 }}>
            <h4>{meals.meals[k].label}</h4>
            <p><small>Còn lại: {GROUPS.map((g) => `${GROUP_LABEL[g]} ${rem[g] ?? 0}`).join(' · ')} ĐVCĐ</small></p>
            <div className="field-grid">
              <label className="field"><span>Nhóm</span><select value={d.group} onChange={(e) => setDraft({ ...draft, [k]: { group: e.target.value as GroupKey, foodId: '', units: '' } })}>
                {GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}</select></label>
              <label className="field"><span>Món</span><select value={d.foodId} onChange={(e) => setDraft({ ...draft, [k]: { ...d, foodId: e.target.value } })}>
                <option value="">— Chọn món —</option>
                {options.map((f) => <option key={f.id} value={f.id}>{f.name} — {f.gramsPerUnit} {f.unitLabel}/ĐVCĐ ({f.state ?? 'không ghi trạng thái'}){f.macrosPerUnit == null ? ' · chưa có dữ liệu dinh dưỡng' : ''}</option>)}</select></label>
              <label className="field"><span>Số ĐVCĐ (để trống = phần còn lại)</span><input type="number" min="0" step="0.5" inputMode="decimal" value={d.units} onChange={(e) => setDraft({ ...draft, [k]: { ...d, units: e.target.value } })} /></label>
            </div>
            <button className="ghost-button small" onClick={() => add(k)}>Thêm món</button>
            {msg[k].map((m) => <p key={m} className="warn-note" style={{ display: 'flex', gap: 8 }}><AlertTriangle size={16} /><span>{m}</span></p>)}
            {picks[k].length > 0 && <table><thead><tr><th>Món</th><th>ĐVCĐ</th><th>Khối lượng</th><th>kcal</th><th>Lưu ý</th><th /></tr></thead><tbody>
              {picks[k].map((it, i) => <tr key={`${it.foodId}-${i}`}>
                <td>{it.name} <small>({it.state ?? '—'})</small></td><td>{it.units}</td><td>{it.grams} {it.unitLabel.startsWith('ml') ? 'ml' : 'g'}</td>
                <td>{fmt(it.kcal)}{it.kcalDerived ? '*' : ''}</td>
                <td>{it.hasHiddenSalt && <span className="pill pill-warn">Muối ẩn</span>}</td>
                <td><button className="icon-plain" aria-label={`Xóa ${it.name}`} onClick={() => setPicks({ ...picks, [k]: removeDishFromMeal(plan, k, i).meals[k]!.selectedItems })}><Trash2 size={16} /></button></td></tr>)}</tbody></table>}
            {picks[k].length > 0 && <p><small>Tổng bữa: {s.kcal} kcal · G {s.glucidG} g · P {s.proteinG} g · L {s.lipidG} g{s.incompleteItems.length ? ` (chưa tính: ${s.incompleteItems.join(', ')} — chưa có dữ liệu)` : ''}</small></p>}
          </div>);
      })}
      <p><small>* kcal tính từ Glucid/Protein/Lipid vì bảng không ghi sẵn năng lượng.</small></p>
      <p><strong>Tổng các món đã chọn: {dayTotal.k} kcal</strong> (mục tiêu {exch.target.kcal}) · G {Math.round(dayTotal.g * 10) / 10} / {exch.target.glucid} g · P {Math.round(dayTotal.p * 10) / 10} / {exch.target.protein} g · L {Math.round(dayTotal.l * 10) / 10} / {exch.target.lipid} g</p>
      {hasProtein && <p className="empty-note" style={{ display: 'flex', gap: 8 }}><Info size={16} /><span>Lipid thực tế của các món đã chọn (trừ dầu/mỡ): {Math.round(lipidNonOil * 10) / 10} g, so với {Math.round((exch.fixed.dairy * 3.8 + exch.units.thitCa * exch.proteinLipidPerUnit) * 10) / 10} g theo nhóm đại diện. {oilSuggest == null ? 'Lipid đã vượt mục tiêu: nên giảm dầu/mỡ hoặc chọn đạm ít béo hơn.' : `Nhu cầu dầu/mỡ còn lại theo công thức tài liệu: ${oilSuggest} ĐVCĐ (hiện chỉ tiêu ${exch.units.dauMo}). Đây là gợi ý để chuyên gia xem, chưa tự áp dụng.`}</span></p>}
      <p className={salt.status === 'VUOT_NGUONG' || salt.status === 'CAN_GIAM_GIA_VI' ? 'warn-note' : 'empty-note'} style={{ display: 'flex', gap: 8 }}>
        {salt.status === 'VUOT_NGUONG' || salt.status === 'CAN_GIAM_GIA_VI' ? <AlertTriangle size={16} /> : <Info size={16} />}<span>{salt.message} Gia vị: {salt.fromSeasoningsG} g muối quy đổi (nhập ở mục 6).</span></p>
      <p className="empty-note">Bữa phụ chưa được kích hoạt (chờ chuyên gia xác nhận).</p>
      <button className="primary-button" disabled={!userId} onClick={async () => {
        if (!userId) return;
        setSaveState('Đang lưu…');
        const r = await saveMealPlan(userId, plan);
        setSaveState(r.ok ? 'Đã lưu thực đơn hôm nay.' : r.error ?? 'Không lưu được.');
      }}><Save size={16} /> Lưu thực đơn hôm nay</button>
      {saveState && <p role="status"><small>{saveState}</small></p>}
    </section>
  );
}
