import { useQuery } from "@tanstack/react-query";
import { adminRequest } from "@/services/admin";
import { summarizeAnalytics, readAnalyticsEvents } from "@/lib/analytics";

interface SeoPayload {
  window_days: number;
  page_views: number;
  unique_sessions: number;
  by_source: Array<{ source: string; views: number }>;
  by_path: Array<{ path: string; views: number }>;
  by_campaign: Array<{ campaign: string; views: number }>;
  conversions: {
    signup_started: number;
    signup_completed: number;
    trial_started: number;
    checkout_started: number;
    purchase_completed: number;
    cta_click: number;
  };
  signup_rate: number;
  purchase_rate: number;
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function AdminSeoPanel() {
  const q = useQuery({
    queryKey: ["admin", "seo"],
    queryFn: () => adminRequest<SeoPayload>("seo"),
    retry: false,
  });

  const local = summarizeAnalytics(readAnalyticsEvents());
  const data = q.data;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Aquisição orgânica e conversão</p>
        <p className="text-xs text-muted-foreground mt-1">
          Eventos anônimos registrados nas páginas públicas (sem dados pessoais). A coleta no
          navegador é opcional e depende de VITE_ANALYTICS_ENDPOINT apontando para
          /api/public/cf-analytics.
        </p>
      </div>

      {q.isError ? (
        <div className="cf-card p-4 text-sm">
          <p className="font-semibold">Indicadores do servidor indisponíveis</p>
          <p className="text-xs text-muted-foreground mt-1">
            {q.error instanceof Error ? q.error.message : "Não foi possível carregar os dados."}
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Visitas (servidor)"
          value={data ? String(data.page_views) : "—"}
          hint={data ? `Últimos ${data.window_days} dias` : "Carregando..."}
        />
        <Metric
          label="Sessões únicas"
          value={data ? String(data.unique_sessions) : "—"}
          hint="Identificador anônimo por navegador"
        />
        <Metric
          label="Conversão em cadastro"
          value={data ? pct(data.signup_rate) : "—"}
          hint={data ? `${data.conversions.signup_completed} cadastros / ${data.page_views} visitas` : undefined}
        />
        <Metric
          label="Conversão em compra"
          value={data ? pct(data.purchase_rate) : "—"}
          hint={data ? `${data.conversions.purchase_completed} compras / ${data.page_views} visitas` : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="cf-card p-4">
          <p className="text-sm font-semibold mb-2">Origem do tráfego</p>
          {(data?.by_source ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem eventos registrados no período.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {(data?.by_source ?? []).map((row) => (
                <li key={row.source} className="flex justify-between gap-2">
                  <span className="truncate">{row.source}</span>
                  <span className="font-mono-num">{row.views}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="cf-card p-4">
          <p className="text-sm font-semibold mb-2">Páginas mais acessadas</p>
          {(data?.by_path ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem eventos registrados no período.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {(data?.by_path ?? []).map((row) => (
                <li key={row.path} className="flex justify-between gap-2">
                  <span className="truncate">{row.path}</span>
                  <span className="font-mono-num">{row.views}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="cf-card p-4">
          <p className="text-sm font-semibold mb-2">Campanhas (utm_campaign)</p>
          {(data?.by_campaign ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma campanha identificada no período.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {(data?.by_campaign ?? []).map((row) => (
                <li key={row.campaign} className="flex justify-between gap-2">
                  <span className="truncate">{row.campaign}</span>
                  <span className="font-mono-num">{row.views}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Funil de conversão (servidor)</p>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Cadastro iniciado</p>
            <p className="font-bold font-mono-num">{data?.conversions.signup_started ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Cadastro concluído</p>
            <p className="font-bold font-mono-num">{data?.conversions.signup_completed ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Teste iniciado</p>
            <p className="font-bold font-mono-num">{data?.conversions.trial_started ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Checkout iniciado</p>
            <p className="font-bold font-mono-num">{data?.conversions.checkout_started ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Compra concluída</p>
            <p className="font-bold font-mono-num">{data?.conversions.purchase_completed ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Cliques em CTA</p>
            <p className="font-bold font-mono-num">{data?.conversions.cta_click ?? 0}</p>
          </div>
        </div>
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Resumo local deste navegador</p>
        <p className="text-xs text-muted-foreground">
          {local.pageViews} visitas · {local.uniqueSessions} sessões · {local.conversions.signupCompleted}{" "}
          cadastros · {local.conversions.purchaseCompleted} compras · {local.conversions.ctaClicks} cliques em CTA
        </p>
      </section>
    </div>
  );
}
