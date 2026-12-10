/*
# Password reset requests (admin-issued temp password flow)

1. Purpose
- New table `password_reset_requests`: patients click "Quên mật khẩu?" on the
  login screen; the request (email + timestamp) is stored so the researcher
  (Admin) sees it and can issue a temporary password through the existing
  admin-ops server function, then deliver it via their own email/SMS channel.
- Columns: `id`, `email` (text, not null), `created_at` (default now),
  `handled_at` (timestamptz, null until the admin issues the temp password).
- No passwords are ever stored here — only the request.

2. Security
- RLS enabled.
- INSERT: anon + authenticated, WITH CHECK on a loose email format and
  length limit — this is the only unauthenticated surface, needed because the
  login screen has no session. No SELECT for anon (requests are not readable
  back; the user gets a neutral confirmation).
- SELECT + UPDATE (handled_at only): admin role only, checked via EXISTS on
  profiles with auth.uid(). Column-restricted UPDATE grant for authenticated.
- No DELETE for anyone; requests are audit-relevant.

3. Grants
- INSERT (email) to anon, authenticated.
- SELECT to authenticated (policies filter to admin only).
- UPDATE (handled_at) to authenticated (policy restricts to admin).
*/

CREATE TABLE IF NOT EXISTS password_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz
);

ALTER TABLE password_reset_requests ENABLE ROW LEVEL SECURITY;

GRANT INSERT (email) ON password_reset_requests TO anon, authenticated;
GRANT SELECT ON password_reset_requests TO authenticated;
GRANT UPDATE (handled_at) ON password_reset_requests TO authenticated;

DROP POLICY IF EXISTS "pwreset_insert_any" ON password_reset_requests;
CREATE POLICY "pwreset_insert_any" ON password_reset_requests
FOR INSERT TO anon, authenticated
WITH CHECK (
  email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  AND char_length(email) <= 254
);

DROP POLICY IF EXISTS "pwreset_select_admin" ON password_reset_requests;
CREATE POLICY "pwreset_select_admin" ON password_reset_requests
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles
  WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
));

DROP POLICY IF EXISTS "pwreset_update_admin" ON password_reset_requests;
CREATE POLICY "pwreset_update_admin" ON password_reset_requests
FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles
  WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles
  WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
));
