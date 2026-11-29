/**
 * database.js — IndexedDB access layer (no business rules, no UI).
 *
 * Database: WaynMshaDB
 * Stores:   transactions, categories, budgets, settings, savingsGoals
 *
 * Schema history (migrations run in order and never drop user data):
 *   v1 — initial stores: transactions(id; idx date,type,categoryId), categories(id),
 *        budgets(id; idx month), settings(key), savingsGoals(id)
 *   v2 — transactions gain a denormalised "month" field + index (fast monthly queries),
 *        compound index [month,type]; categories gain a "type" index.
 */

export const DB_NAME = 'WaynMshaDB';
export const DB_VERSION = 2;
export const STORES = ['transactions', 'categories', 'budgets', 'settings', 'savingsGoals'];

let dbPromise = null;

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Exported for tests: applies every migration between oldVersion and DB_VERSION. */
export function upgradeSchema(db, tx, oldVersion) {
  if (oldVersion < 1) {
    const t = db.createObjectStore('transactions', { keyPath: 'id' });
    t.createIndex('date', 'date');
    t.createIndex('type', 'type');
    t.createIndex('categoryId', 'categoryId');
    db.createObjectStore('categories', { keyPath: 'id' });
    const b = db.createObjectStore('budgets', { keyPath: 'id' });
    b.createIndex('month', 'month');
    db.createObjectStore('settings', { keyPath: 'key' });
    db.createObjectStore('savingsGoals', { keyPath: 'id' });
  }

  if (oldVersion < 2) {
    const t = tx.objectStore('transactions');
    if (!t.indexNames.contains('month')) t.createIndex('month', 'month');
    if (!t.indexNames.contains('month_type')) t.createIndex('month_type', ['month', 'type']);
    // Backfill month on records created by v1.
    t.openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      const rec = cursor.value;
      if (!rec.month && typeof rec.date === 'string') {
        rec.month = rec.date.slice(0, 7);
        cursor.update(rec);
      }
      cursor.continue();
    };
    const c = tx.objectStore('categories');
    if (!c.indexNames.contains('type')) c.createIndex('type', 'type');
  }
  // Future: if (oldVersion < 3) { ... }
}

export function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('IndexedDB is not supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => upgradeSchema(req.result, req.transaction, event.oldVersion);
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgraded the schema: close so the upgrade is not blocked, then reload.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
        globalThis.dispatchEvent?.(new CustomEvent('db-versionchange'));
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => globalThis.dispatchEvent?.(new CustomEvent('db-blocked'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

/**
 * Runs fn inside ONE IndexedDB transaction across the given stores.
 * Everything inside either commits together or aborts together (atomic writes).
 * fn receives an object of stores and may return a value (or a request) to resolve with.
 */
export async function runTransaction(storeNames, mode, fn) {
  const db = await openDatabase();
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  return new Promise((resolve, reject) => {
    let result;
    let tx;
    try {
      tx = db.transaction(names, mode);
    } catch (err) {
      reject(err);
      return;
    }
    const stores = Object.fromEntries(names.map((n) => [n, tx.objectStore(n)]));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    try {
      const out = fn(stores, tx);
      if (out && typeof out === 'object' && 'onsuccess' in out) {
        out.onsuccess = () => { result = out.result; };
      } else if (out && typeof out.then === 'function') {
        // Async callbacks would let the transaction auto-commit early — not allowed.
        tx.abort();
        reject(new Error('runTransaction callback must be synchronous'));
      } else {
        result = out;
      }
    } catch (err) {
      try { tx.abort(); } catch { /* already finished */ }
      reject(err);
    }
  });
}

export function getAll(store) {
  return runTransaction(store, 'readonly', (s) => s[store].getAll());
}

export function get(store, key) {
  return runTransaction(store, 'readonly', (s) => s[store].get(key));
}

export function getAllByIndex(store, indexName, query) {
  return runTransaction(store, 'readonly', (s) => s[store].index(indexName).getAll(query));
}

export function countByIndex(store, indexName, query) {
  return runTransaction(store, 'readonly', (s) => s[store].index(indexName).count(query));
}

export function count(store) {
  return runTransaction(store, 'readonly', (s) => s[store].count());
}

export function put(store, value) {
  return runTransaction(store, 'readwrite', (s) => s[store].put(value));
}

export function putMany(store, values) {
  return runTransaction(store, 'readwrite', (s) => {
    for (const v of values) s[store].put(v);
  });
}

export function remove(store, key) {
  return runTransaction(store, 'readwrite', (s) => s[store].delete(key));
}

/** Reads every store in a single consistent snapshot. */
export function dumpAll() {
  return runTransaction(STORES, 'readonly', (s) => {
    const out = {};
    for (const name of STORES) {
      s[name].getAll().onsuccess = (e) => { out[name] = e.target.result; };
    }
    return out;
  });
}

/** Atomically replaces the content of every store with `data` (missing stores are emptied). */
export function replaceAll(data) {
  return runTransaction(STORES, 'readwrite', (s) => {
    for (const name of STORES) {
      s[name].clear();
      for (const rec of data[name] || []) s[name].put(rec);
    }
  });
}

export function clearAll() {
  return replaceAll({});
}

/** Closes the connection (used by tests and by "delete everything"). */
export async function closeDatabase() {
  if (!dbPromise) return;
  const db = await dbPromise;
  db.close();
  dbPromise = null;
}
