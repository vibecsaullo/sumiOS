"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Plus,
  FileText,
  FileCode,
  Image as ImageIcon,
  Archive,
  CheckCircle,
  FileUp,
  FileEdit,
  UploadCloud,
  Search,
  Eye,
  Download,
  Trash2,
  X,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  saveDocumentBlob,
  getDocumentBlob,
  deleteDocumentBlob,
} from "@/lib/document-storage";

type ContractStatus = "awaiting_signature" | "drafts" | "signed";
type ContractFilter = "all" | ContractStatus;

interface StoredContract {
  id: string;
  name: string;
  clientName: string;
  status: ContractStatus;
  fileType: "pdf" | "docx" | "image" | "archive" | "other";
  size: string;
  uploadedAt: string;
}

const CONTRACT_TEMPLATE_TEXT = `CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATANTE: [Nome do Cliente / Empresa]
CONTRATADO: SumiOS Estúdio

1. OBJETO
O presente contrato tem como objeto a prestação de serviços criativos, design e desenvolvimento conforme escopo aprovado entre as partes.

2. PRAZO E ENTREGA
As entregas seguirão o cronograma acordado no alinhamento inicial do projeto.

3. INVESTIMENTO E PAGAMENTO
O valor acordado será pago conforme condições combinadas via PIX ou transferência.

4. ASSINATURAS
Local e data: ____ / ____ / ________

____________________________________
CONTRATANTE

____________________________________
CONTRATADO`;

const STATUS_META: Record<
  ContractStatus,
  { label: string; dotColor: string; pillClass: string }
> = {
  awaiting_signature: {
    label: "Esperando assinatura",
    dotColor: "bg-[#f59e0b]",
    pillClass: "bg-[#fef3c7] text-[#92400e]",
  },
  drafts: {
    label: "Rascunhos",
    dotColor: "bg-[#6c63ff]",
    pillClass: "bg-[#ece8fd] text-[#4c1d95]",
  },
  signed: {
    label: "Assinados",
    dotColor: "bg-[#16a34a]",
    pillClass: "bg-[#d8f3e5] text-[#14532d]",
  },
};

