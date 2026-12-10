/*
# Admin invite code "admin248"

1. What changes
- Updates the SECURITY DEFINER function `claim_invite` so the special code
  ADMIN248 (checked case-insensitively, e.g. "admin248", "Admin248") promotes
  the registering user's profile to role = 'admin' instead of consuming a
  study invite. The code is never stored in `study_invites`, so it can be
  reused by multiple admins and does not appear in the invite list.

2. Security
- `claim_invite` already verifies `auth.uid()` and runs as definer; the role
  column stays non-writable by normal client grants.
- Note: this is a lightweight bootstrap code for the research team. It should
  be kept secret and rotated/removed before the study goes live.

3. Grants
- Re-applied REVOKE/GRANT on `claim_invite` (idempotent, unchanged behavior).
*/

CREATE OR REPLACE FUNCTION claim_invite(p_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_invite_id uuid;
  v_group text;
  v_code text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;
  IF upper(trim(p_code)) = 'ADMIN248' THEN
    UPDATE profiles SET role = 'admin' WHERE id = auth.uid();
    RETURN 'ADMIN';
  END IF;
  SELECT id, study_group INTO v_invite_id, v_group
  FROM study_invites
  WHERE code = upper(trim(p_code)) AND used_at IS NULL
  FOR UPDATE;
  IF v_invite_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INVITE';
  END IF;
  UPDATE study_invites SET used_at = now(), used_by = auth.uid() WHERE id = v_invite_id;
  v_code := 'BL-' || upper(substr(md5(random()::text || clock_timestamp()::text || auth.uid()::text), 1, 8));
  UPDATE profiles SET study_group = v_group, research_code = v_code WHERE id = auth.uid();
  RETURN v_code;
END;
$$;

REVOKE EXECUTE ON FUNCTION claim_invite FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION claim_invite TO authenticated;
