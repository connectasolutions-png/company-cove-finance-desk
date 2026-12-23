import { describe, it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertGlobalRole } from "@/lib/cobra/admin-access.server";
import {
  safeEvolutionConfig,
  evolutionControl,
  safeEvolutionUrl,
  evolutionForm,
} from "@/lib/cobra/evolution-control.server";
import { sealIntegration, openIntegration } from "@/lib/cobra/integration-secrets.server";
import { installEvolutionWebhook } from "@/lib/cobra/evolution-webhook-setup.server";
import { handleRequest } from "@/lib/cobra/cf-admin.server";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
describe("Fase 0: administração e Evolution", () => {
  it("nega acesso à administração sem sessão", async () => {
    expect((await handleRequest(new Request("https://app.example/api/cf-admin"))).status).toBe(401);
  });
  it("não confunde administrador de empresa com papel global", async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
    } as unknown as SupabaseClient;
    await expect(assertGlobalRole(client, "company-owner")).rejects.toMatchObject({ status: 403 });
  });
  it("exige o papel global persistido do usuário autenticado", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    await assertGlobalRole({ rpc } as unknown as SupabaseClient, "verified-user");
    expect(rpc).toHaveBeenCalledWith("has_role", {
      _user_id: "verified-user",
      _role: "global_admin",
    });
  });
  it("retorna apenas indicadores de credenciais, nunca valores ou fragmentos", () => {
    const output = safeEvolutionConfig({
      api_key_ciphertext: "never-return",
      api_key_last4: "never-return",
      auth_token_ciphertext: "never-return",
      webhook_secret: "never-return",
    });
    expect(JSON.stringify(output)).not.toContain("never-return");
    expect(output.has_api_key).toBe(true);
    expect(output.has_auth_token).toBe(true);
  });
  it("criptografa credenciais e permite recuperá-las somente com a chave interna", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-key");
    const sealed = await sealIntegration("test-only-value");
    expect(sealed).not.toContain("test-only-value");
    expect(await openIntegration(sealed)).toBe("test-only-value");
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "different-test-key");
    await expect(openIntegration(sealed)).rejects.toThrow();
  });
  it("rejeita URLs locais, credenciais em URLs e transporte não seguro", () => {
    for (const url of [
      "http://evolution.example",
      "https://127.0.0.1",
      "https://[::1]",
      "https://user:pass@evolution.example",
      "https://evolution.example?token=private",
    ])
      expect(() => safeEvolutionUrl(url)).toThrow();
  });
  it("consulta o endpoint real v2 e só confirma o estado recebido da instância escolhida", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ instance: { instanceName: "company-a", state: "open" } }));
    expect(
      (await evolutionControl("https://evolution.example", "company-a", "test-only-key", "verify"))
        .state,
    ).toBe("open");
    expect(fetch).toHaveBeenCalledWith(
      "https://evolution.example/instance/connectionState/company-a",
      expect.objectContaining({ method: "GET", redirect: "error" }),
    );
  });
  it("não considera HTTP 200 com corpo inesperado uma conexão bem-sucedida", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ success: true }));
    await expect(
      evolutionControl("https://evolution.example", "company-a", "test-only-key", "status"),
    ).rejects.toMatchObject({ status: 502 });
  });
  it("não aceita o estado de outra empresa ou instância", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ instance: { instanceName: "company-b", state: "open" } }),
    );
    await expect(
      evolutionControl("https://evolution.example", "company-a", "test-only-key", "status"),
    ).rejects.toMatchObject({ status: 502 });
  });
  it("não expõe detalhes potencialmente secretos retornados pelo fornecedor", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("private-provider-body", { status: 401 }),
    );
    await expect(
      evolutionControl("https://evolution.example", "company-a", "test-only-key", "verify"),
    ).rejects.not.toThrow("private-provider-body");
  });
  it("desconecta pelo endpoint logout apenas quando o servidor confirma", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ status: "SUCCESS", error: false }));
    expect(
      (
        await evolutionControl(
          "https://evolution.example",
          "company-a",
          "test-only-key",
          "disconnect",
        )
      ).state,
    ).toBe("close");
    expect(fetch).toHaveBeenCalledWith(
      "https://evolution.example/instance/logout/company-a",
      expect.objectContaining({ method: "DELETE" }),
    );
  });
  it("QR Code não equivale a conexão confirmada e não envia mensagens", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ code: "test-pairing-code" }));
    const result = await evolutionControl(
      "https://evolution.example",
      "company-a",
      "test-only-key",
      "qr",
    );
    expect(result.state).toBe("connecting");
    expect(result.qr_code).toBe("test-pairing-code");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "https://evolution.example/instance/connect/company-a",
      expect.objectContaining({ method: "GET" }),
    );
  });
  it("exige revisão para não sobrescrever alterações concorrentes inadvertidamente", () => {
    expect(
      evolutionForm.safeParse({ base_url: "https://evolution.example", selected_instance: "a" })
        .success,
    ).toBe(false);
  });
  it("configura webhook autenticado entre servidores sem devolver o segredo ao navegador", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-key");
    vi.stubEnv("PUBLIC_APP_URL", "https://app.example");
    const cipher = await sealIntegration("test-only-key");
    const admin = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data:
                table === "cf_evolution_config"
                  ? {
                      base_url: "https://evolution.example",
                      selected_instance: "company-a",
                      api_key_ciphertext: cipher,
                    }
                  : { slug: "company-a", webhook_secret: "test-callback-value" },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
      const body = JSON.parse(String(options?.body));
      expect(body.url).toContain("secret=test-callback-value");
      expect(body.events).toEqual(["MESSAGES_UPSERT"]);
      return Response.json(body);
    });
    const result = await installEvolutionWebhook(admin, "company-a");
    expect(result).toEqual({ configured: true });
    expect(JSON.stringify(result)).not.toContain("test-callback-value");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
