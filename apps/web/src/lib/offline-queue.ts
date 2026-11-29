export interface QueuedMutation {
  id: string;
  userId: string;
  endpoint: string;
  method: 'POST' | 'PATCH';
  payload: Record<string, unknown>;
  idempotencyKey: string;
  status: 'PENDING_SYNC' | 'SYNC_FAILED' | 'SYNC_CONFLICT';
  attempts: number;
  lastError?: string;
  createdAt: string;
}

const DB_NAME = 'sadecbloom_field_offline_v1';
const STORE_NAME = 'mutations';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_user', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const VN_PHONE_PATTERN =
  /(?:\+84|(?<!\d)84|(?<!\d)0)(?:[\s.-]?[35789])(?:[\s.-]?\d){8}(?!\d)/g;
const VN_ID_PATTERN = /(?<!\d)(?:\d{12}|\d{9})(?!\d)/g;

function redactPiiString(input: string): string {
  return input
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(VN_PHONE_PATTERN, '[REDACTED_PHONE]')
    .replace(VN_ID_PATTERN, '[REDACTED_ID]');
}

/**
 * Recursively scrubs Vietnamese phone numbers, 9/12-digit CCCD/CMND numbers,
 * and email addresses from free-text fields before persisting offline drafts.
 */
export function redactClientPii<T>(value: T): T {
  if (typeof value === 'string') {
    return redactPiiString(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactClientPii(entry)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = redactClientPii(entry);
    }
    return out as T;
  }
  return value;
}

export async function enqueueMutation(item: QueuedMutation): Promise<void> {
  const sanitizedItem: QueuedMutation = {
    ...item,
    payload: redactClientPii(item.payload),
    ...(item.lastError !== undefined ? { lastError: redactPiiString(item.lastError) } : {}),
  };
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(sanitizedItem);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listQueuedMutations(userId: string): Promise<QueuedMutation[]> {
  const db = await openOfflineDb();
  const rows = await new Promise<QueuedMutation[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const idx = tx.objectStore(STORE_NAME).index('by_user');
    const req = idx.getAll(userId);
    req.onsuccess = () => resolve((req.result as QueuedMutation[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeQueuedMutation(id: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearUserOfflineData(userId: string): Promise<void> {
  const items = await listQueuedMutations(userId);
  for (const item of items) {
    await removeQueuedMutation(item.id);
  }
}
