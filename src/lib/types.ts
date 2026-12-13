export type Dish = {
  id: string;
  code: string | null;
  name: string;
  aliases: string | null;
  category: string;
  meal_types: string[];
  description: string | null;
  serving_unit: string;
  calories: number | null;
  carbs: number | null;
  protein: number | null;
  fat: number | null;
  fiber: number | null;
  gi: number | null;
  gi_source: string | null;
  price_vnd: number | null;
  source: string | null;
  approved: boolean;
  retired: boolean;
  created_by: string | null;
  created_at: string;
};

export type DishVersion = {
  id: string;
  dish_id: string;
  version: number;
  action: 'create' | 'update' | 'approve' | 'retire' | 'csv_import' | 'duplicate';
  snapshot: Record<string, unknown>;
  changed_by: string | null;
  changed_at: string;
};

export type DishPhoto = {
  dish_id: string;
  path: string;
  uploaded_at: string;
};

export type PlanEntry = {
  id: string;
  plan_date: string;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  dish_id: string | null;
  dish_name: string;
  portion: number;
  calories: number | null;
  carbs: number | null;
  protein: number | null;
  fat: number | null;
  fiber: number | null;
  price_vnd: number | null;
  portion_guide: string | null;
  done: boolean;
};

export type DiaryEntry = {
  id: string;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  eaten_at: string;
  photo_path: string | null;
  notes: string | null;
  status: 'fit' | 'adjust' | 'insufficient' | null;
  hand_placed: boolean | null;
  ai_saw_hand: boolean | null;
  palm_cm: number | null;
  total_calories: number | null;
  total_carbs: number | null;
  total_protein: number | null;
  total_fat: number | null;
  total_fiber: number | null;
  symptom_note: string | null;
};

export type Reminder = {
  id: string;
  reminder_type: 'meal' | 'medication' | 'activity' | 'appointment' | 'lab' | 'weight';
  title: string;
  detail: string | null;
  time_of_day: string;
  done_today: boolean;
  status_today: 'taken' | 'missed' | null;
};

export type Profile = {
  id: string;
  display_name: string;
  research_code: string | null;
  study_group: 'pending' | 'intervention' | 'control';
  role: 'patient' | 'admin';
  must_change_password: boolean;
  consent_accepted_at: string | null;
  age: number | null;
  gender: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  target_weight_kg: number | null;
  activity_level: string | null;
  diabetes_duration: string | null;
  hba1c_initial: number | null;
  comorbidities: string | null;
  hypertension: boolean | null;
  hypoglycemia_history: boolean | null;
  allergies: string | null;
  diet_restrictions: string | null;
  medications: { name?: string; group?: string; dose?: string; times?: string }[];
  favorite_foods: string | null;
  avoid_foods: string | null;
  meals_per_day: number | null;
  daily_budget_vnd: number | null;
  palm_cm: number | null;
};

export type Invite = {
  id: string;
  code: string;
  study_group: 'intervention' | 'control';
  used_at: string | null;
  used_by: string | null;
};

export type MedicationRule = {
  id: string;
  drug_group: string;
  rule_text: string;
  severity: 'info' | 'warn' | 'danger';
  source: string | null;
  approved: boolean;
  created_at: string;
};

export type ScanItem = {
  name: string;
  kcal: number;
  kcalLow: number;
  kcalHigh: number;
  portion: number;
  confidence: 'sure' | 'medium' | 'unsure';
};

export type ScanResult = {
  simulated: boolean;
  sawHand: boolean;
  handWarning?: string;
  items: ScanItem[];
  totalKcal: number;
  totalLow: number;
  totalHigh: number;
};

export const MEAL_LABEL: Record<PlanEntry['meal_type'], string> = {
  breakfast: 'Bữa sáng',
  lunch: 'Bữa trưa',
  dinner: 'Bữa tối',
  snack: 'Bữa phụ',
};

export const CATEGORY_LABEL: Record<string, string> = {
  'mon-an-sang': 'Món ăn sáng',
  'com-tinh-bot': 'Cơm & tinh bột',
  'mon-thit': 'Món thịt',
  'mon-ca': 'Món cá & hải sản',
  'mon-trung': 'Món trứng',
  'dau-dau-phu': 'Đậu & đậu phụ',
  'mon-rau-cu': 'Món rau củ',
  'mon-canh': 'Món canh',
  'mon-chay': 'Món chay',
  'trai-cay': 'Trái cây',
  'sua': 'Sữa & sản phẩm từ sữa',
  'an-phu': 'Bữa ăn phụ',
  'an-ngoai-hang': 'Món ăn ngoài hàng',
  'mon-gia-dinh': 'Món ăn gia đình',
};

export const giLabel = (gi: number | null): string => {
  if (gi == null) return 'Chưa có dữ liệu GI';
  if (gi <= 55) return `GI thấp (${gi})`;
  if (gi <= 69) return `GI trung bình (${gi})`;
  return `GI cao (${gi})`;
};

// Ước lượng mức tăng đường huyết theo món: dùng GI đã duyệt trong ngân hàng món
// (ngưỡng 55/69 theo bảng GI quốc tế) và tổng carb của phần ăn (>60 g carb/bữa
// là chỉ báo gián tiếp đang dùng trong nghiên cứu). Chỉ tham khảo, không phải
// số đo đường huyết.
export type GlycemicImpact = { label: string; tone: 'ok' | 'warn' | 'high' | 'muted' };

export const glycemicImpact = (gi: number | null, carbs: number | null): GlycemicImpact => {
  if (gi == null && carbs == null) return { label: 'Chưa đủ dữ liệu', tone: 'muted' };
  const giHigh = gi != null && gi > 69;
  const giMid = gi != null && gi > 55 && gi <= 69;
  const carbHigh = carbs != null && carbs > 60;
  if (giHigh || carbHigh) return { label: 'Đường huyết tăng nhanh', tone: 'high' };
  if (giMid) return { label: 'Đường huyết tăng vừa', tone: 'warn' };
  return { label: 'Đường huyết tăng từ từ', tone: 'ok' };
};
