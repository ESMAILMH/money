/**
 * transactions.js — Transaction business logic: validation, CRUD, queries, filtering, totals.
 */
import * as db from './database.js';
import {
  uid, nowISO, clampString, isValidISODate, isValidMinor, monthKeyOf, sumMinor, normalizeSearch,
} from './utilities.js';

export const TYPES = ['income', 'expense'];
export const TITLE_MAX = 80;
export const NOTE_MAX = 500;

/**
 * Validates a transaction draft. Amount must already be integer minor units.
 * Returns an object of field → i18n error key (empty when valid).
 */
export function validateTransaction(input, categoryMap) {
  const errors = {};
  if (!TYPES.includes(input.type)) errors.type = 'err.typeInvalid';
  if (!isValidMinor(input.amountMinor)) errors.amount = 'err.amountPositive';
  if (!clampString(input.title, TITLE_MAX)) errors.title = 'err.titleRequired';
  if (!isValidISODate(input.date)) errors.date = 'err.dateInvalid';
  const cat = categoryMap?.get(input.categoryId);
  if (!cat) errors.categoryId = 'err.categoryRequired';
  else if (input.type && cat.type !== input.type) errors.categoryId = 'err.categoryTypeMismatch';
  return errors;
}

function buildRecord(input, prev, currency) {
  const ts = nowISO();
  return {
    id: prev?.id || input.id || uid('tx-'),
    title: clampString(input.title, TITLE_MAX),
    amountMinor: input.amountMinor,
    currency: prev?.currency || currency,
    type: input.type,
    categoryId: input.categoryId,
    date: input.date,
    month: monthKeyOf(input.date),
    note: clampString(input.note, NOTE_MAX),
    ...(input.savingsGoalId || prev?.savingsGoalId ? { savingsGoalId: input.savingsGoalId || prev.savingsGoalId } : {}),
    createdAt: prev?.createdAt || ts,
    updatedAt: ts,
  };
}

export async function saveTransaction(input, { categoryMap, currency }) {
  const errors = validateTransaction(input, categoryMap);
  if (Object.keys(errors).length) {
    throw Object.assign(new Error('validation'), { fields: errors });
  }
  const prev = input.id ? await db.get('transactions', input.id) : null;
  const record = buildRecord(input, prev, currency);
  await db.put('transactions', record);
  return { record, isNew: !prev };
}

export function getTransaction(id) {
  return db.get('transactions', id);
}

/**
 * Deletes a transaction. If it was created from a savings contribution, the contribution's link
 * is cleared in the same atomic transaction so the goal stays consistent.
 */
export async function deleteTransaction(id) {
  const tx = await db.get('transactions', id);
  if (!tx) return null;
  await db.runTransaction(['transactions', 'savingsGoals'], 'readwrite', (s) => {
    s.transactions.delete(id);
    if (tx.savingsGoalId) {
      s.savingsGoals.get(tx.savingsGoalId).onsuccess = (e) => {
        const goal = e.target.result;
        if (!goal) return;
        goal.contributions = (goal.contributions || []).map((c) =>
          c.transactionId === id ? { ...c, transactionId: null } : c);
        s.savingsGoals.put(goal);
      };
    }
  });
  return tx;
}

/** Restores a deleted transaction (undo). */
export function restoreTransaction(record) {
  return db.put('transactions', record);
}

export function getByMonth(monthKey) {
  return db.getAllByIndex('transactions', 'month', monthKey);
}

/** Transactions with month in [fromMonth, toMonth] inclusive (uses the month index). */
export function getByMonthRange(fromMonth, toMonth) {
  return db.getAllByIndex('transactions', 'month', IDBKeyRange.bound(fromMonth, toMonth));
}

export function getByDateRange(from, to) {
  return db.getAllByIndex('transactions', 'date', IDBKeyRange.bound(from, to));
}

export function getAllTransactions() {
  return db.getAll('transactions');
}

export function totals(list) {
  const income = sumMinor(list.filter((t) => t.type === 'income').map((t) => t.amountMinor));
  const expense = sumMinor(list.filter((t) => t.type === 'expense').map((t) => t.amountMinor));
  return { income, expense, balance: income - expense, count: list.length };
}

/** Sum of amounts per categoryId for the given type, sorted descending. */
export function byCategory(list, type = 'expense') {
  const map = new Map();
  for (const t of list) {
    if (t.type !== type) continue;
    map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amountMinor);
  }
  return [...map.entries()].map(([categoryId, amountMinor]) => ({ categoryId, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor);
}

export const SORTS = {
  'date-desc': (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  'date-asc': (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  'amount-desc': (a, b) => b.amountMinor - a.amountMinor || b.date.localeCompare(a.date),
  'amount-asc': (a, b) => a.amountMinor - b.amountMinor || b.date.localeCompare(a.date),
};

/** Pure in-memory filter used by the transactions screen. */
export function filterTransactions(list, { search = '', type = 'all', categoryId = 'all', from = '', to = '', sort = 'date-desc' } = {}, categoryMap) {
  const q = normalizeSearch(search);
  const out = list.filter((t) => {
    if (type !== 'all' && t.type !== type) return false;
    if (categoryId !== 'all' && t.categoryId !== categoryId) return false;
    if (from && t.date < from) return false;
    if (to && t.date > to) return false;
    if (q) {
      const cat = categoryMap?.get(t.categoryId);
      const hay = normalizeSearch(`${t.title} ${t.note || ''} ${cat ? cat.nameAr : ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return out.sort(SORTS[sort] || SORTS['date-desc']);
}

/** The most recent transactions (by date then creation time). */
export function recent(list, n = 5) {
  return [...list].sort(SORTS['date-desc']).slice(0, n);
}
