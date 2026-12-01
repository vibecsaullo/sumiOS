const DB_NAME = "sumios_documents_db";
const DB_VERSION = 2;
const STORE_FILES = "files";
const STORE_QUEUE = "upload_queue";

export interface DocumentUploadMeta {
  name?: string;
  category?: string;
  fileType?: string;
  sizeLabel?: string;
  clientName?: string;
  changeNote?: string;
}

export interface QueuedUploadItem {
  queueId: string;
  docId: string;
  meta: DocumentUploadMeta;
  checksum: string | null;
  attempts: number;
  nextRetryAt: number;
  status: "pending" | "uploading" | "error";
  lastError?: string;
  createdAt: number;
}

export interface DocumentQueueSummary {
  pendingCount: number;
  errorCount: number;
  uploadingCount: number;
  isOnline: boolean;
  items: QueuedUploadItem[];
}

const listeners = new Set<(summary: DocumentQueueSummary) => void>();
let isProcessingQueue = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let initializedListeners = false;

function openDocsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB indisponível"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES);
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "queueId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Erro ao abrir IndexedDB"));
  });
}

async function computeSha256Hex(blob: Blob): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

async function getAllQueueItems(): Promise<QueuedUploadItem[]> {
  try {
    const db = await openDocsDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_QUEUE, "readonly");
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as QueuedUploadItem[]) || []);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

async function putQueueItem(item: QueuedUploadItem): Promise<void> {
  try {
    const db = await openDocsDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_QUEUE, "readwrite");
      tx.objectStore(STORE_QUEUE).put(item);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {}
}

async function removeQueueItem(queueId: string): Promise<void> {
  try {
    const db = await openDocsDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_QUEUE, "readwrite");
      tx.objectStore(STORE_QUEUE).delete(queueId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {}
}

async function getLocalBlobOnly(key: string): Promise<Blob | null> {
  try {
    const db = await openDocsDB();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(STORE_FILES, "readonly");
      const req = tx.objectStore(STORE_FILES).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as Blob) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

async function putLocalBlobOnly(key: string, file: Blob): Promise<void> {
  const db = await openDocsDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, "readwrite");
    tx.objectStore(STORE_FILES).put(file, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Erro ao salvar arquivo local"));
    };
  });
}

export async function getDocumentQueueSummary(): Promise<DocumentQueueSummary> {
  const items = await getAllQueueItems();
  return {
    pendingCount: items.filter((i) => i.status === "pending").length,
    errorCount: items.filter((i) => i.status === "error").length,
    uploadingCount: items.filter((i) => i.status === "uploading").length,
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
    items,
  };
}

async function notifyListeners(): Promise<void> {
  const summary = await getDocumentQueueSummary();
  listeners.forEach((cb) => {
    try {
      cb(summary);
    } catch {}
  });
}

export function subscribeDocumentSyncStatus(
  cb: (summary: DocumentQueueSummary) => void
): () => void {
  listeners.add(cb);
  void getDocumentQueueSummary().then((s) => cb(s));
  initDocumentSyncQueue();
  return () => {
    listeners.delete(cb);
  };
}

export function initDocumentSyncQueue(): void {
  if (typeof window === "undefined" || initializedListeners) return;
  initializedListeners = true;

  const trigger = () => {
    void processDocumentUploadQueue();
  };

  window.addEventListener("online", trigger);
  window.addEventListener("focus", trigger);
  // Retoma fila pendente após reinicialização/reload
  setTimeout(trigger, 1200);
}

export async function processDocumentUploadQueue(): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  if (typeof window === "undefined" || isProcessingQueue) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await notifyListeners();
    return { processed: 0, succeeded: 0, failed: 0 };
  }

  isProcessingQueue = true;
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  try {
    const now = Date.now();
    const items = (await getAllQueueItems()).sort((a, b) => a.createdAt - b.createdAt);

    for (const item of items) {
      if (item.nextRetryAt > now) continue;
      processed += 1;

      const blob = await getLocalBlobOnly(item.docId);
      if (!blob) {
        await removeQueueItem(item.queueId);
        continue;
      }

      await putQueueItem({ ...item, status: "uploading" });
      await notifyListeners();

      try {
        const checksum = item.checksum || (await computeSha256Hex(blob));
        const form = new FormData();
        form.append("id", item.docId);
        form.append("file", blob, item.meta.name || item.docId);
        if (checksum) form.append("checksum", checksum);
        if (item.meta.name) form.append("name", item.meta.name);
        if (item.meta.category) form.append("category", item.meta.category);
        if (item.meta.fileType) form.append("fileType", item.meta.fileType);
        if (item.meta.sizeLabel) form.append("sizeLabel", item.meta.sizeLabel);
        if (item.meta.clientName) form.append("clientName", item.meta.clientName);
        if (item.meta.changeNote) form.append("changeNote", item.meta.changeNote);

        const res = await fetch("/api/documents/cloud", {
          method: "POST",
          body: form,
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok && data.ok && data.verified) {
          await removeQueueItem(item.queueId);
          succeeded += 1;
        } else {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
      } catch (err: any) {
        failed += 1;
        const attempts = item.attempts + 1;
        const backoffMs = Math.min(60000, 2000 * Math.pow(2, Math.min(attempts - 1, 5)));
        await putQueueItem({
          ...item,
          attempts,
          status: "error",
          lastError: err?.message || "Falha de rede ao sincronizar",
          nextRetryAt: Date.now() + backoffMs,
        });
      }
    }
  } finally {
    isProcessingQueue = false;
    await notifyListeners();

    const remaining = await getAllQueueItems();
    if (remaining.length > 0 && !retryTimer) {
      const soonest = Math.min(...remaining.map((r) => r.nextRetryAt));
      const delay = Math.max(2000, soonest - Date.now());
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void processDocumentUploadQueue();
      }, delay);
    }
  }

  return { processed, succeeded, failed };
}

