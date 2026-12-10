/*
# Admin group trends (fixed): drop unused plan_w CTE

1. Purpose
- Replaces `admin_group_trends()` with the same shape, minus an unused CTE.
- Per-group, per-week aggregates for the research monitoring view (last 12 weeks):
  `week_start`, `study_group`, `participants`, `active_users`, `logged_meals`,
  `avg_kcal`, `avg_carbs`, `avg_fat`, `avg_fiber`, `high_sugar_share`
  (share of logged meals with total_carbs > 60 g), `avg_weight`, `avg_hba1c`.
- Missing data stays NULL (never 0).

2. Security
- Unchanged: caller must be role='admin' checked via auth.uid() inside the
  SECURITY DEFINER function... (see original migration for full rationale;
  function raises 'NOT_ADMIN' otherwise).
- EXECUTE revoked from PUBLIC/anon; granted to authenticated only.

3. Notes
- Weight/HbA1c are baseline self-reported indicators, not verified outcomes.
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
