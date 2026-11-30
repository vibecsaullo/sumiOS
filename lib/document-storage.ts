const DB_NAME = "sumios_documents_db";
const DB_VERSION = 1;
const STORE_NAME = "files";

function openDocsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB indisponível"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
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

export async function saveDocumentBlob(id: string, file: Blob): Promise<void> {
  // 1. Sempre salva cópia local imediata no IndexedDB para resposta instantânea
  try {
    const db = await openDocsDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(file, id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error("Erro ao salvar arquivo local"));
      };
    });
  } catch {}

  // 2. Envia para o Supabase Storage (nuvem) com verificação de SHA-256
  try {
    const checksum = await computeSha256Hex(file);
    const form = new FormData();
    form.append("id", id);
    form.append("file", file, id);
    if (checksum) form.append("checksum", checksum);
    await fetch("/api/documents/cloud", {
      method: "POST",
      body: form,
    });
  } catch {}
}

export async function getDocumentBlob(id: string): Promise<Blob | null> {
  // 1. Tenta cache local primeiro
  try {
    const db = await openDocsDB();
    const localBlob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as Blob) || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error("Erro ao ler arquivo"));
      };
    });
    if (localBlob) return localBlob;
  } catch {}

  // 2. Fallback para nuvem (Supabase Storage) quando acessado de outro dispositivo
  try {
    const res = await fetch(`/api/documents/cloud?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const cloudBlob = await res.blob();
    // Armazena no cache local para próximas aberturas
    try {
      const db = await openDocsDB();
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(cloudBlob, id);
      tx.oncomplete = () => db.close();
    } catch {}
    return cloudBlob;
  } catch {
    return null;
  }
}

export async function deleteDocumentBlob(id: string): Promise<void> {
  try {
    const db = await openDocsDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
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

  try {
    await fetch(`/api/documents/cloud?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch {}
}

/**
 * Migra arquivos do IndexedDB local para o Supabase Storage com validação
 * de integridade (SHA-256 + tamanho). Nunca apaga o arquivo local antes da
 * confirmação do servidor.
 */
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
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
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
