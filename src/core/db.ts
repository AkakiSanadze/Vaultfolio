import { VaultMetadata, EncryptedVaultRecord } from './models';

const DB_NAME = 'VaultDB';
const DB_VERSION = 1;

const META_STORE = 'vault_meta';
const SECURE_STORE = 'vault_secure_store';

let dbInstance: IDBDatabase | null = null;

export async function openVaultDB(): Promise<IDBDatabase> {
  if (dbInstance) return dbInstance;

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SECURE_STORE)) {
        db.createObjectStore(SECURE_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = (event.target as IDBOpenDBRequest).result;
      dbInstance.onclose = () => {
        dbInstance = null;
      };
      dbInstance.onversionchange = () => {
        dbInstance?.close();
        dbInstance = null;
      };
      resolve(dbInstance);
    };

    request.onerror = (event) => {
      reject(new Error(`Failed to open IndexedDB: ${(event.target as IDBOpenDBRequest).error?.message}`));
    };
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      const isPersisted = await navigator.storage.persisted();
      if (!isPersisted) {
        return await navigator.storage.persist();
      }
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

const LS_META_KEY = 'vaultfolio_meta_mirror';
const LS_RECORD_KEY = 'vaultfolio_record_mirror';

function getLocalMirror<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setLocalMirror(key: string, val: any): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    }
    return false;
  } catch {
    // Quota exceeded or disabled
    return false;
  }
}

function clearLocalMirror(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_META_KEY);
      localStorage.removeItem(LS_RECORD_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function hasExistingVault(): Promise<boolean> {
  try {
    const db = await openVaultDB();
    const hasInIdb = await new Promise<boolean>((resolve) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const store = tx.objectStore(META_STORE);
      const request = store.get('config');
      request.onsuccess = () => resolve(Boolean(request.result));
      request.onerror = () => resolve(false);
    });

    if (hasInIdb) return true;

    // Check localStorage mirror fallback
    return Boolean(getLocalMirror(LS_META_KEY) && getLocalMirror(LS_RECORD_KEY));
  } catch {
    // Fallback directly to localStorage check
    return Boolean(getLocalMirror(LS_META_KEY) && getLocalMirror(LS_RECORD_KEY));
  }
}

export async function getVaultMetadata(): Promise<VaultMetadata | null> {
  try {
    const db = await openVaultDB();
    const meta = await new Promise<VaultMetadata | null>((resolve) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const store = tx.objectStore(META_STORE);
      const request = store.get('config');
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });

    if (meta) return meta;
    return getLocalMirror<VaultMetadata>(LS_META_KEY);
  } catch {
    return getLocalMirror<VaultMetadata>(LS_META_KEY);
  }
}

export async function getEncryptedRecord(): Promise<EncryptedVaultRecord | null> {
  try {
    const db = await openVaultDB();
    const record = await new Promise<EncryptedVaultRecord | null>((resolve) => {
      const tx = db.transaction(SECURE_STORE, 'readonly');
      const store = tx.objectStore(SECURE_STORE);
      const request = store.get('portfolio_payload');
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });

    if (record) return record;
    return getLocalMirror<EncryptedVaultRecord>(LS_RECORD_KEY);
  } catch {
    return getLocalMirror<EncryptedVaultRecord>(LS_RECORD_KEY);
  }
}

export async function saveVaultAtomic(
  meta: VaultMetadata,
  record: EncryptedVaultRecord
): Promise<void> {
  // Always mirror encrypted ciphertext to localStorage first (zero-knowledge, instantly safe)
  const metaMirrored = setLocalMirror(LS_META_KEY, meta);
  const recordMirrored = setLocalMirror(LS_RECORD_KEY, record);
  const mirrorSucceeded = metaMirrored && recordMirrored;

  try {
    const db = await openVaultDB();

    await new Promise<void>((resolve, reject) => {
      // Atomic multi-store readwrite transaction
      const tx = db.transaction([META_STORE, SECURE_STORE], 'readwrite');
      const metaStore = tx.objectStore(META_STORE);
      const secureStore = tx.objectStore(SECURE_STORE);

      metaStore.put(meta);
      secureStore.put(record);

      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        if (mirrorSucceeded) {
          resolve();
        } else {
          reject(new Error('Failed to persist vault to IndexedDB and localStorage.'));
        }
      };
      tx.onabort = () => {
        if (mirrorSucceeded) {
          resolve();
        } else {
          reject(new Error('Vault save transaction aborted.'));
        }
      };
    });
  } catch (err) {
    if (!mirrorSucceeded) {
      throw err instanceof Error ? err : new Error('Failed to save vault.');
    }
  }
}

export async function clearVaultDatabase(): Promise<void> {
  clearLocalMirror();
  try {
    const db = await openVaultDB();
    return new Promise((resolve) => {
      const tx = db.transaction([META_STORE, SECURE_STORE], 'readwrite');
      tx.objectStore(META_STORE).clear();
      tx.objectStore(SECURE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}
