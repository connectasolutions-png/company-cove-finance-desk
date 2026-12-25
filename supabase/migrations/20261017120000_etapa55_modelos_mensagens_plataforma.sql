-- Fase 55 — Modelos de mensagens de envio editáveis pela Central Administrativa
-- Permite que o administrador global visualize e edite as mensagens padrão da plataforma
-- (régua de cobrança WhatsApp e Central Multicanal: e-mail, SMS e WhatsApp) e também
-- os modelos personalizados de cada empresa.

CREATE TABLE IF NOT EXISTS public.cf_platform_message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL DEFAULT 'comm' CHECK (scope IN ('comm', 'collection')),
  template_key text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  name text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, template_key, channel)
);

CREATE INDEX IF NOT EXISTS cf_platform_message_templates_scope_idx
  ON public.cf_platform_message_templates(scope, template_key);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cf_platform_message_templates TO authenticated;
GRANT ALL ON public.cf_platform_message_templates TO service_role;

ALTER TABLE public.cf_platform_message_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cf_platform_message_templates_admin ON public.cf_platform_message_templates;
CREATE POLICY cf_platform_message_templates_admin ON public.cf_platform_message_templates
  FOR ALL TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')))
  WITH CHECK ((SELECT public.has_role((select auth.uid()), 'global_admin')));
