import { describe, it, expect, vi } from "vitest";
import { privateMediaPath, renewPrivateMedia } from "@/services/privateMedia";
vi.mock("@/services/supabaseClient", () => ({
  supabaseAuthClient: {
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: "https://cloud.example/new/" + path },
          error: null,
        }),
      }),
    },
  },
}));
describe("Private documents", () => {
  it("recognizes the persisted private document path independently of its expired token", () => {
    expect(
      privateMediaPath(
        "https://cloud.example/storage/v1/object/sign/cf-media/company/receipts/file.pdf?token=expired",
      ),
    ).toBe("company/receipts/file.pdf");
  });
  it("does not treat external provider payment links as private documents", () => {
    expect(privateMediaPath("https://payment.example/receipt.pdf")).toBeNull();
  });
  it("renews stored private links when loading the record again", async () => {
    expect(
      await renewPrivateMedia({
        document_url:
          "https://cloud.example/storage/v1/object/sign/cf-media/company/receipts/file.pdf?token=expired",
      }),
    ).toEqual({ document_url: "https://cloud.example/new/company/receipts/file.pdf" });
  });
});
