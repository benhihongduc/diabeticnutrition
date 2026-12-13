import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Info, Pause, Play, RotateCcw } from 'lucide-react';
import type { Profile } from '../lib/types';
import DvcdMealPicker from './DvcdMealPicker';
import DrugInfo from './DrugInfo';
import {
  AMDR, BADGE_LABEL, EXERCISE_SECTIONS, FILTER_CATEGORIES, GROUP_LABEL, HB_FACTORS, SALT_EXCHANGE_UNITS, SedentaryReminderTimer,
  buildExerciseSafetyChecklist, calcBee, calcBmi, calcExchangeUnits, calcMacros, calcTarget, calcTee, distributeMeals,
  evaluateDailySaltSafety, getConvertedLowFatProteins, patientVisible, reducedFactor, waterReference, DEFAULT_FIXED_UNITS,
  type BeeMethod, type FactorSet, type HbLevel, type ProteinSubGroup, type ReducedLevel, type Tri, type TrainingLevel, type GroupKey,
} from '../lib/dvcd';

// Chỉ chuyên gia mới được bật; giao diện người bệnh KHÔNG có công tắc này (tài liệu: cần xác nhận điều kiện an toàn).
const DEFICIT_APPROVED = false;
const num = (v: string): number => (v === '' ? NaN : Number(v));
const fmt = (n: number | null | undefined, d = 1): string => (n == null || !Number.isFinite(n) ? 'Chưa có dữ liệu' : String(Math.round(n * 10 ** d) / 10 ** d));
const triFrom = (v: string): Tri => (v === 'yes' ? true : v === 'no' ? false : null);

function Notice({ tone, children }: { tone: 'info' | 'warn'; children: React.ReactNode }) {
  return <p className={tone === 'warn' ? 'warn-note' : 'empty-note'} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
    {tone === 'warn' ? <AlertTriangle size={16} /> : <Info size={16} />}<span>{children}</span></p>;
}

