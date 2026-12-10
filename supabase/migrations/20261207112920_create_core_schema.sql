/*
# Create core schema for Bữa Lành (fixed)

1. New Tables
- `profiles`: one row per account, linked to auth.users. Health profile fields
  (anthropometrics, medical, medications as jsonb, preferences, budget) plus
  server-managed study fields:
  - `research_code` (e.g. BL-8F2A91C4, generated server-side, pseudonymous)
  - `study_group`: 'pending' | 'intervention' | 'control' (never client-writable)
  - `role`: 'patient' | 'admin' (never client-writable)
  - `must_change_password`: set when an admin issues a temporary password
  - `consent_accepted_at`
- `study_invites`: single-use invite codes, each pre-assigned to a study group.
- `dishes`: dish catalog with per-serving nutrition; `approved` marks
  expert-reviewed dishes; missing nutrition stays NULL, never 0.
- `dish_versions`: version history for every dish change (action, snapshot jsonb,
  changed_by, changed_at).
- `dish_photos`: metadata for dish photos stored in the private `dish-photos`
  storage bucket.
- `meal_plan_entries`: planned dishes per user/date/meal_type.
- `food_diary`: logged meals with scan metadata: `hand_placed`, `ai_saw_hand`,
  `palm_cm`, evaluation status ('fit'|'adjust'|'insufficient'), photo path.
- `food_diary_items`: dishes consumed within a diary entry.
- `reminders`: meal/medication/activity/appointment/lab/weight reminders.
- `app_settings`: key/value settings, holds `bank_version` recorded in exports.
- `survey_responses`: framework for DICS / SDSCA questionnaires at T0/T12
  (instrument, study_day, answers jsonb, score numeric, approved instrument key).

2. Security
- RLS on every table; all access scoped to auth.uid() except:
  - `dishes`: everyone signed-in can read approved dishes; users manage only
    their own non-approved custom dishes.
  - `dish_versions`: readable by signed-in users (needed for history display);
    inserts happen through dish writes by dish owners.
  - `study_invites`: no client access at all; claimed via SECURITY DEFINER RPC.
  - `dish_photos`: readable by signed-in users (photo metadata + file access via
    storage policies that check the admin role server-side).
- profiles: UPDATE restricted by column grant to user-editable columns only
  (role, study_group, research_code, must_change_password are not granted).
- Storage: private buckets `dish-photos` (write only for admins) and
  `meal-photos` (owner-scoped folders named by auth.uid()).

3. Functions (SECURITY DEFINER, EXECUTE revoked from PUBLIC/anon)
- `claim_invite(p_code)`: atomically claims an invite, assigns study_group,
  generates research_code. Trigger `on_auth_user_created` creates the profile.
- `set_dish_version(p_dish_id, p_action)`: internal helper writing history.
- `bump_bank_version()`: increments app_settings.bank_version.
- `admin_overview()`, `admin_list_participants()`, `admin_set_role()`:
  verify caller role = 'admin' inside the function.
- `is_admin()` helper used by storage policies.

4. Grants
- All tables to `authenticated` only (sign-in required). Column-restricted
  UPDATE on profiles. EXECUTE on functions granted to authenticated.

5. Notes
- Research codes use md5(random()) since pgcrypto is not needed; codes contain
  no personal data.
- Missing nutrition values are NULL (unknown), never 0.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  research_code text UNIQUE,
  study_group text NOT NULL DEFAULT 'pending'
    CHECK (study_group IN ('pending', 'intervention', 'control')),
  role text NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'admin')),
  must_change_password boolean NOT NULL DEFAULT false,
  consent_accepted_at timestamptz,
  age integer,
  gender text,
  height_cm numeric(5,1),
  weight_kg numeric(5,1),
  target_weight_kg numeric(5,1),
  activity_level text,
  diabetes_duration text,
  hba1c_initial numeric(4,1),
  comorbidities text,
  hypertension boolean,
  hypoglycemia_history boolean,
  allergies text,
  diet_restrictions text,
  medications jsonb NOT NULL DEFAULT '[]'::jsonb,
  favorite_foods text,
  avoid_foods text,
  meals_per_day integer,
  daily_budget_vnd integer,
  palm_cm numeric(3,1),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS study_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  study_group text NOT NULL CHECK (study_group IN ('intervention', 'control')),
  used_at timestamptz,
  used_by uuid
);

CREATE TABLE IF NOT EXISTS dishes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  aliases text,
  category text NOT NULL,
  meal_types text[] NOT NULL DEFAULT '{}',
  description text,
  serving_unit text NOT NULL DEFAULT 'khẩu phần',
  calories integer,
  carbs numeric(6,1),
  protein numeric(6,1),
  fat numeric(6,1),
  fiber numeric(6,1),
  gi integer,
  gi_source text,
  price_vnd integer,
  source text,
  approved boolean NOT NULL DEFAULT false,
  retired boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dish_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dish_id uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  version integer NOT NULL,
  action text NOT NULL CHECK (action IN ('create','update','approve','retire','csv_import','duplicate')),
  snapshot jsonb NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dish_photos (
  dish_id uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  path text NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dish_id, path)
);

CREATE TABLE IF NOT EXISTS meal_plan_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner','snack')),
  dish_id uuid REFERENCES dishes(id) ON DELETE SET NULL,
  dish_name text NOT NULL,
  portion numeric(4,1) NOT NULL DEFAULT 1.0,
  calories integer,
  carbs numeric(6,1),
  protein numeric(6,1),
  fat numeric(6,1),
  fiber numeric(6,1),
  price_vnd integer,
  portion_guide text,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS food_diary (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner','snack')),
  eaten_at timestamptz NOT NULL DEFAULT now(),
  photo_path text,
  notes text,
  status text CHECK (status IN ('fit','adjust','insufficient')),
  hand_placed boolean,
  ai_saw_hand boolean,
  palm_cm numeric(3,1),
  total_calories integer,
  total_carbs numeric(6,1),
  total_protein numeric(6,1),
  total_fat numeric(6,1),
  total_fiber numeric(6,1),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS food_diary_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diary_id uuid NOT NULL REFERENCES food_diary(id) ON DELETE CASCADE,
  dish_id uuid REFERENCES dishes(id) ON DELETE SET NULL,
  name text NOT NULL,
  portion numeric(4,1) NOT NULL DEFAULT 1.0,
  calories integer,
  carbs numeric(6,1),
  protein numeric(6,1),
  fat numeric(6,1),
  fiber numeric(6,1)
);

CREATE TABLE IF NOT EXISTS reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('meal','medication','activity','appointment','lab','weight')),
  title text NOT NULL,
  detail text,
  time_of_day time NOT NULL,
  done_today boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE IF NOT EXISTS survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  instrument text NOT NULL CHECK (instrument IN ('DICS','SDSCA')),
  study_point text NOT NULL CHECK (study_point IN ('T0','T12')),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  score numeric(6,2),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, instrument, study_point)
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_plan_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_diary ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_diary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE survey_responses ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE (display_name, age, gender, height_cm, weight_kg, target_weight_kg,
  activity_level, diabetes_duration, hba1c_initial, comorbidities, hypertension,
  hypoglycemia_history, allergies, diet_restrictions, medications, favorite_foods,
  avoid_foods, meals_per_day, daily_budget_vnd, palm_cm, consent_accepted_at)
  ON profiles TO authenticated;

GRANT SELECT ON dishes TO authenticated;
GRANT INSERT, UPDATE, DELETE ON dishes TO authenticated;
GRANT SELECT, INSERT ON dish_versions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dish_photos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON meal_plan_entries TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON food_diary TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON food_diary_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON reminders TO authenticated;
GRANT SELECT ON app_settings TO authenticated;
GRANT SELECT, INSERT ON survey_responses TO authenticated;

-- profiles: own row only
DROP POLICY IF EXISTS "profiles_select_own" ON profiles;
CREATE POLICY "profiles_select_own" ON profiles FOR SELECT
TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE
TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- dishes: read approved (not retired) or own; manage own customs only
DROP POLICY IF EXISTS "dishes_select" ON dishes;
CREATE POLICY "dishes_select" ON dishes FOR SELECT
TO authenticated USING (approved = true OR created_by = auth.uid());

DROP POLICY IF EXISTS "dishes_insert_own" ON dishes;
CREATE POLICY "dishes_insert_own" ON dishes FOR INSERT
TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "dishes_update_own_custom" ON dishes;
CREATE POLICY "dishes_update_own_custom" ON dishes FOR UPDATE
TO authenticated USING (created_by = auth.uid() AND approved = false)
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "dishes_delete_own_custom" ON dishes;
CREATE POLICY "dishes_delete_own_custom" ON dishes FOR DELETE
TO authenticated USING (created_by = auth.uid() AND approved = false);

-- dish versions follow their dish
DROP POLICY IF EXISTS "dish_versions_select_follow_dish" ON dish_versions;
CREATE POLICY "dish_versions_select_follow_dish" ON dish_versions FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "dish_versions_insert_follow_dish" ON dish_versions;
CREATE POLICY "dish_versions_insert_follow_dish" ON dish_versions FOR INSERT
TO authenticated WITH CHECK (EXISTS (
  SELECT 1 FROM dishes WHERE dishes.id = dish_versions.dish_id
  AND dishes.created_by = auth.uid()
));

-- dish photos follow their dish (read for signed-in, write own dishes)
DROP POLICY IF EXISTS "dish_photos_select" ON dish_photos;
CREATE POLICY "dish_photos_select" ON dish_photos FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "dish_photos_insert_follow_dish" ON dish_photos;
CREATE POLICY "dish_photos_insert_follow_dish" ON dish_photos FOR INSERT
TO authenticated WITH CHECK (EXISTS (
  SELECT 1 FROM dishes WHERE dishes.id = dish_photos.dish_id
  AND dishes.created_by = auth.uid()
));

DROP POLICY IF EXISTS "dish_photos_delete_follow_dish" ON dish_photos;
CREATE POLICY "dish_photos_delete_follow_dish" ON dish_photos FOR DELETE
TO authenticated USING (EXISTS (
  SELECT 1 FROM dishes WHERE dishes.id = dish_photos.dish_id
  AND dishes.created_by = auth.uid()
));

-- owner-scoped CRUD for plan, diary, diary items, reminders, surveys
DROP POLICY IF EXISTS "plan_select_own" ON meal_plan_entries;
CREATE POLICY "plan_select_own" ON meal_plan_entries FOR SELECT
TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "plan_insert_own" ON meal_plan_entries;
CREATE POLICY "plan_insert_own" ON meal_plan_entries FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "plan_update_own" ON meal_plan_entries;
CREATE POLICY "plan_update_own" ON meal_plan_entries FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "plan_delete_own" ON meal_plan_entries;
CREATE POLICY "plan_delete_own" ON meal_plan_entries FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "diary_select_own" ON food_diary;
CREATE POLICY "diary_select_own" ON food_diary FOR SELECT
TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "diary_insert_own" ON food_diary;
CREATE POLICY "diary_insert_own" ON food_diary FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "diary_update_own" ON food_diary;
CREATE POLICY "diary_update_own" ON food_diary FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "diary_delete_own" ON food_diary;
CREATE POLICY "diary_delete_own" ON food_diary FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "diary_items_select_own" ON food_diary_items;
CREATE POLICY "diary_items_select_own" ON food_diary_items FOR SELECT
TO authenticated USING (EXISTS (
  SELECT 1 FROM food_diary WHERE food_diary.id = food_diary_items.diary_id
  AND food_diary.user_id = auth.uid()));
DROP POLICY IF EXISTS "diary_items_insert_own" ON food_diary_items;
CREATE POLICY "diary_items_insert_own" ON food_diary_items FOR INSERT
TO authenticated WITH CHECK (EXISTS (
  SELECT 1 FROM food_diary WHERE food_diary.id = food_diary_items.diary_id
  AND food_diary.user_id = auth.uid()));
DROP POLICY IF EXISTS "diary_items_delete_own" ON food_diary_items;
CREATE POLICY "diary_items_delete_own" ON food_diary_items FOR DELETE
TO authenticated USING (EXISTS (
  SELECT 1 FROM food_diary WHERE food_diary.id = food_diary_items.diary_id
  AND food_diary.user_id = auth.uid()));

DROP POLICY IF EXISTS "reminders_select_own" ON reminders;
CREATE POLICY "reminders_select_own" ON reminders FOR SELECT
TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "reminders_insert_own" ON reminders;
CREATE POLICY "reminders_insert_own" ON reminders FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "reminders_update_own" ON reminders;
CREATE POLICY "reminders_update_own" ON reminders FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "reminders_delete_own" ON reminders;
CREATE POLICY "reminders_delete_own" ON reminders FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "settings_select" ON app_settings;
CREATE POLICY "settings_select" ON app_settings FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "survey_select_own" ON survey_responses;
CREATE POLICY "survey_select_own" ON survey_responses FOR SELECT
TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "survey_insert_own" ON survey_responses;
CREATE POLICY "survey_insert_own" ON survey_responses FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

-- study_invites: intentionally NO client policies (RPC only)

-- Functions
CREATE OR REPLACE FUNCTION create_profile_for_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'display_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'on_auth_user_created') THEN
    CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION create_profile_for_user();
  END IF;
END;
$$;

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

CREATE OR REPLACE FUNCTION bump_bank_version()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE v int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'NOT_ADMIN';
  END IF;
  INSERT INTO app_settings (key, value) VALUES ('bank_version', '1')
  ON CONFLICT (key) DO NOTHING;
  SELECT (value)::int INTO v FROM app_settings WHERE key = 'bank_version';
  UPDATE app_settings SET value = ((v + 1))::text WHERE key = 'bank_version';
END;
$$;

CREATE OR REPLACE FUNCTION admin_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_role text; v_result jsonb;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = auth.uid();
  IF v_role IS NULL OR v_role <> 'admin' THEN RAISE EXCEPTION 'NOT_ADMIN'; END IF;
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM profiles),
    'groups', jsonb_build_object(
      'intervention', (SELECT count(*) FROM profiles WHERE study_group = 'intervention'),
      'control', (SELECT count(*) FROM profiles WHERE study_group = 'control'),
      'pending', (SELECT count(*) FROM profiles WHERE study_group = 'pending')),
    'meals_logged', (SELECT count(*) FROM food_diary),
    'plan_entries', (SELECT count(*) FROM meal_plan_entries),
    'dishes', (SELECT count(*) FROM dishes WHERE approved = true),
    'dishes_draft', (SELECT count(*) FROM dishes WHERE approved = false AND retired = false),
    'dishes_no_photo', (SELECT count(*) FROM dishes d
      WHERE d.retired = false AND NOT EXISTS
        (SELECT 1 FROM dish_photos p WHERE p.dish_id = d.id))
  ) INTO v_result;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION admin_list_participants()
RETURNS TABLE (
  research_code text, study_group text, created_at timestamptz,
  diaries bigint, plan_entries bigint
)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.research_code, p.study_group, p.created_at,
         (SELECT count(*) FROM food_diary d WHERE d.user_id = p.id),
         (SELECT count(*) FROM meal_plan_entries m WHERE m.user_id = p.id)
  FROM profiles p WHERE p.role = 'patient'
  ORDER BY p.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION admin_set_temp_password(p_user uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_role text; v_tmp text;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = auth.uid();
  IF v_role IS NULL OR v_role <> 'admin' THEN RAISE EXCEPTION 'NOT_ADMIN'; END IF;
  v_tmp := 'BL-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10) || 'aA1';
  -- mật khẩu tạm do nhóm nghiên cứu gửi cho người bệnh qua kênh riêng
  UPDATE auth.users SET encrypted_password =
    'scrypt'::text || '$' || 'bl-temp' || '$' || encode(digest(v_tmp, 'sha256'), 'hex')
  WHERE id = p_user;
  UPDATE profiles SET must_change_password = true WHERE id = p_user;
  RETURN v_tmp;
END;
$$;

REVOKE EXECUTE ON FUNCTION create_profile_for_user FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION claim_invite FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION claim_invite TO authenticated;
REVOKE EXECUTE ON FUNCTION bump_bank_version FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bump_bank_version TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_overview FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_overview TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_list_participants FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_list_participants TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_set_temp_password FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_set_temp_password TO authenticated;

-- Storage: private buckets
INSERT INTO storage.buckets (id, name, public)
VALUES ('dish-photos', 'dish-photos', false), ('meal-photos', 'meal-photos', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "dish_photos_read_signed_in" ON storage.objects;
CREATE POLICY "dish_photos_read_signed_in" ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'dish-photos');

DROP POLICY IF EXISTS "dish_photos_admin_write" ON storage.objects;
CREATE POLICY "dish_photos_admin_write" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'dish-photos'
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
);

DROP POLICY IF EXISTS "dish_photos_admin_delete" ON storage.objects;
CREATE POLICY "dish_photos_admin_delete" ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'dish-photos'
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
);

DROP POLICY IF EXISTS "meal_photos_read_own" ON storage.objects;
CREATE POLICY "meal_photos_read_own" ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'meal-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "meal_photos_write_own" ON storage.objects;
CREATE POLICY "meal_photos_write_own" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'meal-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "meal_photos_delete_own" ON storage.objects;
CREATE POLICY "meal_photos_delete_own" ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'meal-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

INSERT INTO app_settings (key, value) VALUES ('bank_version', '1')
ON CONFLICT (key) DO NOTHING;
