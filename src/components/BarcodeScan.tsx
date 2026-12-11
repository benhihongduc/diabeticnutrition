import { useEffect, useRef, useState } from 'react';
import { Barcode, Camera, CameraOff, Check, ImagePlus, Info, Keyboard, ScanBarcode, Search } from 'lucide-react';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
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
// Chỉ đọc mã sản phẩm (EAN/UPC) để tránh đọc nhầm hoa văn trên bao bì.
const ZXING_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
];

type Region = { x: number; y: number; w: number; h: number }; // tỉ lệ 0–1 của khung hình
const FULL: Region = { x: 0, y: 0, w: 1, h: 1 };
const CENTER_WIDE: Region = { x: 0.1, y: 0.2, w: 0.8, h: 0.6 };
const CENTER_TIGHT: Region = { x: 0.2, y: 0.25, w: 0.6, h: 0.5 };

const createReader = (): MultiFormatReader => {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
};

// Cắt một vùng của video/ảnh vào canvas (thu nhỏ nếu quá rộng) rồi giải mã.
const decodeRegion = (
  reader: MultiFormatReader,
  canvas: HTMLCanvasElement,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  region: Region,
  maxW: number,
): string | null => {
  const cw = Math.max(1, Math.round(srcW * region.w));
  const ch = Math.max(1, Math.round(srcH * region.h));
  const scale = Math.min(1, maxW / cw);
  canvas.width = Math.max(1, Math.round(cw * scale));
  canvas.height = Math.max(1, Math.round(ch * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(source, Math.round(srcW * region.x), Math.round(srcH * region.y), cw, ch, 0, 0, canvas.width, canvas.height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)));
    return reader.decodeWithState(bitmap).getText() || null;
  } catch {
    return null; // không thấy mã trong vùng này
  }
};

// Quét liên tục từ video: luân phiên nhiều vùng cắt, cần đọc trùng 2 lần mới chấp nhận.
const startZxingScan = (video: HTMLVideoElement, onCode: (raw: string) => void): (() => void) => {
  const reader = createReader();
  const canvas = document.createElement('canvas');
  const regions = [CENTER_WIDE, FULL, CENTER_TIGHT];
  let seen = new Map<string, number>();
  let seenSince = Date.now();
  let tickNo = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const tick = (): void => {
    if (stopped) return;
    if (video.readyState >= 2 && video.videoWidth > 0) {
      if (Date.now() - seenSince > 4000) { seen = new Map(); seenSince = Date.now(); }
      const region = regions[tickNo % regions.length];
      tickNo += 1;
      const text = decodeRegion(reader, canvas, video, video.videoWidth, video.videoHeight, region, 1280);
      if (text) {
        const n = (seen.get(text) ?? 0) + 1;
        seen.set(text, n);
        if (n >= 2) { stopped = true; onCode(text); return; }
      }
    }
    timer = setTimeout(tick, 120);
  };
  timer = setTimeout(tick, 300);
  return () => { stopped = true; if (timer) clearTimeout(timer); };
};

// Đọc mã vạch từ ảnh chụp sẵn (ảnh gốc của iPhone nét hơn nhiều so với khung video).
const decodeImageFile = async (file: File): Promise<string | null> => {
  let source: CanvasImageSource;
  let width: number;
  let height: number;
  let release: () => void;
  try {
    const bmp = await createImageBitmap(file);
    source = bmp; width = bmp.width; height = bmp.height; release = () => bmp.close();
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không mở được ảnh'));
      img.src = url;
    });
    source = img; width = img.naturalWidth; height = img.naturalHeight; release = () => URL.revokeObjectURL(url);
  }
  try {
    const reader = createReader();
    const canvas = document.createElement('canvas');
    const attempts: { region: Region; maxW: number }[] = [
      { region: FULL, maxW: 1600 },
      { region: FULL, maxW: 900 },
      { region: CENTER_WIDE, maxW: 1600 },
      { region: CENTER_WIDE, maxW: 900 },
      { region: CENTER_TIGHT, maxW: 1200 },
    ];
    for (const a of attempts) {
      const text = decodeRegion(reader, canvas, source, width, height, a.region, a.maxW);
      if (text) return text;
      await new Promise((r) => setTimeout(r, 0)); // nhường luồng cho giao diện
    }
    return null;
  } finally {
    release();
  }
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
  const zxingStopRef = useRef<(() => void) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lockRef = useRef(false);
  const [photoBusy, setPhotoBusy] = useState(false);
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
    if (zxingStopRef.current) { zxingStopRef.current(); zxingStopRef.current = null; }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
    setScanHint(null);
  };

  const startCamera = async (): Promise<void> => {
    setCamError(null);
    setScanHint(null);
    try {
      lockRef.current = false;
      // Camera sau, ưu tiên 1920x1080 để vạch nhỏ trên bao bì vẫn đủ nét.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      try {
        // Lấy nét liên tục nếu thiết bị hỗ trợ (không hỗ trợ thì bỏ qua).
        await stream.getVideoTracks()[0]?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet] });
      } catch { /* bỏ qua */ }
      setCamOn(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        await videoRef.current.play().catch(() => undefined);
      }
      const onDecoded = (raw: string): void => {
        if (lockRef.current) return;
        const digits = raw.replace(/\D/g, '');
        if (digits.length < 8) return;
        // Đã đọc được mã: khóa, dừng camera rồi tự động tra cứu.
        lockRef.current = true;
        setCode(digits);
        stopCamera();
        void lookup(digits);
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
        }, 300);
      } else if (videoRef.current) {
        // Không có BarcodeDetector (iPhone/Safari): ZXing đọc vùng giữa khung hình liên tục.
        zxingStopRef.current = startZxingScan(videoRef.current, onDecoded);
        setScanHint('Giữ máy cách 15–20 cm, vuốt phẳng bao bì, đưa mã vạch vào giữa khung. Không được thì bấm "Chụp ảnh mã vạch".');
      }
    } catch {
      setCamError('Không mở được camera. Hãy kiểm tra quyền truy cập hoặc nhập mã thủ công bên dưới.');
      setCamOn(false);
    }
  };

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopCamera();
    lockRef.current = true;
    setCamError(null);
    setError(null);
    setPhotoBusy(true);
    try {
      const digits = ((await decodeImageFile(file)) ?? '').replace(/\D/g, '');
      if (digits.length >= 8) {
        setCode(digits);
        await lookup(digits);
      } else {
        setError('Không đọc được mã vạch từ ảnh. Hãy chụp gần hơn, đủ sáng, giữ máy thẳng, hoặc nhập dãy số bên dưới.');
      }
    } catch {
      setError('Không đọc được ảnh này. Hãy thử chụp lại hoặc nhập dãy số bên dưới.');
    } finally {
      setPhotoBusy(false);
      lockRef.current = false;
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
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void handlePhoto(e)} />
          <button className="ghost-button" onClick={() => fileRef.current?.click()} disabled={photoBusy}>
            <ImagePlus size={17} /> {photoBusy ? 'Đang đọc ảnh…' : 'Chụp ảnh mã vạch'}
          </button>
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