export default function DvcdPlanner({ profile }: { profile: Profile | null }) {
  const [sex, setSex] = useState<'nam' | 'nu' | ''>(profile?.gender === 'nu' ? 'nu' : profile?.gender === 'nam' ? 'nam' : '');
  const [age, setAge] = useState(profile?.age != null ? String(profile.age) : '');
  const [weight, setWeight] = useState(profile?.weight_kg != null ? String(profile.weight_kg) : '');
  const [height, setHeight] = useState(profile?.height_cm != null ? String(profile.height_cm) : '');
  const [beeMethod, setBeeMethod] = useState<BeeMethod>('by_age_sex');
  const [factorSet, setFactorSet] = useState<FactorSet>('harris_benedict');
  const [hbLevel, setHbLevel] = useState<HbLevel | ''>('');
  const [redLevel, setRedLevel] = useState<ReducedLevel | ''>('');
  const [trainLevel, setTrainLevel] = useState<TrainingLevel | ''>('');
  const [trainHours, setTrainHours] = useState('');
  const [goal, setGoal] = useState<'maintain' | 'lose'>('maintain');
  const [deficit, setDeficit] = useState('500');
  const [ratios, setRatios] = useState({ glucid: '55', protein: '20', lipid: '25' });
  const [fixed, setFixed] = useState({ ...DEFAULT_FIXED_UNITS });
  const [proteinSub, setProteinSub] = useState<ProteinSubGroup>('beo_it');
  const [filter, setFilter] = useState('all');
  const [season, setSeason] = useState({ muoi: '', bot_canh: '', nuoc_mam: '' });
  const [ex, setEx] = useState({ drugs: 'unknown', pump: 'unknown', foot: 'unknown', loss: profile?.target_weight_kg != null && profile?.weight_kg != null ? (profile.target_weight_kg < profile.weight_kg ? 'yes' : 'no') : 'unknown' });
  const [ticks, setTicks] = useState<Record<string, boolean>>({});

  const a = num(age), w = num(weight), h = num(height);
  const bmi = calcBmi(h, w);
  const bee = sex && a > 0 && w > 0 ? calcBee({ sex, age: a, weightKg: w, method: beeMethod }) : null;
  const tee = bee?.kcal != null ? calcTee({ beeKcal: bee.kcal, age: a, factorSet, hbLevel: hbLevel || undefined, reducedLevel: redLevel || undefined,
    trainingLevel: trainLevel || undefined, trainingHoursPerDay: num(trainHours) || undefined }) : null;
  const target = tee?.kcal != null ? calcTarget({ teeKcal: tee.kcal, goal, deficitKcal: num(deficit), deficitApproved: DEFICIT_APPROVED, roundingStep: 50 }) : null;
  const macros = target?.valid ? calcMacros(target.targetKcal, { glucid: num(ratios.glucid) / 100, protein: num(ratios.protein) / 100, lipid: num(ratios.lipid) / 100 }) : null;
  const exch = macros?.ok && macros.grams ? calcExchangeUnits(macros.grams, { fixed, proteinSubGroup: proteinSub }) : null;
  const meals = exch ? distributeMeals(exch) : null;
  const proteinOptions = useMemo(() => getConvertedLowFatProteins(exch?.units.thitCa ?? 1, filter), [exch, filter]);
  const salt = evaluateDailySaltSafety([], {
    muoi: num(season.muoi) || 0, bot_canh: num(season.bot_canh) || 0, nuoc_mam: num(season.nuoc_mam) || 0 });
  const water = waterReference();

  const exProfile = { usesHypoglycemiaDrugs: triFrom(ex.drugs), usesAutomatedInsulinPump: triFrom(ex.pump),
    isOlderAdult: (a > 0 ? a >= 65 : null) as Tri, hasFootRisk: triFrom(ex.foot), isWeightLossGoal: triFrom(ex.loss) };
  const checklist = buildExerciseSafetyChecklist(exProfile);

  // Bộ đếm nhắc đứng dậy (một bộ duy nhất)
  const [clock, setClock] = useState('30:00');
  const [timerState, setTimerState] = useState<'idle' | 'running' | 'paused'>('idle');
  const [auto, setAuto] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [perm, setPerm] = useState<string>('');
  const timer = useRef<SedentaryReminderTimer | null>(null);
  if (!timer.current) timer.current = new SedentaryReminderTimer({ minutes: 30, onTick: (f, _r, s) => { setClock(f); setTimerState(s); }, onRemind: (m) => setBanner(`${m.title} ${m.body}`) });
  useEffect(() => { if (timer.current) timer.current.autoRepeat = auto; }, [auto]);
  useEffect(() => () => timer.current?.destroy(), []);

  if (profile?.study_group !== 'intervention') {
    return <div className="page-stack"><header className="page-head"><h1>Thực đơn theo ĐVCĐ</h1></header>
      <p className="empty-note">Tính năng này chỉ dành cho nhóm can thiệp của nghiên cứu.</p></div>;
  }

  const sel = (label: string, value: string, set: (v: string) => void, opts: [string, string][]) => (
    <label className="field"><span>{label}</span><select value={value} onChange={(e) => set(e.target.value)}>
      <option value="">— Chọn —</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>);
  const inp = (label: string, value: string, set: (v: string) => void, step = '1') => (
    <label className="field"><span>{label}</span><input type="number" inputMode="decimal" step={step} min="0" value={value} onChange={(e) => set(e.target.value)} /></label>);
  const tri = (label: string, key: keyof typeof ex) => sel(label, ex[key], (v) => setEx({ ...ex, [key]: v || 'unknown' }), [['yes', 'Có'], ['no', 'Không'], ['unknown', 'Chưa rõ']]);

  return (
    <div className="page-stack">
      <header className="page-head"><h1>Thực đơn theo ĐVCĐ</h1>
        <p>Tính nhu cầu năng lượng, chất đa lượng và đơn vị chuyển đổi thực phẩm (ĐVCĐ). Công cụ hỗ trợ dinh dưỡng, không thay chỉ định của bác sĩ hoặc chuyên gia dinh dưỡng.</p></header>
      <Notice tone="warn">Các công thức và số liệu lấy từ tài liệu tham khảo của dự án, đang chờ chuyên gia xác nhận. Kết quả chỉ để tham khảo.</Notice>

      <section className="card-soft"><h3>1. Hồ sơ và nhu cầu năng lượng</h3>
        <div className="field-grid">
          {sel('Giới tính', sex, (v) => setSex(v as 'nam' | 'nu' | ''), [['nam', 'Nam'], ['nu', 'Nữ']])}
          {inp('Tuổi', age, setAge)}{inp('Cân nặng (kg)', weight, setWeight, '0.1')}{inp('Chiều cao (cm)', height, setHeight)}
        </div>
        <p>BMI: <strong>{fmt(bmi)}</strong> <small>(tài liệu không nêu ngưỡng phân loại nên hệ thống không phân loại thể trạng)</small></p>
        <div className="field-grid">
          {sel('Cách tính CHCB', beeMethod, (v) => setBeeMethod((v || 'by_age_sex') as BeeMethod), [['by_age_sex', 'Theo tuổi và giới (Viện Dinh dưỡng 2026)'], ['quick_24', 'Ước tính nhanh 24 kcal/kg']])}
          {sel('Bộ hệ số hoạt động', factorSet, (v) => setFactorSet((v || 'harris_benedict') as FactorSet), [['harris_benedict', 'Chi tiết (Harris-Benedict)'], ['vien_dd_2026', 'Rút gọn theo tuổi (Viện Dinh dưỡng 2026)']])}
          {factorSet === 'harris_benedict'
            ? sel('Mức hoạt động', hbLevel, (v) => setHbLevel(v as HbLevel | ''), Object.entries(HB_FACTORS).map(([k, f]) => [k, `${f.label} (${f.factor}) – ${f.example}`] as [string, string]))
            : sel('Mức hoạt động', redLevel, (v) => setRedLevel(v as ReducedLevel | ''), (['nhe', 'trung_binh', 'nang'] as ReducedLevel[]).map((k) => [k, `${{ nhe: 'Nhẹ', trung_binh: 'Trung bình', nang: 'Nặng' }[k]} (${reducedFactor(a, k) ?? 'chưa có hệ số'})`] as [string, string]))}
        </div>
        {factorSet === 'harris_benedict' && <div className="field-grid">
          {sel('Mức tập luyện thể thao', trainLevel, (v) => setTrainLevel(v as TrainingLevel | ''), [['nhe', 'Nhẹ (+200 kcal/giờ)'], ['trung_binh', 'Trung bình (+300 kcal/giờ)'], ['nang', 'Nặng (+400 kcal/giờ)']])}
          {inp('Số giờ tập mỗi ngày', trainHours, setTrainHours, '0.25')}</div>}
        {sel('Mục tiêu cân nặng', goal, (v) => setGoal((v || 'maintain') as 'maintain' | 'lose'), [['maintain', 'Duy trì cân nặng'], ['lose', 'Giảm cân']])}
        {goal === 'lose' && inp('Mức thâm hụt tham khảo (500–750 kcal/ngày)', deficit, setDeficit, '50')}
        <ol>
          <li>CHCB (BEE): <strong>{fmt(bee?.kcal)}</strong> kcal/ngày {bee && <small>— {bee.note}</small>}</li>
          <li>Nhu cầu duy trì (TEE): <strong>{fmt(tee?.kcal)}</strong> kcal/ngày {tee && <small>— {tee.formula} {tee.note}</small>}</li>
          <li>Năng lượng mục tiêu: <strong>{fmt(target?.targetKcal, 0)}</strong> kcal/ngày {target && !target.deficitApplied && goal === 'lose' && target.deficitPreviewKcal != null && <small>(tham khảo nếu có thâm hụt: {fmt(target.deficitPreviewKcal)} kcal — chưa áp dụng)</small>}</li>
        </ol>
        {target?.messages.map((m) => <Notice key={m} tone="warn">{m}</Notice>)}
        <small>CHCB = năng lượng chuyển hóa cơ bản; TEE = nhu cầu năng lượng duy trì cân nặng; ĐVCĐ = đơn vị chuyển đổi thực phẩm.</small>
      </section>

      {target?.valid && <section className="card-soft"><h3>2. Chất đa lượng</h3>
        <div className="field-grid">
          {inp(`Glucid % (${AMDR.glucid.min * 100}–${AMDR.glucid.max * 100})`, ratios.glucid, (v) => setRatios({ ...ratios, glucid: v }))}
          {inp(`Protein % (${AMDR.protein.min * 100}–${AMDR.protein.max * 100})`, ratios.protein, (v) => setRatios({ ...ratios, protein: v }))}
          {inp(`Lipid % (${AMDR.lipid.min * 100}–${AMDR.lipid.max * 100})`, ratios.lipid, (v) => setRatios({ ...ratios, lipid: v }))}</div>
        <small>Mặc định 55/20/25 là thông số mặc định của phần mềm, không phải khuyến nghị bắt buộc cho mọi người bệnh.</small>
        {macros && !macros.ok && macros.errors.map((m) => <Notice key={m} tone="warn">{m}</Notice>)}
        {macros?.ok && macros.grams && macros.kcalByMacro && <table><thead><tr><th>Chất</th><th>g/ngày</th><th>% năng lượng</th><th>kcal</th></tr></thead><tbody>
          {(['glucid', 'protein', 'lipid'] as const).map((k) => <tr key={k}><td>{{ glucid: 'Glucid', protein: 'Protein', lipid: 'Lipid' }[k]}</td><td>{macros.grams![k]}</td>
            <td><div style={{ background: '#e6efe9', borderRadius: 6 }}><div style={{ width: `${macros.ratios[k] * 100}%`, background: '#2e7d5b', color: '#fff', padding: '0 6px', borderRadius: 6 }}>{Math.round(macros.ratios[k] * 100)}%</div></div></td><td>{macros.kcalByMacro![k]}</td></tr>)}</tbody></table>}
      </section>}

      {exch && <section className="card-soft"><h3>3. Số ĐVCĐ trong ngày</h3>
        <div className="field-grid">
          {inp('Sữa (ĐVCĐ) – khuyến nghị 3–4; mặc định phần mềm 2', String(fixed.dairy), (v) => setFixed({ ...fixed, dairy: num(v) || 0 }), '0.5')}
          {inp('Rau (ĐVCĐ)', String(fixed.veg), (v) => setFixed({ ...fixed, veg: num(v) || 0 }), '0.5')}
          {inp('Trái cây (ĐVCĐ)', String(fixed.fruit), (v) => setFixed({ ...fixed, fruit: num(v) || 0 }), '0.5')}
          {inp('Thực phẩm ngọt (ĐVCĐ)', String(fixed.sugar), (v) => setFixed({ ...fixed, sugar: num(v) || 0 }), '0.5')}
          {sel('Nhóm béo của đạm', proteinSub, (v) => setProteinSub((v || 'beo_it') as ProteinSubGroup), [['beo_it', 'Béo ít (2,5 g lipid)'], ['beo_trung_binh', 'Béo trung bình (5 g)'], ['beo_nhieu', 'Béo nhiều (7,5 g)'], ['beo_rat_nhieu', 'Béo rất nhiều (10 g)']])}</div>
        {exch.warnings.map((m) => <Notice key={m.code} tone="warn">{m.message}</Notice>)}
        {exch.status === 'ok' && <>
          <table><thead><tr><th>Nhóm</th><th>ĐVCĐ</th></tr></thead><tbody>
            {([['nguCoc', 'Ngũ cốc, khoai củ'], ['thitCa', 'Thịt, cá, trứng, đậu'], ['rauCu', 'Rau củ quả'], ['traiCay', 'Trái cây'], ['sua', 'Sữa & chế phẩm'], ['dauMo', 'Dầu, mỡ, hạt có dầu'], ['duongNgot', 'Thực phẩm ngọt']] as const)
              .map(([k, l]) => <tr key={k}><td>{l}</td><td>{exch.units[k]}</td></tr>)}</tbody></table>
          <p>Thực tế sau làm tròn: <strong>{exch.actual.kcal}</strong> kcal (mục tiêu {exch.target.kcal}; lệch {exch.deviation.kcal > 0 ? '+' : ''}{exch.deviation.kcal} kcal) — G {exch.actual.glucid} g · P {exch.actual.protein} g · L {exch.actual.lipid} g.</p></>}
      </section>}

      {meals && exch?.status === 'ok' && <section className="card-soft"><h3>4. Phân bổ vào 3 bữa chính</h3>
        <table><thead><tr><th>Nhóm</th>{(['sang', 'trua', 'toi'] as const).map((k) => <th key={k}>{meals.meals[k].label}</th>)}</tr></thead><tbody>
          {(Object.keys(GROUP_LABEL) as GroupKey[]).map((g) => <tr key={g}><td>{GROUP_LABEL[g]}</td>{(['sang', 'trua', 'toi'] as const).map((k) => <td key={k}>{meals.meals[k].units[g]}</td>)}</tr>)}
          <tr><td>Năng lượng thực tế (kcal)</td>{(['sang', 'trua', 'toi'] as const).map((k) => <td key={k}>{meals.meals[k].actual.kcal}</td>)}</tr>
          <tr><td>Tỷ lệ mục tiêu → thực tế</td>{(['sang', 'trua', 'toi'] as const).map((k) => <td key={k}>{meals.meals[k].targetEnergyShare * 100}% → {fmt(meals.meals[k].actualEnergyShare)}%</td>)}</tr></tbody></table>
        <small>Tổng các bữa {meals.totalsMatch ? 'bằng' : 'KHÔNG bằng'} tổng trong ngày. Tỷ lệ thực tế có thể khác tỷ lệ mục tiêu vì chia theo từng nhóm thực phẩm.</small>
        {meals.warnings.map((m) => <Notice key={m.code} tone="warn">{m.message}</Notice>)}
        <Notice tone="info">{meals.snacks.message}</Notice>
        <p><small>Khối lượng = số ĐVCĐ × khối lượng 1 ĐVCĐ. Thực phẩm cùng ĐVCĐ có thể khác nhau về đáp ứng đường huyết.</small></p>
      </section>}

      {exch?.status === 'ok' && <section className="card-soft"><h3>5. Chọn nguồn đạm ({exch.units.thitCa} ĐVCĐ/ngày)</h3>
        <label className="field"><span>Lọc nhóm đạm ít béo</span><select value={filter} onChange={(e) => setFilter(e.target.value)}>
          {FILTER_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <table><thead><tr><th>Món</th><th>Khối lượng</th><th>Trạng thái</th><th>Lưu ý</th></tr></thead><tbody>
          {proteinOptions.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.displayAmount}</td><td>{p.state ?? 'Chưa có dữ liệu'}</td>
            <td>{p.badges.map((b) => <span key={b} className={`pill ${b === 'uu_tien' ? 'pill-ok' : 'pill-warn'}`}>{BADGE_LABEL[b]}</span>)} {p.warningBadge && <small>{p.warningBadge}</small>}</td></tr>)}</tbody></table>
        <small>Thịt gà và trứng gà nguyên quả thuộc nhóm béo trung bình theo tài liệu, không nằm trong danh sách đạm ít béo.</small>
      </section>}

      {meals && exch?.status === 'ok' && target?.valid && <DvcdMealPicker userId={profile?.id ?? null} meals={meals} exch={exch} targetKcal={target.targetKcal}
        seasonings={{ muoiG: num(season.muoi) || 0, botCanhG: num(season.bot_canh) || 0, nuocMamMl: num(season.nuoc_mam) || 0 }} />}

      <section className="card-soft"><h3>6. Muối, gia vị và nước uống</h3>
        <div className="field-grid">
          {inp('Muối tinh (g)', season.muoi, (v) => setSeason({ ...season, muoi: v }), '0.5')}
          {inp('Bột canh (g)', season.bot_canh, (v) => setSeason({ ...season, bot_canh: v }), '0.5')}
          {inp('Nước mắm (ml)', season.nuoc_mam, (v) => setSeason({ ...season, nuoc_mam: v }), '1')}</div>
        <small>Quy đổi: 1 g muối = {SALT_EXCHANGE_UNITS.bot_canh.amountPerUnit} g bột canh = {SALT_EXCHANGE_UNITS.nuoc_mam.amountPerUnit} ml nước mắm.</small>
        <Notice tone={salt.status === 'GIA_VI_DUOI_NGUONG_CHUA_DU_DU_LIEU' ? 'info' : 'warn'}>{salt.message}</Notice>
        <Notice tone="info">Nước uống: mức tham chiếu người trưởng thành {water.minMl}–{water.maxMl} ml/ngày. {water.note}</Notice>
      </section>

      <section className="card-soft"><h3>7. Vận động thể lực</h3>
        {EXERCISE_SECTIONS.map((s) => <div key={s.id}><h4>{s.title}</h4><ul>{s.items.map((i) => <li key={i.title}><strong>{i.title}:</strong> {i.text}</li>)}</ul></div>)}
        <h4>Nhắc đứng dậy sau 30 phút</h4>
        <p style={{ fontSize: '2rem', fontWeight: 700 }} aria-live="off">{clock}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {timerState !== 'running'
            ? <button className="primary-button" onClick={async () => { const p = await timer.current!.start(); setPerm(p); }}><Play size={16} /> {timerState === 'paused' ? 'Tiếp tục' : 'Bắt đầu'}</button>
            : <button className="ghost-button" onClick={() => timer.current!.pause()}><Pause size={16} /> Tạm dừng</button>}
          <button className="ghost-button" onClick={() => { timer.current!.reset(); setBanner(null); }}><RotateCcw size={16} /> Đặt lại</button>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Tự lặp lại sau mỗi 30 phút</label></div>
        {banner && <Notice tone="warn">{banner}</Notice>}
        {(perm === 'denied' || perm === 'unsupported') && <Notice tone="info">Trình duyệt không cho phép thông báo hệ thống; nhắc sẽ hiện trong trang này. Nhắc chỉ hoạt động khi trang web đang mở.</Notice>}
      </section>

      <section className="card-soft"><h3>8. Danh sách kiểm tra an toàn khi vận động</h3>
        <div className="field-grid">
          {tri('Dùng insulin, sulfonylurea hoặc glinid?', 'drugs')}{tri('Dùng hệ thống insulin tự động?', 'pump')}
          {tri('Bàn chân có nguy cơ cao?', 'foot')}{tri('Mục tiêu giảm cân?', 'loss')}</div>
        <p><strong>{checklist.weeklyTargetSummary}</strong></p>
        {checklist.unknownFields.length > 0 && <Notice tone="info">Một số thông tin chưa rõ nên các mục liên quan hiển thị dạng “nếu…”. Hệ thống không mặc định là không có nguy cơ.</Notice>}
        {([['Trước khi vận động', checklist.before], ['Trong khi vận động', checklist.during], ['Sau khi vận động', checklist.after]] as const).map(([title, items]) => (
          <div key={title}><h4>{title}</h4>
            {patientVisible([...items]).map((i) => <label key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '6px 0' }}>
              <input type="checkbox" checked={!!ticks[i.id]} onChange={(e) => setTicks({ ...ticks, [i.id]: e.target.checked })} />
              <span>{i.conditional && i.appliesIf ? <em>({i.appliesIf}) </em> : null}{i.text}</span></label>)}</div>))}
        {checklist.pendingExpertCount > 0 && <Notice tone="info">{checklist.pendingExpertCount} mục về xử trí hạ đường huyết, insulin và bổ sung carbohydrate đang chờ chuyên gia xác nhận nên chưa hiển thị. Hãy hỏi bác sĩ về kế hoạch xử trí phù hợp với bạn.</Notice>}
      </section>

      <DrugInfo profile={profile} />
    </div>
  );
}
