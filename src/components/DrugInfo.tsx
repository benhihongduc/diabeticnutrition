import { useEffect, useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import type { Profile } from '../lib/types';
import { fetchDrugGroups } from '../lib/data';
import { isDraft, pickTitle, splitChildren, visibleFields, type Row } from '../lib/drugInfoFormat';

export const DRUG_DISCLAIMER = 'Thông tin này chỉ để tham khảo và không thay thế chỉ định của bác sĩ. Không tự ý đổi thuốc hoặc liều thuốc.';

function Fields({ row, skip }: { row: Row; skip?: string[] }) {
  const f = visibleFields(row, skip);
  if (f.length === 0) return null;
  return <dl style={{ margin: '6px 0' }}>{f.map(([k, v]) => <div key={k} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><dt style={{ fontWeight: 600 }}>{k}:</dt><dd style={{ margin: 0 }}>{v}</dd></div>)}</dl>;
}

export default function DrugInfo({ profile }: { profile: Profile | null }) {
  const [groups, setGroups] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allowed = profile?.study_group === 'intervention';

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    fetchDrugGroups().then((g) => { if (alive) setGroups(g); }).catch(() => { if (alive) setError('Không tải được thông tin nhóm thuốc. Hãy đăng nhập lại hoặc thử sau.'); });
    return () => { alive = false; };
  }, [allowed]);

  if (!allowed) return null;
  return (
    <section className="card-soft"><h3>10. Thông tin các nhóm thuốc đái tháo đường</h3>
      <p className="warn-note" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><AlertTriangle size={16} /><span>{DRUG_DISCLAIMER}</span></p>
      {error && <p className="warn-note">{error}</p>}
      {!error && groups === null && <p className="empty-note">Đang tải…</p>}
      {groups !== null && groups.length === 0 && <p className="empty-note" style={{ display: 'flex', gap: 8 }}><Info size={16} /><span>Chưa có nội dung nào được chuyên gia duyệt để hiển thị.</span></p>}
      {groups?.map((raw, i) => {
        const { group, children } = splitChildren(raw);
        const t = pickTitle(group, `Nhóm thuốc ${i + 1}`);
        return (
          <details key={String(raw.id ?? i)} style={{ borderTop: '1px solid #dfe8e2', padding: '8px 0' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t.title}{isDraft(raw) ? ' (bản nháp – chỉ quản trị viên thấy)' : ''}</summary>
            <Fields row={group} skip={t.key ? [t.key] : []} />
            {children.length > 0 && <div>
              <h4>Các hoạt chất ({children.length})</h4>
              {children.map((c, j) => {
                const ct = pickTitle(c, `Hoạt chất ${j + 1}`);
                return <details key={String(c.id ?? j)} style={{ marginLeft: 12, padding: '4px 0' }}>
                  <summary style={{ cursor: 'pointer' }}>{ct.title}{isDraft(c) ? ' (bản nháp)' : ''}</summary>
                  <Fields row={c} skip={ct.key ? [ct.key] : []} /></details>;
              })}</div>}
          </details>);
      })}
    </section>
  );
}
