/**
 * Etapa 61 — Certificado digital A1 (e-CNPJ) para operação fiscal.
 * - Extrai metadados reais de um certificado X.509 em PEM (titular, emissor, série, validade, CNPJ).
 * - Para arquivo .p12 (PKCS#12 cifrado) o conteúdo é armazenado cifrado e a validade só é
 *   confirmada quando o titular também informa o certificado em PEM; nunca presumimos validade.
 * - Certificado e senha são sempre cifrados no backend (sealIntegration).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { openIntegration, sealIntegration } from "../../integration-secrets.server";

export interface CertificateInfo {
  subject: string;
  issuer: string;
  serial_number: string;
  cnpj: string;
  valid_from: string | null;
  valid_until: string | null;
}

interface Asn1Node {
  tag: number;
  contentStart: number;
  end: number;
}

function readNode(bytes: Uint8Array, offset: number): Asn1Node | null {
  if (offset >= bytes.length) return null;
  const tag = bytes[offset]!;
  let pos = offset + 1;
  if (pos >= bytes.length) return null;
  let len = bytes[pos]!;
  pos += 1;
  if (len & 0x80) {
    const numBytes = len & 0x7f;
    if (numBytes === 0 || numBytes > 4) return null;
    len = 0;
    for (let i = 0; i < numBytes; i++) {
      if (pos >= bytes.length) return null;
      len = (len << 8) | bytes[pos]!;
      pos += 1;
    }
  }
  const end = pos + len;
  if (end > bytes.length) return null;
  return { tag, contentStart: pos, end };
}

function children(bytes: Uint8Array, node: Asn1Node): Asn1Node[] {
  const out: Asn1Node[] = [];
  let pos = node.contentStart;
  while (pos < node.end) {
    const child = readNode(bytes, pos);
    if (!child) break;
    out.push(child);
    pos = child.end;
  }
  return out;
}

function decodeString(bytes: Uint8Array, node: Asn1Node): string {
  const slice = bytes.slice(node.contentStart, node.end);
  if (node.tag === 0x1e) {
    // BMPString (UTF-16BE)
    let out = "";
    for (let i = 0; i + 1 < slice.length; i += 2) out += String.fromCharCode((slice[i]! << 8) | slice[i + 1]!);
    return out;
  }
  return new TextDecoder("utf-8").decode(slice);
}

function decodeOid(bytes: Uint8Array, node: Asn1Node): string {
  const slice = bytes.slice(node.contentStart, node.end);
  if (slice.length === 0) return "";
  const parts: number[] = [Math.floor(slice[0]! / 40), slice[0]! % 40];
  let value = 0;
  for (let i = 1; i < slice.length; i++) {
    value = (value << 7) | (slice[i]! & 0x7f);
    if ((slice[i]! & 0x80) === 0) {
      parts.push(value);
      value = 0;
    }
  }
  return parts.join(".");
}

function parseTime(bytes: Uint8Array, node: Asn1Node): string | null {
  const raw = new TextDecoder("ascii").decode(bytes.slice(node.contentStart, node.end)).trim();
  let y = 0;
  let rest = "";
  if (node.tag === 0x17 && raw.length >= 12) {
    const yy = Number(raw.slice(0, 2));
    y = yy >= 50 ? 1900 + yy : 2000 + yy;
    rest = raw.slice(2);
  } else if (node.tag === 0x18 && raw.length >= 14) {
    y = Number(raw.slice(0, 4));
    rest = raw.slice(4);
  } else {
    return null;
  }
  const mo = Number(rest.slice(0, 2));
  const d = Number(rest.slice(2, 4));
  const h = Number(rest.slice(4, 6));
  const mi = Number(rest.slice(6, 8));
  const s = Number(rest.slice(8, 10) || "0");
  if (![y, mo, d, h, mi, s].every((n) => Number.isFinite(n))) return null;
  return new Date(Date.UTC(y, mo - 1, d, h, mi, s)).toISOString();
}

function parseName(bytes: Uint8Array, node: Asn1Node): { cn: string; o: string } {
  let cn = "";
  let o = "";
  for (const rdn of children(bytes, node)) {
    for (const atv of children(bytes, rdn)) {
      const parts = children(bytes, atv);
      if (parts.length < 2) continue;
      const oid = decodeOid(bytes, parts[0]!);
      const value = decodeString(bytes, parts[1]!);
      if (oid === "2.5.4.3") cn = value;
      if (oid === "2.5.4.10") o = value;
    }
  }
  return { cn, o };
}

function hex(bytes: Uint8Array, node: Asn1Node): string {
  return Array.from(bytes.slice(node.contentStart, node.end))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/** Extrai os dados reais de um certificado X.509 em PEM. Retorna null se não for um X.509 válido. */
