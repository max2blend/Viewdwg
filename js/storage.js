// IndexedDB local library for Viewdwg: stores opened DWG/DXF files + thumbnails + timestamps
// so mobile users can browse, sort by time, switch Grid/List/Timeline views without re-picking files.

const DB_NAME = 'viewdwg_library';
const DB_VER = 1;
const STORE = 'drawings';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export function makeFileId(name, size, lastModified) {
  return `${name}__${size}__${lastModified || 0}`;
}

export async function saveDrawing(entry) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const getReq = store.get(entry.id);
    getReq.onsuccess = () => {
      const existing = getReq.result;
      const merged = {
        ...existing,
        ...entry,
        pinned: existing?.pinned ?? entry.pinned ?? false,
        openedAt: Date.now(),
      };
      store.put(merged);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateDrawingMeta(id, patch) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      const rec = req.result;
      if (rec) store.put({ ...rec, ...patch });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listDrawingsMeta() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const items = [];
    const cur = store.openCursor();
    cur.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        const { buf, ...meta } = cursor.value;
        items.push(meta);
        cursor.continue();
      } else {
        resolve(items);
      }
    };
    cur.onerror = () => reject(cur.error);
  });
}

export async function getDrawing(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function togglePinDrawing(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      const rec = req.result;
      if (rec) store.put({ ...rec, pinned: !rec.pinned });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteDrawing(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
