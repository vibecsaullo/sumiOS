export interface SharedWhatsAppStatus {
  status: string;
  unreadTotal: number;
  chats?: any[];
}

let cachedStatus: SharedWhatsAppStatus | null = null;
let cachedAt = 0;
let inFlightPromise: Promise<SharedWhatsAppStatus | null> | null = null;
const listeners = new Set<(s: SharedWhatsAppStatus) => void>();

export function subscribeWhatsAppStatus(cb: (s: SharedWhatsAppStatus) => void): () => void {
  listeners.add(cb);
  if (cachedStatus) cb(cachedStatus);
  return () => {
    listeners.delete(cb);
  };
}

export function clearSharedWhatsAppStatus() {
  cachedStatus = null;
  cachedAt = 0;
}

export async function fetchSharedWhatsAppStatus(force = false): Promise<SharedWhatsAppStatus | null> {
  const now = Date.now();
  if (!force && cachedStatus && now - cachedAt < 10_000) {
    return cachedStatus;
  }
  if (inFlightPromise) return inFlightPromise;

  inFlightPromise = fetch("/api/whatsapp/status", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (!data) return null;
      const unreadTotal = Array.isArray(data.chats)
        ? data.chats.reduce((acc: number, c: any) => acc + (c.unreadCount || 0), 0)
        : Number(data.unreadTotal || 0);
      const next: SharedWhatsAppStatus = {
        status: String(data.status || "disconnected"),
        unreadTotal,
        chats: Array.isArray(data.chats) ? data.chats : undefined,
      };
      cachedStatus = next;
      cachedAt = Date.now();
      listeners.forEach((cb) => cb(next));
      return next;
    })
    .catch(() => null)
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}
