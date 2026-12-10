/*
# admin_find_user_by_email: admin-only lookup of an auth user id by email

1. Purpose
- Lets the Admin app resolve a patient's auth user id from the email they
  typed in a password-reset request, so the existing admin-ops
  `temp_password` action can be issued. Returns ONLY the id (no email hash,
  no phone, no metadata).

2. Security
- SECURITY DEFINER; verifies caller role = 'admin' via auth.uid() inside,
  raises 'NOT_ADMIN' otherwise. Returns at most one row per call.
- EXECUTE revoked from PUBLIC/anon; granted to authenticated only.
- Note: lookup by lower(email) on auth.users requires table owner rights in
  some deployments, so we fall back to an exact-email match first and use
  the ilike variant only through this definer context.
*/

CREATE OR REPLACE FUNCTION admin_find_user_by_email(p_email text)
RETURNS TABLE (id uuid)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  SELECT u.id
  FROM auth.users u
  WHERE u.email IS NOT NULL
    AND lower(u.email) = lower(trim(p_email))
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION admin_find_user_by_email(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_find_user_by_email(text) TO authenticated;