export function parseCertificatePem(pem: string): CertificateInfo | null {
  const match = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(pem);
  if (!match) return null;
  let bytes: Uint8Array;
  try {
    const b64 = match[1]!.replace(/\s+/g, "");
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    return null;
  }
  const root = readNode(bytes, 0);
  if (!root || root.tag !== 0x30) return null;
  const certParts = children(bytes, root);
  const tbs = certParts[0];
  if (!tbs || tbs.tag !== 0x30) return null;
  const fields = children(bytes, tbs);
  let idx = 0;
  // [0] EXPLICIT version (opcional)
  if (fields[0] && fields[0].tag === 0xa0) idx = 1;
  const serialNode = fields[idx];
  const issuerNode = fields[idx + 2];
  const validityNode = fields[idx + 3];
  const subjectNode = fields[idx + 4];
  if (!serialNode || !issuerNode || !validityNode || !subjectNode) return null;
  const validity = children(bytes, validityNode);
  const validFrom = validity[0] ? parseTime(bytes, validity[0]) : null;
  const validUntil = validity[1] ? parseTime(bytes, validity[1]) : null;
  const issuer = parseName(bytes, issuerNode);
  const subject = parseName(bytes, subjectNode);
  const cnpjMatch = /(\d{14})/.exec(subject.cn.replace(/\D/g, ""));
  return {
    subject: subject.cn || subject.o,
    issuer: issuer.cn || issuer.o,
    serial_number: hex(bytes, serialNode),
    cnpj: cnpjMatch ? cnpjMatch[1]! : "",
    valid_from: validFrom,
    valid_until: validUntil,
  };
}

/** Classifica a validade do certificado em relação à data atual. */
export function certificateStatus(validUntil: string | null): "valid" | "expiring" | "expired" | "unverified" {
  if (!validUntil) return "unverified";
  const ms = new Date(validUntil).getTime();
  if (!Number.isFinite(ms)) return "unverified";
  const now = Date.now();
  if (ms <= now) return "expired";
  if (ms - now <= 30 * 86400000) return "expiring";
  return "valid";
}

export interface FiscalCertificateRow {
  id: string;
  workspace_id: string;
  filename: string;
  format: string;
  subject: string;
  issuer: string;
  serial_number: string;
  cnpj: string;
  valid_from: string | null;
  valid_until: string | null;
  validity_checked: boolean;
  status: string;
  last_checked_at: string | null;
  created_at: string;
}

