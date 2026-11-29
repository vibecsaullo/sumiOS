"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Mail,
  MailOpen,
  Plus,
  Inbox,
  Send,
  Archive,
  ArchiveRestore,
  Search,
  RefreshCw,
  ChevronDown,
  CheckCircle2,
  Paperclip,
  ShieldAlert,
  Trash2,
  UserPlus,
  Star,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  EmailMessage,
  EmailStatusResponse,
  EmailFolder,
  EmailActionType,
} from "@/lib/email/types";
import { ComposeModal } from "@/components/email/compose-modal";
import { EmailViewer } from "@/components/email/email-viewer";

export default function EmailPage() {
  const confirm = useConfirm();
  const [status, setStatus] = useState<EmailStatusResponse>({ connected: false });
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [messages, setMessages] = useState<EmailMessage[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isSyncingSilent, setIsSyncingSilent] = useState(false);
  const [isCachedOffline, setIsCachedOffline] = useState(false);
  const [activeFolder, setActiveFolder] = useState<EmailFolder>("inbox");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEmail, setSelectedEmail] = useState<EmailMessage | null>(null);
  const [loadingEmailBody, setLoadingEmailBody] = useState(false);

  // Multi-account menu states
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [addAccountMenuOpen, setAddAccountMenuOpen] = useState(false);
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [isDisconnectingId, setIsDisconnectingId] = useState<string | null>(null);

  // Compose modal states
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [replyData, setReplyData] = useState<{
    to: string;
    subject: string;
    body: string;
  } | null>(null);

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const activeEmailRef = useRef<string | undefined>(undefined);
  const activeFolderRef = useRef<EmailFolder>("inbox");

  useEffect(() => {
    activeEmailRef.current = status.email;
  }, [status.email]);

  useEffect(() => {
    activeFolderRef.current = activeFolder;
  }, [activeFolder]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
        setAddAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Fetch inbox messages (instant disk cache first + background live sync)
  const fetchInbox = useCallback(
    async (
      emailToFetch = activeEmailRef.current,
      folder: EmailFolder = activeFolderRef.current,
      options?: { silent?: boolean; pageToken?: string }
    ) => {
      const isSilent = Boolean(options?.silent);
      const pageToken = options?.pageToken;

      try {
        const baseParams = new URLSearchParams();
        if (emailToFetch) baseParams.set("email", emailToFetch);
        baseParams.set("folder", folder);

        let showedInstantCache = false;
        const storageKey = `sumios_email_cache_${emailToFetch || "default"}_${folder}`;
        if (!pageToken && !isSilent) {
          try {
            const rawLocal = typeof window !== "undefined" ? sessionStorage.getItem(storageKey) : null;
            if (rawLocal) {
              const parsedLocal = JSON.parse(rawLocal);
              if (Array.isArray(parsedLocal?.messages) && parsedLocal.messages.length > 0) {
                setMessages(parsedLocal.messages);
                setNextPageToken(parsedLocal.nextPageToken || undefined);
                setLoadingMessages(false);
                setIsSyncingSilent(true);
                showedInstantCache = true;
              }
            }
          } catch {}

          if (!showedInstantCache) {
            setLoadingMessages(true);
          }
        } else if (pageToken) {
          setLoadingMore(true);
        } else if (isSilent) {
          setIsSyncingSilent(true);
        }

        if (pageToken) baseParams.set("pageToken", pageToken);
        const res = await fetch(`/api/email/inbox?${baseParams.toString()}`);
        const data = await res.json();

        setIsCachedOffline(Boolean(data.cached));
        setNextPageToken(data.nextPageToken || undefined);

        if (data.messages && Array.isArray(data.messages)) {
          if (pageToken) {
            setMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const appended = data.messages.filter((m: EmailMessage) => !seen.has(m.id));
              return [...prev, ...appended];
            });
          } else {
            setMessages(data.messages);
            try {
              if (typeof window !== "undefined") {
                sessionStorage.setItem(
                  storageKey,
                  JSON.stringify({
                    messages: data.messages,
                    nextPageToken: data.nextPageToken || undefined,
                  })
                );
              }
            } catch {}
          }
        } else if (!pageToken && !isSilent && !showedInstantCache) {
          setMessages([]);
        }
      } catch (err) {
        console.error("Erro ao carregar e-mails:", err);
      } finally {
        setLoadingMessages(false);
        setLoadingMore(false);
        setIsSyncingSilent(false);
      }
    },
    []
  );

  // Fetch connection status on mount
  const checkStatus = useCallback(async () => {
    try {
      setLoadingStatus(true);
      const res = await fetch("/api/auth/email/status");
      const data: EmailStatusResponse = await res.json();
      setStatus(data);

      if (data.connected && data.email) {
        activeEmailRef.current = data.email;
        fetchInbox(data.email, activeFolderRef.current);
      }
    } catch {
      setStatus({ connected: false });
    } finally {
      setLoadingStatus(false);
    }
  }, [fetchInbox]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  // Real-time background sync every 25s + on tab visibilitychange + on internet online
  useEffect(() => {
    if (!status.connected || !status.email) return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchInbox(activeEmailRef.current, activeFolderRef.current, { silent: true });
      }
    }, 25000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchInbox(activeEmailRef.current, activeFolderRef.current, { silent: true });
      }
    };

    const onOnline = () => {
      setIsCachedOffline(false);
      fetchInbox(activeEmailRef.current, activeFolderRef.current, { silent: true });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", onOnline);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onOnline);
    };
  }, [status.connected, status.email, fetchInbox]);

  // Execute Email Action
  const executeEmailAction = useCallback(
    async (
      email: EmailMessage,
      action: EmailActionType,
      closeViewerIfMoved = true,
      e?: React.MouseEvent
    ) => {
      if (e) e.stopPropagation();

      if (action === "deleteForever") {
        const ok = await confirm({
          title: "Tem certeza?",
          description: "Deseja excluir este e-mail permanentemente?",
          confirmLabel: "Sim, excluir",
        });
        if (!ok) return;
      }

      const nextStarred = action === "toggleStar" ? !email.isStarred : email.isStarred;

      const removesFromCurrentFolder =
        action === "archive" ||
        action === "unarchive" ||
        action === "trash" ||
        action === "deleteForever" ||
        action === "spam";

      if (removesFromCurrentFolder) {
        setMessages((prev) => prev.filter((m) => m.id !== email.id));
        if (closeViewerIfMoved && selectedEmail?.id === email.id) {
          setSelectedEmail(null);
        }
      } else {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== email.id) return m;
            return {
              ...m,
              isRead:
                action === "markRead"
                  ? true
                  : action === "markUnread"
                  ? false
                  : m.isRead,
              isStarred: action === "toggleStar" ? nextStarred : m.isStarred,
            };
          })
        );
        if (selectedEmail?.id === email.id) {
          setSelectedEmail((prev) =>
            prev
              ? {
                  ...prev,
                  isRead:
                    action === "markRead"
                      ? true
                      : action === "markUnread"
                      ? false
                      : prev.isRead,
                  isStarred: action === "toggleStar" ? nextStarred : prev.isStarred,
                }
              : null
          );
        }
      }

      try {
        await fetch("/api/email/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            emailAccount: status.email,
            messageId: email.id,
            action,
            payload: action === "toggleStar" ? { starred: nextStarred } : undefined,
          }),
        });
      } catch (err) {
        console.error("Erro ao executar ação no e-mail:", err);
      }
    },
    [selectedEmail?.id, status.email]
  );

  // Open an email in the viewer, mark as read, and load full body on demand if needed
  const handleOpenEmail = async (email: EmailMessage) => {
    const opened = { ...email, isRead: true };
    setSelectedEmail(opened);
    if (!email.isRead) {
      executeEmailAction(email, "markRead", false);
    }

    if (!email.bodyLoaded) {
      try {
        setLoadingEmailBody(true);
        const params = new URLSearchParams({ id: email.id });
        if (status.email) params.set("email", status.email);
        const res = await fetch(`/api/email/message?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            setSelectedEmail((prev) =>
              prev && prev.id === email.id
                ? {
                    ...prev,
                    body: data.body || prev.body,
                    bodyHtml: data.bodyHtml || prev.bodyHtml,
                    attachments: data.attachments || prev.attachments,
                    bodyLoaded: true,
                  }
                : prev
            );
            setMessages((prev) =>
              prev.map((m) =>
                m.id === email.id
                  ? {
                      ...m,
                      body: data.body || m.body,
                      bodyHtml: data.bodyHtml || m.bodyHtml,
                      attachments: data.attachments || m.attachments,
                      bodyLoaded: true,
                    }
                  : m
              )
            );
          }
        }
      } catch (err) {
        console.error("Erro ao carregar corpo completo do e-mail:", err);
      } finally {
        setLoadingEmailBody(false);
      }
    }
  };

  // Handle Switch Active Account
  const handleSwitchAccount = async (targetEmail: string) => {
    if (targetEmail === status.email) {
      setAccountMenuOpen(false);
      return;
    }

    try {
      setIsSwitchingAccount(true);
      const res = await fetch("/api/auth/email/accounts/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json();

      if (res.ok) {
        setStatus((prev) => ({
          ...prev,
          email: data.activeAccount.email,
          provider: data.activeAccount.provider,
          name: data.activeAccount.name,
          avatar: data.activeAccount.avatar,
          accounts: data.accounts,
        }));
        activeEmailRef.current = data.activeAccount.email;
        setSelectedEmail(null);
        setAccountMenuOpen(false);
        await fetchInbox(data.activeAccount.email, activeFolder);
      }
    } catch (err) {
      console.error("Erro ao alternar conta:", err);
    } finally {
      setIsSwitchingAccount(false);
    }
  };

  // Handle Disconnect Specific Account
  const handleDisconnectAccount = async (emailToDisconnect: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja realmente desconectar a conta ${emailToDisconnect}?`,
      confirmLabel: "Desconectar",
    });
    if (!ok) return;

    try {
      setIsDisconnectingId(emailToDisconnect);
      const res = await fetch(
        `/api/auth/email/status?email=${encodeURIComponent(emailToDisconnect)}`,
        {
          method: "DELETE",
        }
      );
      const data = await res.json();

      if (data.connected && data.activeEmail) {
        await checkStatus();
      } else {
        setStatus({ connected: false, accounts: [] });
        setMessages([]);
        setSelectedEmail(null);
        setAccountMenuOpen(false);
      }
    } catch (err) {
      console.error("Erro ao desconectar conta:", err);
    } finally {
      setIsDisconnectingId(null);
    }
  };

  // Handle Folder Change
  const handleSelectFolder = (folder: EmailFolder) => {
    setActiveFolder(folder);
    activeFolderRef.current = folder;
    setSelectedEmail(null);
    setNextPageToken(undefined);
    fetchInbox(status.email, folder);
  };

  // Handle Reply
  const handleReply = (email: EmailMessage) => {
    setReplyData({
      to: email.from.includes("<")
        ? email.from.split("<")[1].replace(">", "").trim()
        : email.from,
      subject: email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`,
      body: `\n\n--- Mensagem Original ---\nDe: ${email.from}\nData: ${email.date}\nAssunto: ${email.subject}\n\n${email.body}`,
    });
    setIsComposeOpen(true);
  };

  // Filtered emails
  const filteredEmails = useMemo(() => {
    return messages.filter((m) => {
      const q = searchQuery.toLowerCase().trim();
      if (q === "") return true;
      return (
        m.subject.toLowerCase().includes(q) ||
        m.from.toLowerCase().includes(q) ||
        m.snippet.toLowerCase().includes(q)
      );
    });
  }, [messages, searchQuery]);

  const unreadCount = messages.filter(
    (m) => !m.isRead && (m.folder || "inbox") === "inbox"
  ).length;
  const accountsList = status.accounts || [];

  return (
    <div className="space-y-5 sm:space-y-7 animate-fade-in pb-16">
      {/* ---------------------------------------------------- */}
      {/* HEADER & TOP CONTROLS                                */}
      {/* ---------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pt-1">
        <div>
          <span className="text-[10.5px] sm:text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            COMUNICAÇÃO DIRETA
          </span>
          <h1 className="text-2xl sm:text-[34px] font-extrabold text-[#18181b] tracking-[-0.035em] mt-0.5 leading-tight flex items-center gap-2.5 sm:gap-3">
            <span>E-mail</span>
            {status.connected && !isCachedOffline && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold bg-[#d8f3e5] text-[#14532d]">
                <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
                <span>Sincronizado</span>
              </span>
            )}
            {status.connected && isCachedOffline && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold bg-[#ffe9a8] text-[#78350f]">
                <span>Modo Offline · Cache Ativo</span>
              </span>
            )}
          </h1>
          <p className="hidden sm:block text-xs sm:text-[14px] text-[#64748b] mt-1">
            Caixa de entrada sem ruído, conectada aos seus projetos e clientes via OAuth 2.0 com renovação automática.
          </p>
        </div>

        {/* If connected: Show Active Account Dropdown Pill & New Email Button */}
        {status.connected && (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Multi-Account Selector Pill */}
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(!accountMenuOpen);
                  setAddAccountMenuOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-white border border-[#eef0f6] hover:border-[#d8dce8] text-[#18181b] text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-2xs select-none"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#16a34a] shrink-0" />
                <span className="max-w-[140px] sm:max-w-[190px] truncate">{status.email}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff] uppercase font-bold tracking-wider">
                  {status.provider === "google" ? "Gmail" : "Outlook"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#64748b]" />
              </button>

              {/* Multi-Account Dropdown Menu */}
              {accountMenuOpen && (
                <div className="absolute left-0 sm:left-auto sm:right-0 top-12 z-50 w-[min(320px,calc(100vw-24px))] bg-white border border-[#eef0f6] rounded-[24px] p-2.5 shadow-2xl animate-scale-in space-y-1.5 select-none">
                  <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] border-b border-[#eef0f6] flex items-center justify-between">
                    <span>Contas Conectadas ({accountsList.length})</span>
                    {isSwitchingAccount && (
                      <span className="text-[10px] text-[#6c63ff] animate-pulse">
                        Alternando...
                      </span>
                    )}
                  </div>

                  {/* List of Connected Accounts */}
                  <div className="space-y-1 max-h-60 overflow-y-auto no-scrollbar">
                    {accountsList.map((acc) => {
                      const isActive = acc.email.toLowerCase() === status.email?.toLowerCase();
                      const isRemoving = isDisconnectingId === acc.email;

                      return (
                        <div
                          key={acc.id || acc.email}
                          onClick={() => handleSwitchAccount(acc.email)}
                          className={`w-full flex items-center justify-between p-2.5 rounded-[18px] transition-all cursor-pointer group ${
                            isActive
                              ? "bg-[#f1effe] text-[#18181b] font-bold shadow-2xs"
                              : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f8f9fc]"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            {acc.avatar ? (
                              <img
                                src={acc.avatar}
                                alt={acc.email}
                                className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-[#eef0f6]"
                              />
                            ) : (
                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                  isActive
                                    ? "bg-[#6c63ff] text-white"
                                    : "bg-[#f4f5f9] text-[#475569]"
                                }`}
                              >
                                {acc.email.slice(0, 1).toUpperCase()}
                              </div>
                            )}

                            <div className="min-w-0 text-left">
                              <p className="text-xs truncate font-semibold leading-tight text-[#18181b]">
                                {acc.email}
                              </p>
                              <span className="text-[10px] text-[#94a3b8] capitalize">
                                {acc.provider === "google"
                                  ? "Google Gmail"
                                  : "Microsoft Outlook"}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isActive && (
                              <span className="w-2 h-2 rounded-full bg-[#6c63ff]" />
                            )}

                            <button
                              type="button"
                              onClick={(e) => handleDisconnectAccount(acc.email, e)}
                              disabled={isRemoving}
                              title="Desconectar esta conta"
                              className="w-6 h-6 rounded-full hover:bg-red-50 text-[#94a3b8] hover:text-red-500 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Actions: Connect another account & Sync */}
                  <div className="pt-2 border-t border-[#eef0f6] space-y-1">
                    {!addAccountMenuOpen ? (
                      <button
                        type="button"
                        onClick={() => setAddAccountMenuOpen(true)}
                        className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#f1effe] hover:bg-[#e5e0fe] text-[#6c63ff] text-xs font-bold transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>+ Conectar outra conta</span>
                      </button>
                    ) : (
                      <div className="p-2 rounded-[18px] bg-[#f8f9fc] border border-[#eef0f6] space-y-1.5">
                        <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] px-2 block">
                          Escolha o provedor
                        </span>

                        <a
                          href="/api/auth/email/connect?provider=google&addAccount=true"
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-full hover:bg-white text-[#18181b] text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                            <path
                              fill="#4285F4"
                              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                            />
                          </svg>
                          <span>Gmail / Google Workspace</span>
                        </a>

                        <div
                          aria-disabled="true"
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-full bg-[#f4f5f9] text-[#94a3b8] text-xs font-semibold cursor-not-allowed select-none opacity-75"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <svg className="w-4 h-4 shrink-0 grayscale opacity-60" viewBox="0 0 24 24">
                              <path fill="#0078D4" d="M1 5.5l13-3v19l-13-3z" />
                              <path fill="#28A8EA" d="M14 2.5l9 2.5v14l-9 2.5z" />
                            </svg>
                            <span className="truncate">Outlook / Microsoft 365</span>
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#e2e8f0] text-[#64748b] shrink-0">
                            Em breve
                          </span>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        fetchInbox(status.email, activeFolder);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-full hover:bg-[#f8f9fc] text-xs text-[#64748b] hover:text-[#18181b] transition-colors cursor-pointer font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sincronizar caixa agora</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* New Email Button */}
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setReplyData(null);
                setIsComposeOpen(true);
              }}
              icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
            >
              + Novo e-mail
            </Button>
          </div>
        )}
      </div>

      {/* ---------------------------------------------------- */}
      {/* 1. ESTADO DESCONECTADO (EMPTY STATE ELEGANTE CLARO)  */}
      {/* ---------------------------------------------------- */}
      {!loadingStatus && !status.connected && (
        <div className="pt-8 sm:pt-14 pb-12">
          <div className="bg-white border border-[#eef0f6] rounded-[32px] p-8 sm:p-12 max-w-lg mx-auto text-center shadow-xl relative overflow-hidden">
            <div className="relative mb-6 mx-auto w-16 h-16 rounded-full bg-[#f1effe] flex items-center justify-center text-[#6c63ff]">
              <Mail className="w-8 h-8" strokeWidth={1.8} />
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181b] tracking-tight">
              Conecte sua caixa de entrada
            </h2>
            <p className="text-xs sm:text-[14px] text-[#64748b] mt-3 leading-relaxed max-w-md mx-auto">
              Acompanhe e responda seus clientes diretamente de dentro do SumiOS sem mudar de aba.
            </p>

            <div className="space-y-3.5 mt-8 max-w-sm mx-auto">
              <a
                href="/api/auth/email/connect?provider=google"
                className="w-full flex items-center justify-center gap-3 px-6 py-3.5 rounded-full bg-[#6c63ff] text-white hover:bg-[#5a52e0] font-bold text-sm transition-all duration-200 shadow-md cursor-pointer select-none"
              >
                <svg className="w-5 h-5 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>Conectar com Gmail</span>
              </a>

              <div
                aria-disabled="true"
                className="w-full flex items-center justify-center gap-3 px-6 py-3.5 rounded-full bg-[#f4f5f9] border border-[#e2e8f0] text-[#94a3b8] font-bold text-sm cursor-not-allowed select-none opacity-80"
              >
                <svg className="w-5 h-5 shrink-0 grayscale opacity-60" viewBox="0 0 24 24">
                  <path fill="#0078D4" d="M1 5.5l13-3v19l-13-3z" />
                  <path fill="#28A8EA" d="M14 2.5l9 2.5v14l-9 2.5z" />
                  <path
                    fill="#002050"
                    d="M6.5 9a3.5 3.5 0 100 7 3.5 3.5 0 000-7zm0 5.5a2 2 0 110-4 2 2 0 010 4z"
                  />
                </svg>
                <span>Conectar com Outlook</span>
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#e2e8f0] text-[#64748b]">
                  Em breve
                </span>
              </div>
            </div>

            <div className="pt-8 mt-6 border-t border-[#eef0f6] flex items-center justify-center gap-2 text-xs text-[#64748b]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />
              <span>OAuth 2.0 oficial · Sessão permanente com auto-refresh.</span>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 2. ESTADO CONECTADO (CAIXA DE ENTRADA & MENSAGENS)   */}
      {/* ---------------------------------------------------- */}
      {status.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          {/* Coluna Esquerda: Pastas & Filtros (3 colunas) */}
          <div
            className={`${
              selectedEmail ? "hidden lg:block" : "block"
            } lg:col-span-3 space-y-3 sm:space-y-4`}
          >
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#8b89a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar e-mails..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#f1effe] border border-[#e5e0fe] focus:bg-white focus:border-[#6c63ff] rounded-full pl-9 pr-4 py-2 text-xs sm:text-sm text-[#18181b] placeholder-[#8b89a6] outline-none transition-colors"
              />
            </div>

            {/* Folders in Pill (Inbox, Sent, Archived, Spam, Trash) */}
            <div className="bg-white border border-[#eef0f6] rounded-full lg:rounded-[24px] p-1.5 lg:p-2 flex lg:flex-col overflow-x-auto no-scrollbar gap-1.5 lg:gap-0 lg:space-y-1 shadow-sm select-none">
              <button
                type="button"
                onClick={() => handleSelectFolder("inbox")}
                className={`whitespace-nowrap shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  activeFolder === "inbox"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                }`}
              >
                <div className="flex items-center gap-2 lg:gap-2.5">
                  <Inbox className="w-4 h-4 shrink-0" />
                  <span>Caixa de Entrada</span>
                </div>
                {unreadCount > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full font-extrabold text-[10px] ${
                      activeFolder === "inbox"
                        ? "bg-[#ff6b3d] text-white"
                        : "bg-[#ff6b3d] text-white"
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSelectFolder("sent")}
                className={`whitespace-nowrap shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  activeFolder === "sent"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                }`}
              >
                <div className="flex items-center gap-2 lg:gap-2.5">
                  <Send className="w-4 h-4 shrink-0" />
                  <span>Enviados</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectFolder("archived")}
                className={`whitespace-nowrap shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  activeFolder === "archived"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                }`}
              >
                <div className="flex items-center gap-2 lg:gap-2.5">
                  <Archive className="w-4 h-4 shrink-0" />
                  <span>Arquivados</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectFolder("spam")}
                className={`whitespace-nowrap shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  activeFolder === "spam"
                    ? "bg-[#ffe9a8] text-[#78350f] font-bold"
                    : "text-[#64748b] hover:text-[#78350f] hover:bg-[#ffe9a8]/40"
                }`}
              >
                <div className="flex items-center gap-2 lg:gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Spam / Lixo</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectFolder("trash")}
                className={`whitespace-nowrap shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  activeFolder === "trash"
                    ? "bg-[#ffdcd5] text-[#7f1d1d] font-bold"
                    : "text-[#64748b] hover:text-red-600 hover:bg-red-50"
                }`}
              >
                <div className="flex items-center gap-2 lg:gap-2.5">
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Lixeira</span>
                </div>
              </button>
            </div>

            {/* Quick Sync Pill */}
            <button
              type="button"
              onClick={() =>
                fetchInbox(status.email, activeFolder, {
                  silent: messages.length > 0,
                })
              }
              disabled={loadingMessages || isSyncingSilent}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-full bg-white border border-[#eef0f6] hover:border-[#d8dce8] text-[#64748b] hover:text-[#18181b] text-xs font-semibold transition-colors cursor-pointer select-none shadow-2xs"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingMessages || isSyncingSilent
                    ? "animate-spin text-[#6c63ff]"
                    : ""
                }`}
              />
              <span>
                {loadingMessages || isSyncingSilent
                  ? "Sincronizando..."
                  : "Sincronizar caixa"}
              </span>
            </button>
          </div>

          {/* Coluna Direita: Lista de Mensagens ou Visualizador Detalhado (9 colunas) */}
          <div className="lg:col-span-9">
            {selectedEmail ? (
              <EmailViewer
                email={selectedEmail}
                loadingBody={loadingEmailBody}
                onBack={() => setSelectedEmail(null)}
                onReply={handleReply}
                onAction={(em, act) => executeEmailAction(em, act, true)}
              />
            ) : (
              <DarkCard variant="container" className="p-0 overflow-hidden shadow-sm">
                {/* Header da Lista */}
                <div className="px-6 py-4 border-b border-[#eef0f6] flex items-center justify-between bg-[#f8f9fc]">
                  <span className="text-xs font-extrabold text-[#18181b] uppercase tracking-wider">
                    {activeFolder === "inbox"
                      ? "Caixa de Entrada"
                      : activeFolder === "sent"
                      ? "Mensagens Enviadas"
                      : activeFolder === "spam"
                      ? "Spam / Lixo Eletrônico"
                      : activeFolder === "trash"
                      ? "Lixeira"
                      : "Mensagens Arquivadas"}{" "}
                    ({filteredEmails.length})
                  </span>

                  <span className="text-xs text-[#64748b] flex items-center gap-2">
                    {isSyncingSilent && (
                      <Loader2 className="w-3 h-3 animate-spin text-[#6c63ff]" />
                    )}
                    <span>
                      {status.email} · {status.provider === "google" ? "Gmail" : "Graph"}
                    </span>
                  </span>
                </div>

                {/* Loading Skeleton */}
                {loadingMessages ? (
                  <div className="p-6 space-y-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="animate-pulse flex items-start gap-4">
                        <div className="w-10 h-10 rounded-full bg-[#f1effe]" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 bg-[#f1effe] rounded-full w-1/4" />
                          <div className="h-3 bg-[#f4f5f9] rounded-full w-3/4" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredEmails.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <Mail className="w-10 h-10 text-[#94a3b8] mx-auto" strokeWidth={1.5} />
                    <h3 className="text-[#18181b] font-bold text-base">
                      {activeFolder === "spam"
                        ? "Nenhum spam detectado"
                        : activeFolder === "trash"
                        ? "A lixeira está vazia"
                        : "Nenhum e-mail nesta pasta"}
                    </h3>
                    <p className="text-xs text-[#64748b] max-w-sm mx-auto">
                      {activeFolder === "spam"
                        ? "Sua caixa está limpa de mensagens suspeitas."
                        : "Nenhum e-mail correspondeu aos filtros ou termos de busca."}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#eef0f6]">
                    {filteredEmails.map((email) => {
                      const isInTrashOrSpam =
                        activeFolder === "trash" || activeFolder === "spam";
                      const isArchived = activeFolder === "archived";

                      return (
                        <div
                          key={email.id}
                          onClick={() => handleOpenEmail(email)}
                          className={`p-4 sm:p-5 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#f8f9fc] transition-colors group select-none ${
                            !email.isRead ? "bg-[#f1effe]/60" : "bg-white"
                          }`}
                        >
                          <div className="flex items-start gap-3.5 min-w-0 flex-1">
                            {/* Star Button */}
                            <button
                              type="button"
                              onClick={(e) =>
                                executeEmailAction(email, "toggleStar", false, e)
                              }
                              title={email.isStarred ? "Remover estrela" : "Com estrela"}
                              className="mt-2 text-[#94a3b8] hover:text-amber-400 transition-colors shrink-0 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  email.isStarred ? "text-amber-400 fill-amber-400" : ""
                                }`}
                              />
                            </button>

                            {/* Avatar Rounded-14 */}
                            <div
                              className={`w-9 h-9 rounded-[12px] flex items-center justify-center font-bold text-xs shrink-0 ${
                                !email.isRead
                                  ? "bg-[#6c63ff] text-white shadow-2xs"
                                  : "bg-[#f4f5f9] text-[#475569]"
                              }`}
                            >
                              {email.from.slice(0, 1).toUpperCase()}
                            </div>

                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-xs sm:text-[13.5px] truncate ${
                                    !email.isRead
                                      ? "font-extrabold text-[#18181b]"
                                      : "font-semibold text-[#475569]"
                                  }`}
                                >
                                  {email.from}
                                </span>
                                {!email.isRead && (
                                  <span className="w-2 h-2 rounded-full bg-[#ff6b3d] shrink-0" />
                                )}
                                {email.attachments && email.attachments.length > 0 && (
                                  <span
                                    title={`${email.attachments.length} arquivo(s) anexado(s)`}
                                    className="inline-flex items-center text-[#64748b] hover:text-[#6c63ff]"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" />
                                  </span>
                                )}
                              </div>

                              <p
                                className={`text-xs sm:text-[13px] truncate ${
                                  !email.isRead
                                    ? "font-bold text-[#18181b]"
                                    : "font-medium text-[#334155]"
                                }`}
                              >
                                {email.subject}
                              </p>

                              <p className="text-xs text-[#64748b] line-clamp-1 leading-relaxed">
                                {email.snippet}
                              </p>
                            </div>
                          </div>

                          {/* Date & Minimalist Rounded-Full Hover Action Buttons */}
                          <div className="shrink-0 text-right flex flex-col items-end gap-2">
                            <span className="text-[11px] text-[#94a3b8] font-medium whitespace-nowrap">
                              {email.date}
                            </span>

                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              {/* Arquivar / Restaurar */}
                              <button
                                type="button"
                                onClick={(e) =>
                                  executeEmailAction(
                                    email,
                                    isArchived || isInTrashOrSpam
                                      ? "unarchive"
                                      : "archive",
                                    true,
                                    e
                                  )
                                }
                                title={
                                  isArchived || isInTrashOrSpam
                                    ? "Mover para Caixa de Entrada"
                                    : "Arquivar"
                                }
                                className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                {isArchived || isInTrashOrSpam ? (
                                  <ArchiveRestore className="w-3.5 h-3.5 text-[#16a34a]" />
                                ) : (
                                  <Archive className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {/* Marcar como lida / não lida */}
                              <button
                                type="button"
                                onClick={(e) =>
                                  executeEmailAction(
                                    email,
                                    email.isRead ? "markUnread" : "markRead",
                                    false,
                                    e
                                  )
                                }
                                title={
                                  email.isRead
                                    ? "Marcar como não lido"
                                    : "Marcar como lido"
                                }
                                className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                {email.isRead ? (
                                  <Mail className="w-3.5 h-3.5" />
                                ) : (
                                  <MailOpen className="w-3.5 h-3.5 text-[#6c63ff]" />
                                )}
                              </button>

                              {/* Mover para Spam */}
                              {activeFolder !== "spam" && (
                                <button
                                  type="button"
                                  onClick={(e) =>
                                    executeEmailAction(email, "spam", true, e)
                                  }
                                  title="Mover para Spam"
                                  className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-amber-100 text-[#64748b] hover:text-amber-700 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Apagar / Mover para Lixeira */}
                              <button
                                type="button"
                                onClick={(e) =>
                                  executeEmailAction(
                                    email,
                                    isInTrashOrSpam ? "deleteForever" : "trash",
                                    true,
                                    e
                                  )
                                }
                                title={
                                  isInTrashOrSpam
                                    ? "Excluir definitivamente"
                                    : "Mover para Lixeira"
                                }
                                className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-red-50 text-[#64748b] hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Paginação: Botão "Carregar mais e-mails" */}
                    {nextPageToken && (
                      <div className="p-4 text-center bg-[#f8f9fc]">
                        <button
                          type="button"
                          onClick={() =>
                            fetchInbox(status.email, activeFolder, {
                              pageToken: nextPageToken,
                            })
                          }
                          disabled={loadingMore}
                          className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white hover:bg-[#f1effe] border border-[#eef0f6] text-xs font-bold text-[#6c63ff] transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                        >
                          {loadingMore ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6c63ff]" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 text-[#6c63ff]" />
                          )}
                          <span>
                            {loadingMore
                              ? "Carregando mais e-mails..."
                              : "Carregar mais e-mails"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </DarkCard>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* MODAL DE COMPOSIÇÃO DE E-MAIL                        */}
      {/* ---------------------------------------------------- */}
      <ComposeModal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        onSuccess={() => {
          fetchInbox(status.email, "sent");
          setActiveFolder("sent");
        }}
        accounts={accountsList}
        activeAccountEmail={status.email}
        initialTo={replyData?.to}
        initialSubject={replyData?.subject}
        initialBody={replyData?.body}
      />
    </div>
  );
}
