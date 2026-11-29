/**
 * backup.js — JSON backup/restore and CSV export.
 *
 * Export formats are registered in EXPORTERS so new formats (PDF, Excel for Pro) can be added
 * later without touching the financial engine: each exporter receives a data snapshot and
 * returns { blob, filename }.
 *
 * Import is ALL-OR-NOTHING: the whole file is parsed and validated in memory first, and only
 * then written with a single IndexedDB transaction that replaces every store.
 */
import * as db from './database.js';
import { DB_VERSION, STORES } from './database.js';
import { TYPES } from './transactions.js';
import { CATEGORY_TYPES, PROTECTED_IDS, defaultCategoryRecords, categoryName } from './categories.js';
import { budgetId } from './budgets.js';
import { APP_VERSION, setSetting } from './settings.js';
import {
  CURRENCIES, DEFAULT_CURRENCY, getCurrency, isValidMinor, isValidISODate, isValidMonthKey,
  minorToInputString, csvCell, nowISO, todayISO, monthKeyOf,
} from './utilities.js';

export const BACKUP_APP_ID = 'wayn-msha-alratib';
export const BACKUP_FORMAT = 1;
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const SETTINGS_KEYS = new Set(['currency', 'lastBackupAt']);

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export async function createSnapshot() {
  const data = await db.dumpAll();
  const currencyRec = (data.settings || []).find((s) => s.key === 'currency');
  return {
    app: BACKUP_APP_ID,
    format: BACKUP_FORMAT,
    schemaVersion: DB_VERSION,
    appVersion: APP_VERSION,
    exportedAt: nowISO(),
    currency: currencyRec?.value || DEFAULT_CURRENCY,
    data,
  };
}

function jsonExporter(snapshot) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  return { blob, filename: `wayn-msha-backup-${todayISO()}.json` };
}

const CSV_HEADERS = ['التاريخ', 'النوع', 'التصنيف', 'العنوان', 'المبلغ', 'العملة', 'ملاحظة', 'المعرف'];

function csvExporter(snapshot, { month = null } = {}) {
  const cats = new Map((snapshot.data.categories || []).map((c) => [c.id, c]));
  const list = (snapshot.data.transactions || [])
    .filter((t) => !month || t.month === month)
    .sort((a, b) => a.date.localeCompare(b.date));
  const rows = [CSV_HEADERS.map(csvCell).join(',')];
  for (const t of list) {
    const digits = getCurrency(t.currency || snapshot.currency).minorDigits;
    rows.push([
      t.date,
      t.type === 'income' ? 'دخل' : 'مصروف',
      categoryName(cats.get(t.categoryId)),
      t.title,
      minorToInputString(t.amountMinor, digits),
      t.currency || snapshot.currency,
      t.note || '',
      t.id,
    ].map(csvCell).join(','));
  }
  // UTF-8 BOM so Excel shows Arabic correctly.
  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  return { blob, filename: `wayn-msha-${month || 'all'}-${todayISO()}.csv`, count: list.length };
}

export const EXPORTERS = {
  json: { label: 'JSON', exporter: jsonExporter, pro: false },
  csv: { label: 'CSV', exporter: csvExporter, pro: false },
  // pdf: { label: 'PDF', exporter: pdfExporter, pro: true }  ← future Pro format
};

export function registerExporter(key, def) {
  EXPORTERS[key] = def;
}

export async function exportAs(format, options = {}) {
  const def = EXPORTERS[format];
  if (!def) throw new Error(`Unknown export format: ${format}`);
  const snapshot = await createSnapshot();
  const result = await def.exporter(snapshot, options);
  if (format === 'json') await setSetting('lastBackupAt', snapshot.exportedAt);
  return result;
}

/** Triggers a file download (works offline: the blob never leaves the device). */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ------------------------------------------------------------------ */
/* Import validation                                                   */
/* ------------------------------------------------------------------ */

class BackupError extends Error {
  constructor(code, details = []) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

const isStr = (v, max = 1000) => typeof v === 'string' && v.length <= max;
const isNonEmptyStr = (v, max = 1000) => isStr(v, max) && v.trim().length > 0;
const isIso = (v) => isStr(v, 40) && !Number.isNaN(Date.parse(v));

/**
 * Validates and normalises a parsed backup object.
 * Returns { data, summary } or throws BackupError with a list of problems (Arabic).
 */
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new BackupError('backup.errNotObject');
  if (obj.app !== BACKUP_APP_ID) throw new BackupError('backup.errWrongApp');
  if (!Number.isInteger(obj.format) || obj.format < 1) throw new BackupError('backup.errFormat');
  if (obj.format > BACKUP_FORMAT) throw new BackupError('backup.errNewer');
  if (!obj.data || typeof obj.data !== 'object') throw new BackupError('backup.errNoData');

