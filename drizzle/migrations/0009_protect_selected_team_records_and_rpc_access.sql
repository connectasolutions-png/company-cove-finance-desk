CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT ((select auth.uid()) = _user_id OR (select auth.role()) = 'service_role') AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role); $$;
CREATE OR REPLACE FUNCTION public.cf_user_workspace_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT m.workspace_id FROM public.cf_workspace_members m JOIN public.cf_workspaces w ON w.id=m.workspace_id WHERE m.user_id=(select auth.uid()) AND COALESCE(m.status,'active') NOT IN ('inactive','disabled') AND COALESCE(w.admin_status,'active') <> 'suspended'; $$;
CREATE FUNCTION public.cf_finance_workspace_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT m.workspace_id FROM public.cf_workspace_members m JOIN public.cf_workspaces w ON w.id=m.workspace_id WHERE m.user_id=(select auth.uid()) AND COALESCE(m.status,'active') NOT IN ('inactive','disabled') AND COALESCE(w.admin_status,'active') <> 'suspended' AND (m.role='owner' OR m.job_role='proprietario' OR CASE WHEN jsonb_typeof(m.permissions->'finance')='array' THEN (m.permissions->'finance') ? 'view' ELSE COALESCE(NULLIF(m.job_role,''), CASE WHEN m.role='admin' THEN 'administrador' ELSE 'cobranca' END) IN ('administrador','financeiro','cobranca','leitura') END); $$;
REVOKE EXECUTE ON FUNCTION public.cf_finance_workspace_ids() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cf_finance_workspace_ids() TO authenticated,service_role;
DO $$ DECLARE t text; p record; BEGIN
FOREACH t IN ARRAY ARRAY['cf_bank_movements','cf_bank_accounts','cf_bank_statements','cf_bank_reconciliation_history','cf_budget_history','cf_client_contacts','cf_client_journey_history','cf_negotiations','cf_automation_controls','cf_automation_runs','cf_charge_history','cf_budget_rule_settings','cf_referrals'] LOOP
EXECUTE format('REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.%I FROM PUBLIC,anon,authenticated',t);
EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
END LOOP;
FOREACH t IN ARRAY ARRAY['cf_bank_movements','cf_bank_reconciliation_history','cf_budget_history'] LOOP
FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,t); END LOOP;
EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_finance_workspace_ids()) OR (SELECT public.has_role((SELECT auth.uid()), ''global_admin'')))', t||'_finance_read',t);
END LOOP; END $$;
REVOKE EXECUTE ON FUNCTION public.cf_privacy_retention_candidates(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cf_privacy_retention_candidates(uuid,integer) TO service_role;
REVOKE EXECUTE ON FUNCTION public.cf_claim_payment_confirmed_whatsapp(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cf_claim_payment_confirmed_whatsapp(uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION public.cf_rate_limit_hit(text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cf_rate_limit_hit(text,integer,integer) TO service_role;
ALTER POLICY cf_wl_plans_select_auth ON public.cf_wl_plans USING (active = true OR (SELECT public.has_role((SELECT auth.uid()), 'global_admin')));