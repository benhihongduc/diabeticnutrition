import { useEffect, useState } from 'react';
import { Check, ClipboardList, Info } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

/*
Bảng hỏi DICS & SDSCA — BẢN NHÁP. Nội dung câu hỏi chính thức đang chờ nhóm
nghiên cứu cung cấp (thang đo có giấy phép). Câu dưới đây làplaceholder mô tả
đúng hình thức trả lời (thang 5 mức / tần suất) để kiểm thử luồng lưu trữ và
tính điểm, không phải thang đo đã thẩm định — ghi rõ cho người trả lời.
*/

type Instrument = 'DICS' | 'SDSCA';

type Question = { id: string; text: string; answers: string[] };

const FREQ5 = [
  'Hoàn toàn không',
  'Hiếm khi',
  'Thỉnh thoảng',
  'Thường xuyên',
  'Luôn luôn',
];

const DICS_DRAFT: Question[] = [
  { id: 'd1', text: 'Tôi cảm thấy lo lắng khi nghĩ đến việc phải kiêng ăn cả đời.', answers: FREQ5 },
  { id: 'd2', text: 'Tôi tin rằng chế độ ăn của mình giúp kiểm soát bệnh tốt.', answers: FREQ5 },
  { id: 'd3', text: 'Khi căng thẳng, tôi hay ăn các món ngọt hoặc nhiều tinh bột.', answers: FREQ5 },
  { id: 'd4', text: 'Tôi có động lực thay đổi cách ăn uống vì sức khỏe lâu dài.', answers: FREQ5 },
  { id: 'd5', text: 'Tôi cảm thấy khó khăn khi từ chối món ăn được mời ngoài xã hội.', answers: FREQ5 },
];

const SDSCA_DRAFT: Question[] = [
  { id: 's1', text: 'Trong 7 ngày qua, bạn ăn rau củ ít nhất 2 lần/ngày những ngày nào?', answers: ['0 ngày', '1–2 ngày', '3–4 ngày', '5–6 ngày', 'Cả 7 ngày'] },
  { id: 's2', text: 'Trong 7 ngày qua, bạn ăn nhiều tinh bột/đồ ngọt những ngày nào?', answers: ['0 ngày', '1–2 ngày', '3–4 ngày', '5–6 ngày', 'Cả 7 ngày'] },
  { id: 's3', text: 'Trong 7 ngày qua, bạn ăn bữa chính đúng giờ những ngày nào?', answers: ['0 ngày', '1–2 ngày', '3–4 ngày', '5–6 ngày', 'Cả 7 ngày'] },
  { id: 's4', text: 'Trong 7 ngày qua, bạn uống nước ngọt có đường những ngày nào?', answers: ['0 ngày', '1–2 ngày', '3–4 ngày', '5–6 ngày', 'Cả 7 ngày'] },
  { id: 's5', text: 'Trong 7 ngày qua, bạn đọc nhãn dinh dưỡng trước khi mua thực phẩm những ngày nào?', answers: ['0 ngày', '1–2 ngày', '3–4 ngày', '5–6 ngày', 'Cả 7 ngày'] },
];

const STUDY_POINT = 'T0';

