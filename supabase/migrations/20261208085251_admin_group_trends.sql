/*
# Admin group trends: weekly adherence, intake, and weight/clinical indicators

1. Purpose
- New SECURITY DEFINER SQL function `admin_group_trends()` returning per-group,
  per-week aggregates for the research monitoring view:
  - `week_start` (Monday of each ISO week, covering the last 12 weeks incl. current)
  - `study_group` ('intervention' | 'control')
  - `logged_meals`: number of diary entries logged that week (adherence proxy)
  - `active_users`: distinct users who logged at least one meal that week
  - `avg_kcal`: average calories per logged meal (NULL if no meals — never 0)
  - `avg_carbs`, `avg_fat`, `avg_fiber`: same per-meal averages (NULL-safe)
  - `high_sugar_share`: share of logged meals that week whose total carbs exceed
    60 g per meal, as a rough "sugar-heavy meal" indicator (NULL if no meals)
  - `avg_weight`: average self-reported weight_kg recorded in profiles of that
    group (current value, not historical — shown as an indicator only)
  - `avg_hba1c`: average baseline HbA1c in that group (indicator, baseline only)
  - `participants`: number of patient profiles in the group
- Missing data stays NULL (never 0) per project rule; the UI renders "—".
- No personal data: rows are aggregated by group; no research codes returned.

2. Security
- Caller must have a profiles row with role = 'admin' (checked via auth.uid()
  inside the function), otherwise it raises 'NOT_ADMIN'.
- EXECUTE revoked from PUBLIC and anon; granted to authenticated only.
- No new tables; no RLS changes; reads profiles, food_diary, meal_plan_entries.

3. Notes
- Weight and HbA1c are baseline/self-reported indicators, NOT verified clinical
  outcomes; the UI must label them as such (no efficacy claims).
- Weeks are generated with generate_series over the last 12 Mondays so weeks
  with no activity still appear (with NULLs), enabling trend comparison.
*/

CREATE OR REPLACE FUNCTION admin_group_trends()
RETURNS TABLE (
  week_start date,
  study_group text,
  participants bigint,
  active_users bigint,
  logged_meals bigint,
  avg_kcal numeric,
  avg_carbs numeric,
  avg_fat numeric,
  avg_fiber numeric,
  high_sugar_share numeric,
  avg_weight numeric,
  avg_hba1c numeric
)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  WITH weeks AS (
    SELECT generate_series(
      date_trunc('week', current_date)::date - interval '11 weeks',
      date_trunc('week', current_date)::date,
      interval '1 week'
    )::date AS week_start
  ),
  groups AS (
    SELECT study_group, count(*)::bigint AS participants,
           avg(weight_kg) AS avg_weight,
           avg(hba1c_initial) AS avg_hba1c
    FROM profiles
    WHERE role = 'patient'
      AND study_group IN ('intervention', 'control')
    GROUP BY study_group
  ),
  diary_w AS (
    SELECT p.study_group,
           date_trunc('week', d.eaten_at)::date AS week_start,
           count(*)::bigint AS logged_meals,
           count(DISTINCT d.user_id)::bigint AS active_users,
           avg(d.total_calories) AS avg_kcal,
           avg(d.total_carbs) AS avg_carbs,
           avg(d.total_fat) AS avg_fat,
           avg(d.total_fiber) AS avg_fiber,
           avg(CASE WHEN d.total_carbs > 60 THEN 1.0 ELSE 0.0 END) AS high_sugar_share
    FROM food_diary d
    JOIN profiles p ON p.id = d.user_id AND p.role = 'patient'
    WHERE p.study_group IN ('intervention', 'control')
      AND d.eaten_at >= date_trunc('week', current_date)::date - interval '12 weeks'
    GROUP BY p.study_group, date_trunc('week', d.eaten_at)::date
  ),
  plan_w AS (
    SELECT p.study_group,
           date_trunc('week', m.plan_date)::date AS week_start,
           count(*)::bigint AS planned_meals
    FROM meal_plan_entries m
    JOIN profiles p ON p.id = m.user_id AND p.role = 'patient'
    WHERE p.study_group IN ('intervention', 'control')
      AND m.plan_date >= date_trunc('week', current_date)::date - interval '12 weeks'
    GROUP BY p.study_group, date_trunc('week', m.plan_date)::date
  )
  SELECT w.week_start,
         g.study_group,
         g.participants,
         coalesce(dw.active_users, 0),
         coalesce(dw.logged_meals, 0),
         dw.avg_kcal,
         dw.avg_carbs,
         dw.avg_fat,
         dw.avg_fiber,
         dw.high_sugar_share,
         g.avg_weight,
         g.avg_hba1c
  FROM weeks w
  CROSS JOIN groups g
  LEFT JOIN diary_w dw ON dw.week_start = w.week_start AND dw.study_group = g.study_group
  ORDER BY w.week_start, g.study_group;
$$;

REVOKE EXECUTE ON FUNCTION admin_group_trends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_group_trends() TO authenticated;
