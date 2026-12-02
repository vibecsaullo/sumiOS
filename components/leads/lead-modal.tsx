"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  Trash2,
  User,
  Building2,
  Compass,
  Target,
  ShieldCheck,
  Tags,
  ChevronLeft,
  ChevronRight,
  Search,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
} from "lucide-react";
import type {
  Lead,
  Column,
  CrmCompany,
  CrmCustomFieldDefinition,
  CustomFieldType,
  LeadStatus,
  LeadTemperature,
} from "./types";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  appendCrmTimelineEvent,
  canSendAutomatedCommunication,
  findDuplicateLead,
  loadCrmCompanies,
  loadCustomFieldDefinitions,
  saveCustomFieldDefinitions,
  upsertCrmCompany,
  validateLeadProgressive,
} from "@/lib/leads/crm-store";
import { LeadOperationalPanel } from "./lead-operational-panel";

interface LeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (lead: Omit<Lead, "id" | "updatedAt"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  leadToEdit?: Lead | null;
  columns: Column[];
  defaultColumnId?: string;
  defaultClientName?: string;
}

const STEPS = [
  { id: 1, label: "Contato", fullTitle: "Passo 1: Identificação e Contato", icon: User },
  { id: 2, label: "Empresa", fullTitle: "Passo 2: Dados da Empresa (B2B)", icon: Building2 },
  { id: 3, label: "Origem", fullTitle: "Passo 3: Origem e Atribuição", icon: Compass },
  { id: 4, label: "Qualificação", fullTitle: "Passo 4: Qualificação Comercial", icon: Target },
  { id: 5, label: "LGPD", fullTitle: "Passo 5: Governança e LGPD", icon: ShieldCheck },
  { id: 6, label: "Campos", fullTitle: "Passo 6: Classificação e Personalizados", icon: Tags },
] as const;

const DDI_OPTIONS = ["+55", "+1", "+351", "+44", "+34", "+54", "+598"];
const ATTRIBUTION_CHANNELS = [
  "Orgânico",
  "Tráfego Pago",
  "Indicação",
  "Outbound",
  "WhatsApp",
  "Instagram",
  "Site",
  "Outro",
];
const DISCARD_REASONS = [
  "Sem orçamento",
  "Sem fit / perfil",
  "Sem retorno / ghosting",
  "Escolheu concorrente",
  "Momento inadequado",
  "Contato inválido",
  "Outro motivo",
];
const LEGAL_BASES = [
  "Consentimento expresso (Opt-in)",
  "Legítimo interesse",
  "Execução de contrato / Pré-contrato",
  "Formulário web",
  "Atendimento WhatsApp",
];
const COMPANY_SIZES = [
  "Microempresa (1-9 func.)",
  "Pequena (10-49 func.)",
  "Média (50-249 func.)",
  "Grande / Demais (250+ func.)",
];

interface WaDirectoryEntry {
  id: string;
  name: string;
  digits: string;
}

