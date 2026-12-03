"use client";

import React from "react";
import Link from "next/link";
import {
  MessageCircle,
  Mail,
  CheckSquare,
  AlertCircle,
  Clock,
  ArrowUpRight,
  CheckCircle2,
} from "lucide-react";

interface AttentionBoxProps {
  whatsapp: {
    unreadChatsCount: number;
    oldestChat: { id: string; name: string; waitMinutes: number } | null;
  };
  email: {
    unreadInboxCount: number;
    followUpDueCount: number;
    snoozeWokenCount: number;
  };
  tasks: Array<{
    id: string;
    projectId: string;
    title: string;
    dueAt: string | null;
    isOverdue: boolean;
  }>;
  loading?: boolean;
}

function formatWaitLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export const AttentionBox: React.FC<AttentionBoxProps> = ({
  whatsapp,
  email,
  tasks,
  loading,
}) => {
  const totalAttention =
    whatsapp.unreadChatsCount +
    email.unreadInboxCount +
    email.followUpDueCount +
    email.snoozeWokenCount +
    tasks.length;

  return (
    <section className="rounded-[28px] bg-white/95 backdrop-blur-sm border border-[#eef0f6] p-5 sm:p-6 shadow-[0_8px_30px_rgba(24,24,27,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#18181b] tracking-tight">
              Caixa de Atenção
            </h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                totalAttention > 0
                  ? "bg-[#ffdcd5] text-[#991b1b]"
                  : "bg-[#d8f3e5] text-[#14532d]"
              }`}
            >
              {totalAttention > 0
                ? `${totalAttention} pendência(s) hoje`
                : "Tudo em dia"}
            </span>
          </div>
          <p className="text-xs text-[#64748b] font-medium mt-0.5">
            O que exige resposta ou execução imediata
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-[22px] bg-[#f4f5f9] animate-pulse" />
          ))}
        </div>
      ) : totalAttention === 0 ? (
        <div className="rounded-[22px] bg-[#f8f9fc] border border-dashed border-[#d8dce8] p-6 text-center">
          <CheckCircle2 className="w-7 h-7 text-[#16a34a] mx-auto mb-2" />
          <p className="text-sm font-bold text-[#18181b]">
            Tudo em dia! Nenhuma pendência urgente.
          </p>
          <p className="text-xs text-[#64748b] mt-0.5">
            WhatsApp, E-mail e Tarefas de hoje estão zerados.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. WhatsApp aguardando resposta */}
          <Link
            href="/whatsapp"
            className="group rounded-[22px] bg-[#f8f9fc] hover:bg-white border border-[#eef0f6] hover:border-[#16a34a]/40 p-4 flex flex-col justify-between transition-all"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[#d8f3e5] text-[#14532d] flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-[#18181b]">WhatsApp</h3>
                  <p className="text-[11px] text-[#64748b] font-medium">
                    Aguardando resposta
                  </p>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-[#94a3b8] group-hover:text-[#18181b]" />
            </div>

            <div className="mt-4">
              <p className="text-2xl font-extrabold text-[#18181b] tabular-nums">
                {whatsapp.unreadChatsCount}
              </p>
              {whatsapp.oldestChat ? (
                <p className="text-[11px] font-semibold text-[#b45309] mt-1 flex items-center gap-1 truncate">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    Mais antiga: {whatsapp.oldestChat.name} ({formatWaitLabel(whatsapp.oldestChat.waitMinutes)})
                  </span>
                </p>
              ) : (
                <p className="text-[11px] text-[#64748b] mt-1">Nenhuma conversa não lida</p>
              )}
            </div>
          </Link>

          {/* 2. E-mails pendentes */}
          <Link
            href="/email"
            className="group rounded-[22px] bg-[#f8f9fc] hover:bg-white border border-[#eef0f6] hover:border-[#6c63ff]/40 p-4 flex flex-col justify-between transition-all"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-[#18181b]">E-mail</h3>
                  <p className="text-[11px] text-[#64748b] font-medium">
                    Caixa de entrada & alertas
                  </p>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-[#94a3b8] group-hover:text-[#18181b]" />
            </div>

            <div className="mt-4 space-y-1.5">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-[#18181b] tabular-nums">
                  {email.unreadInboxCount}
                </span>
                <span className="text-xs font-semibold text-[#64748b]">não lido(s)</span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-bold">
                {email.followUpDueCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#ffe9a8] text-[#78350f]">
                    {email.followUpDueCount} sem resposta
                  </span>
                )}
                {email.snoozeWokenCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff]">
                    {email.snoozeWokenCount} snooze hoje
                  </span>
                )}
              </div>
            </div>
          </Link>

          {/* 3. Follow-ups e Tarefas */}
          <div className="rounded-[22px] bg-[#f8f9fc] border border-[#eef0f6] p-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[#ffe9a8] text-[#78350f] flex items-center justify-center shrink-0">
                  <CheckSquare className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-[#18181b]">
                    Tarefas & Follow-ups
                  </h3>
                  <p className="text-[11px] text-[#64748b] font-medium">
                    Atrasadas ou vencendo hoje
                  </p>
                </div>
              </div>
              <Link
                href="/estudio"
                className="text-[11px] font-bold text-[#6c63ff] hover:underline shrink-0"
              >
                Abrir
              </Link>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-[#64748b] mt-2">Nenhuma tarefa vencendo hoje.</p>
            ) : (
              <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                {tasks.slice(0, 4).map((t) => (
                  <Link
                    key={t.id}
                    href="/estudio"
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#eef0f6] hover:border-[#6c63ff]/40 text-xs"
                  >
                    <span className="font-semibold text-[#18181b] truncate">{t.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 flex items-center gap-1 ${
                        t.isOverdue
                          ? "bg-[#ffdcd5] text-[#991b1b]"
                          : "bg-[#ffe9a8] text-[#78350f]"
                      }`}
                    >
                      {t.isOverdue && <AlertCircle className="w-2.5 h-2.5" />}
                      {t.isOverdue ? "Atrasada" : "Hoje"}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
