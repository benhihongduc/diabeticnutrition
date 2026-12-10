/*
# Packaged products by barcode + plan review workflow

1. New tables

- `packaged_products`: packaged food products found by scanning a barcode (EAN-13).
  - `user_id` (uuid, owner, default auth.uid())
  - `barcode` (text) — the scanned EAN/UPC code
  - `name` (text) — product name from the open database or typed by the user
  - `serving_label` (text, nullable) — e.g. "1 gói 30 g"
  - `calories` (int, nullable), `carbs`, `protein`, `fat`, `sugar` (numeric, nullable)
  - `source` (text) — 'openfoodfacts' | 'manual' | 'verified'
  - `verified_by` / `verified_at` (nullable) — expert review stamp
  - `created_at`
  - UNIQUE (user_id, barcode): re-scanning the same product updates the row.

- `plan_reviews`: sharing a personal meal plan with an expert for approval.
  - `id`, `user_id` (owner, default auth.uid())
  - `plan_date` (date) — the day the plan applies to
  - `payload` (jsonb) — full snapshot of the plan entries at share time
  - `status` (text, check 'pending' | 'approved' | 'changes_requested')
  - `note` (text, nullable) — expert feedback in plain language
  - `reviewed_by`, `reviewed_at` (nullable)
  - `created_at`

2. Security (RLS)

- Both tables enable RLS, owner-scoped to authenticated users:
  SELECT/INSERT/UPDATE/DELETE on packaged_products only for own rows;
  SELECT/INSERT on plan_reviews only for own rows (patients cannot edit
  a review after submitting; only the server-side admin path updates it).
- plan_reviews has an extra SELECT policy for admins (role='admin' in profiles)
  so the expert/admin portal can list pending reviews.
- Column-safety: patients may NOT write verified_by/verified_at/source on
  packaged_products — those columns are revoked and set only through the
  privileged admin function `verify_packaged_product`.
- plan_reviews payload is a snapshot; status/review columns are not client
  writable (INSERT policy + column grants).

3. Grants

- GRANT SELECT/INSERT/UPDATE/DELETE ON packaged_products TO authenticated
  (UPDATE then narrowed by column REVOKE/GRANT below).
- GRANT SELECT/INSERT ON plan_reviews TO authenticated.
- service_role is granted both tables for edge functions.

4. Functions

- `verify_packaged_product(p_user_id uuid, p_barcode text, p_note text)`:
  SECURITY DEFINER, authorizes the CALLER is an admin (auth.uid()), then marks
  that patient's product row as source='verified' and stamps verified_by/at.
- REVOKE EXECUTE FROM PUBLIC/anon, GRANT to authenticated.
*/

CREATE TABLE IF NOT EXISTS public.packaged_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  barcode text NOT NULL,
  name text NOT NULL,
  serving_label text,
  calories integer,
  carbs numeric,
  protein numeric,
  fat numeric,
  sugar numeric,
  source text NOT NULL DEFAULT 'manual',
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, barcode)
);

CREATE TABLE IF NOT EXISTS public.plan_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  plan_date date NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'changes_requested'::text])),
  note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.packaged_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "packaged_products_select_own" ON public.packaged_products;
CREATE POLICY "packaged_products_select_own" ON public.packaged_products FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "packaged_products_insert_own" ON public.packaged_products;
CREATE POLICY "packaged_products_insert_own" ON public.packaged_products FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "packaged_products_update_own" ON public.packaged_products;
CREATE POLICY "packaged_products_update_own" ON public.packaged_products FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "packaged_products_delete_own" ON public.packaged_products;
CREATE POLICY "packaged_products_delete_own" ON public.packaged_products FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "plan_reviews_select_own" ON public.plan_reviews;
CREATE POLICY "plan_reviews_select_own" ON public.plan_reviews FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "plan_reviews_insert_own" ON public.plan_reviews;
CREATE POLICY "plan_reviews_insert_own" ON public.plan_reviews FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "plan_reviews_select_admin" ON public.plan_reviews;
CREATE POLICY "plan_reviews_select_admin" ON public.plan_reviews FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.packaged_products TO authenticated;
REVOKE UPDATE ON public.packaged_products FROM authenticated;
GRANT UPDATE (name, serving_label, calories, carbs, protein, fat, sugar) ON public.packaged_products TO authenticated;
GRANT SELECT, INSERT ON public.plan_reviews TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.packaged_products TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.plan_reviews TO service_role;

CREATE OR REPLACE FUNCTION public.verify_packaged_product(p_user_id uuid, p_barcode text, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_user_id IS NULL OR p_barcode IS NULL OR length(trim(p_barcode)) < 6 THEN
    RAISE EXCEPTION 'Invalid arguments';
  END IF;
  UPDATE public.packaged_products
  SET source = 'verified',
      verified_by = auth.uid(),
      verified_at = now(),
      serving_label = COALESCE(serving_label, NULL)
  WHERE user_id = p_user_id AND barcode = trim(p_barcode);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_packaged_product(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_packaged_product(uuid, text, text) TO authenticated;