function detectFileType(fileName: string): StoredContract["fileType"] {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "pdf";
  if (ext === "doc" || ext === "docx") return "docx";
  if (["png", "jpg", "jpeg", "svg", "webp"].includes(ext || "")) return "image";
  if (["zip", "rar", "7z"].includes(ext || "")) return "archive";
  return "other";
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFormatBadge(type: StoredContract["fileType"]) {
  switch (type) {
    case "pdf":
      return { bg: "bg-[#ffdcd5] text-[#7f1d1d]", icon: FileText, label: "PDF" };
    case "docx":
      return { bg: "bg-[#cff0f8] text-[#0c4a6e]", icon: FileCode, label: "DOCX" };
    case "image":
      return { bg: "bg-[#ece8fd] text-[#4c1d95]", icon: ImageIcon, label: "IMAGEM" };
    default:
      return { bg: "bg-[#ffe9a8] text-[#78350f]", icon: Archive, label: "ARQUIVO" };
  }
}

export default function ContratosPage() {
  const [contracts, setContracts] = useState<StoredContract[]>([]);
  const [activeFilter, setActiveFilter] = useState<ContractFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);

  const [docUrls, setDocUrls] = useState<Record<string, string>>({});
  const docUrlsRef = useRef<Record<string, string>>({});

  const [previewContract, setPreviewContract] = useState<StoredContract | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<StoredContract | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // New contract modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalName, setModalName] = useState("");
  const [modalClient, setModalClient] = useState("");
  const [modalStatus, setModalStatus] = useState<ContractStatus>("awaiting_signature");
  const [modalFile, setModalFile] = useState<File | null>(null);
  const [modalTemplateText, setModalTemplateText] = useState<string | null>(null);

  const dropzoneInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem("@sumios:contracts");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setContracts(parsed);
      }
    } catch {}
  }, []);

  const saveContracts = (next: StoredContract[]) => {
    setContracts(next);
    try {
      localStorage.setItem("@sumios:contracts", JSON.stringify(next));
    } catch {}
  };

  // Load Object URLs from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const item of contracts) {
        if (docUrlsRef.current[item.id]) continue;
        try {
          const blob = await getDocumentBlob(item.id);
          if (blob && !cancelled) {
            const objUrl = URL.createObjectURL(blob);
            docUrlsRef.current[item.id] = objUrl;
            setDocUrls((prev) => ({ ...prev, [item.id]: objUrl }));
          }
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contracts]);

  useEffect(() => {
    return () => {
      Object.values(docUrlsRef.current).forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      });
    };
  }, []);

  const handleProcessFiles = async (files: FileList) => {
    const dateStr = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date());

    const added: StoredContract[] = [];
    const newUrls: Record<string, string> = {};

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const id = `contract-${Date.now()}-${i}`;
      try {
        await saveDocumentBlob(id, file);
        const objUrl = URL.createObjectURL(file);
        docUrlsRef.current[id] = objUrl;
        newUrls[id] = objUrl;
      } catch {
        showToast("Não foi possível salvar o arquivo localmente.");
      }

      added.push({
        id,
        name: file.name,
        clientName: "Estúdio Interno",
        status: activeFilter === "all" ? "awaiting_signature" : activeFilter,
        fileType: detectFileType(file.name),
        size: formatSize(file.size),
        uploadedAt: dateStr,
      });
    }

    if (Object.keys(newUrls).length > 0) {
      setDocUrls((prev) => ({ ...prev, ...newUrls }));
    }
    saveContracts([...added, ...contracts]);
  };

  const openNewContractModal = (opts?: { template?: boolean }) => {
    setModalFile(null);
    if (opts?.template) {
      setModalName("Contrato_Prestacao_Servicos.txt");
      setModalClient("");
      setModalStatus("drafts");
      setModalTemplateText(CONTRACT_TEMPLATE_TEXT);
    } else {
      setModalName("");
      setModalClient("");
      setModalStatus(activeFilter === "all" ? "awaiting_signature" : activeFilter);
      setModalTemplateText(null);
    }
    setIsModalOpen(true);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalName.trim()) return;

    const id = `contract-${Date.now()}`;
    const dateStr = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date());

    let blobToSave: Blob | null = modalFile;
    if (!blobToSave && modalTemplateText !== null) {
      blobToSave = new Blob([modalTemplateText], { type: "text/plain;charset=utf-8" });
    }

    let sizeStr = "0 KB";
    if (blobToSave) {
      sizeStr = formatSize(blobToSave.size);
      try {
        await saveDocumentBlob(id, blobToSave);
        const objUrl = URL.createObjectURL(blobToSave);
        docUrlsRef.current[id] = objUrl;
        setDocUrls((prev) => ({ ...prev, [id]: objUrl }));
      } catch {
        showToast("Não foi possível salvar o arquivo localmente.");
      }
    }

    const newItem: StoredContract = {
      id,
      name: modalName.trim(),
      clientName: modalClient.trim() || "Estúdio Interno",
      status: modalStatus,
      fileType: detectFileType(modalName.trim()),
      size: sizeStr,
      uploadedAt: dateStr,
    };

    saveContracts([newItem, ...contracts]);
    setIsModalOpen(false);
    setModalFile(null);
    setModalTemplateText(null);
  };

  const handleStatusChange = (id: string, nextStatus: ContractStatus) => {
    const updated = contracts.map((c) => (c.id === id ? { ...c, status: nextStatus } : c));
    saveContracts(updated);
    if (previewContract?.id === id) {
      setPreviewContract({ ...previewContract, status: nextStatus });
    }
  };

  const confirmDeleteContract = async () => {
    if (!deleteConfirm) return;
    const id = deleteConfirm.id;
    saveContracts(contracts.filter((c) => c.id !== id));
    if (previewContract?.id === id) setPreviewContract(null);
    if (docUrlsRef.current[id]) {
      try {
        URL.revokeObjectURL(docUrlsRef.current[id]);
      } catch {}
      delete docUrlsRef.current[id];
      setDocUrls((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
    await deleteDocumentBlob(id);
    setDeleteConfirm(null);
  };

  const handleDownloadContract = async (doc: StoredContract) => {
    let url = docUrls[doc.id];
    if (!url) {
      try {
        const blob = await getDocumentBlob(doc.id);
        if (blob) {
          url = URL.createObjectURL(blob);
          docUrlsRef.current[doc.id] = url;
          setDocUrls((prev) => ({ ...prev, [doc.id]: url }));
        }
      } catch {}
    }
    if (!url) {
      showToast("Este contrato não possui arquivo anexado para download.");
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const filteredContracts = useMemo(() => {
    return contracts.filter((c) => {
      const matchesFilter = activeFilter === "all" ? true : c.status === activeFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.clientName.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [contracts, activeFilter, searchQuery]);

  const filters: {
    id: ContractFilter;
    label: string;
    count: number;
    icon?: typeof FileText;
    dotColor?: string;
  }[] = [
    { id: "all", label: "Todos", count: contracts.length, icon: FileText },
    {
      id: "awaiting_signature",
      label: "Esperando assinatura",
      count: contracts.filter((c) => c.status === "awaiting_signature").length,
      dotColor: "bg-[#f59e0b]",
    },
    {
      id: "drafts",
      label: "Rascunhos",
      count: contracts.filter((c) => c.status === "drafts").length,
      dotColor: "bg-[#6c63ff]",
    },
    {
      id: "signed",
      label: "Assinados",
      count: contracts.filter((c) => c.status === "signed").length,
      dotColor: "bg-[#16a34a]",
    },
  ];

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2">
        {/* Left Filter Sidebar */}
        <div className="lg:col-span-3 space-y-5">
          <Button
            variant="primary"
            className="w-full justify-center"
            onClick={() => openNewContractModal()}
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
          >
            Novo documento
          </Button>

          {/* Filter List */}
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-2 space-y-1 shadow-sm">
            {filters.map((f) => {
              const Icon = f.icon;
              const isActive = activeFilter === f.id;

              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id)}
                  className={`w-full flex items-center justify-between px-4 py-2.5 rounded-full text-[13.5px] font-semibold transition-all duration-200 select-none cursor-pointer ${
                    isActive
                      ? "bg-[#6c63ff] text-white shadow-sm"
                      : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {Icon ? (
                      <Icon className="w-4 h-4" strokeWidth={1.8} />
                    ) : (
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isActive ? "bg-white" : f.dotColor
                        }`}
                      />
                    )}
                    <span>{f.label}</span>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      isActive ? "text-white/90" : "text-[#94a3b8]"
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Main Panel */}
        <div className="lg:col-span-9 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
                CONTRATOS
              </span>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
                Contratos
              </h1>
              <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
                {contracts.length === 0
                  ? "Nenhum documento ainda"
                  : `${contracts.length} ${contracts.length === 1 ? "contrato salvo" : "contratos salvos"}`}
              </p>
            </div>

            {contracts.length > 0 && (
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#94a3b8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar contrato ou cliente..."
                  className="w-full bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-full pl-10 pr-4 py-2 text-xs text-[#18181b] placeholder-[#94a3b8] outline-none shadow-2xs"
                />
              </div>
            )}
          </div>

          {/* Drag & Drop Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer.files?.length) {
                handleProcessFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => dropzoneInputRef.current?.click()}
            className={`rounded-[24px] p-6 border-2 border-dashed transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-between gap-4 ${
              isDragOver
                ? "border-[#6c63ff] bg-[#f1effe]/60"
                : "border-[#e2e8f0] bg-white hover:border-[#6c63ff]/50"
            }`}
          >
            <input
              ref={dropzoneInputRef}
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt"
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleProcessFiles(e.target.files);
                  e.target.value = "";
                }
              }}
              className="hidden"
            />
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#f1effe] text-[#6c63ff] flex items-center justify-center shrink-0">
                <UploadCloud className="w-5 h-5" strokeWidth={2} />
              </div>
              <div>
                <p className="text-sm font-bold text-[#18181b]">
                  Arraste contratos (PDF, DOCX, imagens) ou clique para enviar
                </p>
                <p className="text-xs text-[#64748b]">
                  Salvo localmente com pré-visualização e download imediato
                </p>
              </div>
            </div>
            <span className="px-4 py-2 rounded-full bg-[#f4f5f9] text-xs font-bold text-[#18181b] shrink-0">
              Selecionar arquivo
            </span>
          </div>

          {/* Empty Hero or Contracts Grid */}
          {contracts.length === 0 ? (
            <div className="rounded-[28px] p-8 sm:p-12 bg-white border border-[#eef0f6] flex flex-col items-center justify-center text-center shadow-sm">
              <div className="relative mb-6">
                <div className="w-20 h-24 rounded-[16px] bg-[#ffe9a8] text-[#78350f] p-3 flex flex-col justify-between shadow-md">
                  <div className="space-y-1.5">
                    <div className="w-8 h-1.5 rounded-full bg-[#78350f]/30" />
                    <div className="w-12 h-1.5 rounded-full bg-[#78350f]/30" />
                    <div className="w-10 h-1.5 rounded-full bg-[#78350f]/30" />
                  </div>
                  <div className="w-6 h-1 rounded-full bg-[#78350f]/40" />
                </div>
                <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-[#d8f3e5] border-2 border-white flex items-center justify-center text-[#14532d] shadow-sm">
                  <CheckCircle className="w-5 h-5 text-[#16a34a]" />
                </div>
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181b] tracking-tight">
                Seu primeiro contrato começa aqui
              </h2>

              <p className="text-xs sm:text-[14px] text-[#64748b] max-w-xl mt-3 leading-relaxed">
                Já tem o contrato pronto em PDF ou Word? Envie o arquivo acima ou
                use um modelo pronto para guardar, visualizar e baixar quando precisar.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-7">
                <button
                  type="button"
                  onClick={() => dropzoneInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#ffe9a8] text-[#78350f] font-bold text-xs hover:brightness-95 transition-all shadow-2xs cursor-pointer"
                >
                  <FileUp className="w-4 h-4" strokeWidth={2} />
                  <span>O PDF que você já tem</span>
                </button>

                <button
                  type="button"
                  onClick={() => openNewContractModal({ template: true })}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#ece8fd] text-[#4c1d95] font-bold text-xs hover:brightness-95 transition-all shadow-2xs cursor-pointer"
                >
                  <FileEdit className="w-4 h-4" strokeWidth={2} />
                  <span>Um modelo com as cláusulas prontas</span>
                </button>
              </div>
            </div>
          ) : filteredContracts.length === 0 ? (
            <div className="rounded-[28px] p-10 bg-white border border-[#eef0f6] text-center shadow-sm">
              <FileText className="w-9 h-9 text-[#94a3b8] mx-auto mb-2.5" strokeWidth={1.5} />
              <h3 className="text-[#18181b] font-bold text-base">Nenhum contrato encontrado</h3>
              <p className="text-xs text-[#64748b] mt-1">
                Tente mudar o filtro lateral ou limpar a busca.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredContracts.map((doc) => {
                const badge = getFormatBadge(doc.fileType);
                const IconComponent = badge.icon;
                const fileUrl = docUrls[doc.id];
                const statusInfo = STATUS_META[doc.status];

                return (
                  <div
                    key={doc.id}
                    className="bg-white rounded-[22px] border border-[#eef0f6] overflow-hidden flex flex-col justify-between hover:border-[#6c63ff]/40 shadow-2xs hover:shadow-md transition-all group"
                  >
                    {/* Inline Preview Banner */}
                    <div
                      onClick={() => setPreviewContract(doc)}
                      className="relative h-36 bg-[#f8f9fc] border-b border-[#eef0f6] overflow-hidden cursor-pointer select-none"
                    >
                      {fileUrl && doc.fileType === "image" ? (
                        <img
                          src={fileUrl}
                          alt={doc.name}
                          className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : fileUrl && doc.fileType === "pdf" ? (
                        <>
                          <iframe
                            src={`${fileUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                            title={doc.name}
                            className="w-full h-[280px] border-0 pointer-events-none bg-white"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/10 to-transparent pointer-events-none" />
                        </>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-4">
                          <div className="w-28 h-24 rounded-xl bg-white border border-[#e2e8f0] shadow-xs p-2.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider ${badge.bg}`}
                              >
                                {badge.label}
                              </span>
                              <IconComponent className="w-3.5 h-3.5 text-[#94a3b8]" strokeWidth={1.8} />
                            </div>
                            <div className="space-y-1.5">
                              <div className="h-1.5 w-full rounded-full bg-[#eef0f6]" />
                              <div className="h-1.5 w-4/5 rounded-full bg-[#eef0f6]" />
                              <div className="h-1.5 w-3/5 rounded-full bg-[#f1f5f9]" />
                            </div>
                          </div>
                        </div>
                      )}

                      <span
                        className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow-xs ${badge.bg}`}
                      >
                        {badge.label}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirm(doc);
                        }}
                        title="Excluir contrato"
                        className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/90 backdrop-blur-xs hover:bg-red-50 hover:text-red-500 text-[#64748b] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                      </button>
                    </div>

                    {/* Body + Footer */}
                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start gap-2.5 mb-2">
                          <div
                            className={`w-9 h-9 rounded-[12px] ${badge.bg} flex items-center justify-center shrink-0 shadow-2xs`}
                          >
                            <IconComponent className="w-4 h-4" strokeWidth={2} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4
                              className="text-[#18181b] font-bold text-sm tracking-tight line-clamp-2 hover:text-[#6c63ff] transition-colors cursor-pointer"
                              onClick={() => setPreviewContract(doc)}
                            >
                              {doc.name}
                            </h4>
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#f4f5f9] text-[#475569]">
                                {doc.clientName}
                              </span>
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${statusInfo.pillClass}`}
                              >
                                {statusInfo.label}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3.5 mt-3 border-t border-[#eef0f6] flex items-center justify-between gap-2">
                        <span className="text-xs text-[#64748b] font-semibold">
                          {doc.size}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewContract(doc)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-semibold text-[#18181b] transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.8} />
                            <span>Visualizar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadContract(doc)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#6c63ff] text-white hover:bg-[#5a52e0] text-xs font-bold transition-all cursor-pointer shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={2.2} />
                            <span>Download</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Novo Contrato / Modelo */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
            onClick={() => setIsModalOpen(false)}
          />
          <div className="relative w-[calc(100vw-24px)] max-w-lg max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
            <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
                  <UploadCloud className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#18181b]">
                    {modalTemplateText !== null ? "Modelo de Contrato" : "Adicionar Contrato"}
                  </h3>
                  <p className="text-xs text-[#64748b]">
                    Salve no painel para visualizar, organizar e baixar.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="space-y-4 pt-4">
              {modalTemplateText === null && (
                <div>
                  <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Selecionar Arquivo
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setModalFile(f);
                        if (!modalName.trim()) setModalName(f.name);
                        else setModalName(f.name);
                      }
                    }}
                    className="block w-full text-xs text-[#64748b] file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-[#f1effe] file:text-[#6c63ff] hover:file:bg-[#e5e0fe] cursor-pointer"
                  />
                </div>
              )}

              <div>
                <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Nome do Contrato *
                </label>
                <input
                  type="text"
                  required
                  value={modalName}
                  onChange={(e) => setModalName(e.target.value)}
                  placeholder="ex: Contrato_Cliente_2026.pdf"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Cliente
                  </label>
                  <input
                    type="text"
                    value={modalClient}
                    onChange={(e) => setModalClient(e.target.value)}
                    placeholder="ex: Studio Lumina"
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Status
                  </label>
                  <select
                    value={modalStatus}
                    onChange={(e) => setModalStatus(e.target.value as ContractStatus)}
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
                  >
                    <option value="awaiting_signature">Esperando assinatura</option>
                    <option value="drafts">Rascunhos</option>
                    <option value="signed">Assinados</option>
                  </select>
                </div>
              </div>

              {modalTemplateText !== null && (
                <div>
                  <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Texto do Contrato
                  </label>
                  <textarea
                    rows={8}
                    value={modalTemplateText}
                    onChange={(e) => setModalTemplateText(e.target.value)}
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl p-4 text-xs text-[#18181b] outline-none font-mono"
                  />
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" type="button" onClick={() => setIsModalOpen(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" size="sm" type="submit">
                  Salvar Contrato
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Preview Modal */}
      {previewContract && (() => {
        const previewUrl = docUrls[previewContract.id];
        const badge = getFormatBadge(previewContract.fileType);
        const BadgeIcon = badge.icon;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
            <div
              className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
              onClick={() => setPreviewContract(null)}
            />
            <div className="relative w-[calc(100vw-24px)] max-w-4xl max-h-[90dvh] flex flex-col bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-7 shadow-2xl z-10 animate-scale-in space-y-5 text-[#18181b]">
              <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6] gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-full ${badge.bg} flex items-center justify-center shrink-0`}>
                    <BadgeIcon className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-[#18181b] truncate">
                      {previewContract.name}
                    </h3>
                    <p className="text-xs text-[#64748b]">
                      {previewContract.clientName} • {previewContract.size} • {previewContract.uploadedAt}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={previewContract.status}
                    onChange={(e) =>
                      handleStatusChange(previewContract.id, e.target.value as ContractStatus)
                    }
                    className="bg-[#f8f9fc] border border-[#eef0f6] rounded-full px-3 py-1.5 text-xs font-semibold text-[#18181b] outline-none"
                  >
                    <option value="awaiting_signature">Esperando assinatura</option>
                    <option value="drafts">Rascunhos</option>
                    <option value="signed">Assinados</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setPreviewContract(null)}
                    className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-auto">
                {previewUrl && previewContract.fileType === "image" ? (
                  <div className="rounded-[20px] bg-[#f8f9fc] border border-[#eef0f6] p-3 flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt={previewContract.name}
                      className="max-h-[60vh] w-auto rounded-xl object-contain"
                    />
                  </div>
                ) : previewUrl && previewContract.fileType === "pdf" ? (
                  <iframe
                    src={previewUrl}
                    title={previewContract.name}
                    className="w-full h-[60vh] rounded-[20px] border border-[#eef0f6] bg-[#f8f9fc]"
                  />
                ) : (
                  <div className="p-8 rounded-[20px] bg-[#f8f9fc] border border-[#eef0f6] text-center space-y-3">
                    <div className={`w-14 h-14 rounded-2xl ${badge.bg} flex items-center justify-center mx-auto`}>
                      <BadgeIcon className="w-7 h-7" strokeWidth={1.8} />
                    </div>
                    <p className="text-sm font-bold text-[#18181b] break-all">
                      {previewContract.name}
                    </p>
                    <p className="text-xs text-[#64748b] max-w-md mx-auto">
                      {previewUrl
                        ? "Este formato não possui visualização direta no navegador. Clique em Baixar arquivo para abrir."
                        : "Este contrato não possui arquivo anexado."}
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 shrink-0">
                <Button variant="ghost" size="sm" onClick={() => setPreviewContract(null)}>
                  Fechar
                </Button>
                {previewUrl && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => window.open(previewUrl, "_blank")}
                    icon={<ExternalLink className="w-4 h-4" strokeWidth={2} />}
                  >
                    Abrir em nova aba
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleDownloadContract(previewContract)}
                  icon={<Download className="w-4 h-4 text-white" strokeWidth={2.2} />}
                >
                  Baixar arquivo
                </Button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none animate-fade-in">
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
                Deseja excluir <span className="font-semibold text-[#18181b]">{deleteConfirm.name}</span>? Esta ação não pode ser desfeita.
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
                onClick={confirmDeleteContract}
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
    </div>
  );
}
