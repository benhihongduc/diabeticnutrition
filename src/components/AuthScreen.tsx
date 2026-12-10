import { useState } from 'react';
import { Leaf, Eye, EyeOff, Lock, Mail, ShieldCheck, FileText } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

type Props = { onSignedIn: () => void };

export default function AuthScreen({ onSignedIn }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [consent, setConsent] = useState(false);
  const [showConsent, setShowConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  const sendForgot = async (): Promise<void> => {
    setForgotError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) { setForgotError('Hãy nhập đúng email đã đăng ký.'); return; }
    const { error: err } = await supabase.from('password_reset_requests').insert({ email: clean });
    if (err) { setForgotError('Không gửi được yêu cầu. Hãy thử lại.'); return; }
    setForgotSent(true);
  };

  const submit = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) {
          setError('Không đăng nhập được. Kiểm tra lại email và mật khẩu.');
          return;
        }
        onSignedIn();
      } else {
        if (!consent) {
          setError('Bạn cần đọc và đồng ý các điều khoản trước khi tạo tài khoản.');
          return;
        }
        if (invite.trim().length < 6) {
          setError('Nhập mã mời gồm 8 ký tự do nhóm nghiên cứu cấp.');
          return;
        }
        const { error: err } = await supabase.auth.signUp({ email, password });
        if (err) {
          setError(err.message.includes('already') ? 'Email này đã có tài khoản. Hãy đăng nhập.' : 'Không tạo được tài khoản. Hãy thử lại.');
          return;
        }
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          const claim = await supabase.rpc('claim_invite', { p_code: invite.trim() });
          if (claim.error) {
            setError('Mã mời không đúng hoặc đã được dùng. Hãy kiểm tra lại.');
            return;
          }
          await supabase
            .from('profiles')
            .update({ consent_accepted_at: new Date().toISOString() })
            .eq('id', sessionData.session.user.id);
        }
        onSignedIn();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark"><Leaf size={24} strokeWidth={2.5} /></div>
          <div>
            <p className="brand-name">Bữa Lành</p>
            <p className="brand-subtitle">Dinh dưỡng cá thể hóa cho người đái tháo đường típ 2</p>
          </div>
        </div>

        <div className="auth-tabs">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Đăng nhập</button>
          <button className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Đăng ký bằng mã mời</button>
        </div>

        <label className="field">
          <span><Mail size={15} /> Email</span>
          <input type="email" value={email} autoComplete="email"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} placeholder="ban@email.com" />
        </label>

        <label className="field">
          <span><Lock size={15} /> Mật khẩu</span>
          <div className="field-pass">
            <input type={showPass ? 'text' : 'password'} value={password} minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Tối thiểu 8 ký tự' : 'Mật khẩu của bạn'} />
            <button type="button" onClick={() => setShowPass(!showPass)} aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
              {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>

        {mode === 'register' && (
          <>
            <label className="field">
              <span><ShieldCheck size={15} /> Mã mời nghiên cứu</span>
              <input value={invite} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInvite(e.target.value.toUpperCase())}
                placeholder="Ví dụ: 4F2A91C4" />
            </label>
            <label className="check-row">
              <input type="checkbox" checked={consent} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setConsent(e.target.checked)} />
              <span>Tôi đã đọc và đồng ý điều khoản sử dụng, chính sách bảo mật và việc thu thập dữ liệu nghiên cứu trong 12 tuần.</span>
            </label>
            <button className="link-button" onClick={() => setShowConsent(true)}><FileText size={14} /> Xem nội dung đồng thuận</button>
          </>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <button className="primary-button" onClick={submit} disabled={busy || !email || password.length < 8}>
          {busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </button>

        <p className="auth-note">
          <button className="link-button" onClick={() => { setForgot(true); setForgotSent(false); setForgotError(null); }}>
            Quên mật khẩu?
          </button>{' '}
          Gửi yêu cầu cho nhóm nghiên cứu — Admin sẽ cấp mật khẩu tạm và gửi lại cho bạn qua email hoặc SMS.
          Lần đăng nhập đầu bằng mật khẩu tạm, hệ thống bắt bạn đặt mật khẩu mới.
        </p>
      </div>

      {forgot && (
        <div className="modal-backdrop" onClick={() => setForgot(false)}>
          <div className="consent-modal" onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>
            <h2>Quên mật khẩu</h2>
            {forgotSent ? (
              <>
                <p>Đã gửi yêu cầu. Nhóm nghiên cứu sẽ kiểm tra và cấp mật khẩu tạm qua email hoặc SMS mà bạn đã đăng ký.</p>
                <button className="primary-button" onClick={() => setForgot(false)}>Đã hiểu</button>
              </>
            ) : (
              <>
                <p>Nhập email đã đăng ký. Yêu cầu của bạn sẽ được gửi tới nhóm nghiên cứu — họ sẽ cấp mật khẩu tạm và gửi lại qua email hoặc SMS.</p>
                <label className="field"><span><Mail size={15} /> Email đã đăng ký</span>
                  <input type="email" value={email} autoComplete="email"
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} placeholder="ban@email.com" /></label>
                {forgotError && <p className="form-error" role="alert">{forgotError}</p>}
                <button className="primary-button" onClick={sendForgot} disabled={busy || !email.trim()}>
                  Gửi yêu cầu tới nhóm nghiên cứu
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {showConsent && (
        <div className="modal-backdrop" onClick={() => setShowConsent(false)}>
          <div className="consent-modal" onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>
            <h2>Nội dung đồng thuận</h2>
            <ul>
              <li>Dữ liệu sức khỏe, bữa ăn và hình ảnh bữa ăn của bạn được lưu riêng, chỉ nhóm nghiên cứu được xem trong phạm vi đồng thuận.</li>
              <li>Ảnh bữa ăn được lưu trong khu vực riêng tư, không công khai.</li>
              <li>Thông tin nhận diện cá nhân được tách khỏi dữ liệu nghiên cứu, liên kết qua mã nghiên cứu (ví dụ BL-8F2A91C4).</li>
              <li>Bạn có thể rút lui khỏi nghiên cứu bất cứ lúc nào mà không ảnh hưởng việc điều trị.</li>
              <li>Website hỗ trợ dinh dưỡng, không thay thế chẩn đoán, kê đơn hoặc điều trị của bác sĩ.</li>
            </ul>
            <button className="primary-button" onClick={() => setShowConsent(false)}>Đã hiểu</button>
          </div>
        </div>
      )}
    </div>
  );
}
