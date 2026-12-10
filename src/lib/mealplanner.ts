import type { Dish, PlanEntry, Profile } from './types';

export type DayTarget = { kcal: number; carbs: number; protein: number; fat: number; fiber: number };

export type PlanProposal = {
  days: { date: string; entries: { meal_type: PlanEntry['meal_type']; dish: Dish; portion: number }[] }[];
  target: DayTarget;
  skipped: string[];
};

export type ActivityKey = 'it' | 'trung-binh' | 'nhieu';

const ACTIVITY_FACTOR: Record<ActivityKey, number> = { it: 1.2, 'trung-binh': 1.375, nhieu: 1.55 };

// Bước 1: mục tiêu năng lượng. Công thức Mifflin-St Jeor + hệ số vận động.
// CHƯA THẤM ĐỊNH — chỉ dùng để demo luồng; chuyên gia sẽ chốt công thức sau.
export function calcTarget(profile: Profile | null): DayTarget | null {
  if (!profile) return null;
  const { age, gender, height_cm: h, weight_kg: w, activity_level: act } = profile;
  if (!age || !h || !w) return null;
  const factor = ACTIVITY_FACTOR[(act ?? 'it') as ActivityKey] ?? 1.2;
  const bmr = gender === 'nu'
    ? 10 * w + 6.25 * h - 5 * age - 161
    : 10 * w + 6.25 * h - 5 * age + 5;
  let kcal = bmr * factor;
  const target = profile.target_weight_kg;
  if (target != null && target < w) kcal -= 300;
  if (target != null && target > w) kcal += 200;
  kcal = Math.max(1200, Math.round(kcal / 10) * 10);
  // Phân bổ tham khảo (chưa thẩm định): carb 45–50%, đạm 20%, béo 30%.
  return {
    kcal,
    carbs: Math.round((kcal * 0.475) / 4),
    protein: Math.round((kcal * 0.2) / 4),
    fat: Math.round((kcal * 0.3) / 9),
    fiber: Math.round((kcal / 1000) * 14),
  };
}

// Mục tiêu vận động tham khảo theo khuyến nghị chung: ~150 phút vận động vừa
// mỗi tuần (≈ 21 phút/ngày) + hạn chế ngồi lâu. Dùng cho nhắc vận động.
export function activityMinutesTarget(profile: Profile | null): number | null {
  if (!profile) return null;
  const factor = ACTIVITY_FACTOR[(profile.activity_level ?? 'it') as ActivityKey] ?? 1.2;
  if (factor >= 1.5) return 30;
  if (factor >= 1.375) return 21;
  return 15;
}

// Lượng nước ước tính theo cân nặng (~30–35 ml/kg, trần 3 lít) — tham khảo,
// người bệnh hạn chế nước phải theo hướng dẫn của bác sĩ.
export function waterMlTarget(profile: Profile | null): number | null {
  if (!profile?.weight_kg) return null;
  return Math.min(3000, Math.round((profile.weight_kg * 32) / 50) * 50);
}

const MEAL_SPLIT: Record<PlanEntry['meal_type'], number> = {
  breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1,
};

const MEAL_CATEGORIES: Record<PlanEntry['meal_type'], string[]> = {
  breakfast: ['mon-an-sang', 'sua'],
  lunch: ['com-tinh-bot', 'mon-thit', 'mon-ca', 'mon-rau-cu', 'mon-canh', 'mon-trung'],
  dinner: ['com-tinh-bot', 'mon-thit', 'mon-ca', 'mon-rau-cu', 'mon-canh', 'mon-chay'],
  snack: ['trai-cay', 'an-phu', 'sua', 'dau-dau-phu'],
};

export { MEAL_CATEGORIES };

const ALLERGEN_WORDS = ['tôm', 'cua', 'cá', 'trứng', 'sữa', 'đậu phộng', 'đậu tương'];

function dishAllowed(dish: Dish, allergyList: string[], avoidList: string[]): boolean {
  const hay = `${dish.name} ${dish.aliases ?? ''}`.toLowerCase();
  const banned = [...allergyList, ...avoidList].map((a) => a.trim().toLowerCase()).filter(Boolean);
  return !banned.some((b) => hay.includes(b));
}

// Bước 2: chọn món theo mục tiêu. Heuristic đơn giản, mỗi bữa chọn món
// khớp nhóm thực phẩm và gần mức kcal của bữa. Không dùng khi chưa thẩm định.
export function proposePlan(
  dishes: Dish[],
  profile: Profile | null,
  startDate: string,
  days = 7,
): PlanProposal {
  const target = calcTarget(profile);
  if (!target || !profile) return { days: [], target: { kcal: 0, carbs: 0, protein: 0, fat: 0, fiber: 0 }, skipped: [] };
  const allergies = (profile.allergies ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const avoid = (profile.avoid_foods ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const pool = dishes.filter((d) => d.approved && !d.retired && dishAllowed(d, allergies, avoid));
  const skipped: string[] = [];
  if (pool.length === 0) skipped.push('Không còn món đã duyệt nào sau khi loại món trùng dị ứng / thực phẩm cần tránh.');

  const dates = Array.from({ length: days }, (_, i) => {
    const d = new Date(`${startDate}T00:00:00`);
    d.setDate(d.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const usedCount = new Map<string, number>();

  const outDates = dates.map((date, dayIdx) => ({
    date,
    entries: (Object.keys(MEAL_SPLIT) as PlanEntry['meal_type'][]).map((meal) => {
      const mealKcal = target.kcal * MEAL_SPLIT[meal];
      const cats = MEAL_CATEGORIES[meal];
      const candidates = pool
        .filter((d) => cats.includes(d.category) && d.calories != null)
        .map((d) => ({
          dish: d,
          score: Math.abs((d.calories ?? 0) - mealKcal) + (usedCount.get(d.id) ?? 0) * 400 + dayIdx * 7,
        }))
        .sort((a, b) => a.score - b.score);
      const pick = candidates[0]?.dish;
      if (pick) usedCount.set(pick.id, (usedCount.get(pick.id) ?? 0) + 1);
      return { meal_type: meal, dish: pick, portion: 1 };
    }).filter((e) => e.dish != null) as { meal_type: PlanEntry['meal_type']; dish: Dish; portion: number }[],
  }));

  return { days: outDates, target, skipped };
}

export const ALLERGEN_HINTS = ALLERGEN_WORDS;
