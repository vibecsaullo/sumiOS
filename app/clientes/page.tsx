"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Plus, Edit3, Trash2, Eye, Download, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { DarkCard } from "@/components/ui/dark-card";
import { PastelCard } from "@/components/ui/pastel-card";
import { StudioProject } from "@/components/estudio/types";
import { Lead } from "@/components/leads/types";
import {
  ClientItem,
  ClientStatus,
  CLIENT_STATUS_META,
  formatClientBRL,
} from "@/components/clientes/types";
import { ClientModal } from "@/components/clientes/client-modal";
import { ClientDetailsModal } from "@/components/clientes/client-details-modal";

const STORAGE_KEY = "@sumios:clients-v2";

function buildDefaultClients(): ClientItem[] {
  return [];
}

export default function ClientesPage() {
  const [clients, setClients] = useState<ClientItem[]>(() => buildDefaultClients());
  const [hasLoaded, setHasLoaded] = useState(false);

  const [studioProjects, setStudioProjects] = useState<StudioProject[]>([]);
  const [contractsList, setContractsList] = useState<Array<{ id: string; clientName?: string }>>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [sortBy, setSortBy] = useState("padrao");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [detailsClient, setDetailsClient] = useState<ClientItem | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<ClientItem | null>(null);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const confirm = useConfirm();

  const toggleClientSelection = (id: string) => {
    setSelectedClientIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkClientStatus = (status: ClientStatus) => {
    const now = new Date().toISOString();
    setClients((prev) =>
      prev.map((c) =>
        selectedClientIds.includes(c.id) ? { ...c, status, updatedAt: now } : c
      )
    );
    showToast(
      `Status atualizado em ${selectedClientIds.length} cliente(s).`
    );
    setSelectedClientIds([]);
  };

  const handleBulkDeleteClients = async () => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja excluir ${selectedClientIds.length} cliente(s) selecionado(s)?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    setClients((prev) => prev.filter((c) => !selectedClientIds.includes(c.id)));
    showToast(`${selectedClientIds.length} cliente(s) removido(s).`);
    setSelectedClientIds([]);
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setClients(parsed);
      }

      const savedProj = localStorage.getItem("@sumios:studio-projects-v2");
      if (savedProj) {
        const parsedProj = JSON.parse(savedProj);
        if (Array.isArray(parsedProj)) setStudioProjects(parsedProj);
      }

      const savedContracts = localStorage.getItem("@sumios:contracts");
      if (savedContracts) {
        const parsedContracts = JSON.parse(savedContracts);
        if (Array.isArray(parsedContracts)) setContractsList(parsedContracts);
      }
    } catch {}
    setHasLoaded(true);
  }, []);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clients));
    } catch {}
  }, [clients, hasLoaded]);

  const getClientStats = (client: ClientItem) => {
    const cName = client.name.trim().toLowerCase();
    const cContact = client.contact.trim().toLowerCase();

    const linkedProjects = studioProjects.filter((p) => {
      const pClient = (p.clientName || "").trim().toLowerCase();
      return pClient === cName || (cContact && pClient === cContact);
    });

    const activeProjects = linkedProjects.filter((p) => p.columnId !== "finalizado").length;
    const projectsSum = linkedProjects.reduce((acc, p) => acc + (p.amount || 0), 0);
    const isManualFromLeadDuplicate =
      linkedProjects.length > 0 &&
      (client.manualBilled || 0) > 0 &&
      (Boolean(client.notes?.includes("Importado de Leads")) ||
        linkedProjects.some(
          (p) => Boolean(p.sourceLeadId) && p.amount === client.manualBilled
        ));
    const effectiveManual = isManualFromLeadDuplicate ? 0 : client.manualBilled || 0;
    const totalBilled = effectiveManual + projectsSum;

    const linkedContractsCount = contractsList.filter((ct) => {
      const ctClient = (ct.clientName || "").trim().toLowerCase();
      return ctClient === cName || (cContact && ctClient === cContact);
    }).length;

    return {
      linkedProjects,
      activeProjects,
      totalBilled,
      linkedContractsCount,
    };
  };

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = clients.filter((c) => {
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.contact.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.segment.toLowerCase().includes(q);
      const matchesStatus = statusFilter === "todos" || c.status === statusFilter;
      return matchesSearch && matchesStatus;
    });

    if (sortBy === "faturamento") {
      return [...base].sort((a, b) => getClientStats(b).totalBilled - getClientStats(a).totalBilled);
    }
    if (sortBy === "projetos") {
      return [...base].sort((a, b) => getClientStats(b).activeProjects - getClientStats(a).activeProjects);
    }
    if (sortBy === "az") {
      return [...base].sort((a, b) => a.name.localeCompare(b.name));
    }
    return base;
  }, [clients, search, statusFilter, sortBy, studioProjects]);

  const metrics = useMemo(() => {
    let totalBilledAll = 0;
    let withActiveProjects = 0;
    let activeClientsCount = 0;

    for (const c of clients) {
      const stats = getClientStats(c);
      totalBilledAll += stats.totalBilled;
      if (stats.activeProjects > 0) withActiveProjects++;
      if (c.status === "ativo") activeClientsCount++;
    }

    const activeRate =
      clients.length > 0 ? Math.round((activeClientsCount / clients.length) * 100) : 0;

    return {
      totalClients: clients.length,
      withActiveProjects,
      totalBilledAll,
      activeRate,
      activeClientsCount,
    };
  }, [clients, studioProjects]);

  const handleSaveClient = (
    data: Omit<ClientItem, "id" | "createdAt" | "updatedAt">
  ) => {
    const nowIso = new Date().toISOString();
    if (editingClient) {
      const updated = { ...editingClient, ...data, updatedAt: nowIso };
      setClients((prev) =>
        prev.map((c) => (c.id === editingClient.id ? updated : c))
      );
      if (detailsClient?.id === editingClient.id) setDetailsClient(updated);
      showToast("Cliente atualizado!");
    } else {
      const created: ClientItem = {
        ...data,
        id: `c-${Date.now()}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setClients((prev) => [created, ...prev]);
      showToast("Cliente cadastrado!");
    }
  };

  const handleStatusChange = (id: string, nextStatus: ClientStatus) => {
    const nowIso = new Date().toISOString();
    setClients((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: nextStatus, updatedAt: nowIso } : c))
    );
    if (detailsClient?.id === id) {
      setDetailsClient({ ...detailsClient, status: nextStatus, updatedAt: nowIso });
    }
  };

  const confirmDelete = () => {
    if (!deleteConfirm) return;
    setClients((prev) => prev.filter((c) => c.id !== deleteConfirm.id));
    if (detailsClient?.id === deleteConfirm.id) setDetailsClient(null);
    setDeleteConfirm(null);
    showToast("Cliente removido.");
  };

  const handleImportFromLeads = () => {
    try {
      const rawLeads = localStorage.getItem("@sumios:leads-data-v2");
      if (!rawLeads) {
        showToast("Nenhum lead encontrado para importar.");
        return;
      }
      const parsedLeads: Lead[] = JSON.parse(rawLeads);
      if (!Array.isArray(parsedLeads) || parsedLeads.length === 0) {
        showToast("Nenhum lead encontrado para importar.");
        return;
      }

      const existingNames = new Set(clients.map((c) => c.name.trim().toLowerCase()));
      const nowIso = new Date().toISOString();
      const newOnes: ClientItem[] = [];

      for (const l of parsedLeads) {
        const candidateName = (l.clientName || "").trim();
        if (!candidateName || existingNames.has(candidateName.toLowerCase())) continue;
        existingNames.add(candidateName.toLowerCase());
        const hasProjectInStudio = studioProjects.some(
          (p) =>
            p.sourceLeadId === l.id ||
            (p.clientName || "").trim().toLowerCase() === candidateName.toLowerCase()
        );
        newOnes.push({
          id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: candidateName,
          contact: candidateName,
          email: "",
          phone: l.phone || "",
          segment: "Outro",
          status: l.columnId === "fechou" ? "ativo" : "negociacao",
          manualBilled: !hasProjectInStudio && l.columnId === "fechou" ? l.value || 0 : 0,
          notes: l.notes || `Importado de Leads (${l.source})`,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (newOnes.length === 0) {
        showToast("Todos os leads já estão cadastrados em Clientes.");
        return;
      }

      setClients((prev) => [...newOnes, ...prev]);
      showToast(`${newOnes.length} ${newOnes.length === 1 ? "cliente importado" : "clientes importados"} de Leads!`);
    } catch {
      showToast("Não foi possível importar os leads.");
    }
  };

  const detailsStats = detailsClient ? getClientStats(detailsClient) : null;

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            CADASTRO & CRM
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Clientes
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
            Empresas, contatos, projetos e faturamento em um lugar só.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={handleImportFromLeads}
            icon={<Download className="w-4 h-4 text-[#475569]" strokeWidth={1.8} />}
          >
            Importar de Leads
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setEditingClient(null);
              setIsModalOpen(true);
            }}
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
          >
            Novo cliente
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <PastelCard
          variant="mint"
          label="Total de Clientes"
          value={metrics.totalClients.toString()}
          footerText={`${metrics.withActiveProjects} com projetos ativos`}
        />

        <PastelCard
          variant="ice"
          label="Valor em Contratos"
          value={formatClientBRL(metrics.totalBilledAll)}
          footerText="Faturamento acumulado"
        />

        <PastelCard
          variant="lavender"
          label="Clientes Ativos"
          value={`${metrics.activeRate}%`}
          footerText={`${metrics.activeClientsCount} de ${metrics.totalClients} ativos`}
        />
      </section>

      {/* Search and Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-72">
          <Input
            isSearch
            placeholder="Buscar por cliente, contato ou e-mail"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PillDropdown
            label="Todos os status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { label: "Todos os status", value: "todos" },
              { label: "Ativo", value: "ativo" },
              { label: "Em negociação", value: "negociacao" },
              { label: "Pausado", value: "pausado" },
              { label: "Inativo", value: "inativo" },
            ]}
          />

          <PillDropdown
            label="Ordem padrão"
            value={sortBy}
            onChange={setSortBy}
            options={[
              { label: "Ordem padrão", value: "padrao" },
              { label: "Maior faturamento", value: "faturamento" },
              { label: "Mais projetos", value: "projetos" },
              { label: "Ordem alfabética (A-Z)", value: "az" },
            ]}
          />
        </div>
      </div>

      {/* Clients Table */}
      <DarkCard variant="container" className="p-0 overflow-hidden">
        {filteredClients.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#64748b]">
            Nenhum cliente encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-[13.5px]">
              <thead className="bg-[#f8f9fc] text-[#64748b] font-bold uppercase text-[11px] tracking-wider border-b border-[#eef0f6]">
                <tr>
                  <th className="pl-5 pr-2 py-4 w-10">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedClientIds(
                          selectedClientIds.length === filteredClients.length
                            ? []
                            : filteredClients.map((c) => c.id)
                        )
                      }
                      title="Selecionar todos"
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                        filteredClients.length > 0 &&
                        selectedClientIds.length === filteredClients.length
                          ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                          : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                      }`}
                    >
                      <Check className="w-3 h-3" strokeWidth={2.5} />
                    </button>
                  </th>
                  <th className="px-4 py-4">Cliente / Empresa</th>
                  <th className="px-6 py-4">Contato Principal</th>
                  <th className="px-6 py-4">Projetos Ativos</th>
                  <th className="px-6 py-4">Faturamento</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0f6]">
                {filteredClients.map((c) => {
                  const stats = getClientStats(c);
                  const statusMeta = CLIENT_STATUS_META[c.status];

                  const isSelected = selectedClientIds.includes(c.id);

                  return (
                    <tr
                      key={c.id}
                      onClick={() => setDetailsClient(c)}
                      className={`hover:bg-[#f8f9fc] transition-colors cursor-pointer ${
                        isSelected ? "bg-[#f1effe]/60" : ""
                      }`}
                    >
                      <td
                        className="pl-5 pr-2 py-4 w-10"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleClientSelection(c.id)}
                          className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                              : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                          }`}
                        >
                          <Check className="w-3 h-3" strokeWidth={2.5} />
                        </button>
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-bold text-[#18181b]">{c.name}</div>
                        <div className="text-[11px] text-[#94a3b8] font-medium">
                          {c.segment}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-[#475569]">
                        <div className="font-semibold">{c.contact}</div>
                        <div className="text-[11px] text-[#64748b]">
                          {c.email || c.phone || "—"}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-[#18181b] font-medium">
                        {stats.activeProjects}{" "}
                        {stats.activeProjects === 1 ? "projeto" : "projetos"}
                      </td>
                      <td className="px-6 py-4 font-extrabold text-[#14532d]">
                        <span className="px-2.5 py-1 rounded-full bg-[#d8f3e5]">
                          {formatClientBRL(stats.totalBilled)}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td
                        className="px-6 py-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailsClient(c)}
                            title="Ver detalhes"
                            className="p-2 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] hover:text-[#6c63ff] text-[#475569] transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingClient(c);
                              setIsModalOpen(true);
                            }}
                            title="Editar"
                            className="p-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirm(c)}
                            title="Excluir"
                            className="p-2 rounded-full bg-[#f4f5f9] hover:bg-red-50 hover:text-red-500 text-[#475569] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DarkCard>

      {/* Modals */}
      <ClientModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingClient(null);
        }}
        onSave={handleSaveClient}
        clientToEdit={editingClient}
      />

      <ClientDetailsModal
        client={detailsClient}
        onClose={() => setDetailsClient(null)}
        onEdit={(c) => {
          setEditingClient(c);
          setIsModalOpen(true);
        }}
        onDelete={(c) => setDeleteConfirm(c)}
        onStatusChange={handleStatusChange}
        linkedProjects={detailsStats?.linkedProjects || []}
        linkedContractsCount={detailsStats?.linkedContractsCount || 0}
        totalBilled={detailsStats?.totalBilled || 0}
      />

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 select-none animate-fade-in">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
            onClick={() => setDeleteConfirm(null)}
          />
          <div className="relative w-full max-w-sm bg-white border border-[#eef0f6] rounded-[26px] p-6 shadow-2xl z-10 animate-scale-in text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#18181b]">Tem certeza?</h3>
              <p className="text-xs text-[#64748b] break-words">
                Deseja excluir o cliente{" "}
                <span className="font-semibold text-[#18181b]">{deleteConfirm.name}</span>?
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteConfirm(null)}>
                Não
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="!bg-red-500 hover:!bg-red-600"
                onClick={confirmDelete}
              >
                Sim, excluir
              </Button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#18181b] text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl border border-white/10">
          {toastMsg}
        </div>
      )}

      <BulkActionBar
        selectedCount={selectedClientIds.length}
        totalCount={filteredClients.length}
        onSelectAll={() => setSelectedClientIds(filteredClients.map((c) => c.id))}
        onClear={() => setSelectedClientIds([])}
      >
        {(["ativo", "negociacao", "pausado", "inativo"] as ClientStatus[]).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => handleBulkClientStatus(st)}
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {CLIENT_STATUS_META[st].label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleBulkDeleteClients}
          className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Excluir</span>
        </button>
      </BulkActionBar>
    </div>
  );
}
