import type { QuickPayOsState } from './types.ts';

const IDB_NAME = 'quickpay_merchant_os_db';
const IDB_VERSION = 1;
const STORE_NAME = 'workspace_state';
const STATE_KEY = 'acme_ind_001_v1';
const LOCAL_FALLBACK_KEY = 'quickpay_os_state_backup_v1';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function loadPersistedOsState(): Promise<QuickPayOsState | null> {
  try {
    const db = await openIdb();
    const result = await new Promise<QuickPayOsState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(STATE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as QuickPayOsState) ?? null);
      getReq.onerror = () => reject(getReq.error);
    });
    if (result && Array.isArray(result.transactions) && result.transactions.length >= 2200) {
      return result;
    }
  } catch {
    // Fallback to localStorage below if IndexedDB blocked
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as QuickPayOsState;
        if (parsed && Array.isArray(parsed.transactions) && parsed.transactions.length >= 2200) {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage errors
  }

  return null;
}

export async function savePersistedOsState(state: QuickPayOsState): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(state, STATE_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
  } catch {
    // Fallback to localStorage if IndexedDB fails
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(state));
      }
    } catch {
      // Ignore quota errors
    }
  }
}