  const problems = [];
  const fail = (msg) => { if (problems.length < 20) problems.push(msg); };
  const src = obj.data;
  for (const name of STORES) {
    if (src[name] !== undefined && !Array.isArray(src[name])) fail(`القسم "${name}" يجب أن يكون قائمة.`);
  }
  if (problems.length) throw new BackupError('backup.errStructure', problems);

  const ts = nowISO();
  const seen = (label) => {
    const set = new Set();
    return (id, i) => {
      if (set.has(id)) { fail(`${label} رقم ${i + 1}: المعرف مكرر.`); return false; }
      set.add(id);
      return true;
    };
  };

  // Settings
  const settings = [];
  for (const [i, s] of (src.settings || []).entries()) {
    if (!s || !isNonEmptyStr(s.key, 60)) { fail(`إعداد رقم ${i + 1}: غير صالح.`); continue; }
    if (!SETTINGS_KEYS.has(s.key)) continue; // ignore unknown keys from future versions
    if (s.key === 'currency' && !CURRENCIES[s.value]) { fail('العملة في النسخة الاحتياطية غير مدعومة.'); continue; }
    if (s.key === 'lastBackupAt' && s.value !== null && !isIso(s.value)) continue;
    settings.push({ key: s.key, value: s.value, updatedAt: isIso(s.updatedAt) ? s.updatedAt : ts });
  }
  const currency = settings.find((s) => s.key === 'currency')?.value || (CURRENCIES[obj.currency] ? obj.currency : DEFAULT_CURRENCY);
  if (!settings.find((s) => s.key === 'currency')) settings.push({ key: 'currency', value: currency, updatedAt: ts });

  // Categories
  const categories = [];
  const catSeen = seen('تصنيف');
  for (const [i, c] of (src.categories || []).entries()) {
    const ok = c && isNonEmptyStr(c.id, 100) && CATEGORY_TYPES.includes(c.type) && isNonEmptyStr(c.nameAr, 60);
    if (!ok) { fail(`تصنيف رقم ${i + 1}: بيانات ناقصة أو غير صالحة.`); continue; }
    if (!catSeen(c.id, i)) continue;
    categories.push({
      id: c.id,
      type: c.type,
      nameAr: c.nameAr.trim(),
      nameEn: isStr(c.nameEn, 60) ? c.nameEn : '',
      icon: isStr(c.icon, 16) && c.icon ? c.icon : '📦',
      color: isStr(c.color, 9) && /^#[0-9a-fA-F]{3,8}$/.test(c.color) ? c.color : '#64748b',
      isDefault: Boolean(c.isDefault),
      order: Number.isFinite(c.order) ? c.order : i,
      createdAt: isIso(c.createdAt) ? c.createdAt : ts,
      updatedAt: isIso(c.updatedAt) ? c.updatedAt : ts,
    });
  }
  // Guarantee fallback categories exist.
  for (const def of defaultCategoryRecords()) {
    if (PROTECTED_IDS.has(def.id) && !categories.find((c) => c.id === def.id)) categories.push(def);
  }
  const catMap = new Map(categories.map((c) => [c.id, c]));

  // Transactions
  const transactions = [];
  const txSeen = seen('عملية');
  for (const [i, t] of (src.transactions || []).entries()) {
    const label = `عملية رقم ${i + 1}`;
    if (!t || typeof t !== 'object') { fail(`${label}: غير صالحة.`); continue; }
    if (!isNonEmptyStr(t.id, 100)) { fail(`${label}: المعرف مفقود.`); continue; }
    if (!isNonEmptyStr(t.title, 200)) { fail(`${label}: العنوان مفقود.`); continue; }
    if (!isValidMinor(t.amountMinor)) { fail(`${label}: المبلغ غير صالح (${String(t.amountMinor).slice(0, 20)}).`); continue; }
    if (!TYPES.includes(t.type)) { fail(`${label}: النوع غير صالح.`); continue; }
    if (!isValidISODate(t.date)) { fail(`${label}: التاريخ غير صالح.`); continue; }
    const cat = catMap.get(t.categoryId);
    if (!cat) { fail(`${label}: التصنيف غير موجود في الملف.`); continue; }
    if (cat.type !== t.type) { fail(`${label}: التصنيف لا يطابق نوع العملية.`); continue; }
    if (t.note !== undefined && t.note !== null && !isStr(t.note, 2000)) { fail(`${label}: الملاحظة غير صالحة.`); continue; }
    if (!txSeen(t.id, i)) continue;
    transactions.push({
      id: t.id,
      title: t.title.trim().slice(0, 80),
      amountMinor: t.amountMinor,
      currency: CURRENCIES[t.currency] ? t.currency : currency,
      type: t.type,
      categoryId: t.categoryId,
      date: t.date,
      month: monthKeyOf(t.date),
      note: (t.note || '').slice(0, 500),
      ...(isNonEmptyStr(t.savingsGoalId, 100) ? { savingsGoalId: t.savingsGoalId } : {}),
      createdAt: isIso(t.createdAt) ? t.createdAt : ts,
      updatedAt: isIso(t.updatedAt) ? t.updatedAt : ts,
    });
  }

