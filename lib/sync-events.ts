"use client";

export type SyncScope = "projects" | "leads" | "finance" | "all";

const SYNC_EVENT_NAME = "sumios:data-sync";
const CHANNEL_NAME = "sumios-data-sync";

export function emitDataSync(scope: SyncScope = "all"): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME, { detail: { scope } }));
  } catch {}
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ scope, ts: Date.now() });
      ch.close();
    }
  } catch {}
}

export function subscribeDataSync(onSync: (scope: SyncScope) => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleCustom = (e: Event) => {
    const detail = (e as CustomEvent<{ scope?: SyncScope }>).detail;
    onSync(detail?.scope || "all");
  };
  const handleStorage = () => onSync("all");
  const handleFocus = () => onSync("all");
  const handleVisibility = () => {
    if (!document.hidden) onSync("all");
  };

  window.addEventListener(SYNC_EVENT_NAME, handleCustom);
  window.addEventListener("storage", handleStorage);
  window.addEventListener("focus", handleFocus);
  document.addEventListener("visibilitychange", handleVisibility);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (ev) => {
        onSync(ev.data?.scope || "all");
      };
    }
  } catch {}

  return () => {
    window.removeEventListener(SYNC_EVENT_NAME, handleCustom);
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("focus", handleFocus);
    document.removeEventListener("visibilitychange", handleVisibility);
    if (channel) {
      try {
        channel.close();
      } catch {}
    }
  };
}
