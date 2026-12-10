/*
# Drop unused admin_ban_user stub

1. Purpose
- Removes `admin_ban_user(uuid, boolean)`, a no-op stub from the previous
  migration. Ban/unban is performed by the admin-ops edge function with the
  service-role key (action 'ban_user'), which already verifies the caller
  is an admin. Only `admin_list_accounts()` is needed from SQL.

2. Security
- No other changes; revokes included for completeness before dropping.
*/

REVOKE EXECUTE ON FUNCTION admin_ban_user(uuid, boolean) FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS admin_ban_user(uuid, boolean);
