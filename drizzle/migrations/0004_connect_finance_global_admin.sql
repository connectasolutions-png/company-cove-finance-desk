CREATE TYPE public.app_role AS ENUM ('global_admin');
CREATE TABLE public.user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, role public.app_role NOT NULL, UNIQUE(user_id,role));
GRANT SELECT ON public.user_roles TO authenticated; GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_roles_self_read ON public.user_roles FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
CREATE TABLE public.cf_platform_audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id uuid, target_user_id uuid, action text NOT NULL, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.cf_platform_audit_logs TO authenticated; GRANT ALL ON public.cf_platform_audit_logs TO service_role;
ALTER TABLE public.cf_platform_audit_logs ENABLE ROW LEVEL SECURITY;
CREATE INDEX cf_platform_audit_actor ON public.cf_platform_audit_logs(actor_user_id,created_at DESC);
CREATE INDEX cf_platform_audit_target ON public.cf_platform_audit_logs(target_user_id);
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role); $$;
REVOKE ALL ON FUNCTION public.has_role(uuid,public.app_role) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO authenticated,service_role;
CREATE POLICY platform_audit_admin_read ON public.cf_platform_audit_logs FOR SELECT TO authenticated USING((select public.has_role((select auth.uid()),'global_admin')));
CREATE FUNCTION public.cf_assign_primary_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.email_confirmed_at IS NOT NULL AND lower(trim(NEW.email))='suporteconnectasolutions@gmail.com' THEN
  INSERT INTO public.user_roles(user_id,role) VALUES(NEW.id,'global_admin') ON CONFLICT DO NOTHING;
  IF FOUND THEN INSERT INTO public.cf_platform_audit_logs(actor_user_id,target_user_id,action) VALUES(NEW.id,NEW.id,'primary_admin_confirmed'); END IF;
 END IF; RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.cf_assign_primary_admin() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER cf_assign_primary_admin AFTER INSERT OR UPDATE OF email_confirmed_at,email ON auth.users FOR EACH ROW EXECUTE FUNCTION public.cf_assign_primary_admin();
CREATE FUNCTION public.cf_grant_global_admin(target uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'global_admin') THEN RAISE EXCEPTION 'Acesso exclusivo do administrador global' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=target AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Conta confirmada não encontrada'; END IF;
 INSERT INTO public.user_roles(user_id,role) VALUES(target,'global_admin') ON CONFLICT DO NOTHING;
 IF FOUND THEN INSERT INTO public.cf_platform_audit_logs(actor_user_id,target_user_id,action) VALUES(auth.uid(),target,'global_admin_granted'); END IF;
END; $$;
REVOKE ALL ON FUNCTION public.cf_grant_global_admin(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.cf_grant_global_admin(uuid) TO authenticated;
REVOKE SELECT ON public.cf_workspaces FROM authenticated;
GRANT SELECT(id,name,slug,owner_user_id,document_cnpj,phone,email,address,logo_url,pix_key_label,auto_remind_days_before,auto_remind_on_due,auto_remind_days_after,created_at,updated_at) ON public.cf_workspaces TO authenticated;
CREATE FUNCTION public.cf_bootstrap_workspace(workspace_name text,display_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); ws public.cf_workspaces; mem public.cf_workspace_members; account_email text;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Sessão obrigatória' USING ERRCODE='42501'; END IF;
 SELECT email INTO account_email FROM auth.users WHERE id=uid AND email_confirmed_at IS NOT NULL;
 IF account_email IS NULL THEN RAISE EXCEPTION 'Confirme o e-mail' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT * INTO mem FROM public.cf_workspace_members WHERE user_id=uid ORDER BY created_at LIMIT 1;
 IF FOUND THEN SELECT * INTO ws FROM public.cf_workspaces WHERE id=mem.workspace_id;
 ELSE
  IF length(trim(workspace_name))<2 THEN RAISE EXCEPTION 'Informe o nome da empresa'; END IF;
  INSERT INTO public.cf_workspaces(name,slug,owner_user_id,email) VALUES(left(trim(workspace_name),80),'empresa-'||gen_random_uuid()::text,uid,account_email) RETURNING * INTO ws;
  INSERT INTO public.cf_workspace_members(workspace_id,user_id,role,display_name) VALUES(ws.id,uid,'owner',left(trim(display_name),80)) RETURNING * INTO mem;
  INSERT INTO public.cf_evolution_config(workspace_id) VALUES(ws.id);
  INSERT INTO public.cf_ai_agent_config(workspace_id) VALUES(ws.id);
  INSERT INTO public.cf_mp_credentials(workspace_id) VALUES(ws.id);
  INSERT INTO public.cf_workflows(workspace_id,name,nodes,edges) VALUES(ws.id,'Fluxo Principal · Cobranças & Leads WhatsApp IA', '[{"id":"trigger-webhook","type":"trigger","title":"Webhook Evolution API","subtitle":"Recebe mensagens no evento messages.upsert e sanitiza telefone BR (+55)","enabled":true,"config":{"event":"messages.upsert","ignoreGroups":true}},{"id":"catalog-sync","type":"context","title":"Contexto Cobranças, Serviços & Base","subtitle":"Carrega em tempo real cobranças pendentes, PIX ativos e FAQ do workspace","enabled":true,"config":{"includePendingCharges":true,"includeKnowledgeBase":true,"includeAgenda":true}},{"id":"ai-agent","type":"ai","title":"Agente IA OpenAI","subtitle":"Envia 2ª via PIX, responde dúvidas financeiras e qualifica novos leads","enabled":true,"config":{"sendPixCopyOnRequest":true,"qualifyLeads":true}},{"id":"order-create","type":"action","title":"Registrar Lead / Retorno no CRM","subtitle":"Salva novos leads qualificados no funil comercial e cria lembretes na Agenda","enabled":true,"config":{"initialStage":"novo","source":"whatsapp_ia"}},{"id":"evolution-reply","type":"reply","title":"Disparo Evolution API","subtitle":"Envia resposta e chave PIX no WhatsApp gravando log completo em cf_messages","enabled":true,"config":{"sanitizePhone":true,"retryOnFail":true}}]'::jsonb,'[{"from":"trigger-webhook","to":"catalog-sync"},{"from":"catalog-sync","to":"ai-agent"},{"from":"ai-agent","to":"order-create"},{"from":"order-create","to":"evolution-reply"}]'::jsonb);
  INSERT INTO public.cf_audit_logs(workspace_id,actor_user_id,action,entity_type) VALUES(ws.id,uid,'workspace_created','workspace');
 END IF;
 RETURN jsonb_build_object('workspace',to_jsonb(ws)-'webhook_secret','membership',jsonb_build_object('role',mem.role,'display_name',mem.display_name));
END; $$;
REVOKE ALL ON FUNCTION public.cf_bootstrap_workspace(text,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.cf_bootstrap_workspace(text,text) TO authenticated;
