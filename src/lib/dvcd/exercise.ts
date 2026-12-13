// MODULES 9–10 – Vận động & checklist an toàn (PDF tr. 33–40).
import { ref } from './sourceMeta';

export const EXERCISE_REF = ref('33–40', 'Mục vận động + buildExerciseSafetyChecklist', 'pending_expert', 'ADA 2025');

// Mục tiêu hằng tuần: chép đúng nội dung tài liệu (tr. 33–34). Không tự tạo phác đồ/cường độ cá thể hóa.
export const EXERCISE_SECTIONS = [
  { id: 'weekly', title: 'Mục tiêu vận động hằng tuần', items: [
    { title: 'Vận động aerobic', text: 'Tối thiểu 150 phút/tuần ở cường độ trung bình đến cao, trải đều ít nhất 3 ngày/tuần và không nghỉ quá 2 ngày liên tiếp không hoạt động. Người trẻ, thể lực tốt hơn có thể tập cường độ mạnh với thời lượng ngắn hơn (tối thiểu 75 phút/tuần) hoặc tập cách quãng.' },
    { title: 'Tập kháng trở', text: '2–3 buổi/tuần vào các ngày không liên tiếp (tập cách ngày).' },
    { title: 'Giảm cân / duy trì cân nặng', text: 'Người đang điều trị giảm cân bằng thuốc hoặc phẫu thuật nên chú trọng bài tập tăng cường cơ bắp. Để duy trì giảm cân dài hạn (≥ 1 năm): vận động thường xuyên ở mức 200–300 phút/tuần.' },
  ] },
  { id: 'sedentary', title: 'Giảm hành vi thụ động', items: [
    { title: 'Quy tắc 30 phút', text: 'Giảm tối đa thời gian ngồi thụ động. Đứng dậy vận động nhẹ sau mỗi 30 phút khi phải ngồi lâu.' },
  ] },
  { id: 'older', title: 'Điều chỉnh cho người lớn tuổi', items: [
    { title: 'Aerobic + sức bền', text: 'Người lớn tuổi có thể tham gia an toàn được khuyến khích tập thể dục thường xuyên, gồm aerobic và bài tập tăng cường sức chịu đựng.' },
    { title: 'Thăng bằng & dẻo dai', text: 'Nên tập thêm bài tập dẻo dai và giữ thăng bằng 2–3 lần/tuần (yoga hoặc thái cực quyền tùy sở thích) để phòng ngừa té ngã.' },
  ] },
] as const;

export type Tri = boolean | null; // null = người dùng CHƯA cung cấp (không mặc định là "không nguy cơ")
export type ExerciseProfile = {
  usesHypoglycemiaDrugs: Tri; usesAutomatedInsulinPump: Tri; isOlderAdult: Tri; hasFootRisk: Tri; isWeightLossGoal: Tri;
};
export type CheckItem = {
  id: string; text: string;
  conditional: boolean; // true: điều kiện áp dụng chưa được người dùng khai (hiện dạng "nếu...")
  appliesIf: string | null;
  pendingExpert: boolean; // xử trí hạ đường huyết / insulin / bổ sung carbohydrate ⇒ chờ chuyên gia, KHÔNG hiện cho người bệnh
};
export type Checklist = {
  weeklyTargetSummary: string;
  before: CheckItem[]; during: CheckItem[]; after: CheckItem[];
  unknownFields: (keyof ExerciseProfile)[];
  pendingExpertCount: number;
};

