"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  FileText,
  FileCode,
  Image as ImageIcon,
  Archive,
  UploadCloud,
  Plus,
  Search,
  Download,
  Eye,
  Trash2,
  Copy,
  Printer,
  Edit3,
  Check,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  ClipboardList,
  Sparkles,
  ExternalLink,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DocumentCategory,
  StoredDocument,
  SOPItem,
  SOPCategory,
} from "@/components/documentos/types";
import { DocumentModal } from "@/components/documentos/document-modal";
import { SOPModal } from "@/components/documentos/sop-modal";

// ----------------------------------------------------
// DEFAULT MOCK DATA
// ----------------------------------------------------
const INITIAL_CATEGORIES: SOPCategory[] = [
  { id: "vendas", code: "01", title: "01. Vendas & Propostas" },
  { id: "onboarding", code: "02", title: "02. Onboarding de Cliente" },
  { id: "entrega", code: "03", title: "03. Entrega & Homologação" },
  { id: "financeiro", code: "04", title: "04. Financeiro & Cobrança" },
];

const INITIAL_DOCUMENTS: StoredDocument[] = [
  {
    id: "doc-1",
    name: "Contrato_Prestacao_Servicos_AcmeCorp_2026.pdf",
    category: "contracts_signed",
    fileType: "pdf",
    size: "2.4 MB",
    uploadedAt: "18 Out 2026",
    clientName: "Acme Corp",
  },
  {
    id: "doc-2",
    name: "Minuta_NDA_Startup_Nexus.docx",
    category: "drafts",
    fileType: "docx",
    size: "840 KB",
    uploadedAt: "16 Out 2026",
    clientName: "Nexus AI",
  },
  {
    id: "doc-3",
    name: "Comprovante_PIX_Entrada_50pct.pdf",
    category: "receipts",
    fileType: "pdf",
    size: "320 KB",
    uploadedAt: "15 Out 2026",
    clientName: "Studio Vertex",
  },
  {
    id: "doc-4",
    name: "Brand_Guidelines_e_Logotipos_V2.png",
    category: "assets",
    fileType: "image",
    size: "4.8 MB",
    uploadedAt: "12 Out 2026",
    clientName: "Beta Labs",
  },
  {
    id: "doc-5",
    name: "Proposta_Comercial_Redesign_2026.pdf",
    category: "contracts_signed",
    fileType: "pdf",
    size: "3.1 MB",
    uploadedAt: "10 Out 2026",
    clientName: "Lumina Health",
  },
  {
    id: "doc-6",
    name: "Comprovante_Retencao_NotaFiscal_0142.pdf",
    category: "receipts",
    fileType: "pdf",
    size: "195 KB",
    uploadedAt: "08 Out 2026",
    clientName: "TechFlow",
  },
];

