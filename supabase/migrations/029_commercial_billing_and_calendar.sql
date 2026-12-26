-- Migration 029: dedicated per-user Stripe billing subscriptions & Google Calendar sync tables.
-- Safe to run more than once. Enforces strict Row-Level Security and revokes anon access.

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  status text NOT NULL DEFAULT 'free',
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_end timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.calendar_connections (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google',
  email text,
  access_token text NOT NULL,
  refresh_token text,
  token_expires_at timestamptz,
  digest_email text,
  digest_hour_utc integer NOT NULL DEFAULT 8,
  pre_call_alerts boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  title text NOT NULL,
  start_at timestamptz NOT NULL,
  end_at timestamptz,
  attendees jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text,
  matched_client_name text,
  pre_call_sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, external_id)
);

CREATE INDEX IF NOT EXISTS calendar_events_user_start_idx
  ON public.calendar_events (user_id, start_at);

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_subscriptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.calendar_connections FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.calendar_events FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.user_subscriptions TO authenticated;
GRANT ALL ON TABLE public.user_subscriptions TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_connections TO authenticated;
GRANT ALL ON TABLE public.calendar_connections TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO authenticated;
GRANT ALL ON TABLE public.calendar_events TO service_role;

DROP POLICY IF EXISTS user_subscriptions_select_own ON public.user_subscriptions;
CREATE POLICY user_subscriptions_select_own ON public.user_subscriptions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS calendar_connections_own_rows ON public.calendar_connections;
CREATE POLICY calendar_connections_own_rows ON public.calendar_connections
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS calendar_events_own_rows ON public.calendar_events;
CREATE POLICY calendar_events_own_rows ON public.calendar_events
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