/** Salva um certificado A1 (PEM ou P12) cifrado, com metadados reais quando disponíveis. */
export async function saveFiscalCertificate(params: {
  admin: SupabaseClient;
  workspaceId: string;
  userId: string;
  filename: string;
  content: string;
  password: string;
  format: "p12" | "pem";
}): Promise<FiscalCertificateRow> {
  const { admin, workspaceId } = params;
  const info = params.format === "pem" ? parseCertificatePem(params.content) : null;
  const status = info ? certificateStatus(info.valid_until) : "unverified";
  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from("cf_fiscal_certificates")
    .insert({
      workspace_id: workspaceId,
      filename: params.filename.slice(0, 160),
      format: params.format,
      certificate_ciphertext: await sealIntegration(params.content),
      password_ciphertext: params.password ? await sealIntegration(params.password) : "",
      subject: info?.subject ?? "",
      issuer: info?.issuer ?? "",
      serial_number: info?.serial_number ?? "",
      cnpj: info?.cnpj ?? "",
      valid_from: info?.valid_from ?? null,
      valid_until: info?.valid_until ?? null,
      validity_checked: Boolean(info),
      status,
      last_checked_at: info ? nowIso : null,
      created_by: params.userId,
      updated_at: nowIso,
    })
    .select("id, workspace_id, filename, format, subject, issuer, serial_number, cnpj, valid_from, valid_until, validity_checked, status, last_checked_at, created_at")
    .single();
  if (error || !data) throw new Error("Não foi possível armazenar o certificado digital.");
  return data as FiscalCertificateRow;
}

/** Revalida a validade do certificado (PEM) e atualiza o status. */
export async function revalidateFiscalCertificate(params: {
  admin: SupabaseClient;
  workspaceId: string;
  certificateId: string;
}): Promise<FiscalCertificateRow | null> {
  const { admin, workspaceId, certificateId } = params;
  const { data } = await admin
    .from("cf_fiscal_certificates")
    .select("*")
    .eq("id", certificateId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return null;
  const row = data as Record<string, unknown>;
  let info: CertificateInfo | null = null;
  if (String(row["format"]) === "pem") {
    try {
      info = parseCertificatePem(await openIntegration(String(row["certificate_ciphertext"] ?? "")));
    } catch {
      info = null;
    }
  }
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: info ? certificateStatus(info.valid_until) : "unverified",
    validity_checked: Boolean(info),
    last_checked_at: nowIso,
    updated_at: nowIso,
  };
  if (info) {
    patch["subject"] = info.subject;
    patch["issuer"] = info.issuer;
    patch["serial_number"] = info.serial_number;
    patch["cnpj"] = info.cnpj;
    patch["valid_from"] = info.valid_from;
    patch["valid_until"] = info.valid_until;
  }
  const { data: updated } = await admin
    .from("cf_fiscal_certificates")
    .update(patch)
    .eq("id", certificateId)
    .eq("workspace_id", workspaceId)
    .select("id, workspace_id, filename, format, subject, issuer, serial_number, cnpj, valid_from, valid_until, validity_checked, status, last_checked_at, created_at")
    .single();
  return (updated ?? null) as FiscalCertificateRow | null;
}

/** Lista certificados da empresa sem expor conteúdo nem senha. */
export async function listFiscalCertificates(admin: SupabaseClient, workspaceId: string): Promise<FiscalCertificateRow[]> {
  const { data } = await admin
    .from("cf_fiscal_certificates")
    .select("id, workspace_id, filename, format, subject, issuer, serial_number, cnpj, valid_from, valid_until, validity_checked, status, last_checked_at, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  return (data ?? []) as FiscalCertificateRow[];
}

/** Verifica se a empresa tem certificado válido vinculado às configurações fiscais. */
export async function hasValidCertificate(admin: SupabaseClient, workspaceId: string, certificateId: string | null): Promise<{ ok: boolean; reason: string }> {
  if (!certificateId) return { ok: false, reason: "Nenhum certificado digital A1 vinculado." };
  const { data } = await admin
    .from("cf_fiscal_certificates")
    .select("status, valid_until")
    .eq("id", certificateId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return { ok: false, reason: "Certificado digital não encontrado." };
  const status = String(data["status"] ?? "unverified");
  if (status === "expired") return { ok: false, reason: "Certificado digital expirado." };
  if (status === "unverified") return { ok: false, reason: "Validade do certificado não confirmada (envie o certificado em PEM para validação)." };
  return { ok: true, reason: status === "expiring" ? "Certificado válido, próximo do vencimento." : "Certificado válido." };
}
