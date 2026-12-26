import { quotedCsvCell } from "@/utils/csv";
import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import { CreditCard, Download, FileText, History, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Modal } from "../components/Modal";
import { ClientHistoryModal } from "../components/ClientHistoryModal";
import { Pagination } from "../components/Pagination";
import type { Client } from "../types";
import {
  formatCnpjInput,
  formatCpfInput,
  formatCurrencyBRL,
  formatPhoneBR,
  isValidCnpj,
  isValidCpf,
  sanitizePhoneNumber,
} from "../utils/validators";

const ClientsPage: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useApp();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "delinquent" | "inactive">(
    "all",
  );
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);

  // Form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [company, setCompany] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [notes, setNotes] = useState("");
  const [documentUrl, setDocumentUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [personType, setPersonType] = useState<"pf" | "pj">("pf");
  const [cnpj, setCnpj] = useState("");
  const [stateUf, setStateUf] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [complement, setComplement] = useState("");
  const [historyClient, setHistoryClient] = useState<Client | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listClientsPage({
        page,
        limit,
        status: statusFilter,
        search: debouncedSearch,
      });
      setClients(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar clientes.", "bad");
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter, debouncedSearch, notify]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const phoneCheck = sanitizePhoneNumber(phone);
  const cpfDigits = cpf.replace(/\D/g, "");
  const editingHasCpf = Boolean(editing?.has_cpf || editing?.cpf_masked);
  const cpfRequiredMissing = !editingHasCpf && cpfDigits.length === 0;
  const cpfError = cpfDigits.length > 0 && !isValidCpf(cpfDigits);
  // Etapa 20 — validação de CNPJ (dígitos verificadores) e obrigatoriedade para pessoa jurídica.
  const cnpjDigits = cnpj.replace(/\D/g, "");
  const editingHasCnpj = Boolean(editing?.has_cnpj || editing?.cnpj_masked);
  const cnpjError = cnpjDigits.length > 0 && !isValidCnpj(cnpjDigits);
  const cnpjRequiredMissing = personType === "pj" && !editingHasCnpj && cnpjDigits.length === 0;

  function openNew() {
    setEditing(null);
    setName("");
    setEmail("");
    setPhone("");
    setCpf("");
    setCompany("");
    setCity("");
    setAddress("");
    setTagsInput("");
    setNotes("");
    setDocumentUrl("");
    setPersonType("pf");
    setCnpj("");
    setStateUf("");
    setPostalCode("");
    setNeighborhood("");
    setComplement("");
    setModalOpen(true);
  }

  function openEdit(c: Client) {
    setEditing(c);
    setName(c.name);
    setEmail(c.email);
    setPhone(c.phone_raw || c.phone_sanitized);
    setCpf("");
    setCompany(c.company_name);
    setCity(c.city);
    setAddress(c.address);
    setTagsInput((c.tags ?? []).join(", "));
    setNotes(c.notes);
    setDocumentUrl(c.document_url || "");
    setPersonType(c.person_type === "pj" ? "pj" : "pf");
    setCnpj("");
    setStateUf(c.state ?? "");
    setPostalCode(c.postal_code ?? "");
    setNeighborhood(c.neighborhood ?? "");
    setComplement(c.complement ?? "");
    setModalOpen(true);
  }

  function handleExportCsv() {
    const header = [
      "Nome",
      "Tipo",
      "CPF/CNPJ",
      "Empresa",
      "Email",
      "WhatsApp",
      "Endereco",
      "Cidade",
      "UF",
      "CEP",
      "Bairro",
      "Situacao",
      "Faturado",
      "Recebido",
    ];
    const rows = clients.map((c) => [
      c.name,
      c.person_type === "pj" ? "PJ" : "PF",
      c.cnpj_masked || c.cpf_masked || "",
      c.company_name,
      c.email,
      c.phone_sanitized,
      c.address,
      c.city,
      c.state ?? "",
      c.postal_code ?? "",
      c.neighborhood ?? "",
      c.status,
      (c.total_billed_cents / 100).toFixed(2).replace(".", ","),
      (c.total_paid_cents / 100).toFixed(2).replace(".", ","),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map(quotedCsvCell).join(";"))
      .join("\n");
    const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clientes-connect-finance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("CSV exportado com os clientes da página atual.", "good");
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadMedia(file, "clients");
      setDocumentUrl(res.public_url);
      notify("Arquivo enviado para o Supabase Storage!", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro no upload do arquivo.", "bad");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!phoneCheck.valid) {
      notify(phoneCheck.error || "WhatsApp brasileiro inválido.", "warn");
      return;
    }
    if (cpfRequiredMissing || cpfError) {
      notify(
        "Informe um CPF válido (11 dígitos) — obrigatório para gerar cobranças PIX no Mercado Pago.",
        "warn",
      );
      return;
    }
    if (cnpjRequiredMissing || cnpjError) {
      notify("Informe um CNPJ válido (14 dígitos) para pessoa jurídica.", "warn");
      return;
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      if (editing) {
        const updated = await api.updateClient(editing.id, {
          name: name.trim(),
          email: email.trim(),
          phone_raw: phone.trim(),
          cpf: cpfDigits || undefined,
          cnpj: cnpj.replace(/\D/g, "") || undefined,
          person_type: personType,
          company_name: company.trim(),
          city: city.trim(),
          address: address.trim(),
          state: stateUf.trim().toUpperCase(),
          postal_code: postalCode.trim(),
          neighborhood: neighborhood.trim(),
          complement: complement.trim(),
          tags,
          notes: notes.trim(),
          document_url: documentUrl,
        });
        setClients((prev) => prev.map((c) => (c.id === editing.id ? updated : c)));
        notify("Cliente atualizado com sucesso!", "good");
      } else {
        const created = await api.createClient({
          name: name.trim(),
          email: email.trim(),
          phone_raw: phone.trim(),
          cpf: cpfDigits || undefined,
          cnpj: cnpj.replace(/\D/g, "") || undefined,
          person_type: personType,
          company_name: company.trim(),
          city: city.trim(),
          address: address.trim(),
          state: stateUf.trim().toUpperCase(),
          postal_code: postalCode.trim(),
          neighborhood: neighborhood.trim(),
          complement: complement.trim(),
          tags,
          notes: notes.trim(),
          document_url: documentUrl,
        });
        setClients((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
        notify("Cliente cadastrado com sucesso!", "good");
      }
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar cliente.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: Client) {
    try {
      await api.deleteClient(c.id);
      setClients((prev) => prev.filter((item) => item.id !== c.id));
      notify(`Cliente ${c.name} removido.`, "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir cliente.", "bad");
    }
  }

  const filtered = clients;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center p-1 rounded-xl"
            style={{ backgroundColor: "var(--card)" }}
          >
            {(
              [
                { id: "all", label: "Todos" },
                { id: "active", label: "Ativos" },
                { id: "delinquent", label: "Inadimplentes" },
                { id: "inactive", label: "Inativos" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setStatusFilter(t.id);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: statusFilter === t.id ? "var(--accent)" : "transparent",
                  color: statusFilter === t.id ? "#ffffff" : "var(--ink-2)",
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--ink-3)" }}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, empresa ou WhatsApp..."
              className="cf-input pl-8 pr-3 py-2 text-xs w-60"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={openNew}
            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Cliente
          </button>
        </div>
      </div>

      <div className="cf-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold"
                style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
              >
                <th className="py-3 px-5">Cliente</th>
                <th className="py-3 px-4">WhatsApp (+55)</th>
                <th className="py-3 px-4">Cidade & Tags</th>
                <th className="py-3 px-4 text-right">Faturado</th>
                <th className="py-3 px-4 text-right">Recebido</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-12 text-center text-sm"
                    style={{ color: "var(--ink-3)" }}
                  >
                    Carregando carteira de clientes...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                        {search.trim() || statusFilter !== "all"
                          ? "Nenhum cliente encontrado com esses filtros."
                          : "Você ainda não cadastrou nenhum cliente."}
                      </p>
                      <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                        {search.trim() || statusFilter !== "all"
                          ? "Ajuste a busca ou volte para todos os clientes."
                          : "Cadastre o primeiro cliente para começar a emitir cobranças PIX e acompanhar pagamentos."}
                      </p>
                      <div className="pt-2">
                        {search.trim() || statusFilter !== "all" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearch("");
                              setStatusFilter("all");
                              setPage(1);
                            }}
                            className="cf-btn-secondary px-4 py-2 text-xs"
                          >
                            Limpar filtros
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={openNew}
                            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Cadastrar primeiro cliente
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const statusColor =
                    c.status === "delinquent"
                      ? "var(--bad)"
                      : c.status === "inactive"
                        ? "var(--ink-3)"
                        : "var(--good)";
                  const statusLabel =
                    c.status === "delinquent"
                      ? "Inadimplente"
                      : c.status === "inactive"
                        ? "Inativo"
                        : "Em dia";
                  return (
                    <tr
                      key={c.id}
                      className="border-b last:border-b-0 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <td className="py-3.5 px-5">
                        <p className="text-sm font-semibold">{c.name}</p>
                        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                          {[c.company_name, c.email, c.cpf_masked].filter(Boolean).join(" · ")}
                          {!c.has_cpf && !c.cpf_masked && (
                            <span className="ml-1.5 font-semibold" style={{ color: "var(--warn)" }}>
                              · Sem CPF (necessário p/ PIX)
                            </span>
                          )}
                        </p>
                      </td>
                      <td
                        className="py-3.5 px-4 text-xs font-mono-num"
                        style={{ color: "var(--ink-2)" }}
                      >
                        {formatPhoneBR(c.phone_sanitized)}
                      </td>
                      <td className="py-3.5 px-4 text-xs" style={{ color: "var(--ink-3)" }}>
                        {[c.city, ...(c.tags ?? [])].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="py-3.5 px-4 text-sm font-mono-num text-right">
                        {formatCurrencyBRL(c.total_billed_cents)}
                      </td>
                      <td
                        className="py-3.5 px-4 text-sm font-mono-num font-semibold text-right"
                        style={{ color: "var(--good)" }}
                      >
                        {formatCurrencyBRL(c.total_paid_cents)}
                      </td>
                      <td
                        className="py-3.5 px-4 text-xs font-semibold"
                        style={{ color: statusColor }}
                      >
                        {statusLabel}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {c.document_url && (
                            <a
                              href={c.document_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Ver anexo do cliente"
                              className="cf-btn-secondary p-1.5"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setHistoryClient(c)}
                            title="Histórico e link do portal"
                            aria-label={`Histórico de ${c.name}`}
                            className="cf-btn-secondary p-1.5"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate("/cobrancas")}
                            title="Ir para cobranças"
                            aria-label={`Cobranças de ${c.name}`}
                            className="cf-btn-secondary p-1.5"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label={`Editar ${c.name}`}
                            className="cf-btn-secondary p-1.5"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            aria-label={`Excluir ${c.name}`}
                            className="cf-btn-secondary p-1.5"
                            style={{ color: "var(--bad)" }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          loading={loading}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      </div>

      {/* Modal Criar/Editar Cliente */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar Cliente" : "Cadastrar Novo Cliente"}
        subtitle="WhatsApp validado automaticamente no padrão brasileiro (+55)"
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "pf", label: "Pessoa Física" },
                { id: "pj", label: "Pessoa Jurídica" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPersonType(opt.id)}
                className={`${personType === opt.id ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Nome completo
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Mariana Costa Ferreira"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                WhatsApp (com DDD)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-1234"
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                required
              />
              {phone.trim() !== "" && (
                <p
                  className="text-[11px] mt-1 font-mono-num"
                  style={{ color: phoneCheck.valid ? "var(--good)" : "var(--bad)" }}
                >
                  {phoneCheck.valid
                    ? `Pronto para envio: ${phoneCheck.sanitized}`
                    : phoneCheck.error}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="cliente@empresa.com.br"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                CPF{" "}
                {editingHasCpf
                  ? `(salvo: ${editing?.cpf_masked})`
                  : "* (obrigatório p/ PIX Mercado Pago)"}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={cpf}
                onChange={(e) => setCpf(formatCpfInput(e.target.value))}
                placeholder={
                  editingHasCpf ? "Deixe em branco para manter o CPF salvo" : "000.000.000-00"
                }
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                required={!editingHasCpf}
              />
              {cpfError ? (
                <p className="text-[11px] mt-1" style={{ color: "var(--bad)" }}>
                  CPF inválido. Confira os 11 dígitos.
                </p>
              ) : cpfDigits.length === 11 ? (
                <p className="text-[11px] mt-1 font-medium" style={{ color: "var(--good)" }}>
                  CPF válido · pronto para emitir PIX no Mercado Pago
                </p>
              ) : editingHasCpf ? (
                <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
                  CPF protegido com criptografia AES-256-GCM.
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                CNPJ {personType === "pj" ? "(pessoa jurídica)" : "(opcional)"}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={cnpj}
                onChange={(e) => setCnpj(formatCnpjInput(e.target.value))}
                placeholder={editingHasCnpj ? "Deixe em branco para manter o CNPJ salvo" : "00.000.000/0000-00"}
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
              {cnpjError ? (
                <p className="text-[11px] mt-1" style={{ color: "var(--bad)" }}>
                  CNPJ inválido. Confira os 14 dígitos.
                </p>
              ) : cnpjDigits.length === 14 ? (
                <p className="text-[11px] mt-1 font-medium" style={{ color: "var(--good)" }}>
                  CNPJ válido
                </p>
              ) : editingHasCnpj ? (
                <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
                  CNPJ protegido com criptografia AES-256-GCM.
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Empresa
              </label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Nome da empresa"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Cidade
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="São Paulo - SP"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Endereço
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número e complemento"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Tags (separadas por vírgula)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Recorrente, VIP, Contrato"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Bairro
              </label>
              <input
                type="text"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="Centro"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Complemento
              </label>
              <input
                type="text"
                value={complement}
                onChange={(e) => setComplement(e.target.value)}
                placeholder="Sala 12"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                CEP
              </label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="01310-100"
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                UF
              </label>
              <input
                type="text"
                value={stateUf}
                onChange={(e) => setStateUf(e.target.value.toUpperCase().slice(0, 2))}
                placeholder="SP"
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
          </div>

          {/* Upload de Contrato / Documento no Bucket Supabase cf-media */}
          <div
            className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3"
            style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold">
                Contrato ou documento do cliente (Supabase Storage)
              </p>
              <p className="text-[11px] truncate" style={{ color: "var(--ink-3)" }}>
                {documentUrl
                  ? "Arquivo anexado com sucesso"
                  : "Envie PNG, JPG, WEBP ou PDF (até 5 MB)"}
              </p>
            </div>
            <label className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? "Enviando..." : "Anexar arquivo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
              Observações
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="cf-input w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="cf-btn-secondary px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !phoneCheck.valid || cpfError || cpfRequiredMissing}
              className="cf-btn-primary px-5 py-2 text-sm"
            >
              {saving ? "Salvando..." : editing ? "Salvar Alterações" : "Cadastrar Cliente"}
            </button>
          </div>
        </form>
      </Modal>

      <ClientHistoryModal
        client={historyClient}
        open={Boolean(historyClient)}
        onClose={() => setHistoryClient(null)}
        onNotify={notify}
      />
    </div>
  );
};

export const Route = createFileRoute("/clientes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Clientes | Connect Finance 2.0" },
      {
        name: "description",
        content: "Clientes e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "Clientes | Connect Finance 2.0" },
      { property: "og:description", content: "Clientes e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ClientsPage,
});
