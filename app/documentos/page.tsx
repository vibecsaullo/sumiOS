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
  Clock,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  ClipboardList,
  X,
  ExternalLink,
  History,
} from "lucide-react";
import dynamic from "next/dynamic";

const DocumentProtectionPanel = dynamic(
  () => import("@/components/documentos/document-protection-panel").then((m) => m.DocumentProtectionPanel),
  { ssr: false }
);
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import {
  saveDocumentBlob,
  getDocumentBlob,
  deleteDocumentBlob,
} from "@/lib/document-storage";
import {
  DocumentCategory,
  StoredDocument,
  SOPItem,
  SOPCategory,
} from "@/components/documentos/types";
const DocumentModal = dynamic(
  () => import("@/components/documentos/document-modal").then((m) => m.DocumentModal),
  { ssr: false }
);
const SOPModal = dynamic(
  () => import("@/components/documentos/sop-modal").then((m) => m.SOPModal),
  { ssr: false }
);

const INITIAL_CATEGORIES: SOPCategory[] = [
  { id: "vendas", code: "01", title: "01. Vendas & Propostas" },
  { id: "onboarding", code: "02", title: "02. Onboarding de Cliente" },
  { id: "entrega", code: "03", title: "03. Entrega & Homologação" },
  { id: "financeiro", code: "04", title: "04. Financeiro & Cobrança" },
];

const INITIAL_DOCUMENTS: StoredDocument[] = [];

const INITIAL_SOPS: SOPItem[] = [
  {
    id: "sop-exemplo-1",
    categoryId: "vendas",
    title: "Como funcionam os SOPs no SumiOS (Exemplo)",
    estimatedTime: "5 min",
    updatedAt: "Exemplo",
    areaTag: "Guia Rápido",
    tagColor: "lavender",
    description:
      "Aqui você guarda os procedimentos padrão (SOPs) do seu estúdio: roteiros de atendimento, checklists de entrega, onboarding de clientes e rotinas financeiras. Assim todo trabalho segue o mesmo padrão de qualidade sem depender da memória.",
    alertNote:
      "Este é apenas um SOP de exemplo para você testar. Você pode marcar os passos abaixo, duplicar, editar ou excluir quando criar os seus.",
    steps: [
      {
        id: "ex-step-1",
        text: "Marque este passo para testar o Checklist de Execução e a barra de progresso.",
        completed: false,
      },
      {
        id: "ex-step-2",
        text: "Use os botões 'Exportar PDF', 'Duplicar' ou 'Editar' ali no canto superior direito.",
        completed: false,
      },
      {
        id: "ex-step-3",
        text: "Clique em 'Novo SOP' na coluna à esquerda para criar o primeiro procedimento real do seu estúdio.",
        completed: false,
      },
    ],
  },
];