export default function SurveyTab() {
  const [instrument, setInstrument] = useState<Instrument>('DICS');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [existing, setExisting] = useState<{ submitted_at: string; score: number | null; answers: Record<string, string> } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('survey_responses')
        .select('answers, score, submitted_at')
        .eq('instrument', instrument)
        .eq('study_point', STUDY_POINT)
        .maybeSingle();
      if (data) {
        setExisting({ submitted_at: data.submitted_at, score: data.score, answers: (data.answers ?? {}) as Record<string, string> });
        setAnswers((data.answers ?? {}) as Record<string, string>);
      } else {
        setExisting(null);
        setAnswers({});
      }
      setSaved(null);
    })();
  }, [instrument]);

  const questions = instrument === 'DICS' ? DICS_DRAFT : SDSCA_DRAFT;
  const answeredCount = questions.filter((q) => answers[q.id]).length;
  const complete = answeredCount === questions.length;

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    // Điểm bản nháp: mức trả lời cao nhất = 5, trung bình quy 100 (chờ chuyên gia chốt cách tính)
    const values = questions.map((q) => answers[q.id]).map((a) => (a ? (questions.find((q) => q.answers.includes(a))?.answers.indexOf(a) ?? 0) + 1 : 0));
    const avg = values.reduce((a, v) => a + v, 0) / values.length;
    const score = Math.round((avg / 5) * 1000) / 10;
    const { error: err } = await supabase
      .from('survey_responses')
      .upsert(
        { instrument, study_point: STUDY_POINT, answers, score },
        { onConflict: 'user_id,instrument,study_point' },
      );
    setBusy(false);
    if (err) {
      setError('Không lưu được bài trả lời. Hãy thử lại.');
      return;
    }
    setSaved('Đã lưu bài trả lời. Bạn có thể quay lại sửa bất cứ lúc nào.');
    const { data } = await supabase
      .from('survey_responses')
      .select('answers, score, submitted_at')
      .eq('instrument', instrument)
      .eq('study_point', STUDY_POINT)
      .maybeSingle();
    if (data) setExisting({ submitted_at: data.submitted_at, score: data.score, answers: (data.answers ?? {}) as Record<string, string> });
  };

  return (
    <div className="page-stack">
      <header className="page-head">
        <h1>Bảng hỏi dinh dưỡng</h1>
        <p>Bài trả lời giúp nhóm nghiên cứu đánh giá tiến độ của bạn. Câu trả lời không đúng/sai — hãy thành thật.</p>
      </header>

      <p className="warn-note"><Info size={15} /> Bộ câu hỏi đang là <strong>bản nháp chờ chuyên gia thẩm định</strong>. Điểm tự động chỉ mang tính tham khảo, chưa phải kết quả nghiên cứu.</p>

      <div className="invite-filter">
        <button className={instrument === 'DICS' ? 'active' : ''} onClick={() => setInstrument('DICS')}>
          DICS — tâm lý ăn uống
        </button>
        <button className={instrument === 'SDSCA' ? 'active' : ''} onClick={() => setInstrument('SDSCA')}>
          SDSCA — tự chăm sóc
        </button>
      </div>

      {existing && (
        <p className="empty-note">
          Bạn đã làm bài này lúc {new Date(existing.submitted_at).toLocaleString('vi-VN')}
          {existing.score != null && ` · điểm ghi lại: ${existing.score}`}. Đang mở để bạn xem/sửa lại.
        </p>
      )}

      <section className="card-soft">
        <h3><ClipboardList size={17} /> {instrument === 'DICS' ? 'DICS — cảm xúc & niềm tin quanh ăn uống' : 'SDSCA — thói quen tự chăm sóc 7 ngày qua'}</h3>
        <ol className="survey-list">
          {questions.map((q, i) => (
            <li key={q.id}>
              <p className="survey-q">{i + 1}. {q.text}</p>
              <div className="survey-opts">
                {q.answers.map((a) => (
                  <label key={a} className={`survey-opt ${answers[q.id] === a ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name={`${instrument}-${q.id}`}
                      checked={answers[q.id] === a}
                      onChange={() => setAnswers({ ...answers, [q.id]: a })}
                    />
                    <span>{a}</span>
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <p className="empty-note">Đã trả lời {answeredCount}/{questions.length} câu. {complete ? 'Có thể lưu.' : 'Trả lời đủ mới lưu được.'}</p>
        {error && <p className="form-error">{error}</p>}
        {saved && <p className="ok-note"><Check size={15} /> {saved}</p>}
        <button className="primary-button" onClick={save} disabled={busy || !complete}>Lưu bài trả lời</button>
      </section>
    </div>
  );
}
