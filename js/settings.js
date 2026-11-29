/**
 * settings.js — Two kinds of settings:
 *   1. Preferences (theme, digits, language) → LocalStorage (small, per-device UI choices).
 *   2. Financial settings (currency, last backup date) → IndexedDB "settings" store,
 *      so they travel with backups and stay consistent with stored amounts.
 */
import * as db from './database.js';
import { CURRENCIES, DEFAULT_CURRENCY, getCurrency, rescaleMinor, nowISO } from './utilities.js';

export const APP_VERSION = '1.0.0';
const PREFS_KEY = 'wayn-msha:prefs';

const DEFAULT_PREFS = { theme: 'system', digits: 'latn', lang: 'ar', hideAmounts: false };

export function getPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return { ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setPrefs(patch) {
  const next = { ...getPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch { /* storage may be unavailable (private mode) — keep in memory only */ }
  return next;
}

export function clearPrefs() {
  try { localStorage.removeItem(PREFS_KEY); } catch { /* ignore */ }
}

/* ---------------- IndexedDB settings ---------------- */

export async function getSetting(key, fallback = null) {
  const rec = await db.get('settings', key);
  return rec ? rec.value : fallback;
}

export function setSetting(key, value) {
  return db.put('settings', { key, value, updatedAt: nowISO() });
}

export async function getCurrencyCode() {
  const code = await getSetting('currency', DEFAULT_CURRENCY);
  return CURRENCIES[code] ? code : DEFAULT_CURRENCY;
}

/**
 * Changes the app currency. There is no exchange-rate conversion (the app is offline);
 * amounts keep their face value and are only rescaled when minor digits differ
 * (e.g. LYD 3 digits → USD 2 digits). Everything is rewritten in ONE atomic transaction.
 */
export async function changeCurrency(newCode) {
  if (!CURRENCIES[newCode]) throw new Error('unknown currency');
  const oldCode = await getCurrencyCode();
  if (oldCode === newCode) return;
  const from = getCurrency(oldCode).minorDigits;
  const to = getCurrency(newCode).minorDigits;
  const ts = nowISO();
  const fix = (v) => Math.max(1, rescaleMinor(v, from, to));

  await db.runTransaction(['transactions', 'budgets', 'savingsGoals', 'settings'], 'readwrite', (s) => {
    s.transactions.openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) return;
      c.update({ ...c.value, amountMinor: fix(c.value.amountMinor), currency: newCode, updatedAt: ts });
      c.continue();
    };
    s.budgets.openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) return;
      c.update({ ...c.value, amountMinor: fix(c.value.amountMinor), updatedAt: ts });
      c.continue();
    };
    s.savingsGoals.openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) return;
      const g = c.value;
      c.update({
        ...g,
        targetMinor: fix(g.targetMinor),
        contributions: (g.contributions || []).map((x) => ({ ...x, amountMinor: fix(x.amountMinor) })),
        updatedAt: ts,
      });
      c.continue();
    };
    s.settings.put({ key: 'currency', value: newCode, updatedAt: ts });
  });
}

/** Asks the browser to keep IndexedDB data even under storage pressure. */
export async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return null;
  return navigator.storage.persist();
}

export async function storageInfo() {
  const info = { persisted: null, usage: null, quota: null };
  try {
    if (navigator.storage?.persisted) info.persisted = await navigator.storage.persisted();
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      info.usage = est.usage ?? null;
      info.quota = est.quota ?? null;
    }
  } catch { /* not supported */ }
  return info;
}
