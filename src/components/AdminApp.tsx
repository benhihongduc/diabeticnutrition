import { useRef, useState, useEffect } from 'react';
import { BarChart3, Bot, Database, Download, FileText, Image as ImageIcon, LogOut, Menu, Pill, Send, Trash2, Upload, Check, Copy, ClipboardList, ShieldAlert, UserPlus, TrendingUp, X } from 'lucide-react';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { Dish, DishPhoto, DishVersion, Invite, MedicationRule, Profile } from '../lib/types';
import { CATEGORY_LABEL } from '../lib/types';
import { fetchMedicationRules } from '../lib/data';
import { supabase } from '../lib/supabaseClient';

type Props = {
  profile: Profile | null;
  dishes: (Dish & { photos: DishPhoto[]; versions: DishVersion[] })[];
  participants: { research_code: string | null; study_group: string; created_at: string; diaries: number; plan_entries: number }[];
  invites: Invite[];
  bankVersion: string;
  onSignOut: () => Promise<void>;
  onReload: () => void;
};

type AdminTab = 'overview' | 'accounts' | 'dishes' | 'photos' | 'research' | 'medrules' | 'aisetup';

type PlanReviewRow = {
  id: string;
  user_id: string;
  plan_date: string;
  payload: { target?: { kcal?: number }; days?: { date: string; entries: { meal_type: string; dish: { name: string }; dish_name?: string }[] }[] };
  status: 'pending' | 'approved' | 'changes_requested';
  note: string | null;
  created_at: string;
};

type AccountRow = {
  id: string;
  email: string | null;
  display_name: string;
  role: 'patient' | 'admin';
  study_group: string;
  research_code: string | null;
  created_at: string;
  banned: boolean;
};

type TrendRow = {
  week_start: string;
  study_group: 'intervention' | 'control';
  participants: number;
  active_users: number;
  logged_meals: number;
  avg_kcal: number | null;
  avg_carbs: number | null;
  avg_fat: number | null;
  avg_fiber: number | null;
  high_sugar_share: number | null;
  avg_weight: number | null;
  avg_hba1c: number | null;
};

