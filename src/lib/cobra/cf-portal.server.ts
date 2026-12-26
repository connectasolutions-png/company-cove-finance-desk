import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { createAdminClient, ResponseError } from "./supabase.server";
import { resolvePortalToken } from "./portal.server";
import { generateProtocol, sendSupportEmail, SUPPORT_ADMIN_EMAIL } from "./support.server";
import { checkPortalRateLimit, clientIpFromRequest, PORTAL_RATE_RULES } from "./portal-guard.server";

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const MAX_BYTES = 5 * 1024 * 1024;

export async function signedUrl(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  path: string,
  workspaceId: string,
): Promise<string> {
  if (!path || !workspaceId) return "";
  // Etapa 23 — defesa em profundidade: só assina objetos do bucket privado
  // pertencentes à pasta da própria empresa (impede anexo de outra empresa).
  if (!path.startsWith(`${workspaceId}/`) || path.includes("..") || path.startsWith("/")) return "";
  const { data } = await admin.storage.from("cf-media").createSignedUrl(path, 120);
  return data?.signedUrl ?? "";
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const admin = await createAdminClient();
    const url = new URL(req.url);
    const token = url.searchParams.get("token") ?? "";

    if (req.method === "GET") {
      const portal = await resolvePortalToken(admin, token, "view");
      if (!portal) {
        // Etapa 21/23 — limita tentativas com token inválido por IP (anti-força bruta).
        // O resultado do rate limit agora é respeitado: excedido o limite, responde 429.
        const ip = clientIpFromRequest(req);
        const invalidLimit = await checkPortalRateLimit(admin, {
          key: `ip:${ip}`,
          rule: PORTAL_RATE_RULES["invalid_token"]!,
        });
        if (!invalidLimit.allowed) {
          return jsonResponse(
            req,
            { data: null, error: "Muitas tentativas inválidas. Aguarde alguns minutos e tente novamente." },
            429,
          );
        }
        const { recordAccessAudit } = await import("./advanced/ops.server");
        await recordAccessAudit(admin, {
          actorType: "portal",
          action: "portal.view",
          resource: "portal_token",
          outcome: "denied",
        });
        return jsonResponse(
          req,
          { data: null, error: "Link do portal inválido, expirado ou revogado." },
          401,
        );
      }
      {
        const { recordAccessAudit } = await import("./advanced/ops.server");
        await recordAccessAudit(admin, {
          workspaceId: portal.workspaceId,
          actorType: "portal",
          actorId: portal.clientId,
          action: "portal.view",
          resource: "cf_clients",
          resourceId: portal.clientId,
        });
      }

      // Etapa 21 — rate limiting por token nas leituras do portal.
      const viewLimit = await checkPortalRateLimit(admin, {
        key: `token:${portal.tokenId}`,
        rule: PORTAL_RATE_RULES["view"]!,
      });
      if (!viewLimit.allowed) {
        return jsonResponse(
          req,
          { data: null, error: "Muitas consultas em pouco tempo. Aguarde alguns instantes e tente novamente." },
          429,
        );
      }

      // Etapa 33 — o Portal do Cliente respeita a matriz de planos da empresa.
      // Recursos não habilitados não expõem dados (contratos, comprovantes) nem ações.
      const { loadWorkspaceFeatureContext } = await import("./feature-access.server");
      const featureCtx = await loadWorkspaceFeatureContext(admin, portal.workspaceId);
      const portalEnabled = (key: string) => Boolean(featureCtx.features[key]?.enabled);
      if (!portalEnabled("portal_basic")) {
        return jsonResponse(
          req,
          { data: null, error: "O Portal do Cliente não está disponível no plano atual desta empresa." },
          403,
        );
      }
      const allowContracts = portalEnabled("portal_contracts");
      const allowReceipts = portalEnabled("portal_receipts");
      // Etapa 43 — consulta de cobranças e pagamentos também respeita a matriz central.
      const allowCharges = portalEnabled("portal_charges");
      const allowPayments = portalEnabled("portal_payments");

      const [chargesRes, contractsRes, paymentsRes, brandingRes] = await Promise.all([
        allowCharges
          ? admin
              .from("cf_charges")
              .select(
                "id, charge_code, title, description, amount_cents, paid_amount_cents, approved_discount_cents, portal_requests_enabled, portal_request_id, due_date, status, payment_method, pix_qr_code, pix_qr_code_base64, pix_ticket_url, pix_expires_at, paid_at, receipt_path, receipt_url, created_at, fine_pct, interest_pct_month, discount_pct, discount_until",
              )
              .eq("workspace_id", portal.workspaceId)
              .eq("client_id", portal.clientId)
              .order("due_date", { ascending: false })
              .limit(120)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        allowContracts
          ? admin
              .from("cf_contracts")
              .select("id, name, description, amount_cents, periodicity, start_date, end_date, due_day, next_billing_date, status")
              .eq("workspace_id", portal.workspaceId)
              .eq("client_id", portal.clientId)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        allowPayments
          ? admin
              .from("cf_charge_payments")
              .select("id, charge_id, amount_cents, paid_at, method, source, status, receipt_path, receipt_url, notes, created_at")
              .eq("workspace_id", portal.workspaceId)
              .eq("client_id", portal.clientId)
              .order("created_at", { ascending: false })
              .limit(120)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        admin
          .from("cf_workspace_branding")
          .select("commercial_name, logo_url, primary_color, accent_color, surface_color, portal_title, portal_welcome, document_footer, receipt_header")
          .eq("workspace_id", portal.workspaceId)
          .maybeSingle(),
      ]);

      const charges = await Promise.all(
        (chargesRes.data ?? []).map(async (ch) => ({
          ...ch,
          receipt_url: "",
          receipt_signed_url: allowReceipts
            ? ch.receipt_path
              ? await signedUrl(admin, String(ch.receipt_path), portal.workspaceId)
              : ch.receipt_url || ""
            : "",
        })),
      );
      const payments = await Promise.all(
        (paymentsRes.data ?? []).map(async (p) => ({
          ...p,
          receipt_url: "",
          receipt_signed_url: allowReceipts
            ? p.receipt_path
              ? await signedUrl(admin, String(p.receipt_path), portal.workspaceId)
              : p.receipt_url || ""
            : "",
        })),
      );

      // Fase 14 — identidade white label do parceiro resolvida pelo domínio validado (Host).
      // Só se aplica quando o domínio está verificado, com propriedade confirmada e SSL emitido.
      let partnerBrand: Record<string, unknown> | null = null;
      try {
        const { resolveBrandForHost } = await import("./advanced/partner.server");
        partnerBrand = await resolveBrandForHost(req.headers.get("host") ?? "");
      } catch {
        partnerBrand = null;
      }
      const baseBranding = brandingRes.data
        ? {
            commercial_name: String(brandingRes.data.commercial_name ?? ""),
            logo_url: String(brandingRes.data.logo_url ?? ""),
            primary_color: String(brandingRes.data.primary_color ?? "#111827"),
            accent_color: String(brandingRes.data.accent_color ?? "#2563eb"),
            surface_color: String(brandingRes.data.surface_color ?? "#ffffff"),
            portal_title: String(brandingRes.data.portal_title ?? ""),
            portal_welcome: String(brandingRes.data.portal_welcome ?? ""),
            document_footer: String(brandingRes.data.document_footer ?? ""),
            receipt_header: String(brandingRes.data.receipt_header ?? ""),
          }
        : null;
      const branding = partnerBrand
        ? {
            ...(baseBranding ?? {
              commercial_name: "",
              logo_url: "",
              primary_color: "#111827",
              accent_color: "#2563eb",
              surface_color: "#ffffff",
              portal_title: "",
              portal_welcome: "",
              document_footer: "",
              receipt_header: "",
            }),
            commercial_name:
              String(partnerBrand["commercial_name"] ?? "") || baseBranding?.commercial_name || "",
            logo_url: String(partnerBrand["portal_logo_url"] ?? "") || String(partnerBrand["logo_url"] ?? "") || baseBranding?.logo_url || "",
            primary_color: String(partnerBrand["primary_color"] ?? "") || baseBranding?.primary_color || "#111827",
            accent_color: String(partnerBrand["accent_color"] ?? "") || baseBranding?.accent_color || "#2563eb",
            surface_color: String(partnerBrand["surface_color"] ?? "") || baseBranding?.surface_color || "#ffffff",
            portal_title: String(partnerBrand["portal_title"] ?? "") || baseBranding?.portal_title || "",
            portal_welcome: String(partnerBrand["portal_welcome"] ?? "") || baseBranding?.portal_welcome || "",
            document_footer: String(partnerBrand["email_footer"] ?? "") || baseBranding?.document_footer || "",
            receipt_header: baseBranding?.receipt_header || "",
          }
        : baseBranding;

      // Fase 15 — autoatendimento: solicitações, histórico, notificações e regras da empresa.
      const { listPortalRequests, listPortalRequestHistory, loadPortalSettings } = await import(
        "./portal-requests.server"
      );
      // Etapa 43 — solicitações e histórico só são expostos quando o atendimento está habilitado.
      const allowSupport = portalEnabled("portal_support");
      const portalRequests = allowSupport
        ? await listPortalRequests(admin, portal).catch(() => [])
        : [];
      const [portalRequestHistory, portalSettings] = await Promise.all([
        allowSupport
          ? listPortalRequestHistory(
              admin,
              portal,
              portalRequests.map((r) => r.id),
            ).catch(() => [])
          : Promise.resolve([]),
        loadPortalSettings(admin, portal.workspaceId).catch(() => null),
      ]);
      const { data: notificationsRes } = allowSupport
        ? await admin
            .from("cf_portal_request_notifications")
            .select("id, request_id, event, channel, status, message, created_at")
            .eq("workspace_id", portal.workspaceId)
            .eq("client_id", portal.clientId)
            .eq("channel", "portal")
            .order("created_at", { ascending: false })
            .limit(60)
        : { data: [] as Record<string, unknown>[] };

      // Etapa 21/22 — meios de pagamento realmente habilitados na conta Mercado Pago da empresa.
      // O portal gera apenas PIX no servidor; cartão e boleto não são gerados por este fluxo
      // e por isso nunca são anunciados como habilitados (o link do Mercado Pago abre a página
      // oficial de pagamento da cobrança, onde os meios disponíveis são os da conta da empresa).
      let paymentMethods = { pix: false, card: false, boleto: false };
      try {
        const { loadMercadoPagoCredentials } = await import("./mercadopago.server");
        const creds = await loadMercadoPagoCredentials(admin, portal.workspaceId);
        if (creds) {
          paymentMethods = {
            pix: creds.pixEnabled,
            card: false,
            boleto: false,
          };
        }
      } catch {
        // sem credenciais: nenhum meio online habilitado
      }

      return jsonResponse(req, {
        data: {
          workspace: {
            name: String(portal.workspace["name"] ?? ""),
            phone: String(portal.workspace["phone"] ?? ""),
            email: String(portal.workspace["email"] ?? ""),
            pix_key_label: String(portal.workspace["pix_key_label"] ?? ""),
          },
          branding,
          client: {
            id: String(portal.client["id"] ?? ""),
            name: String(portal.client["name"] ?? ""),
            email: String(portal.client["email"] ?? ""),
            phone_sanitized: String(portal.client["phone_sanitized"] ?? ""),
            cpf_masked: String(portal.client["cpf_masked"] ?? ""),
            company_name: String(portal.client["company_name"] ?? ""),
            person_type: String(portal.client["person_type"] ?? "pf"),
          },
          charges,
          contracts: contractsRes.data ?? [],
          payments,
          requests: portalRequests,
          request_history: portalRequestHistory,
          notifications: notificationsRes ?? [],
          settings: portalSettings,
          payment_methods: paymentMethods,
          // Etapa 33 — recursos do portal habilitados no plano da empresa.
          // Etapa 43 — inclui consulta de cobranças e pagamentos conforme a matriz central.
          features: {
            charges: allowCharges,
            contracts: allowContracts,
            receipts: allowReceipts,
            payments: allowPayments,
            support: portalEnabled("portal_support"),
            discount_requests: portalEnabled("portal_discount_requests"),
            due_date_requests: portalEnabled("portal_due_date_requests"),
            installment_requests: portalEnabled("portal_installment_requests"),
          },
        },
        error: null,
      });
    }

    if (req.method === "POST") {
      const action = url.searchParams.get("action") ?? "";
      const portal = await resolvePortalToken(admin, token, action || "action");
      if (!portal)
        return jsonResponse(
          req,
          { data: null, error: "Link do portal inválido, expirado ou revogado." },
          401,
        );

      // Etapa 21 — rate limiting por token e por ação nas escritas do portal.
      const rule = PORTAL_RATE_RULES[action] ?? PORTAL_RATE_RULES["create-request"]!;
      const actionLimit = await checkPortalRateLimit(admin, {
        key: `token:${portal.tokenId}`,
        rule,
      });
      if (!actionLimit.allowed) {
        return jsonResponse(
          req,
          { data: null, error: "Muitas solicitações em pouco tempo. Aguarde alguns instantes e tente novamente." },
          429,
        );
      }

      // Etapa 33 — ações do portal também respeitam a matriz de planos da empresa.
      // Etapa 43 — cada tipo de solicitação é validado pelo recurso específico da matriz
      // (desconto, parcelamento, vencimento e acordo), e não apenas pelo atendimento genérico.
      {
        const { loadWorkspaceFeatureContext } = await import("./feature-access.server");
        const ctx = await loadWorkspaceFeatureContext(admin, portal.workspaceId);
        const enabled = (key: string) => Boolean(ctx.features[key]?.enabled);
        const ACTION_FEATURES: Record<string, string[]> = {
          "upload-receipt": ["portal_payments"],
          "generate-pix": ["portal_payments"],
          "verify-pix": ["portal_payments"],
          "upload-request-attachment": ["portal_support"],
          "request-support": ["portal_support"],
        };
        const required = ACTION_FEATURES[action];
        if (required && !required.some(enabled)) {
          return jsonResponse(
            req,
            { data: null, error: "Esta ação não está disponível no plano atual desta empresa." },
            403,
          );
        }
        if (action === "create-request") {
          const peek = (await req
            .clone()
            .json()
            .catch(() => ({}))) as Record<string, unknown>;
          const kind = String(peek["kind"] ?? "discount");
          const KIND_FEATURES: Record<string, string[]> = {
            discount: ["portal_discount_requests"],
            installment: ["portal_installment_requests"],
            due_date_change: ["portal_due_date_requests"],
            agreement: ["portal_discount_requests", "portal_installment_requests"],
          };
          const kindRequired = KIND_FEATURES[kind] ?? ["portal_support"];
          if (!kindRequired.some(enabled)) {
            return jsonResponse(
              req,
              {
                data: null,
                error: "Este tipo de solicitação não está disponível no plano atual desta empresa.",
              },
              403,
            );
          }
        }
      }

      if (action === "upload-receipt") {
        const formData = await req.formData();
        const chargeId = String(formData.get("charge_id") ?? "").trim();
        const file = formData.get("file");
        if (!chargeId || !(file instanceof File))
          return jsonResponse(req, { data: null, error: "Selecione a cobrança e o comprovante." }, 400);
        const ext = ALLOWED_MIME_EXT[file.type];
        if (!ext)
          return jsonResponse(req, { data: null, error: "Envie PNG, JPG, WEBP ou PDF." }, 400);
        if (file.size > MAX_BYTES)
          return jsonResponse(req, { data: null, error: "O arquivo excede 5 MB." }, 400);

        const { data: charge } = await admin
          .from("cf_charges")
          .select("id, amount_cents, paid_amount_cents, status")
          .eq("id", chargeId)
          .eq("workspace_id", portal.workspaceId)
          .eq("client_id", portal.clientId)
          .maybeSingle();
        if (!charge)
          return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);
        // Etapa 22 — não aceita comprovante de fatura já paga, cancelada ou estornada.
        const chargeStatus = String(charge.status ?? "pending");
        if (chargeStatus === "paid" || chargeStatus === "cancelled" || chargeStatus === "refunded") {
          return jsonResponse(
            req,
            { data: null, error: "Esta fatura não está mais em aberto para envio de comprovante." },
            409,
          );
        }
        const openCents = Math.max(
          0,
          Number(charge.amount_cents ?? 0) - Number(charge.paid_amount_cents ?? 0),
        );
        if (openCents <= 0) {
          return jsonResponse(
            req,
            { data: null, error: "Esta fatura não possui saldo em aberto." },
            409,
          );
        }

        const objectPath = `${portal.workspaceId}/receipts/${chargeId}/portal-${crypto.randomUUID()}.${ext}`;
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { error: upErr } = await admin.storage.from("cf-media").upload(objectPath, bytes, {
          contentType: file.type,
          upsert: false,
        });
        if (upErr)
          return jsonResponse(req, { data: null, error: "Não foi possível enviar o comprovante." }, 500);

        const { data: payment, error } = await admin
          .from("cf_charge_payments")
          .insert({
            workspace_id: portal.workspaceId,
            charge_id: chargeId,
            client_id: portal.clientId,
            amount_cents: openCents,
            paid_at: new Date().toISOString().slice(0, 10),
            method: "pix",
            source: "portal_receipt",
            status: "pending_review",
            receipt_path: objectPath,
            notes: "Comprovante enviado pelo cliente pelo portal.",
          })
          .select("id, status, created_at")
          .single();
        if (error || !payment)
          return jsonResponse(req, { data: null, error: "Erro ao registrar comprovante." }, 500);

        await admin.from("cf_charge_history").insert({
          workspace_id: portal.workspaceId,
          charge_id: chargeId,
          action: "receipt_uploaded_by_client",
          changes: { payment_id: payment.id, path: objectPath },
        });

        return jsonResponse(
          req,
          {
            data: {
              payment,
              message:
                "Comprovante enviado! Ele ficará pendente de conferência até a validação da empresa.",
            },
            error: null,
          },
          201,
        );
      }

      // ── Fase 15: pagamento Pix gerado pelo próprio portal ──────────────────
      if (action === "generate-pix") {
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const chargeId = String(body["charge_id"] ?? "").trim();
        if (!chargeId)
          return jsonResponse(req, { data: null, error: "Informe a fatura." }, 400);
        try {
          const { generatePortalPix } = await import("./portal-pix.server");
          const result = await generatePortalPix({
            admin,
            portal,
            chargeId,
            origin: new URL(req.url).origin,
            payerCpf: String(body["payer_cpf"] ?? ""),
          });
          const { recordAccessAudit } = await import("./advanced/ops.server");
          await recordAccessAudit(admin, {
            workspaceId: portal.workspaceId,
            actorType: "portal",
            actorId: portal.clientId,
            action: "portal.pix_generated",
            resource: "cf_charges",
            resourceId: chargeId,
            metadata: { reused: result.reused },
          });
          return jsonResponse(req, { data: result, error: null });
        } catch (err) {
          return jsonResponse(
            req,
            { data: null, error: err instanceof Error ? err.message : "Não foi possível gerar o Pix." },
            400,
          );
        }
      }

      if (action === "verify-pix") {
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const chargeId = String(body["charge_id"] ?? "").trim();
        if (!chargeId)
          return jsonResponse(req, { data: null, error: "Informe a fatura." }, 400);
        try {
          const { verifyPortalPix } = await import("./portal-pix.server");
          const result = await verifyPortalPix({
            admin,
            portal,
            chargeId,
            origin: new URL(req.url).origin,
          });
          return jsonResponse(req, { data: result, error: null });
        } catch (err) {
          return jsonResponse(
            req,
            {
              data: null,
              error: err instanceof Error ? err.message : "Não foi possível consultar o pagamento.",
            },
            400,
          );
        }
      }

      // ── Fase 15: anexo opcional da solicitação ─────────────────────────────
      if (action === "upload-request-attachment") {
        const formData = await req.formData();
        const file = formData.get("file");
        if (!(file instanceof File))
          return jsonResponse(req, { data: null, error: "Selecione um arquivo." }, 400);
        const ext = ALLOWED_MIME_EXT[file.type];
        if (!ext)
          return jsonResponse(req, { data: null, error: "Envie PNG, JPG, WEBP ou PDF." }, 400);
        if (file.size > MAX_BYTES)
          return jsonResponse(req, { data: null, error: "O arquivo excede 5 MB." }, 400);
        const objectPath = `${portal.workspaceId}/portal-requests/${crypto.randomUUID()}.${ext}`;
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { error: upErr } = await admin.storage.from("cf-media").upload(objectPath, bytes, {
          contentType: file.type,
          upsert: false,
        });
        if (upErr)
          return jsonResponse(req, { data: null, error: "Não foi possível enviar o anexo." }, 500);
        return jsonResponse(
          req,
          {
            data: {
              path: objectPath,
              name: file.name.slice(0, 160),
              message: "Anexo enviado.",
            },
            error: null,
          },
          201,
        );
      }

      // ── Fase 15: solicitações de desconto, parcelamento, vencimento e acordo
      if (action === "create-request") {
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        try {
          const { createPortalRequest } = await import("./portal-requests.server");
          const result = await createPortalRequest(admin, portal, {
            charge_id: String(body["charge_id"] ?? ""),
            kind: String(body["kind"] ?? "discount") as
              | "discount"
              | "installment"
              | "due_date_change"
              | "agreement",
            requested_discount_cents: Number(body["requested_discount_cents"] ?? 0),
            requested_installments: Number(body["requested_installments"] ?? 1),
            requested_due_date: String(body["requested_due_date"] ?? ""),
            justification: String(body["justification"] ?? ""),
            payment_proposal: String(body["payment_proposal"] ?? ""),
            attachment_path: String(body["attachment_path"] ?? ""),
            attachment_name: String(body["attachment_name"] ?? ""),
          });
          const { recordAccessAudit } = await import("./advanced/ops.server");
          await recordAccessAudit(admin, {
            workspaceId: portal.workspaceId,
            actorType: "portal",
            actorId: portal.clientId,
            action: "portal.request_created",
            resource: "cf_portal_requests",
            resourceId: String(result.request.id),
            metadata: { kind: result.request.kind, charge_id: result.request.charge_id },
          });
          return jsonResponse(req, { data: result, error: null }, 201);
        } catch (err) {
          return jsonResponse(
            req,
            {
              data: null,
              error: err instanceof Error ? err.message : "Não foi possível registrar a solicitação.",
            },
            400,
          );
        }
      }

      if (action === "request-support") {
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const subject = String(body.subject ?? "")
          .trim()
          .slice(0, 140);
        const description = String(body.description ?? "")
          .trim()
          .slice(0, 3000);
        if (subject.length < 3 || description.length < 10)
          return jsonResponse(req, { data: null, error: "Informe assunto e descrição." }, 400);
        const protocol = generateProtocol();
        const { data: created, error } = await admin
          .from("cf_support_requests")
          .insert({
            workspace_id: portal.workspaceId,
            protocol,
            request_type: "duvida",
            subject,
            description,
            requester_name: String(portal.client["name"] ?? ""),
            requester_email: String(portal.client["email"] ?? ""),
            status: "received",
          })
          .select("id, protocol")
          .single();
        if (error || !created)
          return jsonResponse(req, { data: null, error: "Erro ao registrar atendimento." }, 500);
        const emailResult = await sendSupportEmail({
          to: SUPPORT_ADMIN_EMAIL,
          subject: `[${protocol}] Atendimento pelo portal — ${subject}`,
          text: `Cliente: ${String(portal.client["name"] ?? "")}\nEmpresa: ${String(portal.workspace["name"] ?? "")}\n\n${description}`,
        });
        await admin
          .from("cf_support_requests")
          .update({
            email_notified: emailResult.sent,
            email_error: emailResult.sent ? "" : emailResult.error ?? "Falha no envio.",
          })
          .eq("id", created.id);
        return jsonResponse(req, { data: { protocol, email_notified: emailResult.sent }, error: null }, 201);
      }
    }

    return jsonResponse(req, { data: null, error: "Ação inválida." }, 400);
  } catch (err) {
    if (err instanceof ResponseError)
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    return jsonResponse(req, { data: null, error: "Erro interno no portal." }, 500);
  }
}
