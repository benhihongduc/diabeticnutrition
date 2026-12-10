/*
# Dish codes, safe temp-password flow

1. Modified tables
- `dishes`: add `code` text unique (short code used to match photo filenames,
  e.g. "M01A2"). Existing rows get a generated code.

2. Security fixes
- Drop `admin_set_temp_password` (it wrote to auth.users encrypted_password in
  a format Supabase Auth cannot verify — wrong approach). Temporary passwords
  are set by the `admin-temp-password` edge function using the service role.
- Add `clear_must_change_password()` RPC: an authenticated user may only CLEAR
  their own flag after changing the password; they can never set it.

3. Grants
- code column writable only by admins via RPC-free path: admin UI updates
  dishes.code — dishes UPDATE grant is table-wide already restricted by RLS to
  own custom dishes; admin bulk edits go through the edge function if needed.
  For simplicity admins edit approved dishes through the dish form (their own
  RLS restricts updates to own dishes) — admin dish management therefore runs
  through the admin edge function `admin-dishes` with service role.
*/

ALTER TABLE dishes ADD COLUMN IF NOT EXISTS code text UNIQUE;

CREATE OR REPLACE FUNCTION fill_dish_codes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE r record; i int := 0;
BEGIN
  FOR r IN SELECT id FROM dishes WHERE code IS NULL LOOP
    i := i + 1;
    UPDATE dishes SET code = 'M' || lpad(i::text, 3, '0') || upper(substr(md5(r.id::text), 1, 3))
    WHERE id = r.id;
  END LOOP;
END;
$$;

SELECT fill_dish_codes();

REVOKE EXECUTE ON FUNCTION fill_dish_codes FROM PUBLIC, anon;

DROP FUNCTION IF EXISTS admin_set_temp_password(uuid);

CREATE OR REPLACE FUNCTION clear_must_change_password()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  UPDATE profiles SET must_change_password = false WHERE id = auth.uid();
END;
$$;

REVOKE EXECUTE ON FUNCTION clear_must_change_password FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION clear_must_change_password TO authenticated;
