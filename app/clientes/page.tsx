"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DarkCard } from "@/components/ui/dark-card";
import { PastelCard } from "@/components/ui/pastel-card";

export default function ClientesPage() {
  const [search, setSearch] = useState("");

  const clients = [
    {
      id: "c1",
      name: "Studio Nova",
      contact: "Lucas Albuquerque",
      email: "lucas@studionova.design",
      phone: "+55 (11) 98765-4321",
      activeProjects: 1,
      totalBilled: "R$ 4.500",
      status: "Ativo",
    },
    {
      id: "c2",
      name: "VibeCoder Lab",
      contact: "Saullo Developer",
      email: "contact@vibecoder.io",
      phone: "+55 (21) 99887-1122",
      activeProjects: 1,
      totalBilled: "R$ 7.200",
      status: "Ativo",
    },
  ];

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            CADASTRO & CRM
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Clientes
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
            Empresas, contatos e histórico de relacionamento em um lugar só.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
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
          value={clients.length.toString()}
          footerText="2 com projetos ativos"
        />

        <PastelCard
          variant="ice"
          label="Valor em Contratos"
          value="R$ 11.700"
          footerText="Faturamento acumulado"
        />

        <PastelCard
          variant="lavender"
          label="NPS & Retenção"
          value="100%"
          footerText="Clientes satisfeitos"
        />
      </section>

      {/* Search and Filter */}
      <div className="flex items-center justify-between gap-4">
        <div className="w-full sm:w-72">
          <Input
            isSearch
            placeholder="Buscar por cliente ou e-mail"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Clients Table / Cards List */}
      <DarkCard variant="container" className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-[13.5px]">
            <thead className="bg-[#f8f9fc] text-[#64748b] font-bold uppercase text-[11px] tracking-wider border-b border-[#eef0f6]">
              <tr>
                <th className="px-6 py-4">Cliente / Empresa</th>
                <th className="px-6 py-4">Contato Principal</th>
                <th className="px-6 py-4">Projetos Ativos</th>
                <th className="px-6 py-4">Faturamento</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef0f6]">
              {clients.map((c) => (
                <tr
                  key={c.id}
                  className="hover:bg-[#f8f9fc] transition-colors"
                >
                  <td className="px-6 py-4 font-bold text-[#18181b]">
                    {c.name}
                  </td>
                  <td className="px-6 py-4 text-[#475569]">
                    <div className="font-semibold">{c.contact}</div>
                    <div className="text-[11px] text-[#64748b]">{c.email}</div>
                  </td>
                  <td className="px-6 py-4 text-[#18181b] font-medium">
                    {c.activeProjects} projeto
                  </td>
                  <td className="px-6 py-4 font-extrabold text-[#14532d]">
                    <span className="px-2.5 py-1 rounded-full bg-[#d8f3e5]">
                      {c.totalBilled}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#d8f3e5] text-[#14532d]">
                      {c.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button variant="ghost" size="sm">
                      Ver detalhes
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DarkCard>
    </div>
  );
}
