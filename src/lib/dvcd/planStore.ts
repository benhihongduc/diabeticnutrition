// Lưu/tải thực đơn ngày bằng Supabase (bảng dvcd_meal_plans, RLS: chỉ chủ sở hữu + nhóm can thiệp). Không dùng localStorage.
import { supabase } from '../supabaseClient';
import type { PlanDoc } from './mealSelection';

export async function saveMealPlan(userId: string, plan: PlanDoc): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from('dvcd_meal_plans').upsert({ user_id: userId, plan_date: plan.date, plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id,plan_date' });
  return error ? { ok: false, error: 'Không lưu được thực đơn. Hãy thử lại.' } : { ok: true };
}
export async function loadMealPlan(userId: string, date: string): Promise<PlanDoc | null> {
  const { data } = await supabase.from('dvcd_meal_plans').select('plan').eq('user_id', userId).eq('plan_date', date).maybeSingle();
  return (data?.plan as PlanDoc | undefined) ?? null;
}
