import { useState, useRef } from 'react';
import {
  Apple, Camera, Check, Hand, Info, X, RefreshCw, ShieldAlert, Upload,
} from 'lucide-react';
import type { ScanResult, ScanItem } from '../lib/types';
import { simulateScan, requestScan } from '../lib/scan';

type Props = { palmCm: number | null; onSaveDiary: (r: ScanResult) => Promise<void> };

const confidenceLabel: Record<ScanItem['confidence'], { text: string; tone: 'ok' | 'warn' | 'muted' }> = {
  sure: { text: 'Chắc', tone: 'ok' },
  medium: { text: 'Tạm', tone: 'warn' },
  unsure: { text: 'Chưa chắc', tone: 'muted' },
};

export default function ScanMeal({ palmCm, onSaveDiary }: Props) {
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const pick = (file: File | undefined): void => {
    if (!file) return;
    setError(null);
    setSaved(false);
    const reader = new FileReader();
    reader.onload = () => setPreview(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const runScan = async (): Promise<void> => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      let r: ScanResult;
      try {
        r = await requestScan(preview, palmCm);
      } catch (err) {
        if (err instanceof Error && err.message === 'scan-not-configured') {
          r = simulateScan('bua-an.jpeg', palmCm, true);
        } else {
          setError(err instanceof Error && err.message ? err.message : 'Không quét được ảnh. Hãy thử lại.');
          return;
        }
      }
      setResult(r);
    } finally {
      setBusy(false);
    }
  };

  const reset = (): void => {
    setPreview(null);
    setResult(null);
    setError(null);
    setSaved(false);
  };

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Quét nhanh bữa ăn</h1>
        <p>Chụp từ trên xuống, đặt xòe bàn tay cạnh đĩa hoặc bát để ước lượng khẩu phần. Kết quả là ước đoán — bạn vẫn kiểm tra và sửa trước khi lưu.</p>
      </header>

      <section className="scan-steps card-soft">
        <h3><Camera size={17} /> Cách chụp</h3>
        <ol className="steps-list">
          <li>Xòe bàn tay, khép 4 ngón lại với nhau.</li>
          <li>Đặt bàn tay ngay cạnh đĩa hoặc bát.</li>
          <li>Chụp từ trên nhìn xuống, đủ cả món và bàn tay trong khung hình.</li>
        </ol>
        <p className="scan-palm">
          <Hand size={15} /> Số đo bàn tay đang dùng:{' '}
          <strong>{palmCm ? `${palmCm} cm` : 'cỡ bàn tay người lớn thông thường (độ chắc thấp hơn)'}</strong>.
          Bạn có thể nhập số đo ở trang Cá nhân để tăng độ chính xác.
        </p>
      </section>

      <section className="scan-actions">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="visually-hidden"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => pick(e.target.files?.[0])} />
        <input ref={fileRef} type="file" accept="image/*" className="visually-hidden"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => pick(e.target.files?.[0])} />
        <button className="primary-button" onClick={() => cameraRef.current?.click()}><Camera size={18} /> Chụp bữa ăn</button>
        <button className="ghost-button" onClick={() => fileRef.current?.click()}><Upload size={18} /> Chọn ảnh sẵn có</button>
        {preview && <button className="ghost-button" onClick={reset}><RefreshCw size={18} /> Chọn ảnh khác</button>}
      </section>

      {preview && (
        <section className="scan-preview card-soft">
          <img src={preview} alt="Ảnh bữa ăn" className="scan-photo" />
          {!result && (
            <button className="primary-button" onClick={runScan} disabled={busy}>
              {busy ? 'Đang ước lượng…' : 'Ước lượng kcal'}
            </button>
          )}
        </section>
      )}

      {error && <p className="form-error">{error}</p>}

      {result && (
        <section className="scan-result card-soft">
          {result.simulated && (
            <p className="sim-note"><Info size={15} /> Kết quả từ AI mô phỏng để kiểm thử giao diện. Chưa dùng cho bệnh nhân thật.</p>
          )}
          {result.handWarning && (
            <p className="warn-note"><ShieldAlert size={15} /> {result.handWarning}</p>
          )}
          <div className="scan-total">
            <span className="scan-kcal"><Apple size={22} /> {result.totalKcal} <small>kcal</small></span>
            <span className="scan-range">khoảng {result.totalLow}–{result.totalHigh} kcal (nếu mỗi món lệch nửa phần)</span>
          </div>
          <ul className="scan-items">
            {result.items.map((item: ScanItem, i: number) => (
              <li key={i}>
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.kcalLow}–{item.kcalHigh} kcal · ~{item.portion} phần</span>
                </div>
                <span className={`pill pill-${confidenceLabel[item.confidence].tone === 'ok' ? 'ok' : confidenceLabel[item.confidence].tone === 'warn' ? 'warn' : 'muted'}`}>
                  {confidenceLabel[item.confidence].text}
                </span>
              </li>
            ))}
          </ul>
          <p className="scan-disclaimer">Đây là ước đoán, chưa phải sai số đã kiểm chứng. Hãy so với cảm giác quen thuộc và sửa nếu cần.</p>
          {saved ? (
            <p className="ok-note"><Check size={16} /> Đã lưu vào nhật ký. Bạn có thể bổ sung hoặc sửa trong tab Nhật ký.</p>
          ) : (
            <button className="primary-button" onClick={() => { setBusy(true); onSaveDiary(result).finally(() => { setBusy(false); setSaved(true); }); }} disabled={busy}>
              <Check size={17} /> Tôi đã kiểm tra — lưu vào nhật ký
            </button>
          )}
        </section>
      )}

      {preview && result && (
        <button className="ghost-button small" onClick={reset}><X size={15} /> Quét bữa khác</button>
      )}
    </div>
  );
}