function normalizeContactName(raw?: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function splitDdiAndLocalPhone(
  rawPhone?: string | null,
  fallbackDdi = "+55"
): { ddi: string; local: string } {
  const clean = (rawPhone || "").replace(/\D/g, "");
  if (!clean) return { ddi: fallbackDdi, local: "" };
  const sortedDdis = [...DDI_OPTIONS].sort((a, b) => b.length - a.length);
  for (const d of sortedDdis) {
    const dDigits = d.replace(/\D/g, "");
    if (clean.startsWith(dDigits) && clean.length >= dDigits.length + 8) {
      return { ddi: d, local: clean.slice(dDigits.length) };
    }
  }
  return { ddi: fallbackDdi, local: clean };
}

export const LeadModal: React.FC<LeadModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  leadToEdit,
  columns,
  defaultColumnId,
  defaultClientName,
}) => {
  const confirm = useConfirm();
  const [step, setStep] = useState<number>(1);
  const [formError, setFormError] = useState<string | null>(null);

  // Passo 1: Identificação e Contato
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneDdi, setPhoneDdi] = useState("+55");
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [matchedWaChatId, setMatchedWaChatId] = useState<string>("");
  const [waDirectory, setWaDirectory] = useState<WaDirectoryEntry[]>([]);
  const [waDirectoryLoaded, setWaDirectoryLoaded] = useState(false);
  const [roleTitle, setRoleTitle] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");

  // Passo 2: Empresa B2B
  const [companies, setCompanies] = useState<CrmCompany[]>([]);
  const [companyId, setCompanyId] = useState<string>("");
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [domain, setDomain] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [segment, setSegment] = useState("");
  const [companySize, setCompanySize] = useState("");
  const [city, setCity] = useState("");
  const [stateUf, setStateUf] = useState("");
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [cnpjFeedback, setCnpjFeedback] = useState<string | null>(null);

  // Passo 3: Origem e Atribuição
  const [attributionChannel, setAttributionChannel] = useState("Orgânico");
  const [utmSource, setUtmSource] = useState("");
  const [utmMedium, setUtmMedium] = useState("");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [entryForm, setEntryForm] = useState("");
  const [createdAt, setCreatedAt] = useState("");
  const [timezone, setTimezone] = useState("America/Sao_Paulo");

  // Passo 4: Qualificação Comercial
  const [value, setValue] = useState("");
  const [columnId, setColumnId] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [leadStatus, setLeadStatus] = useState<LeadStatus>("novo");
  const [temperature, setTemperature] = useState<LeadTemperature>("morno");
  const [leadScore, setLeadScore] = useState<number>(50);
  const [diagnosticPain, setDiagnosticPain] = useState("");
  const [diagnosticBudget, setDiagnosticBudget] = useState("");
  const [diagnosticDeadline, setDiagnosticDeadline] = useState("");
  const [discardReason, setDiscardReason] = useState("");
  const [notes, setNotes] = useState("");

  // Passo 5: Governança e LGPD
  const [optIn, setOptIn] = useState(false);
  const [legalBasis, setLegalBasis] = useState("");
  const [consentAt, setConsentAt] = useState("");
  const [doNotDisturb, setDoNotDisturb] = useState(false);

  // Passo 6: Classificação e Campos Personalizados
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [customFieldDefs, setCustomFieldDefs] = useState<CrmCustomFieldDefinition[]>([]);
  const [customFields, setCustomFields] = useState<Record<string, string | number | string[]>>({});
  const [showNewField, setShowNewField] = useState(false);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<CustomFieldType>("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");

  const isReadOnlyAttribution = Boolean(leadToEdit?.id);

  // Carregar empresas, definições custom e preencher estado ao abrir
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setFormError(null);
    setCnpjFeedback(null);
    setPhoneTouched(false);

    const loadedCompanies = loadCrmCompanies();
    setCompanies(loadedCompanies);
    setCustomFieldDefs(loadCustomFieldDefinitions());

    // Carregar diretório real do WhatsApp (contatos + conversas) para reconhecimento automático
    let cancelled = false;
    setWaDirectoryLoaded(false);
    Promise.all([
      fetch("/api/whatsapp/chats").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/whatsapp/contacts").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([chatsData, contactsData]) => {
      if (cancelled) return;
      const rawChats: any[] = Array.isArray(chatsData) ? chatsData : chatsData?.chats || [];
      const rawContacts: any[] = Array.isArray(contactsData) ? contactsData : [];
      const byDigits = new Map<string, WaDirectoryEntry>();
      for (const item of [...rawChats, ...rawContacts]) {
        const id = String(item?.id || "");
        if (!id || id.endsWith("@g.us") || id.endsWith("@lid")) continue;
        const digits = String(item?.number || id.split("@")[0] || "").replace(/\D/g, "");
        const name = String(item?.name || "").trim();
        if (digits.length < 8) continue;
        const key = digits.slice(-8);
        const existing = byDigits.get(key);
        if (!existing || (/^\d+$/.test(existing.name) && name && !/^\d+$/.test(name))) {
          byDigits.set(key, { id, name: name || digits, digits });
        }
      }
      setWaDirectory(Array.from(byDigits.values()));
      setWaDirectoryLoaded(true);
    });

    if (leadToEdit) {
      setTitle(leadToEdit.title || "");
      setClientName(leadToEdit.clientName || "");
      setEmail(leadToEdit.email || "");
      const rawPhoneOrJid =
        leadToEdit.phone ||
        (leadToEdit.whatsappChatId && !leadToEdit.whatsappChatId.endsWith("@lid")
          ? leadToEdit.whatsappChatId.split("@")[0]
          : "");
      const parsedPhone = splitDdiAndLocalPhone(rawPhoneOrJid, leadToEdit.phoneDdi || "+55");
      setPhoneDdi(parsedPhone.ddi);
      setPhone(parsedPhone.local);
      setMatchedWaChatId(leadToEdit.whatsappChatId || "");
      setRoleTitle(leadToEdit.roleTitle || "");
      setLinkedinUrl(leadToEdit.linkedinUrl || "");

      const linkedComp = loadedCompanies.find((c) => c.id === leadToEdit.companyId);
      setCompanyId(linkedComp?.id || leadToEdit.companyId || "");
      setLegalName(linkedComp?.legalName || leadToEdit.companyName || "");
      setTradeName(linkedComp?.tradeName || leadToEdit.companyName || "");
      setDomain(linkedComp?.domain || "");
      setCnpj(linkedComp?.cnpj || "");
      setSegment(linkedComp?.segment || "");
      setCompanySize(linkedComp?.size || "");
      setCity(linkedComp?.city || "");
      setStateUf(linkedComp?.state || "");

      setAttributionChannel(leadToEdit.attributionChannel || leadToEdit.source || "Orgânico");
      setUtmSource(leadToEdit.utmSource || "");
      setUtmMedium(leadToEdit.utmMedium || "");
      setUtmCampaign(leadToEdit.utmCampaign || "");
      setEntryForm(leadToEdit.entryForm || "Cadastro manual SUMIOS");
      setCreatedAt(leadToEdit.createdAt || new Date().toISOString());
      setTimezone(leadToEdit.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo");

      setValue(leadToEdit.value ? leadToEdit.value.toString() : "");
      setColumnId(leadToEdit.columnId || columns[0]?.id || "");
      setOwnerName(leadToEdit.ownerName || "");
      setLeadStatus(leadToEdit.leadStatus || "novo");
      setTemperature(leadToEdit.temperature || "morno");
      setLeadScore(typeof leadToEdit.leadScore === "number" ? leadToEdit.leadScore : 50);
      setDiagnosticPain(leadToEdit.diagnosticPain || "");
      setDiagnosticBudget(leadToEdit.diagnosticBudget || "");
      setDiagnosticDeadline(leadToEdit.diagnosticDeadline || "");
      setDiscardReason(leadToEdit.discardReason || "");
      setNotes(leadToEdit.notes || "");

      setOptIn(Boolean(leadToEdit.optIn));
      setLegalBasis(leadToEdit.legalBasis || "");
      setConsentAt(leadToEdit.consentAt || "");
      setDoNotDisturb(Boolean(leadToEdit.doNotDisturb));

      setTags(Array.isArray(leadToEdit.tags) ? leadToEdit.tags : []);
      setCustomFields(leadToEdit.customFields || {});
    } else {
      setTitle("");
      setClientName(defaultClientName || "");
      setEmail("");
      setPhoneDdi("+55");
      setPhone("");
      setMatchedWaChatId("");
      setRoleTitle("");
      setLinkedinUrl("");

      setCompanyId("");
      setLegalName("");
      setTradeName("");
      setDomain("");
      setCnpj("");
      setSegment("");
      setCompanySize("");
      setCity("");
      setStateUf("");

      // Automação de entrada (UTMs da URL, data e fuso horário)
      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const uSource = params?.get("utm_source") || "";
      const uMedium = params?.get("utm_medium") || "";
      const uCampaign = params?.get("utm_campaign") || "";
      setAttributionChannel(uSource ? "Tráfego Pago" : "Orgânico");
      setUtmSource(uSource);
      setUtmMedium(uMedium);
      setUtmCampaign(uCampaign);
      setEntryForm(typeof window !== "undefined" ? window.location.pathname : "Cadastro SUMIOS");
      setCreatedAt(new Date().toISOString());
      setTimezone(
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo"
          : "America/Sao_Paulo"
      );

      setValue("");
      setColumnId(defaultColumnId || columns[0]?.id || "");
      setOwnerName("");
      setLeadStatus("novo");
      setTemperature("morno");
      setLeadScore(50);
      setDiagnosticPain("");
      setDiagnosticBudget("");
      setDiagnosticDeadline("");
      setDiscardReason("");
      setNotes("");

      setOptIn(false);
      setLegalBasis("");
      setConsentAt("");
      setDoNotDisturb(false);

      setTags([]);
      setCustomFields({});
    }
    return () => {
      cancelled = true;
    };
  }, [leadToEdit, defaultColumnId, defaultClientName, columns, isOpen]);

  // Preenchimento automático do WhatsApp quando o nome do contato corresponde exatamente a 1 contato existente no WhatsApp
  useEffect(() => {
    if (!isOpen || !waDirectoryLoaded || phoneTouched || phone.trim()) return;
    const normClient = normalizeContactName(clientName);
    if (normClient.length < 3) return;
    const matches = waDirectory.filter((w) => normalizeContactName(w.name) === normClient);
    if (matches.length === 1) {
      const m = matches[0];
      const parsed = splitDdiAndLocalPhone(m.digits, "+55");
      setPhoneDdi(parsed.ddi);
      setPhone(parsed.local);
      setMatchedWaChatId(m.id);
    }
  }, [isOpen, waDirectoryLoaded, waDirectory, clientName, phoneTouched, phone]);

  // Reconhecimento em tempo real se o telefone/contato existe na lista do WhatsApp
  const waMatchInfo = useMemo(() => {
    const cleanDigits = phone.replace(/\D/g, "");
    if (!waDirectoryLoaded || cleanDigits.length < 8) return null;
    const suffix = cleanDigits.slice(-8);
    const found = waDirectory.find((w) => w.digits.slice(-8) === suffix);
    return found ? { exists: true as const, entry: found } : { exists: false as const };
  }, [waDirectoryLoaded, waDirectory, phone]);

  // Deduplicação em tempo real por e-mail/telefone
  const duplicateLead = useMemo(() => {
    if (!isOpen || typeof window === "undefined") return null;
    if (!email.trim() && phone.replace(/\D/g, "").length < 8) return null;
    try {
      const raw = localStorage.getItem("@sumios:leads-data-v2");
      const all: Lead[] = raw ? JSON.parse(raw) : [];
      return findDuplicateLead(all, {
        email,
        phone,
        excludeLeadId: leadToEdit?.id,
      });
    } catch {
      return null;
    }
  }, [isOpen, email, phone, leadToEdit?.id]);

  const commStatus = useMemo(
    () => canSendAutomatedCommunication({ optIn, doNotDisturb }),
    [optIn, doNotDisturb]
  );

  if (!isOpen) return null;

  const handleEnrichCnpj = async (rawCnpj?: string) => {
    const clean = (rawCnpj ?? cnpj).replace(/\D/g, "");
    if (clean.length !== 14) {
      setCnpjFeedback("Informe os 14 dígitos do CNPJ.");
      return;
    }
    setCnpjLoading(true);
    setCnpjFeedback(null);
    try {
      const res = await fetch(`/api/leads/enrich-cnpj?cnpj=${clean}`);
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setCnpjFeedback(data?.error || "Não foi possível consultar o CNPJ.");
        return;
      }
      const c = data.company;
      if (c.legalName) setLegalName(c.legalName);
      if (c.tradeName) setTradeName(c.tradeName);
      if (c.segment) setSegment(c.segment);
      if (c.size) setCompanySize(c.size);
      if (c.city) setCity(c.city);
      if (c.state) setStateUf(c.state);
      setCnpjFeedback(`Dados preenchidos automaticamente via ${data.source}.`);
    } catch {
      setCnpjFeedback("Erro de rede ao consultar CNPJ.");
    } finally {
      setCnpjLoading(false);
    }
  };

  const handleSelectExistingCompany = (id: string) => {
    setCompanyId(id);
    const found = companies.find((c) => c.id === id);
    if (found) {
      setLegalName(found.legalName);
      setTradeName(found.tradeName);
      setDomain(found.domain);
      setCnpj(found.cnpj);
      setSegment(found.segment);
      setCompanySize(found.size);
      setCity(found.city);
      setStateUf(found.state);
    }
  };

  const handleAddTag = () => {
    const clean = tagDraft.trim();
    if (!clean || tags.includes(clean)) return;
    setTags((prev) => [...prev, clean]);
    setTagDraft("");
  };

  const handleCreateCustomField = () => {
    if (!newFieldLabel.trim()) return;
    const opts =
      newFieldType === "single_select" || newFieldType === "multi_select"
        ? newFieldOptions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    const nextDef: CrmCustomFieldDefinition = {
      id: `cf-${Date.now()}`,
      label: newFieldLabel.trim(),
      type: newFieldType,
      options: opts,
    };
    const nextAll = [...customFieldDefs, nextDef];
    setCustomFieldDefs(nextAll);
    saveCustomFieldDefinitions(nextAll);
    setNewFieldLabel("");
    setNewFieldOptions("");
    setShowNewField(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (duplicateLead) {
      setStep(1);
      setFormError(
        `Deduplicação: já existe um contato com este e-mail/telefone ("${duplicateLead.clientName}" — ${duplicateLead.title}).`
      );
      return;
    }

    const activeCol = columns.find((c) => c.id === columnId);
    const isConversionCol = Boolean(
      activeCol && /fechad|ganh|convert|qualific/i.test(activeCol.title)
    );

    const validation = validateLeadProgressive({
      title,
      clientName,
      leadStatus,
      diagnosticPain,
      diagnosticBudget,
      diagnosticDeadline,
      discardReason,
      isConversionColumn: isConversionCol,
    });

    if (!validation.valid) {
      if (validation.step) setStep(validation.step);
      setFormError(validation.error || "Verifique os campos obrigatórios.");
      return;
    }

    // Persistir/vincular empresa como entidade relacional B2B se houver dados
    let resolvedCompanyId = companyId;
    const resolvedCompanyName = tradeName.trim() || legalName.trim();
    if (resolvedCompanyName || cnpj.replace(/\D/g, "").length === 14) {
      const savedCompany = upsertCrmCompany({
        id: companyId || undefined,
        legalName: legalName.trim() || resolvedCompanyName,
        tradeName: tradeName.trim() || legalName.trim(),
        domain: domain.trim(),
        cnpj: cnpj.replace(/\D/g, ""),
        segment: segment.trim(),
        size: companySize.trim(),
        city: city.trim(),
        state: stateUf.trim().toUpperCase(),
      });
      resolvedCompanyId = savedCompany.id;
    }

    // Logs automáticos na timeline quando editar lead existente
    if (leadToEdit?.id) {
      if ((leadToEdit.leadStatus || "novo") !== leadStatus) {
        appendCrmTimelineEvent({
          leadId: leadToEdit.id,
          type: "status_change",
          author: ownerName || "Sistema",
          content: `Status alterado de "${leadToEdit.leadStatus || "novo"}" para "${leadStatus}"${
            leadStatus === "descartado" && discardReason ? ` (Motivo: ${discardReason})` : ""
          }.`,
        });
      }
      if ((leadToEdit.ownerName || "") !== ownerName.trim() && ownerName.trim()) {
        appendCrmTimelineEvent({
          leadId: leadToEdit.id,
          type: "owner_change",
          author: ownerName.trim(),
          content: `Responsável alterado para ${ownerName.trim()}.`,
        });
      }
    }

    const parsedValue = parseFloat(value.replace(/\D/g, "")) || 0;
    const rawLocalDigits = phone.replace(/\D/g, "");
    const ddiDigits = phoneDdi.replace(/\D/g, "");
    const fullPhoneDigits = rawLocalDigits
      ? rawLocalDigits.startsWith(ddiDigits) && rawLocalDigits.length >= ddiDigits.length + 8
        ? rawLocalDigits
        : `${ddiDigits}${rawLocalDigits}`
      : "";

    onSave({
      id: leadToEdit?.id,
      title: title.trim(),
      clientName: clientName.trim(),
      value: parsedValue,
      columnId: columnId || columns[0]?.id || "",
      source: attributionChannel || "Orgânico",
      notes: notes.trim(),
      whatsappChatId:
        (waMatchInfo?.exists ? waMatchInfo.entry.id : "") ||
        matchedWaChatId ||
        leadToEdit?.whatsappChatId,
      phone: fullPhoneDigits || phone.trim(),
      email: email.trim(),
      phoneDdi,
      roleTitle: roleTitle.trim(),
      linkedinUrl: linkedinUrl.trim(),
      companyId: resolvedCompanyId || undefined,
      companyName: resolvedCompanyName || undefined,
      attributionChannel,
      utmSource: utmSource.trim(),
      utmMedium: utmMedium.trim(),
      utmCampaign: utmCampaign.trim(),
      entryForm: entryForm.trim(),
      createdAt: createdAt || new Date().toISOString(),
      timezone,
      ownerName: ownerName.trim(),
      leadStatus,
      temperature,
      leadScore,
      diagnosticPain: diagnosticPain.trim(),
      diagnosticBudget: diagnosticBudget.trim(),
      diagnosticDeadline: diagnosticDeadline.trim(),
      discardReason: leadStatus === "descartado" ? discardReason : "",
      optIn,
      legalBasis,
      consentAt: optIn ? consentAt || new Date().toISOString().slice(0, 10) : "",
      doNotDisturb,
      tags,
      customFields,
    });

    onClose();
  };

  const formatCurrency = (val: string) => {
    const clean = val.replace(/\D/g, "");
    if (!clean) return "";
    const num = parseInt(clean, 10);
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(num);
  };

  const currentStepInfo = STEPS.find((s) => s.id === step) || STEPS[0];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/65 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-20px)] max-w-5xl bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-4 sm:p-7 shadow-2xl z-10 animate-scale-in max-h-[92dvh] overflow-y-auto no-scrollbar text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-[#18181b] tracking-tight">
              {leadToEdit ? `Ficha do Lead: ${leadToEdit.clientName}` : "Novo Lead — Ficha Passo a Passo"}
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Preenchimento progressivo em 6 etapas + módulos operacionais vinculados.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Stepper Cards */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 py-3 border-b border-[#eef0f6]">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setFormError(null);
                  setStep(s.id);
                }}
                className={`flex items-center justify-center sm:justify-start gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? "bg-[#6c63ff] text-white border-[#6c63ff] shadow-sm"
                    : "bg-[#f8f9fc] text-[#475569] border-[#eef0f6] hover:border-[#6c63ff]/40"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {s.id}. {s.label}
                </span>
              </button>
            );
          })}
        </div>

        {formError && (
          <div className="mt-3 px-4 py-2.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Layout principal: Coluna Esquerda (Cards Passo a Passo) + Coluna Direita (Operacional) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4">
          <form onSubmit={handleSubmit} className="lg:col-span-7 flex flex-col justify-between space-y-4">
            <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-[24px] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#eef0f6] pb-3">
                <h4 className="text-sm font-extrabold text-[#18181b]">{currentStepInfo.fullTitle}</h4>
                <span className="text-[11px] font-bold text-[#6c63ff] bg-[#f1effe] px-2.5 py-0.5 rounded-full">
                  Etapa {step} de 6
                </span>
              </div>

              {/* PASSO 1: IDENTIFICAÇÃO E CONTATO */}
              {step === 1 && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                      Nome completo do contato *
                    </label>
                    <input
                      type="text"
                      placeholder="ex: João Pontarolo"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="w-full bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                      Oportunidade / Projeto *
                    </label>
                    <input
                      type="text"
                      placeholder="ex: Implantação SumiOS B2B"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        E-mail (chave única)
                      </label>
                      <input
                        type="email"
                        placeholder="nome@empresa.com.br"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Telefone / WhatsApp (DDI)
                      </label>
                      <div className="flex gap-1.5">
                        <select
                          value={phoneDdi}
                          onChange={(e) => setPhoneDdi(e.target.value)}
                          className="bg-white border border-[#eef0f6] rounded-xl px-2 py-2 text-xs font-bold outline-none"
                        >
                          {DDI_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          placeholder="(11) 99999-9999"
                          value={phone}
                          onChange={(e) => {
                            setPhoneTouched(true);
                            setPhone(e.target.value);
                          }}
                          className="flex-1 min-w-0 bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3 py-2 text-sm outline-none"
                        />
                      </div>
                      {waMatchInfo && (
                        <p
                          className={`text-[10.5px] font-semibold mt-1 flex items-center gap-1 ${
                            waMatchInfo.exists ? "text-emerald-600" : "text-[#64748b]"
                          }`}
                        >
                          {waMatchInfo.exists ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>
                                Encontrado no WhatsApp ({waMatchInfo.entry.name})
                              </span>
                            </>
                          ) : (
                            <span>Não encontrado na lista de contatos do WhatsApp</span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Cargo
                      </label>
                      <input
                        type="text"
                        placeholder="ex: Diretor Comercial"
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        LinkedIn
                      </label>
                      <input
                        type="url"
                        placeholder="https://linkedin.com/in/..."
                        value={linkedinUrl}
                        onChange={(e) => setLinkedinUrl(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                  </div>
                  {duplicateLead && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        <strong>Possível duplicidade detectada:</strong> este e-mail ou telefone já pertence ao lead{" "}
                        <strong>{duplicateLead.clientName}</strong> ({duplicateLead.title}).
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* PASSO 2: DADOS DA EMPRESA (B2B) */}
              {step === 2 && (
                <div className="space-y-3">
                  {companies.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Vincular empresa já cadastrada (ou preencha nova abaixo)
                      </label>
                      <select
                        value={companyId}
                        onChange={(e) => handleSelectExistingCompany(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-xs font-semibold outline-none"
                      >
                        <option value="">+ Nova empresa / criar entidade</option>
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.tradeName || c.legalName} {c.cnpj ? `(${c.cnpj})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                      CNPJ (enriquecimento automático via API)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="00.000.000/0001-00"
                        value={cnpj}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCnpj(val);
                          if (val.replace(/\D/g, "").length === 14) {
                            void handleEnrichCnpj(val);
                          }
                        }}
                        className="flex-1 bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleEnrichCnpj()}
                        disabled={cnpjLoading}
                        className="px-3.5 py-2 rounded-xl bg-[#18181b] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {cnpjLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Search className="w-3.5 h-3.5" />
                        )}
                        <span>Buscar</span>
                      </button>
                    </div>
                    {cnpjFeedback && (
                      <p className="text-[11px] text-[#6c63ff] font-semibold mt-1">{cnpjFeedback}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Razão Social
                      </label>
                      <input
                        type="text"
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Nome Fantasia
                      </label>
                      <input
                        type="text"
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Site / Domínio
                      </label>
                      <input
                        type="text"
                        placeholder="empresa.com.br"
                        value={domain}
                        onChange={(e) => setDomain(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Segmento
                      </label>
                      <input
                        type="text"
                        placeholder="ex: SaaS, Saúde, Fitness"
                        value={segment}
                        onChange={(e) => setSegment(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Porte
                      </label>
                      <select
                        value={companySize}
                        onChange={(e) => setCompanySize(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none"
                      >
                        <option value="">Selecionar...</option>
                        {COMPANY_SIZES.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Cidade
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        UF
                      </label>
                      <input
                        type="text"
                        maxLength={2}
                        placeholder="SP"
                        value={stateUf}
                        onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none uppercase"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* PASSO 3: ORIGEM E ATRIBUIÇÃO */}
              {step === 3 && (
                <div className="space-y-3">
                  {isReadOnlyAttribution && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#f1effe] text-[#4c1d95] text-[11px] font-semibold">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Campos de atribuição travados após a criação para preservar a integridade dos relatórios de aquisição.
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                      Canal / Fonte de Entrada
                    </label>
                    <select
                      disabled={isReadOnlyAttribution}
                      value={attributionChannel}
                      onChange={(e) => setAttributionChannel(e.target.value)}
                      className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none disabled:opacity-70"
                    >
                      {ATTRIBUTION_CHANNELS.map((ch) => (
                        <option key={ch} value={ch}>
                          {ch}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        utm_source
                      </label>
                      <input
                        type="text"
                        readOnly={isReadOnlyAttribution}
                        value={utmSource}
                        onChange={(e) => setUtmSource(e.target.value)}
                        placeholder="auto / google"
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none read-only:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        utm_medium
                      </label>
                      <input
                        type="text"
                        readOnly={isReadOnlyAttribution}
                        value={utmMedium}
                        onChange={(e) => setUtmMedium(e.target.value)}
                        placeholder="cpc / social"
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none read-only:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        utm_campaign
                      </label>
                      <input
                        type="text"
                        readOnly={isReadOnlyAttribution}
                        value={utmCampaign}
                        onChange={(e) => setUtmCampaign(e.target.value)}
                        placeholder="campanha"
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none read-only:bg-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Formulário / LP
                      </label>
                      <input
                        type="text"
                        readOnly={isReadOnlyAttribution}
                        value={entryForm}
                        onChange={(e) => setEntryForm(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none read-only:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Data de Criação
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={
                          createdAt
                            ? new Date(createdAt).toLocaleString("pt-BR")
                            : new Date().toLocaleString("pt-BR")
                        }
                        className="w-full bg-slate-100 border border-[#eef0f6] rounded-xl px-3 py-2 text-xs text-[#64748b] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Fuso Horário
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={timezone}
                        className="w-full bg-slate-100 border border-[#eef0f6] rounded-xl px-3 py-2 text-xs text-[#64748b] outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* PASSO 4: QUALIFICAÇÃO COMERCIAL */}
              {step === 4 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Proprietário (SDR / Vendedor)
                      </label>
                      <input
                        type="text"
                        placeholder="ex: Saullo"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Valor Estimado (R$)
                      </label>
                      <input
                        type="text"
                        placeholder="ex: 8.000"
                        value={value ? formatCurrency(value).replace("R$", "").trim() : ""}
                        onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-sm font-bold outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Status do Lead
                      </label>
                      <select
                        value={leadStatus}
                        onChange={(e) => setLeadStatus(e.target.value as LeadStatus)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-xs font-bold outline-none"
                      >
                        <option value="novo">Novo</option>
                        <option value="em_contato">Em contato</option>
                        <option value="qualificado">Qualificado (exige diagnóstico)</option>
                        <option value="descartado">Descartado / Perdido (exige motivo)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Etapa do Funil Kanban
                      </label>
                      <select
                        value={columnId}
                        onChange={(e) => setColumnId(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-xs font-bold outline-none"
                      >
                        {columns.map((col) => (
                          <option key={col.id} value={col.id}>
                            {col.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Temperatura
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(["frio", "morno", "quente"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTemperature(t)}
                            className={`py-1.5 rounded-xl text-xs font-bold capitalize border cursor-pointer ${
                              temperature === t
                                ? t === "quente"
                                  ? "bg-red-500 text-white border-red-500"
                                  : t === "morno"
                                  ? "bg-amber-400 text-white border-amber-400"
                                  : "bg-sky-500 text-white border-sky-500"
                                : "bg-white border-[#eef0f6] text-[#64748b]"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Lead Score ({leadScore}/100)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={leadScore}
                        onChange={(e) => setLeadScore(Number(e.target.value))}
                        className="w-full accent-[#6c63ff] mt-2"
                      />
                    </div>
                  </div>

                  {/* Diagnóstico (obrigatório condicional ao qualificar) */}
                  <div className="bg-white border border-[#eef0f6] rounded-2xl p-3 space-y-2.5">
                    <p className="text-[11px] font-extrabold text-[#18181b] flex items-center justify-between">
                      <span>Diagnóstico Comercial</span>
                      {leadStatus === "qualificado" && (
                        <span className="text-[10px] text-[#6c63ff]">Obrigatório para Qualificado *</span>
                      )}
                    </p>
                    <input
                      type="text"
                      placeholder="Dor principal identificada"
                      value={diagnosticPain}
                      onChange={(e) => setDiagnosticPain(e.target.value)}
                      className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Orçamento estimado"
                        value={diagnosticBudget}
                        onChange={(e) => setDiagnosticBudget(e.target.value)}
                        className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Prazo / urgência"
                        value={diagnosticDeadline}
                        onChange={(e) => setDiagnosticDeadline(e.target.value)}
                        className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none"
                      />
                    </div>
                  </div>

                  {leadStatus === "descartado" && (
                    <div>
                      <label className="block text-[11px] font-bold text-red-600 uppercase mb-1">
                        Motivo de Descarte / Perda (Lista Fechada) *
                      </label>
                      <select
                        value={discardReason}
                        onChange={(e) => setDiscardReason(e.target.value)}
                        className="w-full bg-white border border-red-200 rounded-xl px-3.5 py-2 text-xs font-bold outline-none"
                      >
                        <option value="">Selecione o motivo...</option>
                        {DISCARD_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                      Observações Gerais
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none resize-none"
                    />
                  </div>
                </div>
              )}

              {/* PASSO 5: GOVERNANÇA E LGPD */}
              {step === 5 && (
                <div className="space-y-3">
                  <div
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                      commStatus.allowed
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-red-50 border-red-200 text-red-700"
                    }`}
                  >
                    {commStatus.allowed ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {commStatus.allowed
                        ? "Disparos de e-mail, cadências e automações liberados (Opt-in ativo)."
                        : commStatus.reason}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-white border border-[#eef0f6] rounded-xl p-3 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-[#18181b]">Opt-in de Comunicação</p>
                        <p className="text-[11px] text-[#64748b]">Autorizou contato ativo</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !optIn;
                          setOptIn(next);
                          if (next && !consentAt) {
                            setConsentAt(new Date().toISOString().slice(0, 10));
                          }
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                          optIn ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {optIn ? "Sim" : "Não"}
                      </button>
                    </div>

                    <div className="bg-white border border-[#eef0f6] rounded-xl p-3 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-[#18181b]">Não perturbe (DNC)</p>
                        <p className="text-[11px] text-[#64748b]">Bloqueia automações</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDoNotDisturb((v) => !v)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                          doNotDisturb ? "bg-red-600 text-white" : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {doNotDisturb ? "Ativo (Bloq.)" : "Inativo"}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Base Legal / Origem do Consentimento
                      </label>
                      <select
                        value={legalBasis}
                        onChange={(e) => setLegalBasis(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-xs outline-none"
                      >
                        <option value="">Selecionar...</option>
                        {LEGAL_BASES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                        Data do Aceite
                      </label>
                      <input
                        type="date"
                        value={consentAt}
                        onChange={(e) => setConsentAt(e.target.value)}
                        className="w-full bg-white border border-[#eef0f6] rounded-xl px-3.5 py-2 text-xs outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* PASSO 6: CLASSIFICAÇÃO E CAMPOS PERSONALIZADOS */}
              {step === 6 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold text-[#64748b] uppercase mb-1">
                      Tags / Etiquetas Livres
                    </label>
                    <div className="flex gap-2 mb-2">
                      <input
                        type="text"
                        placeholder="Digite uma tag e pressione +"
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddTag();
                          }
                        }}
                        className="flex-1 bg-white border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="px-3 py-1.5 rounded-xl bg-[#6c63ff] text-white text-xs font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tg) => (
                        <span
                          key={tg}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f1effe] text-[#6c63ff] text-xs font-bold"
                        >
                          {tg}
                          <button
                            type="button"
                            onClick={() => setTags((prev) => prev.filter((x) => x !== tg))}
                            className="hover:text-red-500 cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Campos Personalizados */}
                  <div className="border-t border-[#eef0f6] pt-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-[#64748b] uppercase">
                        Campos Personalizados da Conta
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowNewField((v) => !v)}
                        className="text-xs font-bold text-[#6c63ff] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{showNewField ? "Cancelar" : "Criar Campo"}</span>
                      </button>
                    </div>

                    {showNewField && (
                      <div className="bg-white border border-[#eef0f6] rounded-xl p-3 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Nome do campo"
                            value={newFieldLabel}
                            onChange={(e) => setNewFieldLabel(e.target.value)}
                            className="bg-[#f8f9fc] border border-[#eef0f6] rounded-lg px-2.5 py-1.5 text-xs outline-none"
                          />
                          <select
                            value={newFieldType}
                            onChange={(e) => setNewFieldType(e.target.value as CustomFieldType)}
                            className="bg-[#f8f9fc] border border-[#eef0f6] rounded-lg px-2.5 py-1.5 text-xs outline-none"
                          >
                            <option value="text">Texto</option>
                            <option value="number">Número</option>
                            <option value="currency">Moeda (R$)</option>
                            <option value="date">Data</option>
                            <option value="single_select">Seleção única</option>
                            <option value="multi_select">Seleção múltipla</option>
                          </select>
                        </div>
                        {(newFieldType === "single_select" || newFieldType === "multi_select") && (
                          <input
                            type="text"
                            placeholder="Opções separadas por vírgula (ex: A, B, C)"
                            value={newFieldOptions}
                            onChange={(e) => setNewFieldOptions(e.target.value)}
                            className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-lg px-2.5 py-1.5 text-xs outline-none"
                          />
                        )}
                        <button
                          type="button"
                          onClick={handleCreateCustomField}
                          className="w-full py-1.5 rounded-lg bg-[#18181b] text-white text-xs font-bold cursor-pointer"
                        >
                          Adicionar Campo à Conta
                        </button>
                      </div>
                    )}

                    {customFieldDefs.map((def) => {
                      const val = customFields[def.id];
                      return (
                        <div key={def.id}>
                          <label className="block text-[11px] font-bold text-[#475569] mb-1">
                            {def.label}
                          </label>
                          {def.type === "single_select" ? (
                            <select
                              value={String(val || "")}
                              onChange={(e) =>
                                setCustomFields((prev) => ({ ...prev, [def.id]: e.target.value }))
                              }
                              className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none"
                            >
                              <option value="">Selecionar...</option>
                              {(def.options || []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : def.type === "multi_select" ? (
                            <div className="flex flex-wrap gap-1.5">
                              {(def.options || []).map((opt) => {
                                const arr = Array.isArray(val) ? val : [];
                                const checked = arr.includes(opt);
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => {
                                      const next = checked
                                        ? arr.filter((x) => x !== opt)
                                        : [...arr, opt];
                                      setCustomFields((prev) => ({ ...prev, [def.id]: next }));
                                    }}
                                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                                      checked
                                        ? "bg-[#6c63ff] text-white border-[#6c63ff]"
                                        : "bg-white border-[#eef0f6] text-[#475569]"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <input
                              type={
                                def.type === "date"
                                  ? "date"
                                  : def.type === "number" || def.type === "currency"
                                  ? "number"
                                  : "text"
                              }
                              value={String(val || "")}
                              onChange={(e) =>
                                setCustomFields((prev) => ({ ...prev, [def.id]: e.target.value }))
                              }
                              className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Navegação Step-by-Step + Ações */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                {leadToEdit && onDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: "Tem certeza?",
                        description: "Deseja realmente excluir este lead permanentemente?",
                        tone: "danger",
                        confirmLabel: "Excluir",
                      });
                      if (ok) {
                        onDelete(leadToEdit.id);
                        onClose();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                )}
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-bold text-[#18181b] cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Anterior</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {step < 6 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.min(6, s + 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-[#f1effe] hover:bg-[#e5e0fd] text-xs font-bold text-[#6c63ff] cursor-pointer"
                  >
                    <span>Próximo passo</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <Button type="submit" size="sm" className="rounded-full px-6 py-2.5 text-xs font-bold">
                  {leadToEdit ? "Salvar Ficha" : "Cadastrar Lead"}
                </Button>
              </div>
            </div>
          </form>

          {/* Coluna Direita: Módulos Operacionais Vinculados */}
          <div className="lg:col-span-5">
            <LeadOperationalPanel
              leadId={leadToEdit?.id}
              companyId={companyId || leadToEdit?.companyId}
              ownerName={ownerName}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
