const DB_NAME = 'bnl_showroom_custom_glb_db';
const STORE_NAME = 'models';
const DB_VERSION = 1;

export interface CustomGlbRecord {
  bikeId: string;
  fileName: string;
  data: ArrayBuffer;
  updatedAt: number;
}

const memoryFallback = new Map<string, CustomGlbRecord>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'bikeId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveCustomGlb(
  bikeId: string,
  fileName: string,
  data: ArrayBuffer
): Promise<void> {
  const record: CustomGlbRecord = {
    bikeId,
    fileName,
    data,
    updatedAt: Date.now(),
  };
  memoryFallback.set(bikeId, record);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Session memoryFallback already holds the uploaded model
  }
}

export async function getCustomGlb(bikeId: string): Promise<CustomGlbRecord | null> {
  const mem = memoryFallback.get(bikeId);
  if (mem) return mem;

  try {
    const db = await openDb();
    const res = await new Promise<CustomGlbRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(bikeId);
      req.onsuccess = () => resolve((req.result as CustomGlbRecord | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res) memoryFallback.set(bikeId, res);
    return res;
  } catch {
    return null;
  }
}

export async function removeCustomGlb(bikeId: string): Promise<void> {
  memoryFallback.delete(bikeId);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(bikeId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage cleanup error
  }
}
