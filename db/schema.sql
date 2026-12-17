CREATE TABLE IF NOT EXISTS public.pricing_rules (
  product_slug text PRIMARY KEY,
  settings jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_intents (
  id text PRIMARY KEY,
  data jsonb NOT NULL,
  state text NOT NULL DEFAULT 'ready'
    CHECK (state IN ('ready', 'sending', 'unknown', 'placed', 'rejected')),
  order_data jsonb,
  error_code text,
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS order_intents_state_created
  ON public.order_intents (state, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS order_intents_active_target
  ON public.order_intents (
    (data->>'variantId'), (data->>'target'), (coalesce(data->>'zone', '')), (data->>'quantity')
  ) WHERE state IN ('sending', 'unknown');

CREATE TABLE IF NOT EXISTS public.login_attempts (
  client_key text PRIMARY KEY,
  attempt_count integer NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS public.studio_credentials (
  username text PRIMARY KEY,
  password_hash text NOT NULL
);

-- These tables are accessed by the server over PostgreSQL.
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_credentials ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pricing_rules, public.order_intents,
  public.login_attempts, public.studio_credentials FROM PUBLIC;

DO $$
DECLARE
  api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
  LOOP
    EXECUTE format(
      'REVOKE ALL ON public.pricing_rules, public.order_intents, public.login_attempts, public.studio_credentials FROM %I',
      api_role
    );
  END LOOP;
END $$;
