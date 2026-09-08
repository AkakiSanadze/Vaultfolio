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

export async function hasExistingVault(): Promise<boolean> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const store = tx.objectStore(META_STORE);
    const request = store.get('config');

    request.onsuccess = () => {
      resolve(Boolean(request.result));
    };

    request.onerror = () => {
      reject(new Error('Failed to check vault metadata in database.'));
    };
  });
}

export async function getVaultMetadata(): Promise<VaultMetadata | null> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const store = tx.objectStore(META_STORE);
    const request = store.get('config');

    request.onsuccess = () => {
      resolve(request.result || null);
    };

    request.onerror = () => {
      reject(new Error('Failed to load vault metadata.'));
    };
  });
}

export async function getEncryptedRecord(): Promise<EncryptedVaultRecord | null> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SECURE_STORE, 'readonly');
    const store = tx.objectStore(SECURE_STORE);
    const request = store.get('portfolio_payload');

    request.onsuccess = () => {
      resolve(request.result || null);
    };

    request.onerror = () => {
      reject(new Error('Failed to load encrypted vault record.'));
    };
  });
}

export async function saveVaultAtomic(
  meta: VaultMetadata,
  record: EncryptedVaultRecord
): Promise<void> {
  const db = await openVaultDB();

  return new Promise((resolve, reject) => {
    // Atomic multi-store readwrite transaction
    const tx = db.transaction([META_STORE, SECURE_STORE], 'readwrite');
    const metaStore = tx.objectStore(META_STORE);
    const secureStore = tx.objectStore(SECURE_STORE);

    metaStore.put(meta);
    secureStore.put(record);

    tx.oncomplete = () => {
      resolve();
    };

    tx.onerror = () => {
      reject(new Error(`Failed to save vault atomically: ${tx.error?.message}`));
    };

    tx.onabort = () => {
      reject(new Error('Transaction aborted during atomic save.'));
    };
  });
}

export async function clearVaultDatabase(): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([META_STORE, SECURE_STORE], 'readwrite');
    tx.objectStore(META_STORE).clear();
    tx.objectStore(SECURE_STORE).clear();

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error('Failed to clear database stores.'));
  });
}
