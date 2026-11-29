"use client";

import React, { useState } from "react";
import { X, Send, Copy, Check, MessageSquare, FileText, Link as LinkIcon, DollarSign } from "lucide-react";
import { Button } from "@/components/ui/button";

interface SendClientModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SendClientModal: React.FC<SendClientModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedItem(id);
    setTimeout(() => setCopiedItem(null), 2500);
  };

  const links = [
    {
      id: "proposta",
      title: "Página de Proposta Interativa",
      desc: "Link com escopo, cronograma, investimento e botão de aceite.",
      icon: FileText,
      link: "https://sumios.app/p/proposta-design-saullo",
    },
    {
      id: "briefing",
      title: "Formulário de Briefing",
      desc: "Perguntas essenciais antes de iniciar o desenvolvimento.",
      icon: LinkIcon,
      link: "https://sumios.app/f/briefing-alinhamento-inicial",
    },
    {
      id: "pagamento",
      title: "Link de Pagamento (Entrada 50%)",
      desc: "Checkout Pix ou Cartão com confirmação automática.",
      icon: DollarSign,
      link: "https://sumios.app/pay/sinal-projeto-studio",
    },
  ];

  const whatsappMessage = `Olá! Tudo bem? Segue o link com a proposta e o alinhamento do nosso projeto: https://sumios.app/p/proposta-design-saullo . Qualquer dúvida estou à disposição!`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-lg max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
              <Send className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                Enviar para o cliente
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Compartilhe proposta, briefing ou link de pagamento sem atrito.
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

        {/* Links List */}
        <div className="space-y-3 py-4">
          {links.map((item) => {
            const Icon = item.icon;
            const isCopied = copiedItem === item.id;
            return (
              <div
                key={item.id}
                className="p-4 rounded-[22px] bg-[#f8f9fc] border border-[#eef0f6] flex items-center justify-between gap-3 group hover:border-[#6c63ff]/40 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-white border border-[#eef0f6] flex items-center justify-center text-[#6c63ff] shrink-0 shadow-2xs">
                    <Icon className="w-4 h-4" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-[13.5px] font-bold text-[#18181b] truncate">
                      {item.title}
                    </h4>
                    <p className="text-[11.5px] text-[#64748b] truncate mt-0.5">
                      {item.desc}
                    </p>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => copyToClipboard(item.link, item.id)}
                  className="shrink-0 text-xs px-3 py-1.5"
                  icon={
                    isCopied ? (
                      <Check className="w-3.5 h-3.5 text-[#16a34a]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )
                  }
                >
                  {isCopied ? "Copiado!" : "Copiar"}
                </Button>
              </div>
            );
          })}
        </div>

        {/* WhatsApp Quick Action */}
        <div className="pt-2">
          <Button
            variant="mint"
            className="w-full justify-center text-xs py-3 font-bold"
            icon={<MessageSquare className="w-4 h-4 text-[#14532d]" />}
            onClick={() => copyToClipboard(whatsappMessage, "whatsapp")}
          >
            {copiedItem === "whatsapp"
              ? "Mensagem copiada para o WhatsApp!"
              : "Copiar mensagem pronta para WhatsApp"}
          </Button>
        </div>

        {/* Footer */}
        <div className="pt-4 mt-4 border-t border-[#eef0f6] flex items-center justify-end">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
};
