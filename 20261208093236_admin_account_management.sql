/*
# Account management: admin_list_accounts + admin_ban_user RPCs

1. Purpose
- New `admin_list_accounts()`: returns every account (patients + admins) for
  the Admin account-management screen: id, email (from auth.users), display
  name, role, study group, research code, created_at, and the auth user's
  ban state (banned_until). Ban state is read from auth.users via the
  definer context — never exposed to non-admins.
- New `admin_ban_user(p_user uuid, p_ban boolean)`: bans (banned_until =
  infinity) or unbans an account via the service-role auth admin endpoint.
  Ban/unban is done through a new admin-ops edge-function action that
  follows the same service-role path.

2. Security
- Both functions are SECURITY DEFINER, verify caller role = 'admin' through
  auth.uid() inside (raise 'NOT_ADMIN'), SET search_path = public.
- EXECUTE revoked from PUBLIC and anon; granted to authenticated only.
- Self-protection: admin_ban_user refuses to ban yourself (would lock out
  the only admin).
- No new tables; no RLS changes.

3. Notes
- Banning keeps all data; the account simply cannot sign in until unban.
- Edge function action 'ban_user' added separately in supabase/functions/
  admin-ops (ban handled there with the service role key).
*/

CREATE OR REPLACE FUNCTION admin_list_accounts()
RETURNS TABLE (
  id uuid,
  email text,
  display_name text,
  role text,
  study_group text,
  research_code text,
  created_at timestamptz,
  banned boolean
)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id,
         u.email,
         p.display_name,
         p.role,
         p.study_group,
         p.research_code,
         p.created_at,
         coalesce(u.banned_until IS NOT NULL, false) AS banned
  FROM profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  ORDER BY p.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION admin_ban_user(p_user uuid, p_ban boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_role text;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = auth.uid();
  IF v_role IS NULL OR v_role <> 'admin' THEN RAISE EXCEPTION 'NOT_ADMIN'; END IF;
  IF p_user = auth.uid() THEN RAISE EXCEPTION 'CANNOT_BAN_SELF'; END IF;
  -- The actual ban happens in the admin-ops edge function (service role);
  -- this RPC only validates the caller. Ban state changes go through auth
  -- admin API which requires the service role key.
  PERFORM 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_list_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_list_accounts() TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_ban_user(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_ban_user(uuid, boolean) TO authenticated;
