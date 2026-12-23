-- ETAPA 2 — Credenciais Mercado Pago da plataforma (reutiliza o mesmo formato criptografado)
CREATE TABLE IF NOT EXISTS public.cf_platform_mp_credentials (
  id text PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  public_key text NOT NULL DEFAULT '',
  access_token_ciphertext text NOT NULL DEFAULT '',
  access_token_last4 text NOT NULL DEFAULT '',
  webhook_secret_ciphertext text,
  webhook_secret_last4 text,
  environment text NOT NULL DEFAULT 'production',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_platform_mp_credentials TO service_role;
ALTER TABLE public.cf_platform_mp_credentials ENABLE ROW LEVEL SECURITY;

-- Garante que o administrador global também possua empresa própria (duplo contexto)
CREATE OR REPLACE FUNCTION public.cf_ensure_admin_workspace()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  account_email text;
  ws public.cf_workspaces;
  mem public.cf_workspace_members;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sessão obrigatória' USING ERRCODE = '42501'; END IF;
  IF NOT public.has_role(uid, 'global_admin') THEN
    RAISE EXCEPTION 'Acesso exclusivo do administrador global' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO mem FROM public.cf_workspace_members WHERE user_id = uid ORDER BY created_at LIMIT 1;
  IF FOUND THEN
    SELECT * INTO ws FROM public.cf_workspaces WHERE id = mem.workspace_id;
    RETURN jsonb_build_object('workspace', to_jsonb(ws) - 'webhook_secret', 'membership', jsonb_build_object('role', mem.role, 'display_name', mem.display_name));
  END IF;
  SELECT email INTO account_email FROM auth.users WHERE id = uid;
  INSERT INTO public.cf_workspaces(name, slug, owner_user_id, email)
  VALUES('Minha Empresa', 'admin-empresa-' || gen_random_uuid()::text, uid, coalesce(account_email, ''))
  RETURNING * INTO ws;
  INSERT INTO public.cf_workspace_members(workspace_id, user_id, role, display_name)
  VALUES(ws.id, uid, 'owner', 'Administrador') RETURNING * INTO mem;
  INSERT INTO public.cf_evolution_config(workspace_id) VALUES(ws.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.cf_ai_agent_config(workspace_id) VALUES(ws.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.cf_mp_credentials(workspace_id) VALUES(ws.id) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('workspace', to_jsonb(ws) - 'webhook_secret', 'membership', jsonb_build_object('role', mem.role, 'display_name', mem.display_name));
END; $$;
REVOKE ALL ON FUNCTION public.cf_ensure_admin_workspace() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cf_ensure_admin_workspace() TO authenticated;