export default function AdminApp(props: Props) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [navOpen, setNavOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Dish> & { name: string; category: string } | null>(null);
  const [csvReport, setCsvReport] = useState<string | null>(null);
  const [zipReport, setZipReport] = useState<string | null>(null);
  const [rightsAck, setRightsAck] = useState(false);
  const zipRef = useRef<HTMLInputElement>(null);

  const noPhoto = props.dishes.filter((d) => d.photos.length === 0 && !d.retired);
  const photoProgress = `${props.dishes.length - noPhoto.length}/${props.dishes.length}`;
  const [inviteCount, setInviteCount] = useState(1);
  const [inviteGroup, setInviteGroup] = useState<'intervention' | 'control'>('intervention');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [inviteFilter, setInviteFilter] = useState<'all' | 'free' | 'used'>('all');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [handoverText, setHandoverText] = useState<string | null>(null);
  const [handoverBusy, setHandoverBusy] = useState(false);
  const [accEmail, setAccEmail] = useState('');
  const [accPass, setAccPass] = useState('');
  const [accRole, setAccRole] = useState<'admin' | 'patient'>('patient');
  const [accGroup, setAccGroup] = useState<'intervention' | 'control'>('intervention');
  const [accBusy, setAccBusy] = useState(false);
  const [accResult, setAccResult] = useState<string | null>(null);
  const [medRules, setMedRules] = useState<MedicationRule[]>([]);
  const [newRule, setNewRule] = useState({ drug_group: '', rule_text: '', severity: 'info' as MedicationRule['severity'], source: '' });
  const [delCode, setDelCode] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delResult, setDelResult] = useState<string | null>(null);
  const [reviews, setReviews] = useState<PlanReviewRow[]>([]);
  const [reviewNote, setReviewNote] = useState<Record<string, string>>({});
  const [trends, setTrends] = useState<TrendRow[]>([]);
  const [pwRequests, setPwRequests] = useState<{ id: string; email: string; created_at: string }[]>([]);
  const [pwResult, setPwResult] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accFilter, setAccFilter] = useState<'all' | 'patient' | 'admin' | 'banned'>('all');
  const [groupFilter, setGroupFilter] = useState<'all' | 'intervention' | 'control' | 'ungrouped'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [accSearch, setAccSearch] = useState('');
  const [banBusy, setBanBusy] = useState<string | null>(null);
  const [banResult, setBanResult] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; masked: string | null; updated_at: string | null; model: string | null } | null>(null);
  const [aiKey, setAiKey] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);

  const copyCode = (code: string): void => {
    navigator.clipboard?.writeText(code).then(() => {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1600);
    });
  };

  const createInvites = async (): Promise<void> => {
    setInviteBusy(true);
    setNewCodes([]);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setNewCodes([]); return; }
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-ops`;
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'create_invites', count: inviteCount, group: inviteGroup }),
      });
      const body = await response.json();
      if (!response.ok || !Array.isArray(body?.codes)) {
        setZipReport(body?.error ?? 'Không tạo được mã mời. Hãy thử lại.');
        return;
      }
      setNewCodes(body.codes as string[]);
      props.onReload();
    } finally {
      setInviteBusy(false);
    }
  };

  const saveDish = async (): Promise<void> => {
    if (!editing || !editing.name.trim()) return;
    const num = (v: unknown): number | null => (v === '' || v == null ? null : Number(v));
    const values = {
      name: editing.name.trim(),
      category: editing.category,
      description: editing.description ?? null,
      aliases: editing.aliases ?? null,
      calories: num(editing.calories),
      carbs: num(editing.carbs),
      protein: num(editing.protein),
      fat: num(editing.fat),
      fiber: num(editing.fiber),
      gi: num(editing.gi),
      source: editing.source ?? null,
    };
    if (editing.id) {
      const { data: current } = await supabase.from('dishes').select('*').eq('id', editing.id).maybeSingle();
      const { count } = await supabase.from('dish_versions').select('id', { count: 'exact', head: true }).eq('dish_id', editing.id);
      const nextVersion = (count ?? 0) + 1;
      await supabase.from('dish_versions').insert({
        dish_id: editing.id, version: nextVersion, action: 'update', snapshot: current, changed_by: props.profile?.id,
      });
      await supabase.from('dishes').update(values).eq('id', editing.id);
    } else {
      const { data: inserted } = await supabase.from('dishes').insert({ ...values, created_by: props.profile?.id }).select().maybeSingle();
      if (inserted) {
        await supabase.from('dish_versions').insert({
          dish_id: inserted.id, version: 1, action: 'create', snapshot: inserted, changed_by: props.profile?.id,
        });
      }
    }
    await supabase.rpc('bump_bank_version');
    setEditing(null);
    props.onReload();
  };

  const approveDish = async (dish: Dish & { versions: DishVersion[] }, approved: boolean): Promise<void> => {
    await supabase.from('dish_versions').insert({
      dish_id: dish.id,
      version: dish.versions.length + 1,
      action: approved ? 'approve' : 'retire',
      snapshot: dish,
      changed_by: props.profile?.id,
    });
    await supabase.from('dishes').update(approved ? { approved: true, retired: false } : { retired: true }).eq('id', dish.id);
    await supabase.rpc('bump_bank_version');
    props.onReload();
  };

  const duplicateDish = async (dish: Dish): Promise<void> => {
    const { id: _omit, created_at: _c, ...rest } = dish;
    const { data: inserted } = await supabase.from('dishes').insert({
      ...rest, name: `${dish.name} (bản sao)`, approved: false, retired: false, created_by: props.profile?.id,
    }).select().maybeSingle();
    if (inserted) {
      await supabase.from('dish_versions').insert({
        dish_id: inserted.id, version: 1, action: 'duplicate', snapshot: dish, changed_by: props.profile?.id,
      });
    }
    props.onReload();
  };

  const parseCsv = async (file: File): Promise<void> => {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const errors: string[] = [];
    const rows: Record<string, string>[] = [];
    const header = lines[0]?.split(',').map((h: string) => h.trim()) ?? [];
    lines.slice(1).forEach((line: string, i: number) => {
      const cells = line.split(',');
      if (cells.length !== header.length) { errors.push(`Dòng ${i + 2}: sai số cột`); return; }
      const row: Record<string, string> = {};
      header.forEach((h: string, j: number) => { row[h] = cells[j]?.trim() ?? ''; });
      if (!row.name) errors.push(`Dòng ${i + 2}: thiếu tên món`);
      else rows.push(row);
    });
    if (errors.length > 0) {
      setCsvReport(`Không nhập gì (không nhập nửa chừng). Lỗi:\n${errors.join('\n')}`);
      return;
    }
    for (const row of rows) {
      const num = (v: string): number | null => (v === '' ? null : Number(v) || null);
      await supabase.from('dishes').insert({
        name: row.name, category: row.category || 'mon-gia-dinh', calories: num(row.calories),
        carbs: num(row.carbs), protein: num(row.protein), fat: num(row.fat), fiber: num(row.fiber),
        gi: num(row.gi), source: row.source || null, approved: false, created_by: props.profile?.id,
      });
    }
    await supabase.rpc('bump_bank_version');
    setCsvReport(`Đã nhập ${rows.length} món (trạng thái nháp, chờ chuyên gia duyệt).`);
    props.onReload();
  };

  const handleZip = async (file: File): Promise<void> => {
    if (!rightsAck) { setZipReport('Hãy xác nhận bạn có quyền sử dụng ảnh trước khi tải lên.'); return; }
    try {
      const zip = await JSZip.loadAsync(file);
      let attached = 0; let skipped = 0; const reasons: string[] = [];
      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const base = entry.name.split('/').pop() ?? entry.name;
        const code = base.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
        const dish = props.dishes.find((d: Dish) => (d.code ?? '').toLowerCase() === code || d.id === code);
        if (!dish) { skipped += 1; reasons.push(`${base}: không khớp mã món`); continue; }
        const blob = await entry.async('blob');
        if (blob.size > 1.4e6) { skipped += 1; reasons.push(`${base}: quá 1,4 MB`); continue; }
        const path = `${dish.id}/${Date.now()}-${base}`;
        const up = await supabase.storage.from('dish-photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) { skipped += 1; reasons.push(`${base}: ${up.error.message}`); continue; }
        await supabase.from('dish_photos').insert({ dish_id: dish.id, path, uploaded_by: props.profile?.id });
        attached += 1;
      }
      setZipReport(`Gắn ${attached} ảnh, bỏ qua ${skipped} tệp.${reasons.length ? ` Lý do:\n${reasons.slice(0, 5).join('\n')}` : ''}`);
      props.onReload();
    } catch {
      setZipReport('Không đọc được tệp zip.');
    }
  };

  const exportXlsx = async (): Promise<void> => {
    const rows = props.participants.map((p) => ({
      study_id: p.research_code ?? '',
      group: p.study_group,
      joined: p.created_at.slice(0, 10),
      meals_logged: p.diaries,
      plan_entries: p.plan_entries,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Nguoi tham gia');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Chú giải'], ['Phiên bản ngân hàng món', props.bankVersion],
      ['Quy tắc', 'Thiếu dữ liệu để ô trống, không ghi 0. Mã nghiên cứu là giả danh, không ẩn danh hoàn toàn.'],
    ]), 'Chu giải');
    XLSX.writeFile(wb, `bua-lanh-nghien-cuu-v${props.bankVersion}.xlsx`);
  };

  const createAccount = async (): Promise<void> => {
    setAccBusy(true);
    setAccResult(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setAccResult('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'); return; }
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-ops`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'create_account', email: accEmail, password: accPass, role: accRole, group: accGroup }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setAccResult(body?.error ?? 'Không tạo được tài khoản. Hãy thử lại.');
        return;
      }
      if (accRole === 'admin') {
        setAccResult(`Đã tạo tài khoản quản trị: ${accEmail}`);
      } else {
        setAccResult(`Đã tạo tài khoản người bệnh: ${accEmail} · Nhóm ${body?.group === 'control' ? 'Đối chứng' : 'Can thiệp'} · Mã nghiên cứu ${body?.research_code ?? '—'}`);
      }
      setAccEmail('');
      setAccPass('');
      props.onReload();
    } finally {
      setAccBusy(false);
    }
  };

  const deleteParticipant = async (): Promise<void> => {
    const code = delCode.trim().toUpperCase();
    if (!code) return;
    const confirmed = window.confirm(
      `Xóa vĩnh viễn người tham gia có mã ${code}?\n\n` +
      'Toàn bộ dữ liệu của người này (hồ sơ, nhật ký bữa ăn, thực đơn, lịch nhắc, bảng hỏi) sẽ bị xóa và KHÔNG THỂ khôi phục. ' +
      'Mã mời của người này sẽ được trả về trạng thái còn trống.',
    );
    if (!confirmed) return;
    setDelBusy(true);
    setDelResult(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setDelResult('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'); return; }
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-ops`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'delete_participant', code }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setDelResult(body?.error ?? 'Không xóa được. Hãy thử lại.');
        return;
      }
      setDelResult(`Đã xóa người tham gia ${body?.research_code ?? code}.`);
      setDelCode('');
      props.onReload();
    } finally {
      setDelBusy(false);
    }
  };

  const freeInvites = props.invites.filter((i: Invite) => !i.used_at);
  const usedInvites = props.invites.filter((i: Invite) => i.used_at);
  const freeByGroup = (group: 'intervention' | 'control'): number =>
    freeInvites.filter((i: Invite) => i.study_group === group).length;

  const loadMedRules = (): void => {
    void fetchMedicationRules().then(setMedRules);
  };

  const addMedRule = async (): Promise<void> => {
    if (!newRule.drug_group.trim() || !newRule.rule_text.trim()) return;
    await supabase.from('medication_rules').insert({
      drug_group: newRule.drug_group.trim(),
      rule_text: newRule.rule_text.trim(),
      severity: newRule.severity,
      source: newRule.source.trim() || null,
      approved: false,
    });
    setNewRule({ drug_group: '', rule_text: '', severity: 'info', source: '' });
    loadMedRules();
  };

  const setMedRuleApproved = async (rule: MedicationRule, approved: boolean): Promise<void> => {
    await supabase.from('medication_rules').update({ approved }).eq('id', rule.id);
    loadMedRules();
  };

  const deleteMedRule = async (rule: MedicationRule): Promise<void> => {
    await supabase.from('medication_rules').delete().eq('id', rule.id);
    loadMedRules();
  };

  const copyAllFree = (): void => {
    const text = freeInvites
      .map((i: Invite) => `${i.code}\t${i.study_group === 'intervention' ? 'Can thiệp' : 'Đối chứng'}`)
      .join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1600);
    });
  };

  const exportInvitesXlsx = (): void => {
    const rows = props.invites.map((i: Invite) => ({
      ma_moi: i.code,
      nhom: i.study_group === 'intervention' ? 'Can thiệp' : 'Đối chứng',
      trang_thai: i.used_at ? 'Đã dùng' : 'Còn trống',
      ngay_dung: i.used_at ? i.used_at.slice(0, 10) : '',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Ma moi');
    XLSX.writeFile(wb, 'bua-lanh-danh-sach-ma-moi.xlsx');
  };

  const loadReviews = (): void => {
    void supabase
      .from('plan_reviews')
      .select('id, user_id, plan_date, payload, status, note, created_at')
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setReviews((data ?? []) as PlanReviewRow[]));
  };

  useEffect(() => { loadReviews(); }, []);

  useEffect(() => {
    void supabase.rpc('admin_group_trends').then(({ data }) => setTrends((data ?? []) as TrendRow[]));
  }, []);

  const loadPwRequests = (): void => {
    void supabase
      .from('password_reset_requests')
      .select('id, email, created_at')
      .is('handled_at', null)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setPwRequests((data ?? []) as { id: string; email: string; created_at: string }[]));
  };

  useEffect(() => { loadPwRequests(); }, []);

  const loadAccounts = (): void => {
    void supabase.rpc('admin_list_accounts').then(({ data }) => setAccounts((data ?? []) as AccountRow[]));
  };

  useEffect(() => { loadAccounts(); }, []);

  useEffect(() => { if (tab === 'aisetup') loadAiStatus(); }, [tab]);

  const loadAiStatus = (): void => {
    void supabase.rpc('admin_get_ai_key').then(({ data }) => {
      const s = (data ?? null) as { configured: boolean; masked: string | null; updated_at: string | null; model: string | null } | null;
      setAiStatus(s);
      setAiModel(s?.model ?? '');
    });
  };

  const saveAiKey = async (): Promise<void> => {
    setAiBusy(true);
    setAiResult(null);
    const { error } = await supabase.rpc('admin_set_ai_key', { p_key: aiKey.trim(), p_model: aiModel.trim() || null });
    setAiBusy(false);
    if (error) {
      setAiResult('Không lưu được khóa. Kiểm tra khóa có tối thiểu 20 ký tự và thử lại.');
      return;
    }
    setAiKey('');
    setAiResult('Đã lưu khóa. Quét bữa ăn sẽ dùng AI thật ngay (không cần triển khai lại).');
    loadAiStatus();
  };

  const clearAiKey = async (): Promise<void> => {
    if (!window.confirm('Xóa khóa AI đã lưu? Quét bữa ăn sẽ quay về bản mô phỏng (hoặc dùng secret môi trường nếu có).')) return;
    setAiBusy(true);
    const { error } = await supabase.rpc('admin_clear_ai_key');
    setAiBusy(false);
    setAiResult(error ? 'Không xóa được khóa. Hãy thử lại.' : 'Đã xóa khóa.');
    loadAiStatus();
  };

  const setAccountBan = async (acc: AccountRow, ban: boolean): Promise<void> => {
    const confirmed = window.confirm(
      ban
        ? `Khóa tài khoản ${acc.email ?? acc.research_code ?? acc.id}? Người dùng sẽ không đăng nhập được cho đến khi được mở khóa. Dữ liệu không bị xóa.`
        : `Mở khóa tài khoản ${acc.email ?? acc.research_code ?? acc.id}? Người dùng có thể đăng nhập lại bình thường.`,
    );
    if (!confirmed) return;
    setBanBusy(acc.id);
    setBanResult(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setBanResult('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'); return; }
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-ops`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ban_user', user_id: acc.id, ban }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) { setBanResult(body?.error ?? 'Không khóa/mở khóa được. Hãy thử lại.'); return; }
      setBanResult(ban ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
      loadAccounts();
    } finally {
      setBanBusy(null);
    }
  };

  const filteredAccounts = accounts
    .filter((a) => (accFilter === 'all' ? true
      : accFilter === 'banned' ? a.banned
      : a.role === accFilter))
    .filter((a) => (groupFilter === 'all' ? true
      : groupFilter === 'ungrouped' ? a.study_group !== 'intervention' && a.study_group !== 'control'
      : a.study_group === groupFilter))
    .filter((a) => (accSearch.trim() ? `${a.email ?? ''} ${a.display_name} ${a.research_code ?? ''}`.toLowerCase().includes(accSearch.trim().toLowerCase()) : true))
    .filter((a) => {
      const day = a.created_at.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    });

  const issueTempPassword = async (email: string, id: string): Promise<void> => {
    setPwResult(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { setPwResult('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'); return; }
      const { data: found } = await supabase.rpc('admin_find_user_by_email', { p_email: email });
      const userId = (found as { id?: string }[] | null)?.[0]?.id;
      if (!userId) { setPwResult(`Không tìm thấy tài khoản với email ${email}. Hãy kiểm tra lại.`); return; }
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-ops`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'temp_password', user_id: userId }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.temp) { setPwResult(body?.error ?? 'Không cấp được mật khẩu tạm.'); return; }
      await supabase.from('password_reset_requests').update({ handled_at: new Date().toISOString() }).eq('id', id);
      setPwResult(
        body.emailed
          ? `Đã gửi email mật khẩu tạm cho ${email}. (Dự phòng nếu người dùng không nhận được: ${body.temp} — chỉ hiện lần này.)`
          : `Mật khẩu tạm cho ${email}: ${body.temp} — gửi người dùng qua email/SMS và yêu cầu đổi ngay khi đăng nhập. (Để tự động gửi email, thêm khóa RESEND_API_KEY theo tài liệu bàn giao.)`,
      );
      loadPwRequests();
    } finally { /* noop */ }
  };

  const trendWeeks: { week: string; intervention?: TrendRow; control?: TrendRow }[] = (
    [...new Set(trends.map((t) => t.week_start))].sort().map((wk) => ({
      week: wk,
      intervention: trends.find((t) => t.week_start === wk && t.study_group === 'intervention'),
      control: trends.find((t) => t.week_start === wk && t.study_group === 'control'),
    }))
  );
  const adherencePct = (r?: TrendRow): number | null =>
    r && r.participants > 0 ? Math.round((r.active_users / r.participants) * 100) : null;
  const sugarSharePct = (r?: TrendRow): number | null =>
    r && r.high_sugar_share != null ? Math.round(r.high_sugar_share * 100) : null;

  const exportTrendsXlsx = (): void => {
    const rows = trends.map((t) => ({
      tuan_bat_dau: t.week_start,
      nhom: t.study_group === 'intervention' ? 'Can thiep' : 'Doi chung',
      so_nguoi: t.participants,
      nguoi_ghi_nhat_ky: t.active_users,
      tuan_thu_phan_tram: adherencePct(t) ?? '',
      bua_da_ghi: t.logged_meals,
      kcal_tb_moi_bua: t.avg_kcal != null ? Math.round(Number(t.avg_kcal)) : '',
      carb_tb_g: t.avg_carbs != null ? Math.round(Number(t.avg_carbs)) : '',
      beo_tb_g: t.avg_fat != null ? Math.round(Number(t.avg_fat)) : '',
      xo_tb_g: t.avg_fiber != null ? Math.round(Number(t.avg_fiber)) : '',
      phan_bua_tren_60g_carb: sugarSharePct(t) ?? '',
      can_nang_tb_kg: t.avg_weight != null ? Number(Number(t.avg_weight).toFixed(1)) : '',
      hba1c_nen_tb: t.avg_hba1c != null ? Number(Number(t.avg_hba1c).toFixed(1)) : '',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Xu huong nhom');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Chú giải báo cáo xu hướng nhóm'],
      ['Nguồn: tổng hợp máy chủ theo nhóm, không chứa dữ liệu cá nhân.'],
      ['Tuân thủ: phần trăm người trong nhóm có ghi ít nhất 1 bữa trong tuần.'],
      ['Đường huyết: nghiên cứu chưa đo đường huyết trực tiếp — chỉ báo thay thế là tỷ lệ bữa nhiều carb (>60 g) và HbA1c nền tự khai.'],
      ['Ô bỏ trống = chưa có dữ liệu (không ghi 0).'],
      ['Lưu ý: giám sát quy trình, chưa phải kết quả nghiên cứu; chưa qua chuyên gia thẩm định.'],
    ]), 'Chu giai');
    XLSX.writeFile(wb, 'bua-lanh-xu-huong-nhom.xlsx');
  };

  const setReviewStatus = async (review: PlanReviewRow, status: 'approved' | 'changes_requested'): Promise<void> => {
    await supabase
      .from('plan_reviews')
      .update({ status, note: reviewNote[review.id]?.trim() || null, reviewed_at: new Date().toISOString() })
      .eq('id', review.id);
    setReviewNote({ ...reviewNote, [review.id]: '' });
    loadReviews();
  };

  const fetchHandover = async (): Promise<string | null> => {
    try {
      const res = await fetch('/docs/BAN-GIAO-IT.md');
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  };

  const downloadHandover = async (): Promise<void> => {
    setHandoverBusy(true);
    const text = handoverText ?? await fetchHandover();
    if (text) {
      setHandoverText(text);
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'BAN-GIAO-IT.md';
      link.click();
      URL.revokeObjectURL(url);
    } else {
      window.open('/docs/BAN-GIAO-IT.md', '_blank');
    }
    setHandoverBusy(false);
  };

  const showHandover = async (): Promise<void> => {
    if (handoverText) { setHandoverText(null); return; }
    setHandoverBusy(true);
    const text = await fetchHandover();
    setHandoverText(text ?? 'Không tải được tài liệu. Hãy thử nút tải về.');
    setHandoverBusy(false);
  };

  return (
    <div className="app-shell admin-shell">
      <aside className={`sidebar admin-sidebar ${navOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-block">
          <div className="brand-mark admin-mark"><Database size={22} strokeWidth={2.5} /></div>
          <div>
            <p className="brand-name">Bữa Lành Admin</p>
            <p className="brand-subtitle">Quản lý dữ liệu nghiên cứu</p>
          </div>
          <button className="icon-plain mobile-only sidebar-close" onClick={() => setNavOpen(false)} aria-label="Đóng menu"><X size={18} /></button>
        </div>
        <nav className="main-nav">
          {([
            ['overview', 'Tổng quan'],
            ['accounts', 'Tài khoản'],
            ['dishes', 'Ngân hàng món ăn'],
            ['photos', 'Ảnh món ăn'],
            ['research', 'Nghiên cứu & xuất dữ liệu'],
            ['medrules', 'Quy tắc thuốc – thực phẩm'],
            ['aisetup', 'Cấu hình AI'],
          ] as [AdminTab, string][]).map(([key, label]) => (
            <button key={key} className={`nav-item ${tab === key ? 'nav-item-active' : ''}`} onClick={() => { setTab(key); setNavOpen(false); }}>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="settings-link" onClick={props.onSignOut}><LogOut size={18} /> Đăng xuất</button>
        </div>
      </aside>

      <main className="main-content">
        <button
          className="menu-trigger mobile-only"
          onClick={() => setNavOpen(true)}
          aria-label={navOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={navOpen}
        >
          {navOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        {navOpen && <button className="sidebar-backdrop mobile-only" onClick={() => setNavOpen(false)} aria-label="Đóng menu" />}
        <div className="page-wrap">
          {tab === 'overview' && (
            <div className="page-stack">
              <header className="page-head"><h1>Tổng quan</h1></header>
              <section className="metric-grid">
                <div className="metric-card card-soft"><div className="metric-copy"><span>Người tham gia</span><strong>{props.participants.length}</strong></div></div>
                <div className="metric-card card-soft"><div className="metric-copy"><span>Nhóm can thiệp</span><strong>{props.participants.filter((p) => p.study_group === 'intervention').length}</strong></div></div>
                <div className="metric-card card-soft"><div className="metric-copy"><span>Nhóm đối chứng</span><strong>{props.participants.filter((p) => p.study_group === 'control').length}</strong></div></div>
                <div className="metric-card card-soft"><div className="metric-copy"><span>Món đã duyệt</span><strong>{props.dishes.filter((d: Dish) => d.approved).length}</strong></div></div>
                <div className="metric-card card-soft"><div className="metric-copy"><span>Món nháp</span><strong>{props.dishes.filter((d: Dish) => !d.approved && !d.retired).length}</strong></div></div>
                <div className="metric-card card-soft"><div className="metric-copy"><span>Phiên bản ngân hàng</span><strong>v{props.bankVersion}</strong></div></div>
              </section>
            </div>
          )}

          {tab === 'accounts' && (
            <div className="page-stack">
              <header className="page-head"><h1>Quản lý tài khoản</h1><p>Danh sách mọi tài khoản (người bệnh và quản trị viên). Khóa/mở khóa chỉ chặn đăng nhập — dữ liệu nghiên cứu không bị xóa.</p></header>
              <section className="card-soft">
                <div className="invite-toolbar">
                  <input value={accSearch} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAccSearch(e.target.value)} placeholder="Tìm theo email, tên hoặc mã nghiên cứu…" />
                </div>
                <div className="invite-filter">
                  <button className={accFilter === 'all' ? 'active' : ''} onClick={() => setAccFilter('all')}>Tất cả ({accounts.length})</button>
                  <button className={accFilter === 'patient' ? 'active' : ''} onClick={() => setAccFilter('patient')}>
                    Người bệnh ({accounts.filter((a) => a.role === 'patient').length})
                  </button>
                  <button className={accFilter === 'admin' ? 'active' : ''} onClick={() => setAccFilter('admin')}>
                    Quản trị ({accounts.filter((a) => a.role === 'admin').length})
                  </button>
                  <button className={accFilter === 'banned' ? 'active' : ''} onClick={() => setAccFilter('banned')}>
                    Đang khóa ({accounts.filter((a) => a.banned).length})
                  </button>
                </div>
                <div className="invite-filter">
                  <button className={groupFilter === 'all' ? 'active' : ''} onClick={() => setGroupFilter('all')}>Mọi nhóm</button>
                  <button className={groupFilter === 'intervention' ? 'active' : ''} onClick={() => setGroupFilter('intervention')}>
                    Nhóm can thiệp ({accounts.filter((a) => a.study_group === 'intervention').length})
                  </button>
                  <button className={groupFilter === 'control' ? 'active' : ''} onClick={() => setGroupFilter('control')}>
                    Nhóm đối chứng ({accounts.filter((a) => a.study_group === 'control').length})
                  </button>
                  <button className={groupFilter === 'ungrouped' ? 'active' : ''} onClick={() => setGroupFilter('ungrouped')}>
                    Chưa gán nhóm ({accounts.filter((a) => a.study_group !== 'intervention' && a.study_group !== 'control').length})
                  </button>
                </div>
                <div className="invite-filter date-filter-row">
                  <label className="field date-filter-field"><span>Từ ngày</span>
                    <input type="date" value={dateFrom} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDateFrom(e.target.value)} /></label>
                  <label className="field date-filter-field"><span>Đến ngày</span>
                    <input type="date" value={dateTo} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDateTo(e.target.value)} /></label>
                  {(dateFrom || dateTo) && (
                    <button className="ghost-button small" onClick={() => { setDateFrom(''); setDateTo(''); }}>
                      Bỏ lọc ngày ({filteredAccounts.length} kết quả)
                    </button>
                  )}
                </div>
                {filteredAccounts.length === 0 && <p className="empty-note">Không có tài khoản nào khớp.</p>}
                {filteredAccounts.length > 0 && (
                  <div className="invite-table trend-table">
                    <table>
                      <thead><tr><th>Email</th><th>Tên</th><th>Vai trò</th><th>Nhóm</th><th>Mã nghiên cứu</th><th>Trạng thái</th><th></th></tr></thead>
                      <tbody>
                        {filteredAccounts.map((a) => (
                          <tr key={a.id} className={a.banned ? 'row-used' : ''}>
                            <td>{a.email ?? '—'}</td>
                            <td>{a.display_name || '—'}</td>
                            <td>{a.role === 'admin' ? 'Quản trị' : 'Người bệnh'}</td>
                            <td>{a.study_group === 'intervention' ? 'Can thiệp' : a.study_group === 'control' ? 'Đối chứng' : '—'}</td>
                            <td>{a.research_code ? <span className="code-chip plain">{a.research_code}</span> : '—'}</td>
                            <td>{a.banned ? <span className="pill pill-warn">Đang khóa</span> : <span className="pill pill-ok">Hoạt động</span>}</td>
                            <td className="row-actions">
                              {a.banned
                                ? <button onClick={() => void setAccountBan(a, false)} disabled={banBusy === a.id}>Mở khóa</button>
                                : <button onClick={() => void setAccountBan(a, true)} disabled={banBusy === a.id}>Khóa</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {banResult && <p className="ok-note">{banResult}</p>}
                <p className="empty-note">Khóa tài khoản không xóa dữ liệu nghiên cứu — người dùng chỉ không đăng nhập được. Để xóa vĩnh viễn người tham gia kèm toàn bộ dữ liệu, dùng mục "Xóa người tham gia" ở tab Nghiên cứu.</p>
              </section>
            </div>
          )}

          {tab === 'dishes' && (
            <div className="page-stack">
              <header className="page-head"><h1>Ngân hàng món ăn</h1><p>Thêm, sửa, duyệt món. Mọi thay đổi đều ghi vào lịch sử phiên bản.</p></header>
              <section className="card-soft">
                <h3>Nhập CSV</h3>
                <p className="empty-note">Cột: name, category, calories, carbs, protein, fat, fiber, gi, source. Lỗi sẽ báo theo dòng, không nhập nửa chừng.</p>
                <input type="file" accept=".csv" onChange={(e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) parseCsv(f); }} />
                {csvReport && <pre className="report-box">{csvReport}</pre>}
              </section>
              <button className="primary-button" onClick={() => setEditing({ name: '', category: 'mon-gia-dinh' })}>Thêm món mới</button>
              <div className="dish-table card-soft">
                <table>
                  <thead><tr><th>Mã</th><th>Tên món</th><th>Nhóm</th><th>kcal</th><th>Trạng thái</th><th></th></tr></thead>
                  <tbody>
                    {props.dishes.map((d) => (
                      <tr key={d.id}>
                        <td>{d.code ?? '—'}</td>
                        <td>{d.name}</td>
                        <td>{CATEGORY_LABEL[d.category] ?? d.category}</td>
                        <td>{d.calories ?? ''}</td>
                        <td>{d.retired ? 'Ngừng dùng' : d.approved ? 'Đã duyệt' : 'Nháp'}</td>
                        <td className="row-actions">
                          <button onClick={() => setEditing({ ...d })}>Sửa</button>
                          <button onClick={() => duplicateDish(d)}>Nhân bản</button>
                          {!d.approved && <button onClick={() => approveDish(d, true)}><Check size={14} /> Duyệt</button>}
                          {d.approved && !d.retired && <button onClick={() => approveDish(d, false)}>Ngừng</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {props.dishes.some((d: Dish & { versions: DishVersion[] }) => d.versions.length > 0) && (
                <section className="card-soft">
                  <h3>Lịch sử phiên bản (gần đây)</h3>
                  <ul className="version-list">
                    {props.dishes.flatMap((d) => d.versions.map((v) => (
                      <li key={v.id}>{d.name} · v{v.version} · {v.action} · {new Date(v.changed_at).toLocaleString('vi-VN')}</li>
                    ))).slice(0, 20)}
                  </ul>
                </section>
              )}
            </div>
          )}

          {tab === 'photos' && (
            <div className="page-stack">
              <header className="page-head"><h1>Ảnh món ăn</h1><p>Tải nhiều ảnh cùng lúc. Tên tệp = mã món (không phân biệt hoa thường, bỏ đuôi).</p></header>
              <section className="card-soft">
                <div className="photo-progress">
                  <span>Món còn thiếu ảnh: {noPhoto.length} · Đã có ảnh: {photoProgress}</span>
                  <div className="water-bar"><span style={{ width: `${props.dishes.length ? ((props.dishes.length - noPhoto.length) / props.dishes.length) * 100 : 0}%` }} /></div>
                </div>
                <label className="check-row">
                  <input type="checkbox" checked={rightsAck} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRightsAck(e.target.checked)} />
                  <span>Tôi xác nhận có quyền sử dụng các ảnh tải lên này.</span>
                </label>
                <input type="file" accept="image/*" multiple className="multi-input" onChange={() => setZipReport('Dùng nút zip để tải hàng loạt; ảnh đơn tải trực tiếp từng món khi sửa món.')} />
                <input ref={zipRef} type="file" accept=".zip" onChange={(e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) handleZip(f); }} />
                <button className="ghost-button" onClick={() => zipRef.current?.click()}><Upload size={17} /> Tải tệp zip chứa ảnh</button>
                {zipReport && <pre className="report-box">{zipReport}</pre>}
                {noPhoto.length > 0 && (
                  <div>
                    <h3><ImageIcon size={16} /> Món tiếp theo còn thiếu ảnh</h3>
                    <p>{noPhoto[0].code ?? '—'} · {noPhoto[0].name}</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'research' && (
            <div className="page-stack">
              <header className="page-head"><h1>Nghiên cứu & xuất dữ liệu</h1><p>Bản xuất không chứa họ tên, liên hệ hay ảnh. Thiếu dữ liệu để ô trống.</p></header>
              <button className="primary-button" onClick={exportXlsx}><Download size={18} /> Xuất .xlsx (kèm phiên bản ngân hàng món v{props.bankVersion})</button>
              <section className="card-soft">
                <h3><ClipboardList size={17} /> Thống kê mã mời</h3>
                <div className="metric-grid invite-stats">
                  <div className="metric-card card-soft"><div className="metric-copy"><span>Tổng số mã</span><strong>{props.invites.length}</strong></div></div>
                  <div className="metric-card card-soft"><div className="metric-copy"><span>Còn trống</span><strong>{freeInvites.length}</strong></div></div>
                  <div className="metric-card card-soft"><div className="metric-copy"><span>Đã dùng</span><strong>{usedInvites.length}</strong></div></div>
                  <div className="metric-card card-soft"><div className="metric-copy"><span>Trống · Can thiệp</span><strong>{freeByGroup('intervention')}</strong></div></div>
                  <div className="metric-card card-soft"><div className="metric-copy"><span>Trống · Đối chứng</span><strong>{freeByGroup('control')}</strong></div></div>
                </div>
              </section>
              <section className="card-soft">
                <h3>Tạo mã mời</h3>
                <p className="empty-note">Không giới hạn số mã — chỉ tạo khi cần, đã dùng mã thì trả về trống để tái sử dụng. Nhóm được chọn khi tạo mã.</p>
                <div className="field-grid">
                  <label className="field"><span>Số lượng</span>
                    <input type="number" min="1" max="200" value={inviteCount}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInviteCount(Number(e.target.value))} /></label>
                  <label className="field"><span>Nhóm</span>
                    <select value={inviteGroup} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setInviteGroup(e.target.value as 'intervention' | 'control')}>
                      <option value="intervention">Nhóm can thiệp</option>
                      <option value="control">Nhóm đối chứng</option>
                    </select></label>
                </div>
                <button className="ghost-button" onClick={createInvites} disabled={inviteBusy}>
                  {inviteBusy ? 'Đang tạo…' : 'Tạo mã mời'}
                </button>
                {newCodes.length > 0 && (
                  <div>
                    <p className="ok-note">Đã tạo {newCodes.length} mã. Bấm vào một mã để sao chép, rồi gửi người bệnh qua kênh riêng:</p>
                    <ul className="code-chip-list">
                      {newCodes.map((code: string) => (
                        <li key={code}>
                          <button className="code-chip" onClick={() => copyCode(code)}>
                            {copiedCode === code ? <Check size={14} /> : <Copy size={14} />}
                            {code}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
              <section className="card-soft">
                <div className="invite-head">
                  <h3>Mã mời đã tạo</h3>
                  <div className="invite-toolbar">
                    <button className="ghost-button small" onClick={copyAllFree} disabled={freeInvites.length === 0}>
                      {copiedAll ? <><Check size={15} /> Đã chép {freeInvites.length} mã</> : <><Copy size={15} /> Chép tất cả mã còn trống</>}
                    </button>
                    <button className="ghost-button small" onClick={exportInvitesXlsx} disabled={props.invites.length === 0}>
                      <Download size={15} /> Xuất danh sách .xlsx
                    </button>
                  </div>
                </div>
                <div className="invite-filter">
                  <button className={inviteFilter === 'all' ? 'active' : ''} onClick={() => setInviteFilter('all')}>Tất cả ({props.invites.length})</button>
                  <button className={inviteFilter === 'free' ? 'active' : ''} onClick={() => setInviteFilter('free')}>
                    Còn trống ({props.invites.filter((i: Invite) => !i.used_at).length})
                  </button>
                  <button className={inviteFilter === 'used' ? 'active' : ''} onClick={() => setInviteFilter('used')}>
                    Đã dùng ({props.invites.filter((i: Invite) => i.used_at).length})
                  </button>
                </div>
                {props.invites.length === 0 && <p className="empty-note">Chưa có mã mời.</p>}
                <div className="invite-table">
                  <table>
                    <thead><tr><th>Mã</th><th>Nhóm</th><th>Trạng thái</th><th></th></tr></thead>                    <tbody>
                      {props.invites
                        .filter((inv: Invite) => inviteFilter === 'all'
                          || (inviteFilter === 'free' && !inv.used_at)
                          || (inviteFilter === 'used' && inv.used_at))
                        .map((inv: Invite) => (
                          <tr key={inv.id} className={inv.used_at ? 'row-used' : ''}>
                            <td><span className="code-chip plain">{inv.code}</span></td>
                            <td>{inv.study_group === 'intervention' ? 'Can thiệp' : 'Đối chứng'}</td>
                            <td>{inv.used_at
                              ? <span className="pill pill-muted">Đã dùng</span>
                              : <span className="pill pill-ok">Còn trống</span>}</td>
                            <td className="row-actions">
                              {!inv.used_at && (
                                <button onClick={() => copyCode(inv.code)}>
                                  {copiedCode === inv.code ? <><Check size={14} /> Đã chép</> : <><Copy size={14} /> Sao chép</>}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <p className="warn-note"><ShieldAlert size={14} /> Nhóm được gán khi tạo mã. Để đúng đề cương RCT, hãy bám theo trình tự ngẫu nhiên hóa do nhóm nghiên cứu thiết lập.</p>
              </section>
              <section className="card-soft">
                <h3><UserPlus size={17} /> Tạo tài khoản trực tiếp (dành để thử nghiệm)</h3>
                <p className="empty-note">Tạo nhanh tài khoản quản trị hoặc người bệnh mà không cần mã mời (người bệnh vẫn được gán mã nghiên cứu từ một mã mời còn trống). Dùng cho kiểm tra tính năng; người bệnh thật nên tự đăng ký bằng mã mời.</p>
                <div className="field-grid">
                  <label className="field"><span>Email</span>
                    <input type="email" value={accEmail} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAccEmail(e.target.value)} placeholder="ten@email.com" /></label>
                  <label className="field"><span>Mật khẩu (tối thiểu 8 ký tự)</span>
                    <input type="text" value={accPass} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAccPass(e.target.value)} placeholder="Ít nhất 8 ký tự" /></label>
                  <label className="field"><span>Vai trò</span>
                    <select value={accRole} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setAccRole(e.target.value as 'admin' | 'patient')}>
                      <option value="patient">Người bệnh</option>
                      <option value="admin">Quản trị viên</option>
                    </select></label>
                  {accRole === 'patient' && (
                    <label className="field"><span>Nhóm</span>
                      <select value={accGroup} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setAccGroup(e.target.value as 'intervention' | 'control')}>
                        <option value="intervention">Nhóm can thiệp</option>
                        <option value="control">Nhóm đối chứng</option>
                      </select></label>
                  )}
                </div>
                <button className="ghost-button" onClick={createAccount} disabled={accBusy || !accEmail || accPass.length < 8}>
                  {accBusy ? 'Đang tạo…' : 'Tạo tài khoản'}
                </button>
                {accResult && <p className={accResult.startsWith('Đã tạo') ? 'ok-note' : 'form-error'}>{accResult}</p>}
              </section>
              <section className="card-soft">
                <h3><TrendingUp size={17} /> Theo dõi xu hướng theo nhóm (12 tuần gần nhất)</h3>
                <p className="empty-note">So sánh nhóm can thiệp và nhóm đối chứng theo tuần: mức độ tuân thủ ghi nhật ký, năng lượng và chất bột đường trung bình mỗi bữa đã ghi, cùng các chỉ số nền (cân nặng tự khai, HbA1c ban đầu). Số liệu <strong>chưa phải kết quả nghiên cứu</strong> — đây là màn hình giám sát quy trình, chưa qua phân tích thống kê và chưa do chuyên gia thẩm định. Ô "—" nghĩa là chưa có dữ liệu.</p>
                {trends.length === 0 && <p className="empty-note">Chưa có dữ liệu để tổng hợp.</p>}
                {trends.length > 0 && (
                  <div className="invite-toolbar">
                    <button className="ghost-button small" onClick={exportTrendsXlsx}>
                      <Download size={15} /> Xuất báo cáo xu hướng (.xlsx)
                    </button>
                  </div>
                )}
                {trends.length > 0 && (
                  <div className="trend-charts">
                    <div className="trend-chart-card">
                      <h4><BarChart3 size={15} /> Tỷ lệ tuân thủ ghi nhật ký (% người trong nhóm)</h4>
                      <div className="grouped-chart" role="img" aria-label="Biểu đồ tỷ lệ tuân thủ ghi nhật ký theo nhóm">
                        {trendWeeks.map((w) => {
                          const a = adherencePct(w.intervention);
                          const c = adherencePct(w.control);
                          return (
                            <div key={w.week} className="grouped-col" title={`Can thiệp: ${a ?? '—'}% · Đối chứng: ${c ?? '—'}%`}>
                              <div className="grouped-bars">
                                <span className="bar bar-int" style={{ height: `${a ?? 0}%` }} />
                                <span className="bar bar-ctl" style={{ height: `${c ?? 0}%` }} />
                              </div>
                              <small>{new Date(`${w.week}T00:00:00`).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</small>
                            </div>
                          );
                        })}
                      </div>
                      <div className="chart-legend">
                        <span><i className="lg-int" /> Can thiệp</span>
                        <span><i className="lg-ctl" /> Đối chứng</span>
                      </div>
                    </div>
                    <div className="trend-chart-card">
                      <h4><BarChart3 size={15} /> Tỷ lệ bữa nhiều carb &gt;60 g — chỉ báo đường huyết thay thế</h4>
                      <div className="grouped-chart" role="img" aria-label="Biểu đồ tỷ lệ bữa nhiều carb theo nhóm">
                        {trendWeeks.map((w) => {
                          const a = sugarSharePct(w.intervention);
                          const c = sugarSharePct(w.control);
                          return (
                            <div key={w.week} className="grouped-col" title={`Can thiệp: ${a ?? '—'}% · Đối chứng: ${c ?? '—'}%`}>
                              <div className="grouped-bars">
                                <span className="bar bar-int" style={{ height: `${a ?? 0}%` }} />
                                <span className="bar bar-ctl" style={{ height: `${c ?? 0}%` }} />
                              </div>
                              <small>{new Date(`${w.week}T00:00:00`).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</small>
                            </div>
                          );
                        })}
                      </div>
                      <div className="chart-legend">
                        <span><i className="lg-int" /> Can thiệp</span>
                        <span><i className="lg-ctl" /> Đối chứng</span>
                      </div>
                      <p className="empty-note">Nghiên cứu chưa đo đường huyết trực tiếp — chỉ báo này tính từ bữa ăn đã ghi; HbA1c trong bảng dưới là số liệu nền.</p>
                    </div>
                  </div>
                )}
                {trends.length > 0 && (
                  <div className="invite-table trend-table">
                    <table>
                      <thead>
                        <tr>
                          <th rowSpan={2}>Tuần (bắt đầu)</th>
                          <th colSpan={4}>Tuân thủ</th>
                          <th colSpan={5}>Dinh dưỡng trung bình mỗi bữa đã ghi</th>
                          <th colSpan={3}>Chỉ số nền của nhóm</th>
                        </tr>
                        <tr>
                          <th>Nhóm</th>
                          <th>Người ghi</th>
                          <th>Bữa đã ghi</th>
                          <th>Bữa/người</th>
                          <th>kcal</th>
                          <th>Carb (g)</th>
                          <th>Béo (g)</th>
                          <th>Xơ (g)</th>
                          <th>Bữa nhiều carb &gt;60 g</th>
                          <th>Cân nặng TB (kg)</th>
                          <th>HbA1c nền TB (%)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trends.map((t) => {
                          const perUser = t.active_users > 0 ? (t.logged_meals / t.active_users).toFixed(1) : '—';
                          const sugar = t.high_sugar_share != null ? `${Math.round(t.high_sugar_share * 100)}%` : '—';
                          return (
                            <tr key={`${t.week_start}-${t.study_group}`}>
                              <td>{new Date(`${t.week_start}T00:00:00`).toLocaleDateString('vi-VN')}</td>
                              <td><span className={`pill ${t.study_group === 'intervention' ? 'pill-ok' : 'pill-muted'}`}>{t.study_group === 'intervention' ? 'Can thiệp' : 'Đối chứng'}</span></td>
                              <td>{t.active_users}/{t.participants}</td>
                              <td>{t.logged_meals}</td>
                              <td>{perUser}</td>
                              <td>{t.avg_kcal != null ? Math.round(t.avg_kcal) : '—'}</td>
                              <td>{t.avg_carbs != null ? Math.round(Number(t.avg_carbs)) : '—'}</td>
                              <td>{t.avg_fat != null ? Math.round(Number(t.avg_fat)) : '—'}</td>
                              <td>{t.avg_fiber != null ? Math.round(Number(t.avg_fiber)) : '—'}</td>
                              <td>{sugar}</td>
                              <td>{t.avg_weight != null ? Number(t.avg_weight).toFixed(1) : '—'}</td>
                              <td>{t.avg_hba1c != null ? Number(t.avg_hba1c).toFixed(1) : '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="empty-note">Cân nặng và HbA1c là số liệu nền tự khai tại hồ sơ (chưa có đo lại theo mốc tuần 0/4/8/12). Khi có dữ liệu đo lặp theo mốc, bảng sẽ được thay bằng so sánh theo mốc thời gian thật.</p>
              </section>
              <section className="card-soft">
                <h3><ShieldAlert size={17} /> Yêu cầu cấp lại mật khẩu</h3>
                <p className="empty-note">Người dùng bấm "Quên mật khẩu?" ở màn hình đăng nhập sẽ hiện ở đây. Bấm cấp mật khẩu tạm, rồi gửi mật khẩu đó cho họ qua email hoặc SMS. Người dùng sẽ bị bắt đổi mật khẩu mới ngay lần đăng nhập đầu.</p>
                {accounts.some((a) => a.email) && (
                  <label className="field"><span>Chọn nhanh email tài khoản đang có (tránh gõ nhầm):</span>
                    <select
                      value=""
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                        const acc = accounts.find((a) => a.email === e.target.value);
                        if (acc?.email) void issueTempPassword(acc.email, `direct-${acc.id}`);
                      }}
                    >
                      <option value="">— Chọn một tài khoản để cấp mật khẩu tạm ngay —</option>
                      {accounts.filter((a) => a.email != null).map((a) => (
                        <option key={a.id} value={a.email ?? ''}>
                          {a.email}{a.display_name ? ` · ${a.display_name}` : ''}{a.role === 'admin' ? ' · Quản trị' : ''}
                        </option>
                      ))}
                    </select></label>
                )}
                {pwRequests.length === 0 && <p className="empty-note">Không có yêu cầu nào đang chờ.</p>}
                {pwRequests.length > 0 && (
                  <ul className="med-rules-list">
                    {pwRequests.map((r) => (
                      <li key={r.id}>
                        <div className="med-rule-head">
                          <strong>{r.email}</strong>
                          <small>{new Date(r.created_at).toLocaleString('vi-VN')}</small>
                        </div>
                        <button className="ghost-button small" onClick={() => void issueTempPassword(r.email, r.id)}>
                          <Check size={14} /> Cấp mật khẩu tạm
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {pwResult && <p className={pwResult.startsWith('Mật khẩu tạm') ? 'ok-note' : 'form-error'}>{pwResult}</p>}
              </section>
              <section className="card-soft">
                <h3><Send size={17} /> Thực đơn người bệnh gửi duyệt</h3>
                <p className="empty-note">Người bệnh gửi thực đơn cá thể hóa lên để chuyên gia xem. Bấm xem chi tiết để mở danh sách món từng ngày, sau đó duyệt hoặc yêu cầu chỉnh sửa kèm ghi chú.</p>
                {reviews.length === 0 && <p className="empty-note">Chưa có thực đơn nào được gửi.</p>}
                <ul className="med-rules-list">
                  {reviews.map((r) => {
                    const dayCount = r.payload?.days?.length ?? 0;
                    const dishCount = (r.payload?.days ?? []).reduce((a, d) => a + (d.entries?.length ?? 0), 0);
                    const kcal = r.payload?.target?.kcal;
                    const firstDay = (r.payload?.days ?? [])[0];
                    const lines = (firstDay?.entries ?? []).map((e) => `${e.meal_type === 'breakfast' ? 'Sáng' : e.meal_type === 'lunch' ? 'Trưa' : e.meal_type === 'dinner' ? 'Tối' : 'Phụ'}: ${e.dish?.name ?? e.dish_name ?? '—'}`);
                    return (
                      <li key={r.id}>
                        <div className="med-rule-head">
                          <strong>{new Date(`${r.plan_date}T00:00:00`).toLocaleDateString('vi-VN')}</strong>
                          {r.status === 'pending'
                            ? <span className="pill pill-warn">Chờ duyệt</span>
                            : r.status === 'approved'
                              ? <span className="pill pill-ok">Đã duyệt</span>
                              : <span className="pill pill-muted">Yêu cầu chỉnh sửa</span>}
                        </div>
                        <p>{dayCount} ngày · {dishCount} món{kcal != null ? ` · mục tiêu ${kcal} kcal/ngày` : ''}</p>
                        {lines.length > 0 && <p>Ngày đầu: {lines.join(' · ')}</p>}
                        {r.note && <small>Ghi chú chuyên gia: {r.note}</small>}
                        {r.status === 'pending' && (
                          <div className="review-actions">
                            <label className="field"><span>Ghi chú gửi người bệnh (tùy chọn)</span>
                              <input value={reviewNote[r.id] ?? ''} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setReviewNote({ ...reviewNote, [r.id]: e.target.value })} placeholder="VD: giảm cơm bữa trưa còn 1 chén" /></label>
                            <div className="row-actions">
                              <button onClick={() => setReviewStatus(r, 'approved')}><Check size={14} /> Duyệt thực đơn</button>
                              <button onClick={() => setReviewStatus(r, 'changes_requested')}>Yêu cầu chỉnh sửa</button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
              <section className="card-soft">
                <h3><Trash2 size={17} /> Xóa người tham gia</h3>
                <p className="empty-note">Nhập mã nghiên cứu của người tham gia (dạng BL-XXXXXXXX — đây là mã cấp cho người bệnh sau khi kích hoạt mã mời, không phải mã mời) để xóa vĩnh viễn tài khoản và toàn bộ dữ liệu của họ. Dùng khi người bệnh rút khỏi nghiên cứu hoặc yêu cầu xóa dữ liệu. Thao tác không thể hoàn tác — hãy cân nhắc xuất dữ liệu nghiên cứu trước khi xóa.</p>
                {props.participants.length > 0 && (
                  <ul className="med-rules-list">
                    {props.participants.map((p) => (
                      <li key={p.research_code ?? 'none'}>
                        <div className="med-rule-head">
                          <strong><span className="code-chip plain">{p.research_code ?? '—'}</span></strong>
                          <span className="pill pill-muted">{p.study_group === 'control' ? 'Nhóm đối chứng' : 'Nhóm can thiệp'}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="invite-toolbar">
                  <input value={delCode} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDelCode(e.target.value)} placeholder="BL-XXXXXXXX" />
                  <button className="ghost-button" onClick={deleteParticipant} disabled={delBusy || !delCode.trim()}>
                    {delBusy ? 'Đang xóa…' : 'Xóa người tham gia'}
                  </button>
                </div>
                {delResult && <p className={delResult.startsWith('Đã xóa') ? 'ok-note' : 'form-error'}>{delResult}</p>}
              </section>
              <section className="card-soft">
                <h3><FileText size={17} /> Tài liệu bàn giao IT</h3>
                <p className="empty-note">Bản chi tiết: trạng thái hiện tại, việc còn lại, quy tắc cứng, sổ tay vận hành và hạn chế đã biết — để chuyển cho đội lập trình triển khai hoàn thiện.</p>
                <div className="invite-toolbar">
                  <button className="ghost-button" onClick={showHandover} disabled={handoverBusy}>
                    <FileText size={17} /> {handoverText ? 'Ẩn bản xem' : 'Xem ngay trong trang'}
                  </button>
                  <button className="ghost-button" onClick={downloadHandover} disabled={handoverBusy}>
                    <Download size={17} /> Tải bản bàn giao (BAN-GIAO-IT.md)
                  </button>
                </div>
                {handoverText && <pre className="doc-viewer">{handoverText}</pre>}
              </section>
            </div>
          )}

          {tab === 'medrules' && (
            <div className="page-stack">
              <header className="page-head"><h1>Quy tắc thuốc – thực phẩm</h1><p>Chỉ quy tắc đã duyệt mới hiện cho người bệnh. Không tự đặt ngưỡng lâm sàng khi chưa có chuyên gia thẩm định.</p></header>
              <section className="card-soft">
                <h3><Pill size={17} /> Thêm quy tắc mới</h3>
                <div className="field-grid">
                  <label className="field"><span>Nhóm thuốc</span>
                    <input value={newRule.drug_group} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewRule({ ...newRule, drug_group: e.target.value })} placeholder="VD: Sulfonylurea" /></label>
                  <label className="field"><span>Mức độ</span>
                    <select value={newRule.severity} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setNewRule({ ...newRule, severity: e.target.value as MedicationRule['severity'] })}>
                      <option value="info">Thông tin</option>
                      <option value="warn">Cảnh báo</option>
                      <option value="danger">Cảnh báo mạnh</option>
                    </select></label>
                  <label className="field"><span>Nguồn tham khảo</span>
                    <input value={newRule.source} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewRule({ ...newRule, source: e.target.value })} placeholder="VD: ADA 2026, Phần 9" /></label>
                </div>
                <label className="field"><span>Nội dung quy tắc</span>
                  <textarea value={newRule.rule_text} rows={3}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNewRule({ ...newRule, rule_text: e.target.value })}
                    placeholder="VD: Có nguy cơ hạ đường huyết khi bỏ bữa hoặc ăn muộn." /></label>
                <button className="ghost-button" onClick={addMedRule} disabled={!newRule.drug_group.trim() || !newRule.rule_text.trim()}>Thêm quy tắc (nháp)</button>
              </section>
              <section className="card-soft">
                <h3>Danh sách quy tắc</h3>
                {medRules.length === 0 && <p className="empty-note">Chưa có quy tắc nào. Bấm "Thêm quy tắc mới" để bắt đầu.</p>}
                {medRules.length > 0 && (
                  <ul className="med-rules-list">
                    {medRules.map((r) => (
                      <li key={r.id} className={`med-warn med-warn-${r.severity}`}>
                        <div className="med-rule-head">
                          <strong>{r.drug_group}</strong>
                          {r.approved
                            ? <span className="pill pill-ok">Đã duyệt</span>
                            : <span className="pill pill-warn">Nháp</span>}
                        </div>
                        <p>{r.rule_text}</p>
                        {r.source && <small>Nguồn: {r.source}</small>}
                        <div className="row-actions">
                          {!r.approved
                            ? <button onClick={() => setMedRuleApproved(r, true)}><Check size={14} /> Duyệt</button>
                            : <button onClick={() => setMedRuleApproved(r, false)}>Hạ về nháp</button>}
                          <button onClick={() => deleteMedRule(r)}>Xóa</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {tab === 'aisetup' && (
            <div className="page-stack">
              <header className="page-head"><h1>Cấu hình AI quét bữa ăn</h1><p>Khóa để bật nhận diện ảnh bữa ăn thật. Khóa được lưu an toàn trong cơ sở dữ liệu, không hiện đầy đủ cho bất kỳ ai — kể cả trang này.</p></header>
              <section className="card-soft">
                <h3><Bot size={17} /> Trạng thái kết nối</h3>
                {aiStatus == null && <p className="empty-note">Đang tải…</p>}
                {aiStatus != null && (
                  <div className="ai-status">
                    {aiStatus.configured
                      ? <p className="ok-note"><Check size={15} /> Đã cấu hình — quét bữa ăn đang dùng AI thật. Khóa đang dùng: {aiStatus.masked}
                        {aiStatus.updated_at && ` · cập nhật ${new Date(aiStatus.updated_at).toLocaleString('vi-VN')}`}</p>
                      : <p className="warn-note"><ShieldAlert size={15} /> Chưa có khóa AI — quét bữa ăn đang dùng bản mô phỏng để kiểm thử giao diện.</p>}
                    {aiStatus.model && <p className="empty-note">Mô hình AI: {aiStatus.model}</p>}
                  </div>
                )}
              </section>
              <section className="card-soft">
                <h3>Đặt khóa API</h3>
                <p className="empty-note">Khóa lấy từ console.anthropic.com (bắt đầu bằng sk-ant-) hoặc từ Google AI Studio (khóa Gemini, có gói miễn phí). Hệ thống tự nhận diện nhà cung cấp theo tiền tố khóa. Không cần triển khai lại sau khi lưu.</p>
                <label className="field"><span>Khóa API (Anthropic hoặc Gemini)</span>
                  <input type="password" value={aiKey} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAiKey(e.target.value)}
                    placeholder="Dán khóa mới vào đây (để trống nếu giữ nguyên khóa cũ)" autoComplete="new-password" /></label>
                <label className="field"><span>Mô hình (tùy chọn)</span>
                  <input value={aiModel} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAiModel(e.target.value)}
                    placeholder="Bỏ trống để dùng mặc định theo nhà cung cấp khóa" /></label>
                <div className="row-actions">
                  <button className="primary-button" onClick={saveAiKey} disabled={aiBusy || aiKey.trim().length < 20}>Lưu khóa</button>
                  {aiStatus?.configured && (
                    <button className="ghost-button" onClick={clearAiKey} disabled={aiBusy}>Xóa khóa</button>
                  )}
                </div>
                {aiResult && <p className="ok-note">{aiResult}</p>}
                <p className="empty-note">Mọi lần quét của người dùng sẽ tính phí vào tài khoản của nhà cung cấp khóa này (Anthropic trả phí theo lượt, Gemini có gói miễn phí). Nếu khóa hết hạn, quét sẽ báo lỗi dịch vụ cho người dùng.</p>
              </section>
            </div>
          )}
        </div>
      </main>

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="portion-modal" onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}>
            <div className="modal-body">
              <h2>{editing.id ? 'Sửa món' : 'Thêm món'}</h2>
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
                    <input type="number" min="0" value={editing[key]?.toString() ?? ''}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, [key]: e.target.value === '' ? null : Number(e.target.value) })} />
                  </label>
                ))}
              </div>
              <label className="field"><span>Nguồn số liệu</span>
                <input value={editing.source ?? ''} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing, source: e.target.value })} /></label>
              <p className="modal-intro">Ô bỏ trống = chưa có dữ liệu (không ghi 0).</p>
              <button className="primary-button" onClick={saveDish}>Lưu</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
