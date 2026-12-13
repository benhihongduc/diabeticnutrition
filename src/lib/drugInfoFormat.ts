// Định dạng hiển thị dữ liệu thuốc đọc từ Supabase (bảng nhom_thuoc_dtd + hoat_chat_dtd).
// Chưa biết trước tên cột nên bộ định dạng hoạt động theo cột có thật, KHÔNG tự đặt tên cột hay điền số liệu.
export type Row = Record<string, unknown>;

const HIDDEN = new Set(['id', 'created_at', 'updated_at', 'approved', 'created_by', 'approved_by', 'approved_at']);
const isHidden = (k: string): boolean => HIDDEN.has(k) || k.endsWith('_id');

export const prettyLabel = (key: string): string => {
  const s = key.replace(/_/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

// Giá trị thiếu hiển thị "Chưa có dữ liệu" (quy tắc dự án), không bỏ qua và không đổi thành 0.
export function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'Chưa có dữ liệu';
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  if (Array.isArray(v)) return v.length === 0 ? 'Chưa có dữ liệu' : v.map((x) => (typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x))).join(', ');
  if (typeof v === 'object') return Object.entries(v as Row).map(([k, x]) => `${prettyLabel(k)}: ${formatValue(x)}`).join('; ');
  return String(v);
}

export const visibleFields = (row: Row, skip: string[] = []): [string, string][] =>
  Object.entries(row).filter(([k]) => !isHidden(k) && !skip.includes(k) && typeof row[k] !== 'function').map(([k, v]) => [prettyLabel(k), formatValue(v)]);

// Tiêu đề: lấy cột chuỗi đầu tiên có tên giống "tên"; nếu không có thì dùng giá trị chuỗi đầu tiên.
export function pickTitle(row: Row, fallback: string): { key: string | null; title: string } {
  const entries = Object.entries(row).filter(([k, v]) => !isHidden(k) && typeof v === 'string' && v.trim() !== '');
  const named = entries.find(([k]) => /(^|_)(ten|name|title)(_|$)/i.test(k));
  const chosen = named ?? entries[0];
  return chosen ? { key: chosen[0], title: String(chosen[1]) } : { key: null, title: fallback };
}

export const isDraft = (row: Row): boolean => row.approved === false;

export function splitChildren(group: Row, childKey = 'hoat_chat_dtd'): { group: Row; children: Row[] } {
  const { [childKey]: kids, ...rest } = group;
  return { group: rest, children: Array.isArray(kids) ? (kids as Row[]) : [] };
}