export default function DocumentosPage() {
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<"files" | "sops">("files");

  const [documents, setDocuments] = useState<StoredDocument[]>(INITIAL_DOCUMENTS);
  const [sops, setSops] = useState<SOPItem[]>(INITIAL_SOPS);
  const [categories, setCategories] = useState<SOPCategory[]>(INITIAL_CATEGORIES);
  const [isAddingList, setIsAddingList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedSopIds, setSelectedSopIds] = useState<string[]>([]);

  const toggleDocSelection = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSopSelection = (id: string) => {
    setSelectedSopIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkMoveDocs = (cat: StoredDocument["category"]) => {
    saveDocuments(
      documents.map((d) =>
        selectedDocIds.includes(d.id) ? { ...d, category: cat } : d
      )
    );
    showDocToast(`${selectedDocIds.length} arquivo(s) movido(s).`);
    setSelectedDocIds([]);
  };

  const handleBulkDeleteDocs = async () => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja excluir ${selectedDocIds.length} arquivo(s) selecionado(s)?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    for (const id of selectedDocIds) {
      await deleteDocumentBlob(id).catch(() => {});
    }
    saveDocuments(documents.filter((d) => !selectedDocIds.includes(d.id)));
    showDocToast(`${selectedDocIds.length} arquivo(s) excluído(s).`);
    setSelectedDocIds([]);
  };

  const handleBulkMoveSops = (categoryId: string) => {
    saveSops(
      sops.map((s) =>
        selectedSopIds.includes(s.id) ? { ...s, categoryId } : s
      )
    );
    showDocToast(`${selectedSopIds.length} SOP(s) movido(s).`);
    setSelectedSopIds([]);
  };

  const handleBulkDeleteSops = async () => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja excluir ${selectedSopIds.length} procedimento(s) selecionado(s)?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    const remaining = sops.filter((s) => !selectedSopIds.includes(s.id));
    saveSops(remaining);
    if (selectedSopIds.includes(selectedSopId) && remaining.length > 0) {
      setSelectedSopId(remaining[0].id);
    }
    showDocToast(`${selectedSopIds.length} SOP(s) excluído(s).`);
    setSelectedSopIds([]);
  };

  const [fileFilter, setFileFilter] = useState<DocumentCategory>("all");
  const [fileSearch, setFileSearch] = useState("");
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<StoredDocument | null>(null);
  const [versionModalDoc, setVersionModalDoc] = useState<StoredDocument | null>(null);
  const [deleteConfirmDoc, setDeleteConfirmDoc] = useState<StoredDocument | null>(null);
  const [docUrls, setDocUrls] = useState<Record<string, string>>({});
  const docUrlsRef = useRef<Record<string, string>>({});
  const [docToast, setDocToast] = useState<string | null>(null);
  const dropzoneInputRef = useRef<HTMLInputElement>(null);

  const [selectedSopId, setSelectedSopId] = useState<string>("sop-exemplo-1");
  const [sopSearch, setSopSearch] = useState("");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [isSopModalOpen, setIsSopModalOpen] = useState(false);
  const [sopToEdit, setSopToEdit] = useState<SOPItem | null>(null);

  const showDocToast = (msg: string) => {
    setDocToast(msg);
    setTimeout(() => {
      setDocToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    try {
      const savedDocs = localStorage.getItem("@sumios:documents");
      if (savedDocs) {
        setDocuments(JSON.parse(savedDocs));
      }
      const savedSops = localStorage.getItem("@sumios:sops");
      if (savedSops) {
        const parsedSops: SOPItem[] = JSON.parse(savedSops);
        if (Array.isArray(parsedSops)) {
          setSops(parsedSops);
          if (parsedSops.length > 0) {
            setSelectedSopId(parsedSops[0].id);
          }
        }
      }
      const savedCats = localStorage.getItem("@sumios:sop-categories");
      if (savedCats) {
        const parsedCats: SOPCategory[] = JSON.parse(savedCats);
        if (Array.isArray(parsedCats) && parsedCats.length > 0) {
          setCategories(parsedCats);
        }
      }
    } catch {}
  }, []);

  // Carrega Object URLs do IndexedDB para os documentos salvos
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const doc of documents) {
        if (docUrlsRef.current[doc.id] || doc.url) continue;
        try {
          const blob = await getDocumentBlob(doc.id);
          if (blob && !cancelled) {
            const objUrl = URL.createObjectURL(blob);
            docUrlsRef.current[doc.id] = objUrl;
            setDocUrls((prev) => ({ ...prev, [doc.id]: objUrl }));
          }
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [documents]);

  useEffect(() => {
    return () => {
      Object.values(docUrlsRef.current).forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      });
    };
  }, []);

  const saveDocuments = (newDocs: StoredDocument[]) => {
    setDocuments(newDocs);
    try {
      localStorage.setItem("@sumios:documents", JSON.stringify(newDocs));
    } catch {}
  };

  const saveSops = (newSops: SOPItem[]) => {
    setSops(newSops);
    try {
      localStorage.setItem("@sumios:sops", JSON.stringify(newSops));
    } catch {}
  };

  const saveCategories = (newCats: SOPCategory[]) => {
    setCategories(newCats);
    try {
      localStorage.setItem("@sumios:sop-categories", JSON.stringify(newCats));
    } catch {}
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    const prefix = String(categories.length + 1).padStart(2, "0");
    const newCat: SOPCategory = {
      id: `cat-${Date.now()}`,
      code: prefix,
      title: `${prefix}. ${trimmed.toUpperCase()}`,
    };
    saveCategories([...categories, newCat]);
    setNewListName("");
    setIsAddingList(false);
    showDocToast(`Lista "${trimmed}" criada!`);
  };

  const handleDeleteCategory = async (cat: SOPCategory, count: number) => {
    if (categories.length <= 1) return;
    const ok = await confirm({
      title: "Tem certeza?",
      description:
        count > 0
          ? `A lista "${cat.title}" possui ${count} SOP(s). Eles serão movidos para a primeira lista.`
          : `Deseja excluir a lista "${cat.title}"?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    const remainingCats = categories.filter((c) => c.id !== cat.id);
    saveCategories(remainingCats);
    if (count > 0 && remainingCats[0]) {
      saveSops(
        sops.map((s) =>
          s.categoryId === cat.id ? { ...s, categoryId: remainingCats[0].id } : s
        )
      );
    }
  };

  // EIXO 1: FILES & CONTRACTS LOGIC
  const handleSaveDoc = async (
    docData: Omit<StoredDocument, "id" | "uploadedAt"> & { file?: File }
  ) => {
    const { file, ...rest } = docData;
    const id = `doc-${Date.now()}`;
    const newDoc: StoredDocument = {
      ...rest,
      id,
      uploadedAt: new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date()),
    };

    if (file) {
      try {
        await saveDocumentBlob(id, file, {
          name: newDoc.name,
          category: newDoc.category,
          fileType: newDoc.fileType,
          sizeLabel: newDoc.size,
          clientName: newDoc.clientName,
        });
        const objUrl = URL.createObjectURL(file);
        docUrlsRef.current[id] = objUrl;
        setDocUrls((prev) => ({ ...prev, [id]: objUrl }));
      } catch {
        showDocToast("Não foi possível salvar o arquivo localmente.");
      }
    }

    saveDocuments([newDoc, ...documents]);
  };

  const confirmDeleteDoc = async () => {
    if (!deleteConfirmDoc) return;
    const id = deleteConfirmDoc.id;
    saveDocuments(documents.filter((d) => d.id !== id));
    if (previewDoc?.id === id) setPreviewDoc(null);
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
    setDeleteConfirmDoc(null);
  };

  const handleDownloadDoc = async (doc: StoredDocument) => {
    let url = docUrls[doc.id] || doc.url;
    if (!url) {
      try {
        const blob = await getDocumentBlob(doc.id);
        if (blob) {
          url = URL.createObjectURL(blob);
          docUrlsRef.current[doc.id] = url;
          setDocUrls((prev) => ({ ...prev, [doc.id]: url! }));
        }
      } catch {}
    }

    if (!url) {
      showDocToast(
        "Este card é um exemplo sem arquivo anexado. Faça upload do arquivo para baixar."
      );
      return;
    }

    const a = document.createElement("a");
    a.href = url;
    a.download = doc.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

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

  const handleProcessFiles = async (files: FileList) => {
    const newDocs: StoredDocument[] = [];
    const dateStr = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date());

    const newUrls: Record<string, string> = {};

    for (let index = 0; index < files.length; index++) {
      const file = files[index];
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

      const sizeStr =
        file.size < 1024 * 1024
          ? `${Math.max(1, Math.round(file.size / 1024))} KB`
          : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

      const id = `doc-${Date.now()}-${index}`;
      try {
        await saveDocumentBlob(id, file, {
          name: file.name,
          category,
          fileType,
          sizeLabel: sizeStr,
          clientName: "Estúdio Interno",
        });
        const objUrl = URL.createObjectURL(file);
        docUrlsRef.current[id] = objUrl;
        newUrls[id] = objUrl;
      } catch {}

      newDocs.push({
        id,
        name: file.name,
        clientName: "Estúdio Interno",
        category,
        fileType,
        size: sizeStr,
        uploadedAt: dateStr,
      });
    }

    if (Object.keys(newUrls).length > 0) {
      setDocUrls((prev) => ({ ...prev, ...newUrls }));
    }
    saveDocuments([...newDocs, ...documents]);
  };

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

  // EIXO 2: SOPs LOGIC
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

  const handleExportSopPdf = (sop: SOPItem) => {
    const win = window.open("", "_blank", "width=820,height=900");
    if (!win) {
      window.print();
      return;
    }
    const esc = (str: string) =>
      String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const stepsHtml = sop.steps
      .map(
        (s, idx) => `
        <li style="margin-bottom:10px;padding:10px 14px;border:1px solid #e2e8f0;border-radius:10px;display:flex;gap:10px;align-items:flex-start;">
          <span style="font-weight:700;color:#6c63ff;min-width:68px;">PASSO ${String(idx + 1).padStart(2, "0")}</span>
          <span style="color:#18181b;">${esc(s.text)}</span>
        </li>`
      )
      .join("");

    win.document.write(`
      <!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>${esc(sop.title)} — SumiOS SOP</title>
        </head>
        <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;padding:40px;max-width:740px;margin:0 auto;">
          <div style="font-size:12px;color:#64748b;margin-bottom:8px;">
            <strong>${esc(sop.areaTag)}</strong> · ${esc(sop.estimatedTime)} · Atualizado em ${esc(sop.updatedAt)}
          </div>
          <h1 style="font-size:26px;margin:0 0 14px 0;">${esc(sop.title)}</h1>
          <p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 18px 0;">${esc(sop.description)}</p>
          ${
            sop.alertNote
              ? `<div style="background:#fef3c7;border:1px solid #fde68a;border-radius:12px;padding:14px 16px;margin-bottom:22px;font-size:13px;color:#78350f;">
                  <strong>Atenção & Ponto Crítico:</strong><br/>${esc(sop.alertNote)}
                </div>`
              : ""
          }
          <h2 style="font-size:16px;margin:0 0 12px 0;">Checklist de Execução</h2>
          <ul style="list-style:none;padding:0;margin:0;">${stepsHtml}</ul>
        </body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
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

  const handleDeleteSop = async (id: string) => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: "Deseja realmente excluir este procedimento?",
      confirmLabel: "Sim, excluir",
    });
    if (ok) {
      const remaining = sops.filter((s) => s.id !== id);
      saveSops(remaining);
      if (selectedSopId === id && remaining.length > 0) {
        setSelectedSopId(remaining[0].id);
      }
      showDocToast("SOP excluído.");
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
  const progressPercent =
    totalStepsCount > 0
      ? Math.round((completedStepsCount / totalStepsCount) * 100)
      : 0;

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
    <div className="space-y-7 pb-16">
      {/* ---------------------------------------------------- */}
      {/* HEADER & TOP SUB-NAVIGATION IN PILL                  */}
      {/* ---------------------------------------------------- */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            ARQUIVOS & PROCEDIMENTOS
          </span>
          <h1 className="text-[34px] font-extrabold tracking-[-0.035em] text-[#18181b] leading-tight mt-0.5">
            Documentos
          </h1>
          <p className="text-[#64748b] text-[15px] mt-1">
            Repositório operacional, contratos e procedimentos padrão do estúdio.
          </p>
        </div>

        {/* Sub-navegação em pílula */}
        <div className="bg-white p-1.5 rounded-full border border-[#eef0f6] w-fit flex items-center shadow-sm select-none">
          <button
            type="button"
            onClick={() => setActiveTab("files")}
            className={`flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "files"
                ? "bg-[#6c63ff] text-white shadow-sm"
                : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
            }`}
          >
            <span>📁</span>
            <span>Arquivos & Contratos</span>
            <span className="text-[11px] opacity-80 font-normal">
              ({documents.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sops")}
            className={`flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "sops"
                ? "bg-[#6c63ff] text-white shadow-sm"
                : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
            }`}
          >
            <span>📋</span>
            <span>SOPs & Processos</span>
            <span className="text-[11px] opacity-80 font-normal">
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
          <DocumentProtectionPanel
            activeVersionDoc={versionModalDoc}
            onCloseVersionModal={() => setVersionModalDoc(null)}
            onDocumentRestoredFromTrash={(restored) => {
              if (!documents.some((d) => d.id === restored.id)) {
                saveDocuments([restored, ...documents]);
              }
            }}
            onVersionUpdated={async (docId) => {
              try {
                const blob = await getDocumentBlob(docId);
                if (blob) {
                  const objUrl = URL.createObjectURL(blob);
                  docUrlsRef.current[docId] = objUrl;
                  setDocUrls((prev) => ({ ...prev, [docId]: objUrl }));
                }
              } catch {}
            }}
          />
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
                        ? "bg-[#6c63ff] text-white shadow-sm"
                        : "bg-white text-[#64748b] hover:text-[#18181b] border border-[#eef0f6] shadow-2xs"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-full font-bold ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-[#f4f5f9] text-[#64748b]"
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
                <Search className="w-4 h-4 text-[#8b89a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Buscar arquivo ou cliente..."
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  className="w-full bg-[#f1effe] border border-[#e5e0fe] focus:bg-white focus:border-[#6c63ff] rounded-full pl-9 pr-4 py-2 text-xs sm:text-sm text-[#18181b] placeholder-[#8b89a6] outline-none transition-all"
                />
              </div>

              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsDocModalOpen(true)}
                icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
              >
                Novo arquivo
              </Button>
            </div>
          </div>

          {/* Área de Upload Drag & Drop */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => dropzoneInputRef.current?.click()}
            className={`border-2 border-dashed rounded-[28px] p-8 sm:p-10 text-center transition-all cursor-pointer select-none ${
              isDragOver
                ? "border-[#6c63ff] bg-[#f1effe]/60 scale-[0.99]"
                : "border-[#cbd5e1] bg-white hover:border-[#6c63ff] hover:bg-[#f1effe]/25 shadow-2xs"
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
              <div className="w-14 h-14 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center group-hover:scale-110 transition-transform">
                <UploadCloud className="w-7 h-7" strokeWidth={1.8} />
              </div>

              <div>
                <p className="text-[#18181b] font-bold text-base">
                  Arraste e solte seus arquivos aqui, ou{" "}
                  <span className="text-[#6c63ff] underline">procure no seu PC</span>
                </p>
                <p className="text-xs text-[#64748b] mt-1">
                  Suporta PDF, DOCX, PNG e JPG com categorização instantânea (até 25 MB).
                </p>
              </div>
            </div>
          </div>

          {/* Grid de Documentos Armazenados */}
          {filteredDocuments.length === 0 ? (
            <div className="rounded-[28px] p-12 bg-white border border-[#eef0f6] text-center shadow-sm">
              <FolderOpen className="w-10 h-10 text-[#94a3b8] mx-auto mb-3" strokeWidth={1.5} />
              <h3 className="text-[#18181b] font-bold text-lg">Nenhum documento encontrado</h3>
              <p className="text-xs text-[#64748b] mt-1 max-w-sm mx-auto">
                Não há arquivos nesta categoria ou com este termo de busca. Experimente soltar um novo arquivo acima.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDocuments.map((doc) => {
                const badge = getFormatBadge(doc.fileType);
                const IconComponent = badge.icon;
                const fileUrl = docUrls[doc.id] || doc.url;
                const isDocSel = selectedDocIds.includes(doc.id);

                return (
                  <div
                    key={doc.id}
                    className={`bg-white rounded-[22px] border overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-md transition-all group relative ${
                      isDocSel
                        ? "border-[#6c63ff] ring-2 ring-[#6c63ff]/25"
                        : "border-[#eef0f6] hover:border-[#6c63ff]/40"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleDocSelection(doc.id);
                      }}
                      title={isDocSel ? "Desmarcar" : "Selecionar"}
                      className={`absolute top-3 right-3 z-20 w-6 h-6 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                        isDocSel
                          ? "bg-[#6c63ff] border-[#6c63ff] text-white shadow-sm"
                          : selectedDocIds.length > 0
                          ? "bg-white/95 border-[#cbd5e1] text-transparent hover:border-[#6c63ff]"
                          : "hidden group-hover:flex bg-white/95 border-[#cbd5e1] text-transparent hover:border-[#6c63ff]"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                    </button>
                    {/* Inline Preview Banner (estilo WhatsApp) */}
                    <div
                      onClick={() => setPreviewDoc(doc)}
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

                      {/* Format Pill Top-Left */}
                      <span
                        className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow-xs ${badge.bg}`}
                      >
                        {badge.label}
                      </span>

                      {/* Delete Button Top-Right */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmDoc(doc);
                        }}
                        title="Excluir arquivo"
                        className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/90 backdrop-blur-xs hover:bg-red-50 hover:text-red-500 text-[#64748b] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                      </button>
                    </div>

                    {/* Card Body + Footer */}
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
                              onClick={() => setPreviewDoc(doc)}
                            >
                              {doc.name}
                            </h4>
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#f4f5f9] text-[#475569]">
                                {doc.clientName}
                              </span>
                              <span className="text-[11px] text-[#94a3b8] font-medium">
                                • {doc.uploadedAt}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Metadata & Pill Actions */}
                      <div className="pt-3.5 mt-3 border-t border-[#eef0f6] flex items-center justify-between gap-2">
                        <span className="text-xs text-[#64748b] font-semibold">
                          {doc.size}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setVersionModalDoc(doc)}
                            title="Histórico de versões e backup"
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#ece8fd] text-xs font-semibold text-[#475569] hover:text-[#6c63ff] transition-all cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" strokeWidth={1.8} />
                            <span>Versões</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-semibold text-[#18181b] transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.8} />
                            <span>Ver</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadDoc(doc)}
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
      )}

      {/* ---------------------------------------------------- */}
      {/* EIXO 2: CENTRAL DE SOPs (SPLIT-SCREEN)               */}
      {/* ---------------------------------------------------- */}
      {activeTab === "sops" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Coluna Esquerda (Lista de Processos) */}
          <div className="lg:col-span-4 xl:col-span-4 space-y-4">
            <Button
              variant="primary"
              size="md"
              className="w-full justify-center"
              onClick={() => {
                setSopToEdit(null);
                setIsSopModalOpen(true);
              }}
              icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
            >
              Novo SOP
            </Button>

            {/* SOP Search Filter */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#8b89a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Filtrar processos..."
                value={sopSearch}
                onChange={(e) => setSopSearch(e.target.value)}
                className="w-full bg-[#f1effe] border border-[#e5e0fe] focus:bg-white focus:border-[#6c63ff] rounded-full pl-9 pr-4 py-2 text-xs sm:text-sm text-[#18181b] placeholder-[#8b89a6] outline-none transition-all"
              />
            </div>

            {/* Collapsible Categories List */}
            <div className="bg-white border border-[#eef0f6] rounded-[28px] p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between px-1 pb-1 border-b border-[#eef0f6]">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#94a3b8]">
                  Listas de SOPs
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingList((prev) => !prev)}
                  className="text-xs font-bold text-[#6c63ff] hover:text-[#5a52e0] flex items-center gap-1 px-2.5 py-1 rounded-full hover:bg-[#f1effe] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nova lista</span>
                </button>
              </div>

              {isAddingList && (
                <form
                  onSubmit={handleCreateCategory}
                  className="flex items-center gap-2 px-1 pt-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newListName}
                    onChange={(e) => setNewListName(e.target.value)}
                    placeholder="Nome da nova lista..."
                    className="flex-1 min-w-0 bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-3.5 py-1.5 text-xs text-[#18181b] outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Criar
                  </button>
                </form>
              )}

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
                    <div className="flex items-center gap-1 group/cat">
                      <button
                        type="button"
                        onClick={() => toggleCategoryCollapse(category.id)}
                        className="flex-1 flex items-center justify-between px-3 py-2 rounded-full hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer group min-w-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-[#64748b] shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#64748b] shrink-0" />
                          )}
                          <span className="text-xs font-extrabold uppercase tracking-wider text-[#18181b] group-hover:text-[#6c63ff] transition-colors truncate">
                            {category.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold text-[#64748b] px-2 py-0.5 rounded-full bg-[#f4f5f9] shrink-0">
                          {categorySops.length}
                        </span>
                      </button>

                      {categories.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(category, categorySops.length)}
                          title="Excluir lista"
                          className="opacity-0 group-hover/cat:opacity-100 w-6 h-6 rounded-full hover:bg-red-50 text-[#94a3b8] hover:text-red-500 flex items-center justify-center transition-all cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* SOP Items under this category */}
                    {!isCollapsed && (
                      <div className="space-y-1 pl-3 pr-1">
                        {categorySops.length === 0 ? (
                          <p className="text-[11px] text-[#94a3b8] italic py-1 pl-3">
                            Nenhum processo cadastrado.
                          </p>
                        ) : (
                          categorySops.map((sop) => {
                            const isSelected = activeSop?.id === sop.id;
                            const isSopChecked = selectedSopIds.includes(sop.id);
                            const doneCount = sop.steps.filter((s) => s.completed).length;

                            return (
                              <div
                                key={sop.id}
                                onClick={() => setSelectedSopId(sop.id)}
                                className={`group/sop w-full text-left p-3 rounded-[20px] transition-all cursor-pointer flex items-start gap-2.5 ${
                                  isSopChecked
                                    ? "bg-[#ece8fd] border border-[#6c63ff]/40 shadow-2xs"
                                    : isSelected
                                    ? "bg-[#f1effe] border border-[#6c63ff]/30 shadow-2xs"
                                    : "hover:bg-[#f8f9fc] border border-transparent"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSopSelection(sop.id);
                                  }}
                                  title={isSopChecked ? "Desmarcar" : "Selecionar"}
                                  className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                                    isSopChecked
                                      ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                                      : selectedSopIds.length > 0
                                      ? "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                                      : "hidden group-hover/sop:flex border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                                  }`}
                                >
                                  <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                                </button>
                                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <span
                                    className={`text-xs sm:text-[13px] font-bold leading-snug ${
                                      isSelected ? "text-[#6c63ff]" : "text-[#18181b]"
                                    }`}
                                  >
                                    {sop.title}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between text-[11px] text-[#64748b] pt-0.5">
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-[#94a3b8]" />
                                    <span>{sop.estimatedTime}</span>
                                  </span>

                                  <span className="text-[10px] font-semibold text-[#64748b]">
                                    {doneCount}/{sop.steps.length} passos
                                  </span>
                                </div>
                                </div>
                              </div>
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

          {/* Coluna Direita (Visualizador / Editor do Processo) */}
          <div className="lg:col-span-8 xl:col-span-8">
            {!activeSop ? (
              <div className="bg-white border border-[#eef0f6] rounded-[28px] p-12 text-center shadow-sm">
                <ClipboardList className="w-12 h-12 text-[#94a3b8] mx-auto mb-3" strokeWidth={1.5} />
                <h3 className="text-[#18181b] font-bold text-lg">Selecione um Procedimento</h3>
                <p className="text-xs text-[#64748b] mt-1">
                  Escolha um SOP na coluna ao lado para visualizar a lista de passos ou criar um novo.
                </p>
              </div>
            ) : (
              <div className="bg-white border border-[#eef0f6] rounded-[28px] p-6 sm:p-9 space-y-7 shadow-sm">
                {/* SOP Top Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#eef0f6]">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold tracking-tight ${getTagClasses(
                          activeSop.tagColor
                        )}`}
                      >
                        {activeSop.areaTag}
                      </span>

                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f4f5f9] text-[#475569] text-xs font-semibold border border-[#eef0f6]">
                        <Clock className="w-3.5 h-3.5 text-[#64748b]" />
                        <span>{activeSop.estimatedTime}</span>
                      </span>

                      <span className="text-xs text-[#94a3b8] font-medium">
                        Revisado em {activeSop.updatedAt}
                      </span>
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181b] tracking-tight leading-snug">
                      {activeSop.title}
                    </h2>
                  </div>

                  {/* Header Actions: Print, Duplicate, Edit */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportSopPdf(activeSop)}
                      title="Exportar ou Imprimir em PDF"
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-semibold text-[#18181b] transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" strokeWidth={1.8} />
                      <span className="hidden sm:inline">Exportar PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicateSop(activeSop)}
                      title="Duplicar este procedimento"
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-semibold text-[#18181b] transition-all cursor-pointer"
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
                      className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#18181b] flex items-center justify-center transition-all cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" strokeWidth={1.8} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteSop(activeSop.id)}
                      title="Excluir este procedimento"
                      className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-red-50 hover:text-red-500 text-[#64748b] flex items-center justify-center transition-all cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>

                {/* Description */}
                <p className="text-sm sm:text-[14.5px] text-[#334155] leading-relaxed">
                  {activeSop.description}
                </p>

                {/* Bloco de texto de aviso/atenção em destaque pastel */}
                {activeSop.alertNote && (
                  <div className="bg-[#ffe9a8]/50 border border-[#fde08d] rounded-[20px] p-4 sm:p-5 flex items-start gap-3.5 text-[#78350f]">
                    <AlertTriangle className="w-5 h-5 text-[#b45309] shrink-0 mt-0.5" strokeWidth={2} />
                    <div>
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#92400e]">
                        Atenção & Ponto Crítico
                      </h4>
                      <p className="text-xs sm:text-[13.5px] text-[#78350f] font-medium mt-0.5 leading-relaxed">
                        {activeSop.alertNote}
                      </p>
                    </div>
                  </div>
                )}

                {/* Checklists Interativos em Tempo Real */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-[#18181b] tracking-tight">
                        Checklist de Execução
                      </h3>
                      <p className="text-xs text-[#64748b] mt-0.5">
                        Marque as etapas conforme executa o procedimento em tempo real.
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-extrabold text-[#6c63ff]">
                        {progressPercent}% concluído
                      </span>
                      {completedStepsCount > 0 && (
                        <button
                          type="button"
                          onClick={handleResetChecklist}
                          className="text-xs text-[#64748b] hover:text-[#18181b] underline cursor-pointer font-semibold"
                        >
                          Limpar
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Dynamic Progress Bar */}
                  <div className="w-full h-2 bg-[#f1effe] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#6c63ff] transition-all duration-300"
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
                              ? "bg-[#f8f9fc] border-[#eef0f6] opacity-75"
                              : "bg-white border-[#eef0f6] hover:border-[#6c63ff]/40 shadow-2xs"
                          }`}
                        >
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                              isDone
                                ? "bg-[#d8f3e5] text-[#14532d]"
                                : "border border-[#cbd5e1] hover:border-[#6c63ff]"
                            }`}
                          >
                            {isDone && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
                          </div>

                          <div className="flex-1">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#94a3b8] mr-2">
                              Passo 0{index + 1}
                            </span>
                            <span
                              className={`text-xs sm:text-[14px] leading-relaxed ${
                                isDone
                                  ? "line-through text-[#94a3b8]"
                                  : "text-[#18181b] font-semibold"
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
      {previewDoc && (() => {
        const previewUrl = docUrls[previewDoc.id] || previewDoc.url;
        const badge = getFormatBadge(previewDoc.fileType);
        const BadgeIcon = badge.icon;

        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none">
            <div
              className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
              onClick={() => setPreviewDoc(null)}
            />

            <div className="relative w-[calc(100vw-24px)] max-w-4xl max-h-[90dvh] flex flex-col bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-7 shadow-2xl z-10 animate-scale-in space-y-5 text-[#18181b]">
              <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6] shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-full ${badge.bg} flex items-center justify-center shrink-0`}
                  >
                    <BadgeIcon className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-[#18181b] tracking-tight truncate">
                      {previewDoc.name}
                    </h3>
                    <p className="text-xs text-[#64748b]">
                      {previewDoc.clientName} • {previewDoc.size} • {previewDoc.uploadedAt}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-auto">
                {previewUrl && previewDoc.fileType === "image" ? (
                  <div className="rounded-[20px] bg-[#f8f9fc] border border-[#eef0f6] p-3 flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt={previewDoc.name}
                      className="max-h-[60vh] w-auto rounded-xl object-contain"
                    />
                  </div>
                ) : previewUrl && previewDoc.fileType === "pdf" ? (
                  <iframe
                    src={previewUrl}
                    title={previewDoc.name}
                    className="w-full h-[60vh] rounded-[20px] border border-[#eef0f6] bg-[#f8f9fc]"
                  />
                ) : (
                  <div className="p-8 rounded-[20px] bg-[#f8f9fc] border border-[#eef0f6] text-center space-y-3">
                    <div
                      className={`w-14 h-14 rounded-2xl ${badge.bg} flex items-center justify-center mx-auto`}
                    >
                      <BadgeIcon className="w-7 h-7" strokeWidth={1.8} />
                    </div>
                    <p className="text-sm font-bold text-[#18181b] break-all">
                      {previewDoc.name}
                    </p>
                    <p className="text-xs text-[#64748b] max-w-md mx-auto">
                      {previewUrl
                        ? "Este formato não possui visualização direta no navegador. Clique em Baixar arquivo para abrir."
                        : "Este item é um exemplo sem arquivo anexado. Envie o arquivo real para visualizar e baixar."}
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPreviewDoc(null)}
                >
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
                  onClick={() => handleDownloadDoc(previewDoc)}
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
      {deleteConfirmDoc && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 select-none">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
            onClick={() => setDeleteConfirmDoc(null)}
          />
          <div className="relative w-full max-w-sm bg-white border border-[#eef0f6] rounded-[26px] p-6 shadow-2xl z-10 animate-scale-in text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#18181b]">Tem certeza?</h3>
              <p className="text-xs text-[#64748b] break-words">
                Deseja excluir <span className="font-semibold text-[#18181b]">{deleteConfirmDoc.name}</span>? Esta ação não pode ser desfeita.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDeleteConfirmDoc(null)}
              >
                Não
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="!bg-red-500 hover:!bg-red-600"
                onClick={confirmDeleteDoc}
              >
                Sim, excluir
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {docToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#18181b] text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl border border-white/10">
          {docToast}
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

      {activeTab === "files" && (
        <BulkActionBar
          selectedCount={selectedDocIds.length}
          totalCount={filteredDocuments.length}
          onSelectAll={() => setSelectedDocIds(filteredDocuments.map((d) => d.id))}
          onClear={() => setSelectedDocIds([])}
        >
          {(
            [
              { id: "contracts_signed", label: "Contratos" },
              { id: "drafts", label: "Rascunhos" },
              { id: "receipts", label: "Comprovantes" },
              { id: "assets", label: "Assets" },
            ] as { id: StoredDocument["category"]; label: string }[]
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleBulkMoveDocs(cat.id)}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {cat.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBulkDeleteDocs}
            className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir</span>
          </button>
        </BulkActionBar>
      )}

      {activeTab === "sops" && (
        <BulkActionBar
          selectedCount={selectedSopIds.length}
          totalCount={sops.length}
          onSelectAll={() => setSelectedSopIds(sops.map((s) => s.id))}
          onClear={() => setSelectedSopIds([])}
        >
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleBulkMoveSops(cat.id)}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {cat.title}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBulkDeleteSops}
            className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir</span>
          </button>
        </BulkActionBar>
      )}
    </div>
  );
}
