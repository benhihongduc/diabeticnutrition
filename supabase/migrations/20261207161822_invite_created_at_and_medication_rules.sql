/*
# Invite timestamps + medication rules table

1. What changes
- `study_invites`: adds `created_at timestamptz NOT NULL DEFAULT now()` — the
  Admin invite list already orders by this column, and the missing column
  caused a 400 (42703) on the research tab.
- New table `medication_rules`: server-managed rules the Admin (research
  team) curates; only rows with `approved = true` may be shown to patients.
  Columns: drug_group, rule_text, severity, source, approved, created_at.

2. Security
- RLS enabled on `medication_rules`.
- authenticated: SELECT allowed only for approved rows.
- Writes restricted to admins via policy checking profiles.role.
- Grants: SELECT/INSERT/UPDATE/DELETE to authenticated (policies narrow
  rows); no anon access.

3. Notes
- No data migration; table starts empty. Rules will be curated by the
  research team — the app must not invent clinical thresholds.
*/

ALTER TABLE study_invites ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS medication_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drug_group text NOT NULL,
  rule_text text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'danger')),
  source text,
  approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE medication_rules ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON medication_rules TO authenticated;

DROP POLICY IF EXISTS "med_rules_read_approved" ON medication_rules;
CREATE POLICY "med_rules_read_approved"
ON medication_rules FOR SELECT
TO authenticated
USING (approved = true);

DROP POLICY IF EXISTS "med_rules_admin_write" ON medication_rules;
CREATE POLICY "med_rules_admin_write"
ON medication_rules FOR INSERT
TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "med_rules_admin_update" ON medication_rules;
CREATE POLICY "med_rules_admin_update"
ON medication_rules FOR UPDATE
TO authenticated
USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'))
WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "med_rules_admin_delete" ON medication_rules;
CREATE POLICY "med_rules_admin_delete"
ON medication_rules FOR DELETE
TO authenticated
USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));