  // Budgets
  const budgets = [];
  const bSeen = seen('ميزانية');
  for (const [i, b] of (src.budgets || []).entries()) {
    const label = `ميزانية رقم ${i + 1}`;
    if (!b || !isValidMonthKey(b.month)) { fail(`${label}: الشهر غير صالح.`); continue; }
    if (!isValidMinor(b.amountMinor)) { fail(`${label}: المبلغ غير صالح.`); continue; }
    const categoryId = b.categoryId || null;
    if (categoryId && catMap.get(categoryId)?.type !== 'expense') { fail(`${label}: التصنيف غير موجود.`); continue; }
    const id = budgetId(b.month, categoryId);
    if (!bSeen(id, i)) continue;
    budgets.push({ id, month: b.month, categoryId, amountMinor: b.amountMinor, createdAt: isIso(b.createdAt) ? b.createdAt : ts, updatedAt: isIso(b.updatedAt) ? b.updatedAt : ts });
  }

  // Savings goals
  const savingsGoals = [];
  const gSeen = seen('هدف');
  const txIds = new Set(transactions.map((t) => t.id));
  for (const [i, g] of (src.savingsGoals || []).entries()) {
    const label = `هدف ادخار رقم ${i + 1}`;
    if (!g || !isNonEmptyStr(g.id, 100) || !isNonEmptyStr(g.name, 100)) { fail(`${label}: بيانات ناقصة.`); continue; }
    if (!isValidMinor(g.targetMinor)) { fail(`${label}: المبلغ المستهدف غير صالح.`); continue; }
    if (g.contributions !== undefined && !Array.isArray(g.contributions)) { fail(`${label}: المساهمات غير صالحة.`); continue; }
    const contributions = [];
    let bad = false;
    for (const c of g.contributions || []) {
      if (!c || !isNonEmptyStr(c.id, 100) || !isValidMinor(c.amountMinor) || !isValidISODate(c.date)) { bad = true; break; }
      contributions.push({
        id: c.id,
        amountMinor: c.amountMinor,
        date: c.date,
        note: isStr(c.note, 500) ? c.note : '',
        transactionId: c.transactionId && txIds.has(c.transactionId) ? c.transactionId : null,
        createdAt: isIso(c.createdAt) ? c.createdAt : ts,
      });
    }
    if (bad) { fail(`${label}: إحدى المساهمات غير صالحة.`); continue; }
    if (!gSeen(g.id, i)) continue;
    savingsGoals.push({
      id: g.id,
      name: g.name.trim().slice(0, 60),
      icon: isStr(g.icon, 16) && g.icon ? g.icon : '🎯',
      color: isStr(g.color, 9) && /^#[0-9a-fA-F]{3,8}$/.test(g.color) ? g.color : '#6366f1',
      targetMinor: g.targetMinor,
      deadline: g.deadline && isValidISODate(g.deadline) ? g.deadline : null,
      note: isStr(g.note, 300) ? g.note : '',
      contributions,
      createdAt: isIso(g.createdAt) ? g.createdAt : ts,
      updatedAt: isIso(g.updatedAt) ? g.updatedAt : ts,
    });
  }

  if (problems.length) throw new BackupError('backup.errRecords', problems);

  const data = { transactions, categories, budgets, settings, savingsGoals };
  return {
    data,
    summary: {
      transactions: transactions.length,
      categories: categories.length,
      budgets: budgets.length,
      savingsGoals: savingsGoals.length,
      currency,
      exportedAt: isIso(obj.exportedAt) ? obj.exportedAt : null,
    },
  };
}

/** Reads a File, parses and validates it. Nothing is written yet. */
export async function readBackupFile(file) {
  if (!file) throw new BackupError('backup.errNoFile');
  if (file.size > MAX_IMPORT_BYTES) throw new BackupError('backup.errTooLarge');
  const text = await file.text();
  let obj;
  try {
    obj = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BackupError('backup.errJson');
  }
  return validateBackup(obj);
}

/** Replaces all data with the validated backup in one atomic transaction. */
export function applyBackup(validated) {
  return db.replaceAll(validated.data);
}

export { BackupError };
