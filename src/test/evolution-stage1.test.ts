import { describe, it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  saveEvolutionConfiguration,
  validateEvolutionConfiguration,
} from "@/lib/cobra/evolution-config.server";
import { loadEvolutionCredentials, dispatchEvolutionMessage } from "@/lib/cobra/evolution.server";
import { sealIntegration } from "@/lib/cobra/integration-secrets.server";
import { safeEvolutionConfig, evolutionApiBaseUrl, evolutionControl } from "@/lib/cobra/evolution-control.server";
import { sendPaymentConfirmedWhatsAppOnce } from "@/lib/cobra/mercadopago.server";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
function database(row: Record<string, unknown> | null, error: unknown = null, saveFails = false) {
  let saved = row;
  const eq = vi.fn().mockReturnThis();
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq,
    maybeSingle: vi.fn(async () => ({ data: saved, error })),
    update: vi.fn((values) => {
      if (!saveFails) saved = { ...row, ...values };
      return chain;
    }),
    insert: vi.fn((values) => {
      if (!saveFails) saved = values;
      return chain;
    }),
  };
  const from = vi.fn(() => chain);
  return { client: { from } as unknown as SupabaseClient, eq, from, chain, row: () => saved };
}
describe("Etapa 1: gravação e leitura Evolution por empresa", () => {
  it("remove o painel Manager da URL de envio sem perder o prefixo do servidor", () => {
    expect(evolutionApiBaseUrl("https://evolution.example/manager/")).toBe("https://evolution.example");
    expect(evolutionApiBaseUrl("https://evolution.example/evo/manager")).toBe("https://evolution.example/evo");
    expect(evolutionApiBaseUrl("https://evolution.example/evo")).toBe("https://evolution.example/evo");
    expect(() => evolutionApiBaseUrl("https://evolution.example/manager?token=private")).toThrow();
  });
  it("salva e recupera a URL da API quando o operador informa o endereço do painel", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-encryption");
    const db = database(null);
    const saved = await saveEvolutionConfiguration(db.client, "company-a", "operator-a", null, {
      base_url: "https://evolution.example/manager",
      selected_instance: "instance-a",
      api_key: "test-only-key",
      revision: 0,
    });
    expect(saved.base_url).toBe("https://evolution.example");
    expect((await loadEvolutionCredentials(db.client, "company-a"))?.baseUrl).toBe("https://evolution.example");
    const legacy = database({ ...saved, base_url: "https://evolution.example/manager" });
    expect((await loadEvolutionCredentials(legacy.client, "company-a"))?.baseUrl).toBe("https://evolution.example");
  });
  it("verifica a instância fora do painel Manager sem enviar mensagens", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ instance: { instanceName: "instance-a", state: "open" } }),
    );
    await evolutionControl("https://evolution.example/manager", "instance-a", "test-only-key", "verify");
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "https://evolution.example/instance/connectionState/instance-a",
      expect.objectContaining({ method: "GET" }),
    );
  });
  it("não falha uma confirmação de pagamento quando o WhatsApp opcional está incompleto", async () => {
    const db = database(null);
    const fetch = vi.spyOn(globalThis, "fetch");
    expect(await sendPaymentConfirmedWhatsAppOnce(db.client, "company-a", { id: "charge-a" })).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("identifica precisamente os campos ausentes, sem herdar credenciais globais", () => {
    expect(() => validateEvolutionConfiguration(null)).toThrow(
      "URL base HTTPS, nome da instância, token da instância ou API Key",
    );
  });
  it("só confirma a gravação com a linha persistida e recupera o mesmo token por empresa", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-encryption");
    const db = database(null);
    const saved = await saveEvolutionConfiguration(db.client, "company-a", "operator-a", null, {
      base_url: "https://evolution.example",
      selected_instance: "instance-a",
      auth_token: "test-only-token",
      revision: 0,
    });
    expect(saved.revision).toBe(1);
    expect(saved.workspace_id).toBe("company-a");
    const credentials = await loadEvolutionCredentials(db.client, "company-a");
    expect(credentials?.selectedInstance).toBe("instance-a");
    expect(credentials?.apiKey).toBe("test-only-token");
    expect(db.eq).toHaveBeenCalledWith("workspace_id", "company-a");
    expect(JSON.stringify(safeEvolutionConfig(saved))).not.toContain("test-only-token");
  });
  it("não retorna sucesso quando o banco não confirma a escrita", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-encryption");
    const row = {
      base_url: "https://evolution.example",
      selected_instance: "instance-a",
      api_key_ciphertext: await sealIntegration("test-key"),
      revision: 1,
    };
    const db = database(row, null, true);
    await expect(
      saveEvolutionConfiguration(db.client, "company-a", "user", row, { revision: 1 }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("preserva credenciais e estado ao atualizar configurações sem mudar a conexão", async () => {
    const row = {
      base_url: "https://evolution.example",
      selected_instance: "instance-a",
      api_key_ciphertext: "encrypted-existing",
      auth_token_ciphertext: "",
      revision: 2,
      connection_status: "open",
      last_checked_at: "2026-12-22T12:00:00Z",
    };
    const db = database(row);
    const saved = await saveEvolutionConfiguration(
      db.client,
      "company-a",
      "user",
      row,
      { revision: 2, api_key: "" },
      { daily_limit: 50 },
    );
    expect(saved.api_key_ciphertext).toBe("encrypted-existing");
    expect(saved.connection_status).toBe("open");
    expect(saved.last_checked_at).toBe(row.last_checked_at);
    expect(saved.daily_limit).toBe(50);
    expect(db.eq).toHaveBeenCalledWith("revision", 2);
  });
  it("rejeita revisão antiga antes de escrever", async () => {
    const db = database({ revision: 2 });
    await expect(
      saveEvolutionConfiguration(db.client, "a", "u", { revision: 2 }, { revision: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    expect(db.chain.update).not.toHaveBeenCalled();
  });
  it("não trata erro de leitura como configuração inexistente", async () => {
    const db = database(null, { code: "42501" });
    await expect(loadEvolutionCredentials(db.client, "a")).rejects.toThrow(
      "Não foi possível consultar",
    );
  });
  it("não consulta outra empresa nem envia quando a configuração atual está incompleta", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const db = database({ base_url: "https://evolution.example" });
    const result = await dispatchEvolutionMessage({
      admin: db.client,
      workspaceId: "company-a",
      phoneRaw: "11987654321",
      message: "test",
      eventType: "manual",
    });
    expect(result.error).toContain("nome da instância, token da instância ou API Key");
    expect(result.attempts).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(db.from).toHaveBeenCalledWith("cf_evolution_config");
  });
  it("permite descobrir instâncias antes de escolher uma, com credencial salva", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-encryption");
    const db = database({
      base_url: "https://evolution.example",
      selected_instance: "",
      api_key_ciphertext: await sealIntegration("test-key"),
    });
    expect((await loadEvolutionCredentials(db.client, "company-a", false))?.baseUrl).toBe(
      "https://evolution.example",
    );
  });
});
