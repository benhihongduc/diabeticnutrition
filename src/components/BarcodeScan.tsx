import { useEffect, useRef, useState } from 'react';
import { Barcode, Camera, CameraOff, Check, Info, Keyboard, Search } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

export type BarcodeLookup = {
  found: boolean;
  barcode: string;
  name?: string;
  servingLabel?: string | null;
  caloriesPer100g?: number | null;
  carbsPer100g?: number | null;
  proteinPer100g?: number | null;
  fatPer100g?: number | null;
  sugarPer100g?: number | null;
  error?: string;
};

type Saved = {
  barcode: string;
  name: string;
  serving_label: string | null;
  calories: number | null;
  carbs: number | null;
  protein: number | null;
  fat: number | null;
  sugar: number | null;
  source: string;
};

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]>;
};

// Lưu sản phẩm: thử thêm mới; nếu đã có (trùng mã vạch) thì chỉ cập nhật các cột được phép.
async function persistProduct(row: Saved): Promise<boolean> {
  const { error: insErr } = await supabase.from('packaged_products').insert(row);
  if (!insErr) return true;
  if (insErr.code !== '23505') return false;
  const { error: updErr } = await supabase.from('packaged_products').update({
    name: row.name, serving_label: row.serving_label, calories: row.calories,
    carbs: row.carbs, protein: row.protein, fat: row.fat, sugar: row.sugar,
  }).eq('barcode', row.barcode);
  return !updErr;
}

