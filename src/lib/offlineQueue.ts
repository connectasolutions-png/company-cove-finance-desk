/**
 * Etapa 69 — Fila offline do PWA.
 * Guarda ações (criar cobrança, registrar pagamento etc.) em IndexedDB quando o
 * dispositivo está sem internet e reenvia automaticamente quando a conexão volta.
 */

export interface QueuedAction {
  id: string;
  label: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  created_at: string;
  attempts: number;
}

const DB_NAME = "cf-offline";
const STORE = "queue";
const EVENT_NAME = "cf-offline-queue-change";

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function notifyChange(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ambiente sem CustomEvent
  }
}

export function onQueueChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENT_NAME, listener);
  return () => window.removeEventListener(EVENT_NAME, listener);
}

export async function enqueueAction(input: {
  label: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}): Promise<QueuedAction | null> {
  if (!hasIndexedDb()) return null;
  const action: QueuedAction = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    label: input.label,
    url: input.url,
    method: input.method,
    headers: input.headers,
    body: input.body,
    created_at: new Date().toISOString(),
    attempts: 0,
  };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(action);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyChange();
    return action;
  } catch {
    return null;
  }
}

export async function listQueuedActions(): Promise<QueuedAction[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openDb();
    const items = await new Promise<QueuedAction[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result ?? []) as QueuedAction[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  } catch {
    return [];
  }
}

export async function removeQueuedAction(id: string): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyChange();
  } catch {
    // ignora falha ao remover
  }
}

export async function flushQueue(): Promise<{ sent: number; failed: number; remaining: number }> {
  if (typeof window === "undefined") return { sent: 0, failed: 0, remaining: 0 };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const pending = await listQueuedActions();
    return { sent: 0, failed: 0, remaining: pending.length };
  }
  const items = await listQueuedActions();
  let sent = 0;
  let failed = 0;
  for (const item of items) {
    try {
      const resp = await fetch(item.url, {
        method: item.method,
        headers: item.headers,
        body: item.body,
      });
      // 2xx, 4xx (erro de negócio) ou 401/403 não devem ficar presos na fila.
      if (resp.ok || (resp.status >= 400 && resp.status < 500)) {
        await removeQueuedAction(item.id);
        if (resp.ok) sent += 1;
        else failed += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  const remaining = (await listQueuedActions()).length;
  return { sent, failed, remaining };
}