export async function saveDocumentBlob(
  id: string,
  file: Blob,
  meta: DocumentUploadMeta = {}
): Promise<{ queued: boolean; checksum: string | null }> {
  // 1. Sempre salva cópia local imediata no IndexedDB para resposta instantânea e resiliência offline
  try {
    await putLocalBlobOnly(id, file);
  } catch {}

  const checksum = await computeSha256Hex(file);

  // 2. Enfileira upload resiliente (persiste mesmo se fechar aba / cair internet)
  const queueItem: QueuedUploadItem = {
    queueId: `${id}-${Date.now()}`,
    docId: id,
    meta,
    checksum,
    attempts: 0,
    nextRetryAt: 0,
    status: "pending",
    createdAt: Date.now(),
  };

  await putQueueItem(queueItem);
  await notifyListeners();
  initDocumentSyncQueue();

  // 3. Tenta enviar imediatamente em background
  await processDocumentUploadQueue();
  return { queued: true, checksum };
}

export async function getDocumentBlob(
  id: string,
  versionNumber?: number
): Promise<Blob | null> {
  // Se pediu versão específica, busca direto da nuvem para garantir versão exata
  if (!versionNumber) {
    const localBlob = await getLocalBlobOnly(id);
    if (localBlob) return localBlob;
  }

  try {
    const qs = versionNumber
      ? `id=${encodeURIComponent(id)}&version=${versionNumber}`
      : `id=${encodeURIComponent(id)}`;
    const res = await fetch(`/api/documents/cloud?${qs}`);
    if (!res.ok) return null;
    const cloudBlob = await res.blob();
    if (!versionNumber) {
      try {
        await putLocalBlobOnly(id, cloudBlob);
      } catch {}
    }
    return cloudBlob;
  } catch {
    return null;
  }
}

export async function deleteDocumentBlob(
  id: string,
  permanent = false
): Promise<{ ok: boolean; error?: string }> {
  if (permanent) {
    try {
      const db = await openDocsDB();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_FILES, "readwrite");
        tx.objectStore(STORE_FILES).delete(id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      });
    } catch {}
  }

  try {
    const url = permanent
      ? `/api/documents/cloud?id=${encodeURIComponent(id)}&permanent=true`
      : `/api/documents/cloud?id=${encodeURIComponent(id)}`;
    const res = await fetch(url, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, error: data.error };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao excluir documento" };
  }
}

export async function migrateLocalIndexedDbToCloud(): Promise<{
  totalLocal: number;
  migrated: number;
  verified: number;
  failed: number;
}> {
  const report = { totalLocal: 0, migrated: 0, verified: 0, failed: 0 };
  try {
    const db = await openDocsDB();
    const entries = await new Promise<Array<{ id: string; blob: Blob }>>((resolve) => {
      const tx = db.transaction(STORE_FILES, "readonly");
      const store = tx.objectStore(STORE_FILES);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = async () => {
        const keys = keysReq.result as string[];
        const out: Array<{ id: string; blob: Blob }> = [];
        for (const k of keys) {
          const val = await new Promise<Blob | null>((res) => {
            const r = store.get(k);
            r.onsuccess = () => res((r.result as Blob) || null);
            r.onerror = () => res(null);
          });
          if (val) out.push({ id: String(k), blob: val });
        }
        db.close();
        resolve(out);
      };
      keysReq.onerror = () => {
        db.close();
        resolve([]);
      };
    });

    report.totalLocal = entries.length;
    for (const item of entries) {
      try {
        const checksum = await computeSha256Hex(item.blob);
        const form = new FormData();
        form.append("id", item.id);
        form.append("file", item.blob, item.id);
        if (checksum) form.append("checksum", checksum);
        form.append("migratedFromIdb", "true");

        const res = await fetch("/api/documents/cloud", { method: "POST", body: form });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.ok && json.verified) {
          report.migrated += 1;
          report.verified += 1;
        } else {
          report.failed += 1;
        }
      } catch {
        report.failed += 1;
      }
    }
  } catch {}
  return report;
}