// Tra thẳng Open Food Facts từ trình duyệt khi hàm máy chủ báo lỗi (OFF trả HTTP 404 nếu chưa có sản phẩm).
async function directLookup(barcode: string): Promise<BarcodeLookup> {
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_vi,serving_size,nutriments`;
  const r = await fetch(url);
  if (r.status === 404) return { found: false, barcode };
  if (!r.ok) throw new Error('off_error');
  const data = await r.json();
  if (data.status === 0 || !data.product) return { found: false, barcode };
  const p = data.product;
  const n = p.nutriments ?? {};
  const per100 = (k: string): number | null => {
    const v = n[k];
    if (v === undefined || v === null || v === '') return null;
    const num = Number(v);
    return Number.isFinite(num) && num >= 0 ? Math.round(num * 10) / 10 : null;
  };
  const kcal = per100('energy-kcal_100g') ?? (n.energy_100g ? Math.round(Number(n.energy_100g) / 4.184) : null);
  return {
    found: true,
    barcode,
    name: p.product_name_vi || p.product_name || 'Sản phẩm chưa có tên',
    servingLabel: typeof p.serving_size === 'string' && p.serving_size.trim() ? p.serving_size.trim().slice(0, 60) : null,
    caloriesPer100g: kcal,
    carbsPer100g: per100('carbohydrates_100g'),
    proteinPer100g: per100('proteins_100g'),
    fatPer100g: per100('fat_100g'),
    sugarPer100g: per100('sugars_100g'),
  };
}

export default function BarcodeScan({ onSaved }: { onSaved: (p: Saved) => void }) {
  const [code, setCode] = useState('');
  const [grams, setGrams] = useState('');
  const [result, setResult] = useState<BarcodeLookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [savedHit, setSavedHit] = useState<Saved | null>(null);
  const [man, setMan] = useState({ name: '', serving: '', kcal: '', carbs: '', sugar: '', protein: '', fat: '' });
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const zxingRef = useRef<{ stop: () => void } | null>(null);
  const busyRef = useRef(false);
  const lastRef = useRef('');

  const portion = Number(grams) > 0 && Number(grams) <= 2000 ? Number(grams) : 100;

  const scale = (v: number | null | undefined): number | null =>
    v == null ? null : Math.round(v * portion / 10) / 10;

  const lookup = async (rawCode?: string): Promise<void> => {
    const clean = (rawCode ?? code).replace(/\D/g, '');
    if (busyRef.current) return;
    if (clean.length < 8) { setError('Mã vạch thường có 8–13 số. Hãy nhập đủ hoặc chụp lại gần hơn.'); return; }
    setCode(clean);
    lastRef.current = clean;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setResult(null);
    setSavedOk(false);
    setNotFound(false);
    setSavedHit(null);
    try {
      // 1) Ưu tiên sản phẩm bạn đã lưu trước đó (kể cả tự nhập tay).
      const { data: mine } = await supabase
        .from('packaged_products')
        .select('barcode,name,serving_label,calories,carbs,protein,fat,sugar,source')
        .eq('barcode', clean)
        .maybeSingle();
      if (mine) { setSavedHit(mine as Saved); stopCamera(); return; }
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setError('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'); return; }
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lookup-barcode`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode: clean }),
      });
      let body: BarcodeLookup | null = await response.json().catch(() => null);
      if (!response.ok && response.status !== 401 && response.status !== 400) {
        try { body = await directLookup(clean); } catch { body = null; }
        if (!body) { setError('Dịch vụ tra cứu đang bận. Hãy thử lại sau ít phút.'); return; }
      } else if (!response.ok) {
        setError(body?.error ?? 'Không tra được sản phẩm. Hãy thử lại.'); return;
      }
      if (!body?.found) { setError('Chưa tìm thấy sản phẩm này trong kho dữ liệu mở Open Food Facts. Bạn có thể tự nhập thông tin từ nhãn bao bì ở dưới.'); setNotFound(true); return; }
      setResult(body as BarcodeLookup);
      stopCamera();
    } catch {
      setError('Không tra được sản phẩm. Hãy thử lại.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const stopCamera = (): void => {
    if (scanRef.current) { clearInterval(scanRef.current); scanRef.current = null; }
    if (zxingRef.current) { try { zxingRef.current.stop(); } catch { /* ignore */ } zxingRef.current = null; }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
  };

  const startCamera = async (): Promise<void> => {
    setCamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCamOn(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const Detector = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if (Detector) {
        const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        scanRef.current = setInterval(() => {
          if (!videoRef.current) return;
          void detector.detect(videoRef.current).then((codes) => {
            const raw = codes[0]?.rawValue;
            if (raw) {
              const digits = raw.replace(/\D/g, '');
              if (digits.length >= 8 && digits !== lastRef.current) void lookup(digits);
            }
          }).catch(() => undefined);
        }, 700);
      } else {
        // Trình duyệt không có BarcodeDetector (Chrome máy tính, Firefox, một số iPhone): dùng thư viện ZXing.
        try {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const { BarcodeFormat, DecodeHintType } = await import('@zxing/library');
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
          hints.set(DecodeHintType.TRY_HARDER, true);
          const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 250 });
          if (videoRef.current) {
            zxingRef.current = await reader.decodeFromVideoElement(videoRef.current, (res) => {
              const digits = (res?.getText() ?? '').replace(/\D/g, '');
              if (digits.length >= 8 && digits !== lastRef.current) void lookup(digits);
            });
          }
        } catch {
          setCamError('Không nhận mã tự động được. Hãy đọc dãy số dưới mã vạch và nhập vào ô bên dưới.');
        }
      }
    } catch {
      setCamError('Không mở được camera. Hãy kiểm tra quyền truy cập hoặc nhập mã thủ công bên dưới.');
      setCamOn(false);
    }
  };

  useEffect(() => stopCamera, []);

  const num = (v: number | null | undefined): string => (v == null ? '—' : `${v}`);

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Quét mã vạch sản phẩm</h1>
        <p>Dùng camera để quét mã vạch trên bao bì (bánh, sữa, mì gói…) hoặc nhập dãy số 8–13 số bên dưới mã vạch, kèm lượng bạn định ăn.</p>
      </header>

      <section className="card-soft">
        <div className="invite-toolbar">
          {!camOn ? (
            <button className="ghost-button" onClick={startCamera}>
              <Camera size={17} /> Mở camera để quét
            </button>
          ) : (
            <button className="ghost-button" onClick={stopCamera}>
              <CameraOff size={17} /> Tắt camera
            </button>
          )}
        </div>
        <div className={`barcode-camera ${camOn ? 'on' : ''}`}>
          <video ref={videoRef} muted playsInline />
          {!camOn && <p className="empty-note"><Camera size={15} /> Camera tắt — bấm "Mở camera để quét".</p>}
          {camOn && <div className="barcode-frame" aria-hidden="true" />}
        </div>
        {camError && <p className="warn-note">{camError}</p>}

        <label className="field"><span><Keyboard size={14} /> Mã vạch (8–13 số, in dưới vạch kẻ)</span>
          <input value={code} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCode(e.target.value)} placeholder="VD: 8934563123456" inputMode="numeric" /></label>
        <label className="field"><span>Lượng định ăn (gram hoặc ml, mặc định 100)</span>
          <input type="number" min="1" max="2000" value={grams} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setGrams(e.target.value)} placeholder="100" /></label>
        <button className="primary-button" onClick={() => void lookup()} disabled={busy || !code.trim()}>
          <Search size={17} /> {busy ? 'Đang tra cứu…' : 'Tra cứu sản phẩm'}
        </button>
        {error && <p className="form-error">{error}</p>}
      </section>

      {notFound && (
        <section className="card-soft">
          <h3>Tự nhập thông tin từ nhãn bao bì</h3>
          <p className="empty-note">Nhìn bảng "Thông tin dinh dưỡng" trên bao bì và nhập số tính trên 100 g (hoặc 100 ml). App sẽ quy đổi theo lượng bạn định ăn ({portion} g/ml). Có thể để trống ô nào chưa biết.</p>
          <label className="field"><span>Tên sản phẩm *</span>
            <input value={man.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, name: e.target.value })} placeholder="VD: Snack rong biển" /></label>
          <label className="field"><span>Khẩu phần ghi trên bao bì (không bắt buộc)</span>
            <input value={man.serving} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, serving: e.target.value })} placeholder="VD: 1 gói 30 g" /></label>
          <label className="field"><span>Năng lượng (kcal / 100 g)</span>
            <input inputMode="decimal" value={man.kcal} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, kcal: e.target.value })} /></label>
          <label className="field"><span>Carbohydrate (g / 100 g)</span>
            <input inputMode="decimal" value={man.carbs} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, carbs: e.target.value })} /></label>
          <label className="field"><span>Đường (g / 100 g)</span>
            <input inputMode="decimal" value={man.sugar} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, sugar: e.target.value })} /></label>
          <label className="field"><span>Đạm (g / 100 g)</span>
            <input inputMode="decimal" value={man.protein} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, protein: e.target.value })} /></label>
          <label className="field"><span>Chất béo (g / 100 g)</span>
            <input inputMode="decimal" value={man.fat} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMan({ ...man, fat: e.target.value })} /></label>
          <button className="primary-button" onClick={() => void saveManual()} disabled={busy}><Check size={17} /> Lưu sản phẩm này</button>
        </section>
      )}
      {savedOk && !result?.found && <p className="ok-note"><Check size={16} /> Đã lưu sản phẩm vào danh sách của bạn.</p>}

      {savedHit && (
        <section className="card-soft">
          <h3><Barcode size={17} /> {savedHit.name}</h3>
          <p className="ok-note"><Check size={16} /> Sản phẩm này bạn đã lưu trước đó.</p>
          {savedHit.serving_label && <p className="empty-note">{savedHit.serving_label}</p>}
          <div className="modal-summary">
            <span><strong>{num(savedHit.calories)}</strong> kcal</span>
            <span>Carb <strong>{num(savedHit.carbs)} g</strong></span>
            <span>Đường <strong>{num(savedHit.sugar)} g</strong></span>
            <span>Đạm <strong>{num(savedHit.protein)} g</strong></span>
            <span>Béo <strong>{num(savedHit.fat)} g</strong></span>
          </div>
          <p className="scan-disclaimer"><Info size={14} /> Đây là số liệu bạn đã lưu lần trước, tính theo lượng bạn nhập lúc lưu. Chỉ mang tính tham khảo, không thay nhãn thật trên bao bì.</p>
        </section>
      )}

      {result?.found && (
        <section className="card-soft">
          <h3><Barcode size={17} /> {result.name}</h3>
          {result.servingLabel && <p className="empty-note">Khẩu phần ghi trên bao bì: {result.servingLabel}</p>}
          <div className="modal-summary">
            <span><strong>{num(scale(result.caloriesPer100g))}</strong> kcal</span>
            <span>Carb <strong>{num(scale(result.carbsPer100g))} g</strong></span>
            <span>Đường <strong>{num(scale(result.sugarPer100g))} g</strong></span>
            <span>Đạm <strong>{num(scale(result.proteinPer100g))} g</strong></span>
            <span>Béo <strong>{num(scale(result.fatPer100g))} g</strong></span>
          </div>
          <p className="scan-disclaimer"><Info size={14} /> Số liệu tính cho {portion} g/ml, quy từ dữ liệu {result.caloriesPer100g == null ? 'chưa có' : `${result.caloriesPer100g} kcal`} trên 100 g/ml của kho dữ liệu mở Open Food Facts. Chỉ mang tính tham khảo, không thay nhãn thật trên bao bì.</p>
          {savedOk ? (
            <p className="ok-note"><Check size={16} /> Đã lưu vào danh sách sản phẩm của bạn.</p>
          ) : (
            <button className="primary-button" onClick={save}><Check size={17} /> Lưu sản phẩm này</button>
          )}
        </section>
      )}
    </div>
  );

  async function save(): Promise<void> {
    if (!result?.found || !result.name) return;
    const cal = scale(result.caloriesPer100g);
    const row: Saved = {
      barcode: result.barcode,
      name: result.name,
      serving_label: result.servingLabel ?? null,
      calories: cal == null ? null : Math.round(cal),
      carbs: scale(result.carbsPer100g),
      protein: scale(result.proteinPer100g),
      fat: scale(result.fatPer100g),
      sugar: scale(result.sugarPer100g),
      source: 'openfoodfacts',
    };
    if (!(await persistProduct(row))) { setError('Không lưu được sản phẩm. Hãy thử lại.'); return; }
    setSavedOk(true);
    onSaved(row);
  }

  async function saveManual(): Promise<void> {
    const barcode = code.replace(/\D/g, '');
    const name = man.name.trim();
    if (barcode.length < 8) { setError('Hãy nhập mã vạch 8–13 số ở trên.'); return; }
    if (!name) { setError('Hãy nhập tên sản phẩm.'); return; }
    const per100 = (v: string): number | null => {
      if (v.trim() === '') return null;
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : null;
    };
    const sc = (v: string): number | null => {
      const n = per100(v);
      return n == null ? null : Math.round(n * portion / 10) / 10;
    };
    const cal = sc(man.kcal);
    const row: Saved = {
      barcode,
      name: name.slice(0, 120),
      serving_label: `${man.serving.trim().slice(0, 30)}${man.serving.trim() ? ' · ' : ''}tính cho ${portion} g/ml`,
      calories: cal == null ? null : Math.round(cal),
      carbs: sc(man.carbs),
      protein: sc(man.protein),
      fat: sc(man.fat),
      sugar: sc(man.sugar),
      source: 'manual',
    };
    setBusy(true);
    const ok = await persistProduct(row);
    setBusy(false);
    if (!ok) { setError('Không lưu được sản phẩm. Hãy thử lại.'); return; }
    setError(null);
    setNotFound(false);
    setSavedOk(true);
    onSaved(row);
  }
}
