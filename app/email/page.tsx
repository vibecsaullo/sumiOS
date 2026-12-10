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
  Pin,
  Tag,
  Clock,
  Layers,
  X,
  FileEdit,
  RotateCcw,
  Folder,
  SlidersHorizontal,
  CheckSquare,
  ExternalLink,
  Reply,
  ReplyAll,
  Forward,
  Ban,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  EmailMessage,
  EmailStatusResponse,
  EmailFolder,
  EmailActionType,
  EmailLabel,
} from "@/lib/email/types";
import dynamic from "next/dynamic";
import type { ComposePayload, LocalAttachment } from "@/components/email/compose-modal";

const ComposeModal = dynamic(
  () => import("@/components/email/compose-modal").then((m) => m.ComposeModal),
  { ssr: false }
);
const EmailViewer = dynamic(
  () => import("@/components/email/email-viewer").then((m) => m.EmailViewer),
  { ssr: false }
);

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
    cc?: string;
    bcc?: string;
    subject: string;
    body: string;
    attachments?: LocalAttachment[];
    threadId?: string;
    inReplyTo?: string;
    referencesHeader?: string;
    draftId?: string;
  } | null>(null);
  const [labels, setLabels] = useState<EmailLabel[]>([]);
  const [newLabelName, setNewLabelName] = useState("");
  const [pendingSend, setPendingSend] = useState<ComposePayload | null>(null);
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(0);
  const undoTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Bloco D: Filtros Combináveis, Busca Indexada & Ações em Massa
  const [filterUnreadOnly, setFilterUnreadOnly] = useState(false);
  const [filterHasAttachments, setFilterHasAttachments] = useState(false);
  const [filterStarredOnly, setFilterStarredOnly] = useState(false);
  const [filterCrmLink, setFilterCrmLink] = useState<"all" | "linked" | "unlinked">("all");
  const [filterPeriod, setFilterPeriod] = useState<"all" | "today" | "7d" | "30d">("all");
  const [filterOwner, setFilterOwner] = useState("");
  const [filterStage, setFilterStage] = useState("");
  const [indexedMatchIds, setIndexedMatchIds] = useState<Set<string> | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [folderCounts, setFolderCounts] = useState<{
    drafts: number;
    scheduled: number;
    snoozed: number;
    awaitingReply: number;
  }>({ drafts: 0, scheduled: 0, snoozed: 0, awaitingReply: 0 });
  const [readTab, setReadTab] = useState<"all" | "read" | "unread">("all");
  const [showExtraFilters, setShowExtraFilters] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [showFoldersDrawer, setShowFoldersDrawer] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    email: EmailMessage;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextMenu]);

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const activeEmailRef = useRef<string | undefined>(undefined);
  const activeFolderRef = useRef<EmailFolder>("inbox");

  useEffect(() => {
    activeEmailRef.current = status.email;
  }, [status.email]);

  useEffect(() => {
    activeFolderRef.current = activeFolder;
  }, [activeFolder]);

  // Abrir ComposeModal automaticamente quando vier ?compose=1&to=...
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const compose = params.get("compose");
    const to = params.get("to") || "";
    if (compose === "1" || to) {
      setReplyData({ to, subject: "", body: "" });
      setIsComposeOpen(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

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

        if (res.status === 401 || data?.needsReconnect) {
          setStatus((prev) => ({ ...prev, connected: false }));
          setBulkNotice(data?.error || "Sessão do Gmail expirada. Reconecte sua conta.");
          return;
        }

        setIsCachedOffline(Boolean(data.cached));
        setNextPageToken(data.nextPageToken || undefined);
        if (data.counts) {
          setFolderCounts(data.counts);
        }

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

  const fetchLabels = useCallback(async () => {
    try {
      const res = await fetch("/api/email/labels");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.labels)) setLabels(data.labels);
    } catch {}
  }, []);

  useEffect(() => {
    if (status.connected) {
      fetchLabels();
      fetch("/api/email/scheduled?dispatch=1").catch(() => {});
    }
  }, [status.connected, status.email, fetchLabels]);

  useEffect(() => {
    if (!status.connected) return;
    const t = setInterval(() => {
      fetch("/api/email/scheduled?dispatch=1").catch(() => {});
    }, 60000);
    return () => clearInterval(t);
  }, [status.connected]);

  const flushSendPayload = useCallback(
    async (payload: ComposePayload) => {
      try {
        const res = await fetch("/api/email/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          fetchInbox(status.email, activeFolderRef.current, { silent: true });
        }
      } catch {}
    },
    [fetchInbox, status.email]
  );

  const handleQueueSend = useCallback(
    (payload: ComposePayload) => {
      if (undoTimerRef.current) clearInterval(undoTimerRef.current);
      setPendingSend(payload);
      setUndoSecondsLeft(7);
      undoTimerRef.current = setInterval(() => {
        setUndoSecondsLeft((prev) => {
          if (prev <= 1) {
            if (undoTimerRef.current) clearInterval(undoTimerRef.current);
            undoTimerRef.current = null;
            setPendingSend(null);
            flushSendPayload(payload);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [flushSendPayload]
  );

  const handleUndoSend = () => {
    if (undoTimerRef.current) {
      clearInterval(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    if (pendingSend) {
      setReplyData({
        to: pendingSend.to,
        cc: pendingSend.cc,
        bcc: pendingSend.bcc,
        subject: pendingSend.subject,
        body: pendingSend.body,
        attachments: pendingSend.attachments,
        threadId: pendingSend.threadId,
        inReplyTo: pendingSend.inReplyTo,
        referencesHeader: pendingSend.referencesHeader,
        draftId: pendingSend.draftId,
      });
      setPendingSend(null);
      setUndoSecondsLeft(0);
      setIsComposeOpen(true);
    }
  };

  const handleScheduledAction = async (
    id: string,
    action: "sendNow" | "cancelToDraft"
  ) => {
    try {
      const res = await fetch("/api/email/scheduled", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      if (res.ok) {
        fetchInbox(status.email, activeFolder);
      }
    } catch {}
  };

  const handleCreateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLabelName.trim();
    if (!clean) return;
    setNewLabelName("");
    try {
      const res = await fetch("/api/email/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean }),
      });
      if (res.ok) fetchLabels();
    } catch {}
  };

  const handleDeleteLabel = async (labelId: string) => {
    try {
      const res = await fetch(`/api/email/labels?labelId=${encodeURIComponent(labelId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (activeFolder === `label:${labelId}`) {
          handleSelectFolder("inbox");
        }
        fetchLabels();
      }
    } catch {}
  };

  // Execute Email Action
  const executeEmailAction = useCallback(
    async (
      email: EmailMessage,
      action: EmailActionType,
      closeViewerIfMoved = true,
      e?: React.MouseEvent,
      extraPayload?: Record<string, any>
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
      const nextPinned = action === "pin" ? true : action === "unpin" ? false : email.isPinned;

      const removesFromCurrentFolder =
        action === "archive" ||
        action === "unarchive" ||
        action === "trash" ||
        action === "restore" ||
        action === "deleteForever" ||
        action === "spam" ||
        action === "notSpam" ||
        action === "blockSender" ||
        action === "snooze" ||
        action === "unsnooze";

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
              isPinned: action === "pin" || action === "unpin" ? nextPinned : m.isPinned,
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
                  isPinned: action === "pin" || action === "unpin" ? nextPinned : prev.isPinned,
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
            threadId: email.threadId || email.id,
            action,
            payload:
              action === "toggleStar"
                ? { starred: nextStarred, ...extraPayload }
                : extraPayload,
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

  // Handle Reply / Reply All / Forward
  const extractAddr = (raw: string) =>
    raw.includes("<") ? raw.split("<")[1].replace(">", "").trim() : raw.trim();

  const handleReply = (email: EmailMessage) => {
    const refs = [email.referencesHeader, email.rfcMessageId].filter(Boolean).join(" ").trim();
    setReplyData({
      to: extractAddr(email.from),
      subject: email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`,
      body: `\n\n--- Mensagem Original ---\nDe: ${email.from}\nData: ${email.date}\nAssunto: ${email.subject}\n\n${email.body}`,
      threadId: email.threadId,
      inReplyTo: email.rfcMessageId,
      referencesHeader: refs || undefined,
    });
    setIsComposeOpen(true);
  };

  const handleReplyAll = (email: EmailMessage) => {
    const self = (status.email || "").toLowerCase();
    const toList = `${email.from}, ${email.to}`
      .split(",")
      .map((s) => extractAddr(s))
      .filter((addr) => addr && addr.toLowerCase() !== self);
    const uniqueTo = Array.from(new Set(toList)).join(", ") || extractAddr(email.from);
    const ccList = (email.cc || "")
      .split(",")
      .map((s) => extractAddr(s))
      .filter((addr) => addr && addr.toLowerCase() !== self && !toList.includes(addr));
    const refs = [email.referencesHeader, email.rfcMessageId].filter(Boolean).join(" ").trim();

    setReplyData({
      to: uniqueTo,
      cc: Array.from(new Set(ccList)).join(", "),
      subject: email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`,
      body: `\n\n--- Mensagem Original ---\nDe: ${email.from}\nData: ${email.date}\nAssunto: ${email.subject}\n\n${email.body}`,
      threadId: email.threadId,
      inReplyTo: email.rfcMessageId,
      referencesHeader: refs || undefined,
    });
    setIsComposeOpen(true);
  };

  const handleForward = (email: EmailMessage) => {
    const forwardAtts: LocalAttachment[] = (email.attachments || [])
      .filter((a) => Boolean(a.data))
      .map((a) => ({
        filename: a.filename,
        mimeType: a.mimeType,
        size: a.size,
        content: a.data!,
      }));

    setReplyData({
      to: "",
      subject: email.subject.startsWith("Fwd:") ? email.subject : `Fwd: ${email.subject}`,
      body: `\n\n---------- Mensagem encaminhada ----------\nDe: ${email.from}\nData: ${email.date}\nAssunto: ${email.subject}\nPara: ${email.to}\n\n${email.body}`,
      attachments: forwardAtts,
    });
    setIsComposeOpen(true);
  };

  // Busca indexada no Postgres (remetente, assunto, corpo e anexos)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setIndexedMatchIds(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/email/search?q=${encodeURIComponent(q)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.matchedIds)) {
          setIndexedMatchIds(new Set(data.matchedIds));
        }
      } catch {}
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [searchQuery]);

  // Filtered emails (combinable filters + indexed search)
  const filteredEmails = useMemo(() => {
    let leadsList: any[] = [];
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("@sumios:leads-data-v2") : null;
      if (raw) leadsList = JSON.parse(raw) || [];
    } catch {}

    const nowMs = Date.now();
    const q = searchQuery.toLowerCase().trim();

    return messages.filter((m) => {
      if (readTab === "read" && !m.isRead) return false;
      if (readTab === "unread" && m.isRead) return false;
      if (filterUnreadOnly && m.isRead) return false;
      if (filterStarredOnly && !m.isStarred) return false;
      if (filterHasAttachments && !(m.attachments && m.attachments.length > 0)) return false;

      const senderAddr = extractAddr(m.from).toLowerCase();
      const matchedLead =
        leadsList.find((l) => l.id === m.leadId) ||
        leadsList.find((l) => l.email && String(l.email).toLowerCase() === senderAddr);

      if (filterCrmLink === "linked" && !matchedLead) return false;
      if (filterCrmLink === "unlinked" && matchedLead) return false;
      if (filterOwner && !(m.ownerName || "").toLowerCase().includes(filterOwner.toLowerCase())) {
        return false;
      }
      if (filterStage && matchedLead?.columnId !== filterStage) return false;

      if (filterPeriod !== "all" && m.sentAtIso) {
        const msgMs = new Date(m.sentAtIso).getTime();
        const maxAge =
          filterPeriod === "today"
            ? 86400 * 1000
            : filterPeriod === "7d"
            ? 7 * 86400 * 1000
            : 30 * 86400 * 1000;
        if (!isNaN(msgMs) && nowMs - msgMs > maxAge) return false;
      }

      if (q === "") return true;
      const localMatch =
        m.subject.toLowerCase().includes(q) ||
        m.from.toLowerCase().includes(q) ||
        m.to.toLowerCase().includes(q) ||
        m.snippet.toLowerCase().includes(q) ||
        (m.body || "").toLowerCase().includes(q) ||
        (m.attachments || []).some((a) => a.filename.toLowerCase().includes(q));

      return localMatch || Boolean(indexedMatchIds?.has(m.id) || (m.threadId && indexedMatchIds?.has(m.threadId)));
    });
  }, [
    messages,
    searchQuery,
    indexedMatchIds,
    filterUnreadOnly,
    filterHasAttachments,
    filterStarredOnly,
    filterCrmLink,
    filterOwner,
    filterStage,
    filterPeriod,
    readTab,
  ]);

  const handleBulkAction = async (action: EmailActionType, payload?: Record<string, any>) => {
    if (selectedIds.length === 0) return;
    if (action === "deleteForever") {
      const ok = await confirm({
        title: "Excluir permanentemente?",
        description: `Deseja excluir definitivamente ${selectedIds.length} conversa(s)?`,
        confirmLabel: "Sim, excluir",
      });
      if (!ok) return;
    }

    setBulkBusy(true);
    try {
      const targets = messages.filter((m) => selectedIds.includes(m.id));
      const res = await fetch("/api/email/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailAccount: status.email,
          messageIds: targets.map((t) => t.id),
          threadIds: targets.map((t) => t.threadId || t.id),
          action,
          payload,
        }),
      });
      if (res.ok) {
        setBulkNotice(`Ação aplicada em ${targets.length} e-mail(s).`);
        setTimeout(() => setBulkNotice(null), 3000);
        setSelectedIds([]);
        fetchInbox(status.email, activeFolder);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAssignOwner = async (ownerName: string) => {
    if (selectedIds.length === 0) return;
    const targets = messages.filter((m) => selectedIds.includes(m.id));
    await fetch("/api/email/crm-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        threadIds: targets.map((t) => t.threadId || t.id),
        ownerName: ownerName.trim() || null,
      }),
    });
    setBulkNotice(`Responsável atualizado em ${targets.length} conversa(s).`);
    setTimeout(() => setBulkNotice(null), 3000);
    setSelectedIds([]);
    fetchInbox(status.email, activeFolder, { silent: true });
  };

  const handleBulkMoveStage = async (columnId: string) => {
    if (selectedIds.length === 0) return;
    try {
      const leadsRes = await fetch("/api/leads", { cache: "no-store" });
      const leadsJson = await leadsRes.json().catch(() => null);
      const leadsList: any[] = Array.isArray(leadsJson?.leads) ? leadsJson.leads : [];
      const targets = messages.filter((m) => selectedIds.includes(m.id));
      const targetEmails = new Set(targets.map((t) => extractAddr(t.from).toLowerCase()));
      const targetLeadIds = new Set(targets.map((t) => t.leadId).filter(Boolean));
      const matchedIds = leadsList
        .filter(
          (l) =>
            targetLeadIds.has(l.id) ||
            (l.email && targetEmails.has(String(l.email).toLowerCase()))
        )
        .map((l) => l.id);

      if (matchedIds.length === 0) {
        setBulkNotice("Nenhum negócio vinculado encontrado para os e-mails selecionados.");
        setTimeout(() => setBulkNotice(null), 3000);
        return;
      }

      const patchRes = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: matchedIds, columnId }),
      });
      if (!patchRes.ok) {
        const errJson = await patchRes.json().catch(() => null);
        setBulkNotice(errJson?.error || "Erro ao mover etapa no funil.");
        setTimeout(() => setBulkNotice(null), 3500);
        return;
      }

      window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "bootstrap" } }));
      setBulkNotice(`Etapa "${columnId}" aplicada a ${matchedIds.length} negócio(s).`);
      setTimeout(() => setBulkNotice(null), 3000);
      setSelectedIds([]);
    } catch {
      setBulkNotice("Erro de conexão ao atualizar etapa.");
      setTimeout(() => setBulkNotice(null), 3000);
    }
  };

  const handleBulkCreateLeads = async () => {
    if (selectedIds.length === 0) return;
    try {
      const leadsRes = await fetch("/api/leads", { cache: "no-store" });
      const leadsJson = await leadsRes.json().catch(() => null);
      const leadsList: any[] = Array.isArray(leadsJson?.leads) ? leadsJson.leads : [];
      const existingEmails = new Set(
        leadsList.map((l) => String(l.email || "").toLowerCase()).filter(Boolean)
      );
      const targets = messages.filter((m) => selectedIds.includes(m.id));
      const toCreate: any[] = [];

      for (const m of targets) {
        const addr = extractAddr(m.from).toLowerCase();
        if (
          !addr ||
          existingEmails.has(addr) ||
          /^(no-?reply|noreply|mailer-daemon|notifications?|do-not-reply)@/i.test(addr)
        ) {
          continue;
        }
        const name = m.from.split("<")[0].replace(/"/g, "").trim() || addr;
        existingEmails.add(addr);
        toCreate.push({
          id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: m.subject || `E-mail · ${name}`,
          clientName: name,
          email: addr,
          phone: "",
          source: "E-mail",
          value: 0,
          columnId: "chegou",
          updatedAt: new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
        });
      }

      let createdCount = 0;
      for (const newLead of toCreate) {
        const postRes = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lead: newLead, columnTitle: "Chegou" }),
        });
        if (postRes.ok) createdCount++;
      }

      window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "bootstrap" } }));
      setBulkNotice(`${createdCount} lead(s) criado(s) no Postgres (noreply@ ignorados).`);
      setTimeout(() => setBulkNotice(null), 3500);
      setSelectedIds([]);
    } catch {
      setBulkNotice("Erro de conexão ao criar leads.");
      setTimeout(() => setBulkNotice(null), 3500);
    }
  };

  const unreadCount = messages.filter(
    (m) => !m.isRead && (m.folder || "inbox") === "inbox"
  ).length;
  const accountsList = status.accounts || [];

  return (
    <div className="space-y-5 sm:space-y-7 pb-16">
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
                <div className="absolute left-0 sm:left-auto sm:right-0 top-12 z-50 w-[min(320px,calc(100vw-24px))] bg-white border border-[#eef0f6] rounded-[24px] p-2.5 shadow-2xl space-y-1.5 select-none">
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
      {/* 2. ESTADO CONECTADO — 3-PANE SPLIT DESIGN (SUMIOS DS) */}
      {/* ---------------------------------------------------- */}
      {status.connected && (
        <div className="relative bg-white border border-[#eef0f6] rounded-[24px] overflow-hidden flex flex-col md:flex-row h-[calc(100dvh-165px)] md:h-[calc(100dvh-175px)] min-h-[520px]">
          {showFoldersDrawer && (
            <div
              className="fixed inset-0 bg-black/35 z-40 xl:hidden"
              onClick={() => setShowFoldersDrawer(false)}
            />
          )}

          {/* PANE 1: SIDEBAR DE PASTAS (Esquerda: fixa em >=1280px, drawer em <1280px) */}
          <aside
            className={`${
              showFoldersDrawer
                ? "fixed inset-y-0 left-0 z-50 w-[min(260px,85vw)] flex shadow-2xl"
                : "hidden xl:flex xl:w-[235px]"
            } shrink-0 bg-[#f8f9fc] border-r border-[#eef0f6] flex-col p-3.5 gap-3 overflow-y-auto no-scrollbar`}
          >
            <div className="flex items-center justify-between px-2 pt-1">
              <span className="text-lg font-extrabold text-[#18181b] tracking-tight">E-mail</span>
              <button
                type="button"
                onClick={() => fetchInbox(status.email, activeFolder)}
                title="Sincronizar"
                className="w-7 h-7 rounded-full hover:bg-white text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingSilent ? "animate-spin text-[#6c63ff]" : ""}`} />
              </button>
            </div>

            <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible no-scrollbar">
              {[
                { id: "inbox" as EmailFolder, label: "Caixa de entrada", icon: Inbox, badge: unreadCount, highlightBadge: true },
                { id: "starred" as EmailFolder, label: "Importantes", icon: Star, badge: 0 },
                { id: "sent" as EmailFolder, label: "Enviados", icon: Send, badge: 0 },
                { id: "drafts" as EmailFolder, label: "Rascunhos", icon: FileEdit, badge: folderCounts.drafts },
                { id: "scheduled" as EmailFolder, label: "Agendados", icon: Clock, badge: folderCounts.scheduled },
                { id: "snoozed" as EmailFolder, label: "Adiados", icon: Clock, badge: folderCounts.snoozed },
                { id: "awaiting_reply" as EmailFolder, label: "Sem Resposta", icon: Clock, badge: folderCounts.awaitingReply },
                { id: "archived" as EmailFolder, label: "Arquivados", icon: Archive, badge: 0 },
                { id: "spam" as EmailFolder, label: "Spam / Lixo", icon: ShieldAlert, badge: 0 },
                { id: "trash" as EmailFolder, label: "Excluídos", icon: Trash2, badge: 0 },
                { id: "all" as EmailFolder, label: "Todos", icon: Layers, badge: 0 },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = activeFolder === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleSelectFolder(item.id);
                      setShowFoldersDrawer(false);
                    }}
                    className={`whitespace-nowrap shrink-0 lg:w-full flex items-center justify-between gap-2 px-3 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                        : "text-[#475569] hover:bg-white hover:text-[#18181b]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          item.highlightBadge
                            ? "bg-[#6c63ff] text-white"
                            : "bg-white text-[#6c63ff]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Seção Pastas / Marcadores */}
            <div className="hidden lg:block pt-3 mt-1 border-t border-[#eef0f6] space-y-1.5">
              <div className="px-2 flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#18181b]">Pastas</span>
                <Tag className="w-3.5 h-3.5 text-[#94a3b8]" />
              </div>

              <form onSubmit={handleCreateLabel} className="flex items-center gap-1.5 px-1">
                <Folder className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
                <input
                  type="text"
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder="Adicionar pasta..."
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#18181b] placeholder-[#64748b] outline-none py-1"
                />
              </form>

              {labels.map((lbl) => (
                <div key={lbl.externalLabelId} className="flex items-center gap-1 group">
                  <button
                    type="button"
                    onClick={() => handleSelectFolder(`label:${lbl.externalLabelId}`)}
                    className={`flex-1 flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer truncate ${
                      activeFolder === `label:${lbl.externalLabelId}`
                        ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                        : "text-[#475569] hover:bg-white hover:text-[#18181b]"
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lbl.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLabel(lbl.externalLabelId)}
                    title="Excluir pasta"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-full text-[#94a3b8] hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </aside>

          {/* PANE 2: LISTA DE MENSAGENS (Meio) */}
          <section
            className={`${
              selectedEmail ? "hidden md:flex" : "flex"
            } w-full md:w-[320px] xl:w-[355px] shrink-0 bg-white border-r border-[#eef0f6] flex-col overflow-hidden`}
          >
            <div className="px-4 pt-4 pb-3 space-y-3 border-b border-[#eef0f6]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setShowFoldersDrawer(true)}
                    title="Abrir pastas"
                    className="xl:hidden w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#f1effe] text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Folder className="w-4 h-4" />
                  </button>
                  <h2 className="text-lg font-extrabold text-[#18181b] tracking-tight truncate">
                  {activeFolder === "inbox"
                    ? "Caixa de entrada"
                    : activeFolder === "starred"
                    ? "Importantes"
                    : activeFolder === "sent"
                    ? "Enviados"
                    : activeFolder === "drafts"
                    ? "Rascunhos"
                    : activeFolder === "scheduled"
                    ? "Agendados"
                    : activeFolder === "snoozed"
                    ? "Adiados"
                    : activeFolder === "awaiting_reply"
                    ? "Sem Resposta"
                    : activeFolder === "archived"
                    ? "Arquivados"
                    : activeFolder === "spam"
                    ? "Spam / Lixo"
                    : activeFolder === "trash"
                    ? "Excluídos"
                    : activeFolder.startsWith("label:")
                    ? labels.find((l) => `label:${l.externalLabelId}` === activeFolder)?.name || "Pasta"
                    : "Todos os E-mails"}
                </h2>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionMode((v) => !v);
                      if (selectionMode) setSelectedIds([]);
                    }}
                    title="Selecionar vários"
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      selectionMode
                        ? "bg-[#f1effe] text-[#6c63ff]"
                        : "bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b]"
                    }`}
                  >
                    <CheckSquare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExtraFilters((v) => !v)}
                    title="Filtros avançados"
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      showExtraFilters
                        ? "bg-[#f1effe] text-[#6c63ff]"
                        : "bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b]"
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyData(null);
                      setIsComposeOpen(true);
                    }}
                    title="Novo E-mail"
                    className="w-8 h-8 rounded-full bg-[#18181b] hover:bg-[#6c63ff] text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#94a3b8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Pesquisar"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-9 pr-4 py-2 text-xs text-[#18181b] placeholder-[#94a3b8] outline-none transition-colors"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {[
                  { id: "all" as const, label: "Todas" },
                  { id: "read" as const, label: "Lidas" },
                  { id: "unread" as const, label: "Não lidas" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReadTab(tab.id)}
                    className={`px-3.5 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                      readTab === tab.id
                        ? "bg-[#18181b] text-white"
                        : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f8f9fc]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {showExtraFilters && (
              <div className="px-3.5 py-2.5 border-b border-[#eef0f6] bg-[#f8f9fc] flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterHasAttachments((v) => !v)}
                  className={`px-2.5 py-1 rounded-full cursor-pointer ${
                    filterHasAttachments ? "bg-[#6c63ff] text-white" : "bg-white text-[#64748b] border border-[#eef0f6]"
                  }`}
                >
                  Com anexos
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStarredOnly((v) => !v)}
                  className={`px-2.5 py-1 rounded-full cursor-pointer ${
                    filterStarredOnly ? "bg-[#6c63ff] text-white" : "bg-white text-[#64748b] border border-[#eef0f6]"
                  }`}
                >
                  Com estrela
                </button>
                <select
                  value={filterCrmLink}
                  onChange={(e) => setFilterCrmLink(e.target.value as any)}
                  className="px-2 py-1 rounded-full bg-white border border-[#eef0f6] text-[#475569] outline-none"
                >
                  <option value="all">CRM: Todos</option>
                  <option value="linked">Com negócio</option>
                  <option value="unlinked">Sem vínculo</option>
                </select>
                <select
                  value={filterStage}
                  onChange={(e) => setFilterStage(e.target.value)}
                  className="px-2 py-1 rounded-full bg-white border border-[#eef0f6] text-[#475569] outline-none"
                >
                  <option value="">Etapa</option>
                  <option value="chegou">Chegou</option>
                  <option value="conversando">Conversando</option>
                  <option value="proposta">Proposta</option>
                  <option value="reuniao">Reunião</option>
                  <option value="fechou">Fechou</option>
                </select>
                <select
                  value={filterPeriod}
                  onChange={(e) => setFilterPeriod(e.target.value as any)}
                  className="px-2 py-1 rounded-full bg-white border border-[#eef0f6] text-[#475569] outline-none"
                >
                  <option value="all">Período</option>
                  <option value="today">Hoje</option>
                  <option value="7d">7 dias</option>
                  <option value="30d">30 dias</option>
                </select>
                <input
                  type="text"
                  value={filterOwner}
                  onChange={(e) => setFilterOwner(e.target.value)}
                  placeholder="Responsável..."
                  className="px-2.5 py-1 rounded-full bg-white border border-[#eef0f6] text-[#18181b] outline-none w-24"
                />
              </div>
            )}

            {(selectedIds.length > 0 || bulkNotice) && (
              <div className="px-3.5 py-2 border-b border-[#e2defc] bg-[#f1effe] flex flex-wrap items-center gap-1 text-[10.5px] font-bold text-[#1e1b4b]">
                {bulkNotice ? (
                  <span className="text-[#16a34a]">{bulkNotice}</span>
                ) : (
                  <>
                    <input
                      type="checkbox"
                      checked={filteredEmails.length > 0 && filteredEmails.every((m) => selectedIds.includes(m.id))}
                      onChange={(e) => setSelectedIds(e.target.checked ? filteredEmails.map((m) => m.id) : [])}
                      className="w-3.5 h-3.5 accent-[#6c63ff] mr-1 cursor-pointer"
                    />
                    <span className="mr-1">{selectedIds.length}:</span>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction("markRead")} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Lido</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction("markUnread")} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Não lido</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction(activeFolder === "archived" ? "unarchive" : "archive")} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Arquivar</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction("toggleStar", { starred: true })} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Estrela</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction("snooze", { snoozedUntil: new Date(Date.now() + 86400 * 1000).toISOString() })} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Adiar</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction(activeFolder === "spam" ? "notSpam" : "spam")} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Spam</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction(activeFolder === "trash" ? "restore" : "trash")} className="px-2 py-0.5 rounded-full bg-white cursor-pointer">Lixeira</button>
                    <button type="button" disabled={bulkBusy} onClick={() => handleBulkAction("deleteForever")} className="px-2 py-0.5 rounded-full bg-red-600 text-white cursor-pointer">Excluir</button>
                    <button
                      type="button"
                      onClick={() => {
                        const owner = window.prompt("Nome do responsável:");
                        if (owner !== null) handleBulkAssignOwner(owner);
                      }}
                      className="px-2 py-0.5 rounded-full bg-white cursor-pointer"
                    >
                      Dono
                    </button>
                    <select
                      defaultValue=""
                      onChange={(e) => e.target.value && handleBulkMoveStage(e.target.value)}
                      className="px-1.5 py-0.5 rounded-full bg-white outline-none cursor-pointer"
                    >
                      <option value="">Etapa</option>
                      <option value="chegou">Chegou</option>
                      <option value="conversando">Conversando</option>
                      <option value="proposta">Proposta</option>
                      <option value="reuniao">Reunião</option>
                      <option value="fechou">Fechou</option>
                    </select>
                    {labels.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => e.target.value && handleBulkAction("applyLabel", { labelId: e.target.value })}
                        className="px-1.5 py-0.5 rounded-full bg-white outline-none cursor-pointer"
                      >
                        <option value="">+ Pasta</option>
                        {labels.map((l) => (
                          <option key={l.externalLabelId} value={l.externalLabelId}>{l.name}</option>
                        ))}
                      </select>
                    )}
                    <button type="button" onClick={handleBulkCreateLeads} className="px-2 py-0.5 rounded-full bg-[#6c63ff] text-white cursor-pointer">
                      + Leads
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto no-scrollbar py-1.5">
              {loadingMessages ? (
                <div className="p-4 space-y-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="animate-pulse space-y-2 p-2">
                      <div className="h-3.5 bg-[#f1effe] rounded-full w-1/2" />
                      <div className="h-3 bg-[#f4f5f9] rounded-full w-3/4" />
                    </div>
                  ))}
                </div>
              ) : filteredEmails.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Mail className="w-8 h-8 text-[#94a3b8] mx-auto" />
                  <p className="text-xs font-bold text-[#18181b]">Nenhum e-mail encontrado</p>
                </div>
              ) : (
                filteredEmails.map((email) => {
                  const isSelected = selectedEmail?.id === email.id;
                  const senderName = email.from.split("<")[0].replace(/"/g, "").trim() || email.from;

                  return (
                    <div
                      key={email.id}
                      onClick={() => handleOpenEmail(email)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({ email, x: e.clientX, y: e.clientY });
                      }}
                      className={`mx-2 my-0.5 px-3.5 py-3 rounded-2xl cursor-pointer transition-colors select-none border-b border-[#eef0f6] last:border-b-0 ${
                        isSelected
                          ? "bg-[#f1effe] border-transparent"
                          : "bg-white hover:bg-[#f8f9fc]"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {selectionMode && (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(email.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, email.id]
                                  : prev.filter((id) => id !== email.id)
                              )
                            }
                            className="w-3.5 h-3.5 mt-1 accent-[#6c63ff] cursor-pointer shrink-0"
                          />
                        )}
                        {!email.isRead && (
                          <span className="w-2.5 h-2.5 rounded-full bg-[#16a34a] shrink-0 mt-1" />
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-extrabold text-[#18181b] truncate">
                              {senderName}
                            </span>
                            <span className="text-[11px] font-semibold text-[#64748b] shrink-0">
                              {email.date}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-[#18181b] truncate flex items-center gap-1">
                            {email.isPinned && <Pin className="w-3 h-3 text-[#6c63ff] rotate-45 shrink-0" />}
                            <span className="truncate">{email.subject}</span>
                          </p>
                          <p className="text-[11.5px] text-[#64748b] line-clamp-2 leading-snug">
                            {email.snippet}
                          </p>

                          {activeFolder === "scheduled" && (
                            <div className="flex items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => handleScheduledAction(email.id, "sendNow")}
                                className="px-2 py-0.5 rounded-full bg-[#6c63ff] text-white text-[10px] font-bold cursor-pointer"
                              >
                                Enviar agora
                              </button>
                              <button
                                type="button"
                                onClick={() => handleScheduledAction(email.id, "cancelToDraft")}
                                className="px-2 py-0.5 rounded-full bg-[#f4f5f9] text-[#475569] text-[10px] font-bold cursor-pointer"
                              >
                                P/ Rascunho
                              </button>
                            </div>
                          )}

                          {activeFolder === "drafts" && (
                            <div
                              className="pt-1"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReplyData({
                                  to: email.to,
                                  cc: email.cc,
                                  bcc: email.bcc,
                                  subject: email.subject === "(Sem assunto)" ? "" : email.subject,
                                  body: email.body,
                                  draftId: email.id,
                                });
                                setIsComposeOpen(true);
                              }}
                            >
                              <span className="text-[10.5px] font-bold text-[#6c63ff] hover:underline">
                                Continuar rascunho →
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {nextPageToken && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => fetchInbox(status.email, activeFolder, { pageToken: nextPageToken })}
                    disabled={loadingMore}
                    className="px-4 py-1.5 rounded-full bg-[#f8f9fc] hover:bg-[#f1effe] border border-[#eef0f6] text-xs font-bold text-[#6c63ff] cursor-pointer"
                  >
                    {loadingMore ? "Carregando..." : "Carregar mais"}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* PANE 3: LEITURA DO E-MAIL (Direita) */}
          <main className={`${selectedEmail ? "flex" : "hidden md:flex"} flex-1 min-w-0 bg-white flex-col overflow-hidden`}>
            {selectedEmail ? (
              <EmailViewer
                email={selectedEmail}
                loadingBody={loadingEmailBody}
                availableLabels={labels}
                onBack={() => setSelectedEmail(null)}
                onReply={handleReply}
                onReplyAll={handleReplyAll}
                onForward={handleForward}
                onAction={(em, act, payload) => executeEmailAction(em, act, true, undefined, payload)}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#64748b]">
                <div className="w-14 h-14 rounded-2xl bg-[#f1effe] flex items-center justify-center mb-3">
                  <Mail className="w-7 h-7 text-[#6c63ff]" />
                </div>
                <h3 className="text-sm font-extrabold text-[#18181b]">Selecione um e-mail para ler</h3>
                <p className="text-xs text-[#64748b] mt-1 max-w-xs">
                  Clique em qualquer mensagem na lista ou clique com o botão direito para ações rápidas.
                </p>
              </div>
            )}
          </main>
        </div>
      )}

      {/* Menu de Contexto (Botão Direito) */}
      {contextMenu && (
        <div
          style={{ top: Math.min(contextMenu.y, window.innerHeight - 360), left: Math.min(contextMenu.x, window.innerWidth - 230) }}
          className="fixed z-[120] w-56 bg-white border border-[#eef0f6] rounded-2xl shadow-lg p-1.5 text-xs font-medium text-[#18181b] space-y-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={() => { handleOpenEmail(contextMenu.email); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f1effe] hover:text-[#6c63ff] cursor-pointer"><ExternalLink className="w-3.5 h-3.5" /><span>Abrir</span></button>
          <button type="button" onClick={() => { handleReply(contextMenu.email); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f1effe] hover:text-[#6c63ff] cursor-pointer"><Reply className="w-3.5 h-3.5" /><span>Responder</span></button>
          <button type="button" onClick={() => { handleReplyAll(contextMenu.email); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f1effe] hover:text-[#6c63ff] cursor-pointer"><ReplyAll className="w-3.5 h-3.5" /><span>Responder a todos</span></button>
          <button type="button" onClick={() => { handleForward(contextMenu.email); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f1effe] hover:text-[#6c63ff] cursor-pointer"><Forward className="w-3.5 h-3.5" /><span>Encaminhar</span></button>
          <div className="my-1 border-t border-[#eef0f6]" />
          <button type="button" onClick={() => { executeEmailAction(contextMenu.email, contextMenu.email.isRead ? "markUnread" : "markRead", false); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f8f9fc] cursor-pointer"><MailOpen className="w-3.5 h-3.5" /><span>{contextMenu.email.isRead ? "Marcar como não lido" : "Marcar como lido"}</span></button>
          <button type="button" onClick={() => { executeEmailAction(contextMenu.email, "toggleStar", false); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f8f9fc] cursor-pointer"><Star className="w-3.5 h-3.5 text-[#6c63ff]" /><span>{contextMenu.email.isStarred ? "Remover estrela" : "Marcar importante"}</span></button>
          <button type="button" onClick={() => { executeEmailAction(contextMenu.email, "archive", true); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-[#f8f9fc] cursor-pointer"><Archive className="w-3.5 h-3.5" /><span>Arquivar</span></button>
          <button type="button" onClick={() => { executeEmailAction(contextMenu.email, "spam", true); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-amber-50 cursor-pointer"><ShieldAlert className="w-3.5 h-3.5" /><span>Mover para Lixo eletrônico</span></button>
          <button type="button" onClick={() => { executeEmailAction(contextMenu.email, "blockSender", true, undefined, { sender: contextMenu.email.from, matchType: "email" }); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-red-50 text-red-600 cursor-pointer"><Ban className="w-3.5 h-3.5" /><span>Bloquear remetente</span></button>
          <button type="button" onClick={() => { executeEmailAction(contextMenu.email, activeFolder === "trash" || activeFolder === "spam" ? "deleteForever" : "trash", true); setContextMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-red-50 text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /><span>Excluir</span></button>
        </div>
      )}

      {/* Toast de Undo Send (7s) */}
      {pendingSend && (
        <div className="fixed bottom-6 right-6 z-[110] bg-[#18181b] text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs font-semibold">
          <span>
            Enviando para <strong>{pendingSend.to}</strong> ({undoSecondsLeft}s)...
          </span>
          <button
            type="button"
            onClick={handleUndoSend}
            className="px-3 py-1 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white font-bold flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Desfazer</span>
          </button>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* MODAL DE COMPOSIÇÃO DE E-MAIL                        */}
      {/* ---------------------------------------------------- */}
      <ComposeModal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        onSuccess={() => {
          fetchInbox(status.email, activeFolder === "scheduled" ? "scheduled" : "sent");
        }}
        onQueueSend={handleQueueSend}
        accounts={accountsList}
        activeAccountEmail={status.email}
        knownContacts={messages.map((m) => ({
          name: m.from.split("<")[0].trim() || m.from,
          email: m.from.includes("<") ? m.from.split("<")[1].replace(">", "").trim() : m.from,
        }))}
        initialTo={replyData?.to}
        initialCc={replyData?.cc}
        initialBcc={replyData?.bcc}
        initialSubject={replyData?.subject}
        initialBody={replyData?.body}
        initialAttachments={replyData?.attachments}
        initialThreadId={replyData?.threadId}
        initialInReplyTo={replyData?.inReplyTo}
        initialReferencesHeader={replyData?.referencesHeader}
        initialDraftId={replyData?.draftId}
      />
    </div>
  );
}