const INITIAL_SOPS: SOPItem[] = [
  {
    id: "sop-1",
    categoryId: "vendas",
    title: "Qualificação Rápida de Lead no WhatsApp",
    estimatedTime: "15 min",
    updatedAt: "18 Out 2026",
    areaTag: "Comercial",
    tagColor: "mint",
    description:
      "Roteiro direto para filtrar clientes de alto valor, mapear orçamento real e alinhar expectativa antes de agendar qualquer reunião por vídeo.",
    alertNote:
      "Regra de Ouro: Nunca envie um valor fechado antes de entender o escopo mínimo e se o cliente possui poder de decisão imediato.",
    steps: [
      { id: "s1-1", text: "Responder a mensagem em no máximo 15 minutos com tom consultivo e amigável.", completed: true },
      { id: "s1-2", text: "Perguntar o prazo ideal de lançamento e o objetivo de negócio principal do projeto.", completed: true },
      { id: "s1-3", text: "Validar se o orçamento do lead está dentro do ticket mínimo do estúdio (R$ 5.000+).", completed: false },
      { id: "s1-4", text: "Enviar link do Cal.com / Meet para alinhamento de 25 minutos.", completed: false },
      { id: "s1-5", text: "Mover o card no Kanban de 'Novo' para 'Qualificado' e anotar detalhes.", completed: false },
    ],
  },
  {
    id: "sop-2",
    categoryId: "vendas",
    title: "Envio de Proposta de Valor e Precificação Base",
    estimatedTime: "30 min",
    updatedAt: "16 Out 2026",
    areaTag: "Comercial",
    tagColor: "lavender",
    description:
      "Estrutura padrão de proposta interativa em PDF com 3 opções escalonadas (Essencial, Recomendado, Completo).",
    alertNote:
      "Destaque sempre a Opção 2 como 'Mais Escolhida' com ancoragem visual e prazo de validade de 5 dias úteis.",
    steps: [
      { id: "s2-1", text: "Preencher template com o diagnóstico pontual da call de qualificação.", completed: false },
      { id: "s2-2", text: "Definir as 3 opções de entregáveis com cronograma estimado em semanas.", completed: false },
      { id: "s2-3", text: "Revisar condições de pagamento (ex: 50% na largada + 50% na homologação).", completed: false },
      { id: "s2-4", text: "Gerar link do documento com rastreio de visualização.", completed: false },
    ],
  },
  {
    id: "sop-3",
    categoryId: "onboarding",
    title: "Kickoff de Projeto & Envio do Formulário de Briefing",
    estimatedTime: "40 min",
    updatedAt: "15 Out 2026",
    areaTag: "Onboarding",
    tagColor: "ice",
    description:
      "Passo a passo imediatamente executado após a confirmação do primeiro pagamento para iniciar os trabalhos sem ruído.",
    alertNote:
      "A primeira impressão define o tom do projeto. Transmita organização e rigor profissional absoluto.",
    steps: [
      { id: "s3-1", text: "Confirmar entrada do sinal na conta e emitir recibo fiscal no financeiro.", completed: true },
      { id: "s3-2", text: "Criar pasta compartilhada do Google Drive / Notion com as permissões do cliente.", completed: false },
      { id: "s3-3", text: "Enviar o link do formulário de briefing profundo solicitando acessos e referências.", completed: false },
      { id: "s3-4", text: "Agendar a call de alinhamento inicial (Kickoff) de 45 minutos no calendário.", completed: false },
    ],
  },
  {
    id: "sop-4",
    categoryId: "entrega",
    title: "Checklist de Pré-Lançamento & QA de Design e Código",
    estimatedTime: "60 min",
    updatedAt: "14 Out 2026",
    areaTag: "Entrega",
    tagColor: "amber",
    description:
      "Auditoria minuciosa de responsividade, tipografia, contraste, links quebrados e performance antes da aprovação final.",
    alertNote:
      "Nenhuma entrega vai para o cliente antes de ser testada em viewport mobile real (iOS Safari e Android Chrome).",
    steps: [
      { id: "s4-1", text: "Checar responsividade em 375px, 768px, 1280px e 1920px.", completed: false },
      { id: "s4-2", text: "Validar se todos os botões e formulários possuem estados de hover, loading e sucesso.", completed: false },
      { id: "s4-3", text: "Rodar Lighthouse no Chrome e garantir pontuação 90+ em Performance e SEO.", completed: false },
      { id: "s4-4", text: "Gravar vídeo Loom de 3 minutos demonstrando a navegação final para o cliente.", completed: false },
    ],
  },
  {
    id: "sop-5",
    categoryId: "financeiro",
    title: "Emissão de Nota Fiscal e Disparo de Parcela de Entrada",
    estimatedTime: "15 min",
    updatedAt: "10 Out 2026",
    areaTag: "Financeiro",
    tagColor: "mint",
    description:
      "Fluxo de geração de NFS-e, emissão da chave PIX Copia e Cola e conciliação bancária no painel financeiro.",
    alertNote:
      "Guarde sempre o comprovante e vincule ao contrato do cliente na aba de Documentos.",
    steps: [
      { id: "s5-1", text: "Emitir NFS-e com o CNPJ/CPF informado no formulário de cadastro.", completed: true },
      { id: "s5-2", text: "Gerar cobrança com QR Code PIX e chave cópia e cola.", completed: true },
      { id: "s5-3", text: "Enviar e-mail padronizado com o PDF da nota e instruções de pagamento.", completed: false },
      { id: "s5-4", text: "Atualizar status da fatura para 'Pendente' no módulo Financeiro.", completed: false },
    ],
  },
];

