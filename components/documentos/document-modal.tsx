"use client";

import React, { useState } from "react";
import { X, UploadCloud } from "lucide-react";
import { StoredDocument } from "./types";
import { Button } from "@/components/ui/button";

interface DocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (doc: Omit<StoredDocument, "id" | "uploadedAt"> & { file?: File }) => void;
  defaultCategory?: StoredDocument["category"];
}

const CATEGORIES: { id: StoredDocument["category"]; label: string }[] = [
  { id: "contracts_signed", label: "Contratos Assinados" },
  { id: "drafts", label: "Minutas / Rascunhos" },
  { id: "receipts", label: "Comprovantes" },
  { id: "assets", label: "Assets / Imagens" },
];

export const DocumentModal: React.FC<DocumentModalProps> = ({
  isOpen,
  onClose,
  onSave,
  defaultCategory = "contracts_signed",
}) => {
  const [name, setName] = useState("");
  const [clientName, setClientName] = useState("");
  const [category, setCategory] = useState<StoredDocument["category"]>(defaultCategory);
  const [fileType, setFileType] = useState<StoredDocument["fileType"]>("pdf");
  const [size, setSize] = useState("1.8 MB");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  if (!isOpen) return null;

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024 * 1024) {
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setName(file.name);
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (ext === "pdf") setFileType("pdf");
      else if (ext === "doc" || ext === "docx") setFileType("docx");
      else if (["png", "jpg", "jpeg", "svg", "webp"].includes(ext || "")) setFileType("image");
      else setFileType("other");

      setSize(formatFileSize(file.size));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    onSave({
      name: name.trim(),
      clientName: clientName.trim() || "Estúdio Interno",
      category,
      fileType,
      size: size || "1.2 MB",
      file: selectedFile || undefined,
    });

    setName("");
    setClientName("");
    setSelectedFile(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-lg max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center shadow-2xs">
              <UploadCloud className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                Adicionar Arquivo / Contrato
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Faça upload de contratos, minutas ou comprovantes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          {/* File Picker */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Selecionar Arquivo
            </label>
            <input
              type="file"
              onChange={handleFileChange}
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.svg"
              className="block w-full text-xs text-[#64748b] file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-[#f1effe] file:text-[#6c63ff] hover:file:bg-[#e5e0fe] cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Nome do Documento *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Contrato de Prestação de Serviços - Studio Lumina.pdf"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Cliente Vinculado
              </label>
              <input
                type="text"
                placeholder="ex: Studio Lumina"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none transition-all"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} type="button">
              Cancelar
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Salvar documento
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
