import React, { useState } from "react";
import { BadgePercent, Plus, Trash2, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { partnerApi, type PartnerOverview } from "@/services/partner";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const PartnerOffersPanel: React.FC<{
  data: PartnerOverview;
  onChanged: () => Promise<void> | void;
}> = ({ data, onChanged }) => {
  const { notify } = useApp();
  const p = data.partner;
  const allowed = data.official_plans.filter((plan) => p.allowed_plan_slugs.includes(plan.slug));
  const [name, setName] = useState("");
  const [planSlug, setPlanSlug] = useState(allowed[0]?.slug ?? "");
  const [price, setPrice] = useState("");
  const [benefits, setBenefits] = useState("");
  const [offerCode, setOfferCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [subName, setSubName] = useState("");
  const [subEmail, setSubEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const selectedPlan = data.official_plans.find((plan) => plan.slug === planSlug);
  const floorCents = Math.max(
    p.license_cost_cents,
    Math.ceil((selectedPlan?.price_cents ?? 0) * (1 - p.max_discount_pct / 100)),
  );

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível concluir a ação.", "bad");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Custo de licença" value={money(p.license_cost_cents)} hint="Definido pelo administrador global" />
        <StatCard label="Comissão contratual" value={`${Number(p.commission_pct).toFixed(1)}%`} tone="info" />
        <StatCard label="Desconto máximo" value={`${Number(p.max_discount_pct).toFixed(1)}%`} tone="warn" />
        <StatCard
          label="Preço próprio"
          value={p.can_set_prices ? "Autorizado" : "Não autorizado"}
          hint={p.can_create_offers ? "Pode criar ofertas" : "Ofertas bloqueadas"}
        />
      </div>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <BadgePercent className="w-4 h-4" /> Ofertas comerciais próprias
        </p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          As ofertas do parceiro são separadas dos cinco planos oficiais do Connect Finance. O parceiro nunca
          altera os preços oficiais da plataforma: quando autorizado, define apenas o preço de revenda dentro
          do limite contratual (custo de licença e desconto máximo).
        </p>
        {!p.can_create_offers ? (
          <p className="text-xs" style={{ color: "var(--warn)" }}>
            Este parceiro não está autorizado a criar ofertas comerciais. Fale com o administrador da plataforma.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            <input className="cf-input" placeholder="Nome da oferta" value={name} onChange={(e) => setName(e.target.value)} />
            <select className="cf-input" value={planSlug} onChange={(e) => setPlanSlug(e.target.value)}>
              {allowed.map((plan) => (
                <option key={plan.slug} value={plan.slug}>
                  {plan.name} — oficial {money(plan.price_cents)}
                </option>
              ))}
            </select>
            <input
              className="cf-input"
              placeholder={p.can_set_prices ? `Preço de revenda (mín. ${money(floorCents)})` : `Preço oficial ${money(selectedPlan?.price_cents ?? 0)}`}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              disabled={!p.can_set_prices}
            />
            <input className="cf-input" placeholder="Benefícios adicionais" value={benefits} onChange={(e) => setBenefits(e.target.value)} />
            <input
              className="cf-input"
              placeholder="Código do link (ex.: pro-2026) — opcional"
              value={offerCode}
              onChange={(e) => setOfferCode(e.target.value)}
            />
            <input
              className="cf-input"
              type="date"
              title="Validade da oferta (opcional)"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
            <input
              className="cf-input"
              placeholder="Limite de contratações (0 = ilimitado)"
              value={maxRedemptions}
              onChange={(e) => setMaxRedemptions(e.target.value)}
            />
          </div>
        )}
        {p.can_create_offers ? (
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
            disabled={busy === "offer" || !planSlug}
            onClick={() =>
              run("offer", async () => {
                const cents = p.can_set_prices
                  ? Math.round(Number(price.replace(",", ".")) * 100)
                  : selectedPlan?.price_cents ?? 0;
                await partnerApi.saveOffer({
                  name,
                  plan_slug: planSlug,
                  price_cents: cents,
                  benefits,
                  offer_code: offerCode,
                  expires_at: expiresAt || null,
                  max_redemptions: Number(maxRedemptions) || 0,
                });
                setName("");
                setPrice("");
                setBenefits("");
                setOfferCode("");
                setExpiresAt("");
                setMaxRedemptions("");
                notify("Oferta salva.", "good");
              })
            }
          >
            <Plus className="w-4 h-4" /> Salvar oferta
          </button>
        ) : null}

        {data.offers.length === 0 ? (
          <EmptyState title="Nenhuma oferta cadastrada" hint="Crie uma oferta para sua página de planos." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Oferta</th>
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Preço</th>
                  <th className="py-2 pr-3">Link de venda</th>
                  <th className="py-2 pr-3">Benefícios</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.offers.map((o) => (
                  <tr key={o.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3 font-semibold">{o.name}</td>
                    <td className="py-2 pr-3">{o.plan_slug}</td>
                    <td className="py-2 pr-3 font-mono-num">{money(o.price_cents)}</td>
                    <td className="py-2 pr-3 text-xs" style={{ color: "var(--ink-2)" }}>
                      {o.offer_code ? (
                        <a
                          className="underline"
                          href={`/?oferta=${encodeURIComponent(o.offer_code)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          /?oferta={o.offer_code}
                        </a>
                      ) : (
                        "—"
                      )}
                      {o.expires_at ? ` · até ${new Date(o.expires_at).toLocaleDateString("pt-BR")}` : ""}
                      {Number(o.max_redemptions ?? 0) > 0
                        ? ` · ${Number(o.redemptions_count ?? 0)}/${o.max_redemptions} usos`
                        : ""}
                    </td>
                    <td className="py-2 pr-3 text-xs" style={{ color: "var(--ink-2)" }}>{o.benefits || "—"}</td>
                    <td className="py-2">
                      <button
                        type="button"
                        className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                        disabled={!data.can_manage}
                        onClick={() =>
                          run(`remove-offer-${o.id}`, async () => {
                            await partnerApi.removeOffer(o.id);
                            notify("Oferta removida.", "good");
                          })
                        }
                      >
                        <Trash2 className="w-3 h-3" /> Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Users className="w-4 h-4" /> Sub-revendedores
        </p>
        {!data.can_create_sub_resellers ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            A criação de sub-revendedores depende de autorização do administrador global e de ser um parceiro principal.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input className="cf-input flex-1 min-w-44" placeholder="Nome comercial do sub-revendedor" value={subName} onChange={(e) => setSubName(e.target.value)} />
            <input className="cf-input flex-1 min-w-44" placeholder="E-mail de contato" value={subEmail} onChange={(e) => setSubEmail(e.target.value)} />
            <button
              type="button"
              className="cf-btn-primary px-4 py-2 text-sm"
              disabled={busy === "sub" || subName.trim().length < 2}
              onClick={() =>
                run("sub", async () => {
                  await partnerApi.createSubReseller({ commercial_name: subName, contact_email: subEmail });
                  setSubName("");
                  setSubEmail("");
                  notify("Sub-revendedor criado.", "good");
                })
              }
            >
              Criar sub-revendedor
            </button>
          </div>
        )}
        {data.sub_resellers.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum sub-revendedor vinculado.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.sub_resellers.map((s) => (
              <li key={String(s["id"])} className="border-t pt-2 flex flex-wrap justify-between gap-2" style={{ borderColor: "var(--line)" }}>
                <span>
                  <strong>{String(s["commercial_name"] ?? "")}</strong> · {String(s["contact_email"] ?? "")}
                </span>
                <span style={{ color: "var(--ink-3)" }}>{String(s["status"] ?? "")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
