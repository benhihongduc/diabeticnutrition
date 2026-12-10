/*
# Plan review chat messages

1. Purpose
- Lets a patient ask the expert direct questions about a submitted meal plan
  review, and lets the admin/expert reply, in a thread attached to each
  plan_reviews row.

2. New table
- `plan_review_messages`
  - `id` uuid primary key
  - `review_id` uuid NOT NULL — references plan_reviews(id) (no FK to keep
    snapshot semantics; orphan rows are harmless and hidden by RLS)
  - `user_id` uuid NOT NULL DEFAULT auth.uid() — the patient who owns the thread
  - `sender_role` text NOT NULL CHECK ('patient' | 'admin')
  - `body` text NOT NULL CHECK (length <= 2000)
  - `created_at` timestamptz default now()

3. Security (RLS)
- Enable RLS. Policies:
  - Patient: SELECT/INSERT own rows (user_id = auth.uid()).
  - Admin: SELECT/INSERT any row (caller is admin in profiles).
  - No UPDATE/DELETE for either — messages are append-only.
- Grants: SELECT, INSERT to authenticated; service_role full.
- Server-side validation: body length capped by CHECK; sender_role is set by
  the database only via WITH CHECK — clients may not insert rows as 'admin'
  because the admin policy additionally verifies profiles.role='admin' for
  the caller, and a patient inserting sender_role='admin' fails the patient
  policy's own-row check unless they also pass the admin EXISTS test, which
  requires an admin account. To make this airtight the INSERT policies add a
  sender_role consistency check.
*/

CREATE TABLE IF NOT EXISTS public.plan_review_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  sender_role text NOT NULL CHECK (sender_role = ANY (ARRAY['patient'::text, 'admin'::text])),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.plan_review_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "review_msgs_select_own" ON public.plan_review_messages;
CREATE POLICY "review_msgs_select_own" ON public.plan_review_messages FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "review_msgs_insert_own_patient" ON public.plan_review_messages;
CREATE POLICY "review_msgs_insert_own_patient" ON public.plan_review_messages FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id AND sender_role = 'patient');

DROP POLICY IF EXISTS "review_msgs_select_admin" ON public.plan_review_messages;
CREATE POLICY "review_msgs_select_admin" ON public.plan_review_messages FOR SELECT
TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
);

DROP POLICY IF EXISTS "review_msgs_insert_admin" ON public.plan_review_messages;
CREATE POLICY "review_msgs_insert_admin" ON public.plan_review_messages FOR INSERT
TO authenticated
WITH CHECK (
  sender_role = 'admin'
  AND EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
);

GRANT SELECT, INSERT ON public.plan_review_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_review_messages TO service_role;