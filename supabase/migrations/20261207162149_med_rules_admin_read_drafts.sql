/*
# Admin can read all medication rules (including drafts)

1. What changes
- Replaces the SELECT policy on `medication_rules` so admins see every row
  (drafts included) while other authenticated users still see only
  approved rows. Previously admins could not view their own drafts because
  the SELECT policy filtered to approved = true for everyone.

2. Security
- Write policies (insert/update/delete, admin-only) are unchanged.
*/

DROP POLICY IF EXISTS "med_rules_read_approved" ON medication_rules;
CREATE POLICY "med_rules_read_approved"
ON medication_rules FOR SELECT
TO authenticated
USING (
  approved = true
  OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
);
