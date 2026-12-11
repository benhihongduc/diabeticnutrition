import { useEffect, useRef, useState } from 'react';
import { Barcode, Camera, CameraOff, Check, Info, Keyboard, ScanBarcode, Search } from 'lucide-react';
import {
  BrowserMultiFormatReader,
  BarcodeFormat,
  DecodeHintType,
} from '@zxing/library';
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

// ZXing dự phòng cho trình duyệt không có BarcodeDetector (iPhone/Safari).
const ZXING_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
];

const startZxingScan = (
  stream: MediaStream,
  video: HTMLVideoElement,
  onCode: (raw: string) => void,
): BrowserMultiFormatReader => {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new BrowserMultiFormatReader(hints, 500);
  // decodeFromStream trả Promise — lỗi khởi động (iOS/Safari) cần được bắt ở caller.
  void reader
    .decodeFromStream(stream, video, (res) => {
      const raw = typeof res?.getText === 'function' ? res.getText() : '';
      if (raw) onCode(raw);
    })
    .catch(() => undefined);
  return reader;
};

export default function BarcodeScan({ onSaved }: { onSaved: (p: Saved) => void }) {
  const [code, setCode] = useState('');
  const [grams, setGrams] = useState('');
  const [result, setResult] = useState<BarcodeLookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const zxingRef = useRef<BrowserMultiFormatReader | null>(null);
  const codeRef = useRef('');
  codeRef.current = code;

  const portion = Number(grams) > 0 && Number(grams) <= 2000 ? Number(grams) : 100;

  const scale = (v: number | null | undefined): number | null =>
    v == null ? null : Math.round(v * portion / 10) / 10;

  const lookup = async (rawCode?: string): Promise<void> => {
    const clean = (rawCode ?? code).replace(/\D/g, '');
    if (clean.length < 8) { setError('Mã vạch thường có 8–13 số. Hãy nhập đủ hoặc chụp lại gần hơn.'); return; }
    setCode(clean);
    setBusy(true);
    setError(null);
    setResult(null);
    setSavedOk(false);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setError('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'); return; }
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lookup-barcode`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode: clean }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) { setError(body?.error ?? 'Không tra được sản phẩm. Hãy thử lại.'); return; }
      if (!body?.found) { setError('Chưa tìm thấy sản phẩm này trong kho dữ liệu mở. Bạn có thể nhập tay bên dưới.'); return; }
      setResult(body as BarcodeLookup);
      stopCamera();
    } catch {
      setError('Không tra được sản phẩm. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const stopCamera = (): void => {
    if (scanRef.current) { clearInterval(scanRef.current); scanRef.current = null; }
    if (zxingRef.current) {
      void zxingRef.current.reset();
      zxingRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
    setScanHint(null);
  };

  const startCamera = async (): Promise<void> => {
    setCamError(null);
    setScanHint(null);
    try {
      // Camera sau, ưu tiên 1280x720 để khung hình đủ nét cho việc giải mã.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      setCamOn(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        await videoRef.current.play().catch(() => undefined);
      }
      const onDecoded = (raw: string): void => {
        const digits = raw.replace(/\D/g, '');
        if (digits.length >= 8 && digits !== codeRef.current.replace(/\D/g, '')) {
          // Đã đọc được mã: dừng camera trước rồi tự động tra cứu.
          setCode(digits);
          stopCamera();
          void lookup(digits);
        }
      };
      const Detector = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if (Detector) {
        setScanHint('Đưa mã vạch vào khung ngắm — máy sẽ tự đọc số.');
        const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
        scanRef.current = setInterval(() => {
          if (!videoRef.current) return;
          void detector.detect(videoRef.current).then((codes) => {
            const raw = codes[0]?.rawValue;
            if (raw) onDecoded(raw);
          }).catch(() => undefined);
        }, 700);
      } else if (videoRef.current && streamRef.current) {
        // Không có BarcodeDetector (iPhone/Safari): chạy ZXing đọc liên tục từ luồng video.
        try {
          zxingRef.current = startZxingScan(streamRef.current, videoRef.current, onDecoded);
          setScanHint('Đưa mã vạch vào khung ngắm — máy sẽ tự đọc số.');
        } catch {
          zxingRef.current = null;
          setCamError('Trình duyệt này chưa hỗ trợ nhận mã tự động. Hãy chụp mã vạch, đọc dãy số bên dưới và nhập vào ô.');
        }
      } else {
        setCamError('Trình duyệt này chưa hỗ trợ nhận mã tự động. Hãy chụp mã vạch, đọc dãy số bên dưới và nhập vào ô.');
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
          <video ref={videoRef} muted playsInline autoPlay />
          {!camOn && <p className="empty-note"><Camera size={15} /> Camera tắt — bấm "Mở camera để quét".</p>}
          {camOn && <div className="barcode-frame" aria-hidden="true" />}
        </div>
        {camOn && scanHint && <p className="ok-note"><ScanBarcode size={15} /> {scanHint}</p>}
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

      {result?.found && (
        <section className="card-soft">
          <h3><Barcode size={17} /> {result.name}</h3>
          {result.servingLabel && <p className="empty-note">Khẩu phần ghi trên bao bì: {result.servingLabel}</p>}
          <div className="nutri-grid">
            <div className="nutri-tile nutri-tile-kcal">
              <small>kcal</small>
              <strong>{num(scale(result.caloriesPer100g))} kcal</strong>
            </div>
            <div className="nutri-tile"><small>Carb</small><strong>{num(scale(result.carbsPer100g))} g</strong></div>
            <div className="nutri-tile"><small>Đường</small><strong>{num(scale(result.sugarPer100g))} g</strong></div>
            <div className="nutri-tile"><small>Đạm</small><strong>{num(scale(result.proteinPer100g))} g</strong></div>
            <div className="nutri-tile"><small>Béo</small><strong>{num(scale(result.fatPer100g))} g</strong></div>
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
    const row = {
      barcode: result.barcode,
      name: result.name,
      serving_label: result.servingLabel ?? null,
      calories: scale(result.caloriesPer100g),
      carbs: scale(result.carbsPer100g),
      protein: scale(result.proteinPer100g),
      fat: scale(result.fatPer100g),
      sugar: scale(result.sugarPer100g),
      source: 'openfoodfacts',
    };
    const { error: err } = await supabase.from('packaged_products').upsert(row);
    if (err) { setError('Không lưu được sản phẩm. Hãy thử lại.'); return; }
    setSavedOk(true);
    onSaved(row as Saved);
  }
}