export default function DocumentosPage() {
  // Top level tab: files vs sops
  const [activeTab, setActiveTab] = useState<"files" | "sops">("files");

  // Storage states
  const [documents, setDocuments] = useState<StoredDocument[]>(INITIAL_DOCUMENTS);
  const [sops, setSops] = useState<SOPItem[]>(INITIAL_SOPS);
  const [categories] = useState<SOPCategory[]>(INITIAL_CATEGORIES);

  // Eixo 1: File repository state
  const [fileFilter, setFileFilter] = useState<DocumentCategory>("all");
  const [fileSearch, setFileSearch] = useState("");
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<StoredDocument | null>(null);
  const dropzoneInputRef = useRef<HTMLInputElement>(null);

  // Eixo 2: SOP state
  const [selectedSopId, setSelectedSopId] = useState<string>("sop-1");
  const [sopSearch, setSopSearch] = useState("");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [isSopModalOpen, setIsSopModalOpen] = useState(false);
  const [sopToEdit, setSopToEdit] = useState<SOPItem | null>(null);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const savedDocs = localStorage.getItem("@sumios:documents");
      if (savedDocs) {
        setDocuments(JSON.parse(savedDocs));
      }
      const savedSops = localStorage.getItem("@sumios:sops");
      if (savedSops) {
        setSops(JSON.parse(savedSops));
      }
    } catch {
      // Ignore parsing errors
    }
  }, []);

  // Sync Documents to localStorage
  const saveDocuments = (newDocs: StoredDocument[]) => {
    setDocuments(newDocs);
    try {
      localStorage.setItem("@sumios:documents", JSON.stringify(newDocs));
    } catch {
      // Storage error
    }
  };

  // Sync SOPs to localStorage
  const saveSops = (newSops: SOPItem[]) => {
    setSops(newSops);
    try {
      localStorage.setItem("@sumios:sops", JSON.stringify(newSops));
    } catch {
      // Storage error
    }
  };

  // ----------------------------------------------------
  // EIXO 1: FILES & CONTRACTS LOGIC
  // ----------------------------------------------------
  const handleSaveDoc = (docData: Omit<StoredDocument, "id" | "uploadedAt">) => {
    const newDoc: StoredDocument = {
      ...docData,
      id: `doc-${Date.now()}`,
      uploadedAt: new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date()),
    };
    saveDocuments([newDoc, ...documents]);
  };

  const handleDeleteDoc = (id: string) => {
    if (confirm("Deseja realmente remover este documento?")) {
      saveDocuments(documents.filter((d) => d.id !== id));
      if (previewDoc?.id === id) setPreviewDoc(null);
    }
  };

  // Handle Drag & Drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleProcessFiles(files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleProcessFiles(files);
    }
  };

  const handleProcessFiles = (files: FileList) => {
    const newDocs: StoredDocument[] = [];
    const dateStr = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date());

    Array.from(files).forEach((file, index) => {
      const ext = file.name.split(".").pop()?.toLowerCase();
      let fileType: StoredDocument["fileType"] = "other";
      let category: StoredDocument["category"] = "drafts";

      if (ext === "pdf") {
        fileType = "pdf";
        category = "contracts_signed";
      } else if (ext === "doc" || ext === "docx") {
        fileType = "docx";
        category = "drafts";
      } else if (["png", "jpg", "jpeg", "svg", "webp"].includes(ext || "")) {
        fileType = "image";
        category = "assets";
      }

      const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
      newDocs.push({
        id: `doc-${Date.now()}-${index}`,
        name: file.name,
        clientName: "Estúdio Interno",
        category,
        fileType,
        size: `${sizeInMb} MB`,
        uploadedAt: dateStr,
      });
    });

    saveDocuments([...newDocs, ...documents]);
  };

  // Filtered documents
  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const matchesCategory =
        fileFilter === "all" ? true : doc.category === fileFilter;
      const matchesSearch =
        fileSearch.trim() === "" ||
        doc.name.toLowerCase().includes(fileSearch.toLowerCase()) ||
        doc.clientName.toLowerCase().includes(fileSearch.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [documents, fileFilter, fileSearch]);

  const fileCategoryFilters: { id: DocumentCategory; label: string; count: number }[] = [
    { id: "all", label: "Todos", count: documents.length },
    {
      id: "contracts_signed",
      label: "Contratos Assinados",
      count: documents.filter((d) => d.category === "contracts_signed").length,
    },
    {
      id: "drafts",
      label: "Minutas / Rascunhos",
      count: documents.filter((d) => d.category === "drafts").length,
    },
    {
      id: "receipts",
      label: "Comprovantes",
      count: documents.filter((d) => d.category === "receipts").length,
    },
    {
      id: "assets",
      label: "Assets / Imagens",
      count: documents.filter((d) => d.category === "assets").length,
    },
  ];

  // Helper for format icons & badges
  const getFormatBadge = (type: StoredDocument["fileType"]) => {
    switch (type) {
      case "pdf":
        return {
          bg: "bg-[#ffdcd5] text-[#7f1d1d]",
          icon: FileText,
          label: "PDF",
        };
      case "docx":
        return {
          bg: "bg-[#cff0f8] text-[#0c4a6e]",
          icon: FileCode,
          label: "DOCX",
        };
      case "image":
        return {
          bg: "bg-[#ece8fd] text-[#4c1d95]",
          icon: ImageIcon,
          label: "IMAGEM",
        };
      default:
        return {
          bg: "bg-[#ffe9a8] text-[#78350f]",
          icon: Archive,
          label: "ARQUIVO",
        };
    }
  };

  // ----------------------------------------------------
  // EIXO 2: SOPs LOGIC
  // ----------------------------------------------------
  const activeSop = useMemo(() => {
    return sops.find((s) => s.id === selectedSopId) || sops[0] || null;
  }, [sops, selectedSopId]);

  const toggleCategoryCollapse = (catId: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const handleToggleStep = (stepId: string) => {
    if (!activeSop) return;
    const updatedSteps = activeSop.steps.map((st) =>
      st.id === stepId ? { ...st, completed: !st.completed } : st
    );

    const updatedSop = {
      ...activeSop,
      steps: updatedSteps,
    };

    const newSops = sops.map((s) => (s.id === activeSop.id ? updatedSop : s));
    saveSops(newSops);
  };

  const handleResetChecklist = () => {
    if (!activeSop) return;
    const updatedSteps = activeSop.steps.map((st) => ({ ...st, completed: false }));
    const updatedSop = { ...activeSop, steps: updatedSteps };
    const newSops = sops.map((s) => (s.id === activeSop.id ? updatedSop : s));
    saveSops(newSops);
  };

  const handleDuplicateSop = (sop: SOPItem) => {
    const duplicated: SOPItem = {
      ...sop,
      id: `sop-${Date.now()}`,
      title: `${sop.title} (Cópia)`,
      updatedAt: new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date()),
      steps: sop.steps.map((s, idx) => ({
        ...s,
        id: `s-${Date.now()}-${idx}`,
        completed: false,
      })),
    };
    saveSops([duplicated, ...sops]);
    setSelectedSopId(duplicated.id);
  };

  const handleDeleteSop = (id: string) => {
    if (confirm("Deseja realmente excluir este SOP?")) {
      const remaining = sops.filter((s) => s.id !== id);
      saveSops(remaining);
      if (selectedSopId === id && remaining.length > 0) {
        setSelectedSopId(remaining[0].id);
      }
    }
  };

  const handleSaveSopModal = (
    data: Omit<SOPItem, "id" | "updatedAt"> & { id?: string }
  ) => {
    const dateStr = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date());

    if (data.id) {
      // Update
      const updated = sops.map((s) =>
        s.id === data.id
          ? {
              ...s,
              ...data,
              id: s.id,
              updatedAt: dateStr,
            }
          : s
      );
      saveSops(updated);
    } else {
      // Create new
      const newSop: SOPItem = {
        ...data,
        id: `sop-${Date.now()}`,
        updatedAt: dateStr,
      };
      saveSops([newSop, ...sops]);
      setSelectedSopId(newSop.id);
    }
  };

  const completedStepsCount = activeSop?.steps.filter((s) => s.completed).length || 0;
  const totalStepsCount = activeSop?.steps.length || 0;
  const progressPercent = totalStepsCount > 0
    ? Math.round((completedStepsCount / totalStepsCount) * 100)
    : 0;

  // Tag color helper
  const getTagClasses = (color: SOPItem["tagColor"]) => {
    switch (color) {
      case "mint":
        return "bg-[#d8f3e5] text-[#14532d]";
      case "ice":
        return "bg-[#cff0f8] text-[#0c4a6e]";
      case "lavender":
        return "bg-[#ece8fd] text-[#4c1d95]";
      case "coral":
        return "bg-[#ffdcd5] text-[#7f1d1d]";
      case "amber":
        return "bg-[#ffe9a8] text-[#78350f]";
      default:
        return "bg-[#ece8fd] text-[#4c1d95]";
    }
  };

  return (
    <div className="space-y-7 animate-fade-in pb-16">
      {/* ---------------------------------------------------- */}
      {/* HEADER & TOP SUB-NAVIGATION IN PILL                  */}
      {/* ---------------------------------------------------- */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
        <div>
          <h1 className="text-[34px] font-extrabold tracking-[-0.035em] text-white leading-tight">
            Documentos
          </h1>
          <p className="text-[#a1a1aa] text-[15px] mt-1">
            Repositório operacional, contratos e procedimentos padrão do estúdio.
          </p>
        </div>

        {/* REQUISITO: Sub-navegação em pílula (bg-[#18191e] p-1 rounded-full border border-white/10 w-fit) */}
        <div className="bg-[#18191e] p-1 rounded-full border border-white/10 w-fit flex items-center shadow-md select-none">
          <button
            type="button"
            onClick={() => setActiveTab("files")}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "files"
                ? "bg-white text-[#131316] shadow-sm"
                : "text-[#a1a1aa] hover:text-white"
            }`}
          >
            <span>📁</span>
            <span>Arquivos & Contratos</span>
            <span className="text-[11px] opacity-75 font-normal">
              ({documents.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sops")}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "sops"
                ? "bg-white text-[#131316] shadow-sm"
                : "text-[#a1a1aa] hover:text-white"
            }`}
          >
            <span>📋</span>
            <span>SOPs & Processos</span>
            <span className="text-[11px] opacity-75 font-normal">
              ({sops.length})
            </span>
          </button>
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* EIXO 1: ARQUIVOS & CONTRATOS                         */}
      {/* ---------------------------------------------------- */}
      {activeTab === "files" && (
        <div className="space-y-6">
          {/* Controls: Search & Category Filter Pills */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Filter pills */}
            <div className="flex flex-wrap items-center gap-2">
              {fileCategoryFilters.map((f) => {
                const isActive = fileFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFileFilter(f.id)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-[13px] font-semibold transition-all cursor-pointer ${
                      isActive
                        ? "bg-white text-[#131316] shadow-sm"
                        : "bg-[#18191e] text-[#a1a1aa] hover:text-white border border-white/[0.08]"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                        isActive
                          ? "bg-[#131316]/10 text-[#131316]"
                          : "bg-white/[0.06] text-[#71717a]"
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Upload Action */}
            <div className="flex items-center gap-3">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#71717a] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Buscar arquivo ou cliente..."
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  className="w-full bg-[#18191e] border border-white/[0.08] focus:border-white/20 rounded-full pl-9 pr-4 py-2 text-xs sm:text-sm text-white placeholder-[#71717a] outline-none transition-all"
                />
              </div>

              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsDocModalOpen(true)}
                icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
              >
                Novo arquivo
              </Button>
            </div>
          </div>

          {/* REQUISITO: Área de Upload Drag & Drop */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => dropzoneInputRef.current?.click()}
            className={`border-2 border-dashed rounded-[28px] p-8 sm:p-10 text-center transition-all cursor-pointer select-none ${
              isDragOver
                ? "border-pastel-mint-accent bg-pastel-mint/5 scale-[0.99]"
                : "border-white/15 bg-[#18191e]/40 hover:border-white/30 hover:bg-[#18191e]/80"
            }`}
          >
            <input
              ref={dropzoneInputRef}
              type="file"
              multiple
              onChange={handleFileInputChange}
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.svg,.webp"
              className="hidden"
            />

            <div className="flex flex-col items-center justify-center max-w-md mx-auto space-y-3">
              <div className="w-14 h-14 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/80 group-hover:scale-110 transition-transform">
                <UploadCloud className="w-7 h-7 text-white/90" strokeWidth={1.8} />
              </div>

              <div>
                <p className="text-white font-semibold text-base">
                  Arraste e solte seus arquivos aqui, ou{" "}
                  <span className="text-pastel-lavender-accent underline">procure no seu PC</span>
                </p>
                <p className="text-xs text-[#a1a1aa] mt-1">
                  Suporta PDF, DOCX, PNG e JPG com categorização instantânea (até 25 MB).
                </p>
              </div>
            </div>
          </div>

          {/* REQUISITO: Grid de Documentos Armazenados */}
          {filteredDocuments.length === 0 ? (
            <div className="rounded-[28px] p-12 bg-[#18191e] border border-white/[0.08] text-center">
              <FolderOpen className="w-10 h-10 text-[#71717a] mx-auto mb-3" strokeWidth={1.5} />
              <h3 className="text-white font-bold text-lg">Nenhum documento encontrado</h3>
              <p className="text-xs text-[#a1a1aa] mt-1 max-w-sm mx-auto">
                Não há arquivos nesta categoria ou com este termo de busca. Experimente soltar um novo arquivo acima.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDocuments.map((doc) => {
                const badge = getFormatBadge(doc.fileType);
                const IconComponent = badge.icon;

                return (
                  <div
                    key={doc.id}
                    className="bg-[#18191e] rounded-[22px] p-5 border border-white/10 flex flex-col justify-between hover:border-white/20 transition-all group"
                  >
                    <div>
                      {/* Top Header Card */}
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-full ${badge.bg} flex items-center justify-center shrink-0 shadow-sm`}
                          >
                            <IconComponent className="w-5 h-5" strokeWidth={2} />
                          </div>
                          <div>
                            <span className="inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-white/[0.06] text-[#a1a1aa]">
                              {doc.clientName}
                            </span>
                            <span className="text-[11px] text-[#71717a] ml-2">
                              {doc.uploadedAt}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc.id)}
                          title="Excluir arquivo"
                          className="w-8 h-8 rounded-full bg-white/[0.04] hover:bg-red-500/20 hover:text-red-400 text-[#71717a] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                        </button>
                      </div>

                      {/* File Name */}
                      <h4
                        className="text-white font-bold text-sm tracking-tight line-clamp-2 mt-1 mb-2 hover:text-pastel-ice-accent transition-colors cursor-pointer"
                        onClick={() => setPreviewDoc(doc)}
                      >
                        {doc.name}
                      </h4>
                    </div>

                    {/* Bottom Metadata & Pill Actions */}
                    <div className="pt-4 mt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      <span className="text-xs text-[#71717a] font-medium">
                        {doc.size}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white transition-all cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" strokeWidth={1.8} />
                          <span>Visualizar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            alert(`Iniciando download do arquivo: ${doc.name}`);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#131316] hover:bg-neutral-200 text-xs font-bold transition-all cursor-pointer shadow-sm"
                        >
                          <Download className="w-3.5 h-3.5" strokeWidth={2.2} />
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* EIXO 2: CENTRAL DE SOPs (SPLIT-SCREEN)               */}
      {/* ---------------------------------------------------- */}
      {activeTab === "sops" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* REQUISITO: Coluna Esquerda (Lista de Processos - ~320px) */}
          <div className="lg:col-span-4 xl:col-span-4 space-y-4">
            {/* Top Action */}
            <Button
              variant="primary"
              size="md"
              className="w-full justify-center"
              onClick={() => {
                setSopToEdit(null);
                setIsSopModalOpen(true);
              }}
              icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
            >
              + Novo SOP
            </Button>

            {/* SOP Search Filter */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#71717a] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Filtrar processos..."
                value={sopSearch}
                onChange={(e) => setSopSearch(e.target.value)}
                className="w-full bg-[#18191e] border border-white/[0.08] focus:border-white/20 rounded-full pl-9 pr-4 py-2 text-xs sm:text-sm text-white placeholder-[#71717a] outline-none transition-all"
              />
            </div>

            {/* Collapsible Categories List */}
            <div className="bg-[#18191e] border border-white/[0.08] rounded-[28px] p-4 space-y-3 shadow-lg">
              {categories.map((category) => {
                const categorySops = sops.filter(
                  (s) =>
                    s.categoryId === category.id &&
                    (sopSearch.trim() === "" ||
                      s.title.toLowerCase().includes(sopSearch.toLowerCase()) ||
                      s.areaTag.toLowerCase().includes(sopSearch.toLowerCase()))
                );
                const isCollapsed = !!collapsedCategories[category.id];

                return (
                  <div key={category.id} className="space-y-1.5">
                    {/* Category Header */}
                    <button
                      type="button"
                      onClick={() => toggleCategoryCollapse(category.id)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-full hover:bg-white/[0.04] text-left transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center gap-2">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-[#71717a]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#71717a]" />
                        )}
                        <span className="text-xs font-bold uppercase tracking-wider text-white group-hover:text-pastel-lavender-accent transition-colors">
                          {category.title}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-[#71717a] px-2 py-0.5 rounded-full bg-white/[0.05]">
                        {categorySops.length}
                      </span>
                    </button>

                    {/* SOP Items under this category */}
                    {!isCollapsed && (
                      <div className="space-y-1 pl-3 pr-1">
                        {categorySops.length === 0 ? (
                          <p className="text-[11px] text-[#71717a] italic py-1 pl-3">
                            Nenhum processo cadastrado.
                          </p>
                        ) : (
                          categorySops.map((sop) => {
                            const isSelected = activeSop?.id === sop.id;
                            const doneCount = sop.steps.filter((s) => s.completed).length;

                            return (
                              <button
                                key={sop.id}
                                type="button"
                                onClick={() => setSelectedSopId(sop.id)}
                                className={`w-full text-left p-3 rounded-[20px] transition-all cursor-pointer flex flex-col gap-1.5 ${
                                  isSelected
                                    ? "bg-white/[0.12] border border-white/20 shadow-sm"
                                    : "hover:bg-white/[0.04] border border-transparent"
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-xs sm:text-[13px] font-semibold text-white leading-snug">
                                    {sop.title}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between text-[11px] text-[#a1a1aa] pt-0.5">
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-[#71717a]" />
                                    <span>{sop.estimatedTime}</span>
                                  </span>

                                  <span className="text-[10px] font-medium text-[#71717a]">
                                    {doneCount}/{sop.steps.length} passos
                                  </span>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* REQUISITO: Coluna Direita (Visualizador / Editor do Processo) */}
          <div className="lg:col-span-8 xl:col-span-8">
            {!activeSop ? (
              <div className="bg-[#18191e] border border-white/[0.08] rounded-[28px] p-12 text-center">
                <ClipboardList className="w-12 h-12 text-[#71717a] mx-auto mb-3" strokeWidth={1.5} />
                <h3 className="text-white font-bold text-lg">Selecione um Procedimento</h3>
                <p className="text-xs text-[#a1a1aa] mt-1">
                  Escolha um SOP na coluna ao lado para visualizar a lista de passos ou criar um novo.
                </p>
              </div>
            ) : (
              <div className="bg-[#18191e] border border-white/[0.08] rounded-[28px] p-6 sm:p-9 space-y-7 shadow-xl">
                {/* SOP Top Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-white/[0.08]">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Area pill badge */}
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold tracking-tight ${getTagClasses(
                          activeSop.tagColor
                        )}`}
                      >
                        {activeSop.areaTag}
                      </span>

                      {/* Estimated time pill */}
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] text-white/90 text-xs font-medium border border-white/[0.08]">
                        <Clock className="w-3.5 h-3.5 text-[#a1a1aa]" />
                        <span>{activeSop.estimatedTime}</span>
                      </span>

                      <span className="text-xs text-[#71717a] font-medium">
                        Revisado em {activeSop.updatedAt}
                      </span>
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug">
                      {activeSop.title}
                    </h2>
                  </div>

                  {/* Header Actions: Print, Duplicate, Edit */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      title="Exportar ou Imprimir em PDF"
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" strokeWidth={1.8} />
                      <span className="hidden sm:inline">Exportar PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicateSop(activeSop)}
                      title="Duplicar este procedimento"
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white transition-all cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.8} />
                      <span className="hidden sm:inline">Duplicar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSopToEdit(activeSop);
                        setIsSopModalOpen(true);
                      }}
                      title="Editar este procedimento"
                      className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/10 text-white flex items-center justify-center transition-all cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" strokeWidth={1.8} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteSop(activeSop.id)}
                      title="Excluir este procedimento"
                      className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-red-500/20 hover:text-red-400 text-[#71717a] flex items-center justify-center transition-all cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>

                {/* Description */}
                <p className="text-sm sm:text-[14.5px] text-[#d4d4d8] leading-relaxed">
                  {activeSop.description}
                </p>

                {/* REQUISITO: Bloco de texto de aviso/atenção em destaque pastel */}
                {activeSop.alertNote && (
                  <div className="bg-[#ffe9a8]/15 border border-[#ffe9a8]/30 rounded-[20px] p-4 sm:p-5 flex items-start gap-3.5">
                    <AlertTriangle className="w-5 h-5 text-[#ffe9a8] shrink-0 mt-0.5" strokeWidth={2} />
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#ffe9a8]">
                        Atenção & Ponto Crítico
                      </h4>
                      <p className="text-xs sm:text-[13.5px] text-[#fff4d1] mt-0.5 leading-relaxed">
                        {activeSop.alertNote}
                      </p>
                    </div>
                  </div>
                )}

                {/* REQUISITO: Checklists Interativos em Tempo Real */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                        Checklist de Execução
                      </h3>
                      <p className="text-xs text-[#a1a1aa] mt-0.5">
                        Marque as etapas conforme executa o procedimento em tempo real.
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold text-pastel-mint-accent">
                        {progressPercent}% concluído
                      </span>
                      {completedStepsCount > 0 && (
                        <button
                          type="button"
                          onClick={handleResetChecklist}
                          className="text-xs text-[#a1a1aa] hover:text-white underline cursor-pointer"
                        >
                          Limpar
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Dynamic Progress Bar */}
                  <div className="w-full h-2 bg-white/[0.06] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-pastel-mint-accent transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>

                  {/* Steps with Clickable Checkboxes */}
                  <div className="space-y-2.5 pt-2">
                    {activeSop.steps.map((step, index) => {
                      const isDone = !!step.completed;

                      return (
                        <div
                          key={step.id}
                          onClick={() => handleToggleStep(step.id)}
                          className={`flex items-start gap-3.5 p-4 rounded-[20px] border transition-all cursor-pointer select-none ${
                            isDone
                              ? "bg-white/[0.03] border-white/[0.06] opacity-75"
                              : "bg-[#131316] border-white/[0.08] hover:border-white/20"
                          }`}
                        >
                          {/* Circular/Pill Checkbox */}
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                              isDone
                                ? "bg-pastel-mint text-[#14532d]"
                                : "border border-white/25 hover:border-white/50"
                            }`}
                          >
                            {isDone && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
                          </div>

                          <div className="flex-1">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#71717a] mr-2">
                              Passo 0{index + 1}
                            </span>
                            <span
                              className={`text-xs sm:text-[14px] leading-relaxed ${
                                isDone
                                  ? "line-through text-[#71717a]"
                                  : "text-white font-medium"
                              }`}
                            >
                              {step.text}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* PREVIEW MODAL (LIGHTBOX)                             */}
      {/* ---------------------------------------------------- */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-md transition-opacity"
            onClick={() => setPreviewDoc(null)}
          />

          <div className="relative w-full max-w-lg bg-[#18191e] border border-white/[0.12] rounded-[32px] p-6 sm:p-8 shadow-2xl z-10 animate-scale-in space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-full ${getFormatBadge(previewDoc.fileType).bg} flex items-center justify-center`}
                >
                  <FileText className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Visualizador de Documento
                  </h3>
                  <p className="text-xs text-[#a1a1aa]">{previewDoc.clientName}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-[20px] bg-[#131316] border border-white/[0.08] space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#71717a]">
                  NOME DO ARQUIVO
                </span>
                <p className="text-sm font-semibold text-white break-all">
                  {previewDoc.name}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-[18px] bg-[#131316] border border-white/[0.08]">
                  <span className="text-[#71717a] block mb-1">Tamanho</span>
                  <span className="font-semibold text-white">{previewDoc.size}</span>
                </div>
                <div className="p-3.5 rounded-[18px] bg-[#131316] border border-white/[0.08]">
                  <span className="text-[#71717a] block mb-1">Data de Upload</span>
                  <span className="font-semibold text-white">{previewDoc.uploadedAt}</span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPreviewDoc(null)}
              >
                Fechar
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  alert(`Iniciando download de ${previewDoc.name}`);
                  setPreviewDoc(null);
                }}
                icon={<Download className="w-4 h-4 text-[#131316]" strokeWidth={2.2} />}
              >
                Baixar arquivo
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* MODALS                                               */}
      {/* ---------------------------------------------------- */}
      <DocumentModal
        isOpen={isDocModalOpen}
        onClose={() => setIsDocModalOpen(false)}
        onSave={handleSaveDoc}
      />

      <SOPModal
        isOpen={isSopModalOpen}
        onClose={() => {
          setIsSopModalOpen(false);
          setSopToEdit(null);
        }}
        onSave={handleSaveSopModal}
        sopToEdit={sopToEdit}
        categories={categories}
      />
    </div>
  );
}
