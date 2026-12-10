/*
# Meal plan: server-side intervention-group gate

1. What changes
- Replaces the INSERT policy on `meal_plan_entries`: only patients in the
  intervention group may create plan entries. This enforces the RCT rule
  "control group must not access the personalized meal-plan feature" on the
  server, not just in the UI.
- UPDATE / DELETE (own rows) policies unchanged.

2. Security
- Still owner-scoped (auth.uid() = user_id) plus group membership check via
  profiles. Control-group patients get a permission error on insert; the
  client shows a clear notice.

3. Notes
- `profiles.study_group` is not client-writable, so patients cannot pass the
  check by editing their own profile.
*/

DROP POLICY IF EXISTS "plan_insert_own" ON meal_plan_entries;
CREATE POLICY "plan_insert_intervention"
ON meal_plan_entries FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND study_group = 'intervention'
  )
);
