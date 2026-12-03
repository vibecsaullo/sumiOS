"use client";

import React, { useState } from "react";
import { X, Upload, CheckCircle2, AlertTriangle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ImportClientsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type TargetField =
  | ""
  | "name"
  | "contact"
  | "phone"
  | "email"
  | "segment"
  | "document"
  | "originChannel"
  | "tags"
  | "ownerName";

const FIELD_OPTIONS: { value: TargetField; label: string }[] = [
  { value: "", label: "Ignorar coluna" },
  { value: "name", label: "Nome / Empresa *" },
  { value: "contact", label: "Contato principal" },
  { value: "phone", label: "Telefone / WhatsApp" },
  { value: "email", label: "E-mail" },
  { value: "document", label: "CPF / CNPJ" },
  { value: "segment", label: "Empresa / Segmento" },
  { value: "originChannel", label: "Canal de Origem" },
  { value: "tags", label: "Tags (separadas por vírgula)" },
  { value: "ownerName", label: "Responsável" },
];

function guessMapping(header: string): TargetField {
  const h = header.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (h.includes("nome") || h.includes("name") || h.includes("cliente")) return "name";
  if (h.includes("tel") || h.includes("whats") || h.includes("cel") || h.includes("phone")) return "phone";
  if (h.includes("mail")) return "email";
  if (h.includes("cpf") || h.includes("cnpj") || h.includes("doc")) return "document";
  if (h.includes("empresa") || h.includes("segment")) return "segment";
  if (h.includes("orig") || h.includes("canal") || h.includes("source")) return "originChannel";
  if (h.includes("tag")) return "tags";
  if (h.includes("resp") || h.includes("owner") || h.includes("dono")) return "ownerName";
  return "";
}

function parseCsvText(text: string): { headers: string[]; rows: string[][] } {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const first = lines[0];
  const delim = (first.match(/;/g)?.length || 0) >= (first.match(/,/g)?.length || 0) ? ";" : ",";
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  return {
    headers: splitLine(lines[0]),
    rows: lines.slice(1).map(splitLine),
  };
}

export const ImportClientsModal: React.FC<ImportClientsModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<number, TargetField>>({});
  const [duplicatePolicy, setDuplicatePolicy] = useState<"ignore" | "enrich" | "update">("ignore");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    updated: number;
    ignored: number;
    errors: { rowIndex: number; name: string; reason: string }[];
  } | null>(null);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buffer);
    if (text.includes("")) {
      text = new TextDecoder("iso-8859-1").decode(buffer);
    }
    const parsed = parseCsvText(text);
    setHeaders(parsed.headers);
    setRawRows(parsed.rows);
    const autoMap: Record<number, TargetField> = {};
    parsed.headers.forEach((h, idx) => {
      autoMap[idx] = guessMapping(h);
    });
    setMapping(autoMap);
    setStep(2);
    e.target.value = "";
  };

  const mappedObjects = rawRows.map((cells, idx) => {
    const obj: Record<string, any> = { _rowIndex: idx + 2 };
    Object.entries(mapping).forEach(([colIdx, field]) => {
      if (!field) return;
      const val = cells[Number(colIdx)] || "";
      if (field === "tags") {
        obj.tags = val.split(",").map((s) => s.trim()).filter(Boolean);
      } else {
        obj[field] = val;
      }
    });
    return obj;
  });

  const validPreviewCount = mappedObjects.filter((r) => String(r.name || "").trim().length > 0).length;
  const invalidPreviewCount = mappedObjects.length - validPreviewCount;

  const runChunkedImport = async () => {
    setImporting(true);
    let totalImported = 0;
    let totalUpdated = 0;
    let totalIgnored = 0;
    const allErrors: { rowIndex: number; name: string; reason: string }[] = [];

    try {
      const chunkSize = 50;
      for (let i = 0; i < mappedObjects.length; i += chunkSize) {
        const chunk = mappedObjects.slice(i, i + chunkSize);
        const res = await fetch("/api/clientes/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: chunk, duplicatePolicy }),
        });
        const data = await res.json();
        totalImported += data.imported || 0;
        totalUpdated += data.updated || 0;
        totalIgnored += data.ignored || 0;
        if (Array.isArray(data.errors)) allErrors.push(...data.errors);
      }
      setResult({
        imported: totalImported,
        updated: totalUpdated,
        ignored: totalIgnored,
        errors: allErrors,
      });
      setStep(4);
      onSuccess();
    } finally {
      setImporting(false);
    }
  };

  const downloadErrorsCsv = () => {
    if (!result || result.errors.length === 0) return;
    const lines = [
      '"Linha";"Nome";"Motivo"',
      ...result.errors.map(
        (er) => `"${er.rowIndex}";"${er.name.replace(/"/g, '""')}";"${er.reason.replace(/"/g, '""')}"`
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "erros-importacao-clientes.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-white border border-[#eef0f6] rounded-[28px] p-6 shadow-2xl z-10 space-y-5 text-[#18181b]">
        <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-lg font-extrabold">Importar Clientes (Passo {step}/4)</h3>
            <p className="text-xs text-[#64748b]">
              Upload CSV (vírgula ou ponto-e-vírgula, UTF-8 / ISO-8859-1) com normalização canônica.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#f4f5f9] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 1 && (
          <label className="flex flex-col items-center justify-center p-10 border-2 border-dashed border-[#cbd5e1] hover:border-[#6c63ff] rounded-[24px] bg-[#f8f9fc] cursor-pointer space-y-2 text-center">
            <Upload className="w-8 h-8 text-[#6c63ff]" />
            <span className="text-sm font-bold">Clique para selecionar um arquivo .csv</span>
            <span className="text-xs text-[#64748b]">Detecção automática de delimitador e encoding</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
          </label>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-xs font-bold text-[#64748b]">
              Mapeamento de Colunas ({rawRows.length} linhas detectadas):
            </p>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {headers.map((h, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 bg-[#f8f9fc] p-2.5 rounded-xl border border-[#eef0f6]">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{h}</p>
                    <p className="text-[11px] text-[#64748b] truncate">Ex: {rawRows[0]?.[idx] || "—"}</p>
                  </div>
                  <select
                    value={mapping[idx] || ""}
                    onChange={(e) => setMapping((m) => ({ ...m, [idx]: e.target.value as TargetField }))}
                    className="px-3 py-1.5 rounded-full bg-white border border-[#eef0f6] text-xs font-semibold outline-none"
                  >
                    {FIELD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setStep(1)}>Voltar</Button>
              <Button variant="primary" onClick={() => setStep(3)}>Continuar</Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-[#d8f3e5] text-[#14532d] font-bold">
                Válidos para processar: {validPreviewCount}
              </div>
              <div className="p-3 rounded-2xl bg-[#ffe9a8] text-[#78350f] font-bold">
                Sem nome (serão rejeitados): {invalidPreviewCount}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-[#64748b] uppercase">Política de Duplicidade</p>
              {(
                [
                  ["ignore", "Ignorar duplicados (Padrão seguro)", "Mantém o cadastro existente intacto."],
                  ["enrich", "Enriquecer existentes", "Preenche apenas campos vazios no cadastro atual."],
                  ["update", "Atualizar existentes", "Sobrescreve campos mapeados mantendo histórico e ID."],
                ] as const
              ).map(([val, title, desc]) => (
                <label
                  key={val}
                  className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer ${
                    duplicatePolicy === val ? "border-[#6c63ff] bg-[#f1effe]/50" : "border-[#eef0f6]"
                  }`}
                >
                  <input
                    type="radio"
                    checked={duplicatePolicy === val}
                    onChange={() => setDuplicatePolicy(val)}
                    className="mt-0.5 accent-[#6c63ff]"
                  />
                  <div>
                    <p className="text-xs font-bold">{title}</p>
                    <p className="text-[11px] text-[#64748b]">{desc}</p>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setStep(2)}>Voltar</Button>
              <Button
                variant="primary"
                disabled={importing}
                onClick={runChunkedImport}
                icon={importing ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
              >
                {importing ? "Importando em lotes..." : "Confirmar Importação"}
              </Button>
            </div>
          </div>
        )}

        {step === 4 && result && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
              <div className="p-3 rounded-2xl bg-[#d8f3e5] text-[#14532d] font-extrabold">
                Importados: {result.imported}
              </div>
              <div className="p-3 rounded-2xl bg-[#ece8fd] text-[#4c1d95] font-extrabold">
                Atualizados: {result.updated}
              </div>
              <div className="p-3 rounded-2xl bg-[#f4f5f9] text-[#475569] font-extrabold">
                Ignorados: {result.ignored}
              </div>
              <div className="p-3 rounded-2xl bg-[#ffdcd5] text-[#991b1b] font-extrabold">
                Erros: {result.errors.length}
              </div>
            </div>

            {result.errors.length > 0 && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-red-800 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{result.errors.length} linha(s) falharam na validação.</span>
                </div>
                <Button variant="ghost" size="sm" onClick={downloadErrorsCsv} icon={<Download className="w-3.5 h-3.5" />}>
                  Baixar CSV de erros
                </Button>
              </div>
            )}

            {result.errors.length === 0 && (
              <div className="p-3 rounded-2xl bg-[#d8f3e5] text-[#14532d] text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>Importação concluída sem erros!</span>
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="primary" onClick={onClose}>Concluir</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
