import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import type { Profile, Dish, DishPhoto, DishVersion, Reminder, PlanEntry, MedicationRule } from './types';

export type Session = { userId: string; email: string };

export type AdminDishRow = Dish & { photos: DishPhoto[]; versions: DishVersion[] };

export async function loadSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  return { userId: data.session.user.id, email: data.session.user.email ?? '' };
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchDishes(): Promise<Dish[]> {
  const { data, error } = await supabase
    .from('dishes')
    .select('*')
    .or('approved.eq.true,retired.eq.false')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchDishPhotos(): Promise<DishPhoto[]> {
  const { data, error } = await supabase.from('dish_photos').select('dish_id, path, uploaded_at');
  if (error) throw error;
  return data ?? [];
}

export async function fetchDishVersions(): Promise<DishVersion[]> {
  const { data, error } = await supabase
    .from('dish_versions')
    .select('*')
    .order('changed_at', { ascending: false })
    .limit(400);
  if (error) throw error;
  return data ?? [];
}

export async function fetchReminders(): Promise<Reminder[]> {
  const { data, error } = await supabase.from('reminders').select('*').order('time_of_day');
  if (error) throw error;
  return data ?? [];
}

export async function fetchPlan(date: string): Promise<PlanEntry[]> {
  const { data, error } = await supabase
    .from('meal_plan_entries')
    .select('*')
    .eq('plan_date', date)
    .order('created_at');
  if (error) throw error;
  return data ?? [];
}

export function normalizeCode(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function searchDishes(dishes: Dish[], query: string, category: string): Dish[] {
  const q = normalizeCode(query.trim());
  return dishes.filter((dish) => {
    if (category && dish.category !== category) return false;
    if (!q) return true;
    const haystack = normalizeCode(`${dish.name} ${dish.aliases ?? ''} ${dish.code ?? ''}`);
    return haystack.includes(q);
  });
}

export function dishPhotoUrl(path: string): Promise<string | null> {
  return supabase.storage.from('dish-photos').createSignedUrl(path, 600).then((r) => r.data?.signedUrl ?? null);
}

export async function fetchMedicationRules(): Promise<MedicationRule[]> {
  const { data, error } = await supabase.from('medication_rules').select('*').order('drug_group');
  if (error) return [];
  return data ?? [];
}

export function screenMedications(meds: { name?: string; group?: string }[] | null, rules: MedicationRule[]): MedicationRule[] {
  if (!meds || meds.length === 0) return [];
  const groups = new Set(meds.map((m) => (m.group ?? '').trim().toLowerCase()).filter(Boolean));
  return rules.filter((r) => groups.has(r.drug_group.trim().toLowerCase()));
}

export function calcBmi(heightCm: number | null, weightKg: number | null): number | null {
  if (!heightCm || !weightKg) return null;
  const m = heightCm / 100;
  if (m <= 0) return null;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export const bankVersion = async (): Promise<string> => {
  const { data } = await supabase.from('app_settings').select('value').eq('key', 'bank_version').maybeSingle();
  return data?.value ?? '1';
};

export function useLoaded<T>(loader: () => Promise<T>, deps: unknown[]): { data: T | null; loading: boolean; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    loader()
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setError('Không tải được dữ liệu. Hãy thử lại.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, loading, error };
}

// Thông tin nhóm thuốc ĐTĐ: RLS chỉ trả dòng đã duyệt cho người đã đăng nhập (admin thấy cả bản nháp).
export async function fetchDrugGroups(): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase.from('nhom_thuoc_dtd').select('*, hoat_chat_dtd(*)').order('group_number');
  if (error) throw error;
  return (data ?? []) as Record<string, unknown>[];
}
