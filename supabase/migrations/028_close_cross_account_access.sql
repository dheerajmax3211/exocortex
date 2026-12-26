-- Migration 028: stop accounts (and signed-out visitors) reading each other's memories.
--
-- The search functions accept a user id. Before migration 010 they ran with the
-- owner's rights, so any caller could pass someone else's id. This file is safe
-- to run more than once and on a project stopped at any earlier migration.

DO $$
DECLARE
  fn record;
BEGIN
  -- Run as the caller, so row level security decides what is visible.
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'search_entities', 'entity_neighborhood', 'list_by_relation',
        'hybrid_graph_search', 'compute_graph_centrality',
        'mutate_entity_state', 'complete_extraction_job'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY INVOKER', fn.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn.sig);
  END LOOP;

  -- Maintenance functions work across accounts: server jobs only.
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('find_duplicate_entities', 'claim_extraction_job')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn.sig);
  END LOOP;

  -- Migration 008 created this table without row level security.
  IF to_regclass('public.entity_state_ledger') IS NOT NULL THEN
    ALTER TABLE public.entity_state_ledger ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS entity_state_ledger_own_rows ON public.entity_state_ledger;
    CREATE POLICY entity_state_ledger_own_rows ON public.entity_state_ledger
      FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END;
$$;