type Def = { id: string; text: string; field: keyof ExerciseProfile | null; ifText: string | null; pending: boolean };
const BEFORE: Def[] = [
  { id: 'check_bg_before', field: 'usesHypoglycemiaDrugs', ifText: 'nếu bạn dùng insulin, sulfonylurea hoặc glinid', pending: false, text: 'Kiểm tra đường huyết trước khi tập nếu đang dùng thuốc có nguy cơ hạ đường huyết.' },
  { id: 'prepare_15g_carb', field: 'usesHypoglycemiaDrugs', ifText: 'nếu bạn dùng insulin, sulfonylurea hoặc glinid', pending: true, text: 'Mang theo nguồn glucose nhanh (15 g carbohydrate / 15–20 g glucose như nước đường, viên glucose, nước trái cây) để phòng hạ đường huyết (< 70 mg/dL).' },
  { id: 'auto_pump_note', field: 'usesAutomatedInsulinPump', ifText: 'nếu bạn dùng hệ thống insulin tự động', pending: true, text: 'Đang dùng hệ thống insulin tự động: chỉ nạp thêm 5–10 g carbohydrate trừ khi hạ đường huyết lúc tập hoặc đã ăn nhiều carbohydrate.' },
  { id: 'therapeutic_shoes', field: 'hasFootRisk', ifText: 'nếu bàn chân bạn thuộc nhóm nguy cơ cao', pending: false, text: 'Mang giày trị liệu đặc hiệu và tất phù hợp để bảo vệ bàn chân.' },
];
const DURING: Def[] = [
  { id: 'stop_if_hypo', field: null, ifText: null, pending: true, text: 'Ngừng tập ngay nếu có dấu hiệu hạ đường huyết (< 70 mg/dL). Xử trí bằng 15 g carbohydrate (tránh đồ nhiều béo/đạm) và đo lại sau 15 phút.' },
  { id: 'older_adult_balance', field: 'isOlderAdult', ifText: 'nếu bạn từ 65 tuổi trở lên', pending: false, text: 'Ưu tiên kết hợp bài tập thăng bằng & dẻo dai (yoga, thái cực quyền) 2–3 lần/tuần và chú ý phòng ngừa té ngã.' },
  // Mã mẫu có "isWeightLossGoal || true" khiến mục này luôn hiện dù nội dung nói về giảm cân ⇒ chỉ hiện khi mục tiêu giảm cân (xem mục rà soát #14). Mục tiêu kháng trở cho mọi người nằm ở EXERCISE_SECTIONS.
  { id: 'resistance_for_weight_loss', field: 'isWeightLossGoal', ifText: 'nếu mục tiêu của bạn là giảm cân', pending: false, text: 'Kết hợp bài tập kháng trở (tăng cơ) 2–3 buổi/tuần (cách ngày) để duy trì khối cơ khi giảm cân.' },
];
const AFTER: Def[] = [
  { id: 'inspect_feet', field: null, ifText: null, pending: false, text: 'Tự kiểm tra bàn chân toàn diện ngay sau khi tập (sờ nắn hoặc dùng gương không vỡ) để phát hiện sớm vết phồng rộp, trầy xước hoặc chai sần.' },
  { id: 'monitor_delayed_hypo', field: 'usesHypoglycemiaDrugs', ifText: 'nếu bạn dùng insulin, sulfonylurea hoặc glinid (hoặc từ 65 tuổi trở lên)', pending: true, text: 'Theo dõi đường huyết sau tập (đặc biệt ở người lớn tuổi dùng insulin/SU/glinid) và ăn nhẹ nếu đường huyết vừa hồi phục sau hạ đường huyết.' },
];

export function buildExerciseSafetyChecklist(p: ExerciseProfile): Checklist {
  const unknown = new Set<keyof ExerciseProfile>();
  const build = (defs: Def[]): CheckItem[] => defs.flatMap((d): CheckItem[] => {
    if (d.field === null) return [{ id: d.id, text: d.text, conditional: false, appliesIf: null, pendingExpert: d.pending }];
    let v = p[d.field];
    // Mục "sau tập" áp dụng cho dùng thuốc hạ đường huyết HOẶC người lớn tuổi (theo mã mẫu).
    if (d.id === 'monitor_delayed_hypo' && v !== true && p.isOlderAdult === true) v = true;
    if (v === false) return [];
    if (v === null) { unknown.add(d.field); return [{ id: d.id, text: d.text, conditional: true, appliesIf: d.ifText, pendingExpert: d.pending }]; }
    return [{ id: d.id, text: d.text, conditional: false, appliesIf: null, pendingExpert: d.pending }];
  });
  const before = build(BEFORE), during = build(DURING), after = build(AFTER);
  const all = [...before, ...during, ...after];
  return {
    weeklyTargetSummary: p.isWeightLossGoal === true
      ? 'Mục tiêu: ≥ 150 phút aerobic/tuần (hướng tới 200–300 phút/tuần để duy trì giảm cân dài hạn) + 2–3 buổi tập kháng trở cách ngày.'
      : 'Mục tiêu: ≥ 150 phút aerobic/tuần (tối thiểu 3 ngày/tuần, không nghỉ quá 2 ngày liên tiếp) + 2–3 buổi tập kháng trở cách ngày.',
    before, during, after, unknownFields: [...unknown], pendingExpertCount: all.filter((i) => i.pendingExpert).length,
  };
}

// Phần người bệnh được xem: bỏ mọi mục chờ chuyên gia xác nhận (trừ khi chế độ xem trước của chuyên gia).
export const patientVisible = (items: CheckItem[], expertPreview = false): CheckItem[] => (expertPreview ? items : items.filter((i) => !i.pendingExpert));
