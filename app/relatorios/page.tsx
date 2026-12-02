"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3 } from "lucide-react";
import type { Column, Lead } from "@/components/leads/types";
import { CrmReportsView } from "@/components/leads/crm-reports-view";

export default function RelatoriosPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [columns, setColumns] = useState<Column[]>([]);

  useEffect(() => {
    const load = () => {
      try {
        const rawLeads = localStorage.getItem("@sumios:leads-data-v2");
        const rawCols = localStorage.getItem("@sumios:leads-columns-v2");
        if (rawLeads) setLeads(JSON.parse(rawLeads));
        if (rawCols) setColumns(JSON.parse(rawCols));
      } catch {}
    };
    load();
    window.addEventListener("sumios:data-sync", load);
    return () => window.removeEventListener("sumios:data-sync", load);
  }, []);

  return (
    <div className="space-y-6 pb-12 select-none">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            INTELIGÊNCIA COMERCIAL
          </span>
          <h1 className="text-[32px] font-extrabold tracking-[-0.035em] text-[#18181b] leading-tight font-display mt-0.5 flex items-center gap-2.5">
            <BarChart3 className="w-7 h-7 text-[#6c63ff]" />
            <span>Relatórios do CRM</span>
          </h1>
          <p className="text-[#64748b] text-sm font-medium mt-1">
            Resumo mensal consolidado com comparativo automático, funil, equipe e drill-down.
          </p>
        </div>
        <Link
          href="/leads"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-bold text-[#18181b] print:hidden"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar ao Pipeline</span>
        </Link>
      </div>

      <CrmReportsView leads={leads} columns={columns} />
    </div>
  );
}
