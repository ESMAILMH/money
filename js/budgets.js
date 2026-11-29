/**
 * budgets.js — Monthly budgets (general + per category), progress and alert levels.
 *
 * Record: { id: "<month>|<categoryId or __total>", month, categoryId|null, amountMinor, createdAt, updatedAt }
 */
import * as db from './database.js';
import { isValidMinor, isValidMonthKey, nowISO, percentOf, addMonths } from './utilities.js';

export const TOTAL_KEY = '__total';
export const WARN_PERCENT = 80;
export const OVER_PERCENT = 100;

export function budgetId(month, categoryId) {
  return `${month}|${categoryId || TOTAL_KEY}`;
}

export function getBudgetsForMonth(month) {
  return db.getAllByIndex('budgets', 'month', month);
}

export async function setBudget({ month, categoryId = null, amountMinor }) {
  if (!isValidMonthKey(month)) throw Object.assign(new Error('month'), { fields: { month: 'err.dateInvalid' } });
  if (!isValidMinor(amountMinor)) throw Object.assign(new Error('amount'), { fields: { amount: 'err.amountPositive' } });
  const id = budgetId(month, categoryId);
  const prev = await db.get('budgets', id);
  const ts = nowISO();
  const rec = { id, month, categoryId: categoryId || null, amountMinor, createdAt: prev?.createdAt || ts, updatedAt: ts };
  await db.put('budgets', rec);
  return rec;
}

export function deleteBudget(month, categoryId = null) {
  return db.remove('budgets', budgetId(month, categoryId));
}

/**
 * Copies every budget of the previous month into `month` (skips ones that already exist).
 * Returns how many were copied.
 */
export async function copyFromPreviousMonth(month) {
  const prevMonth = addMonths(month, -1);
  const [prev, current] = await Promise.all([getBudgetsForMonth(prevMonth), getBudgetsForMonth(month)]);
  const existing = new Set(current.map((b) => b.id));
  const ts = nowISO();
  const toCopy = prev
    .map((b) => ({ ...b, id: budgetId(month, b.categoryId), month, createdAt: ts, updatedAt: ts }))
    .filter((b) => !existing.has(b.id));
  if (toCopy.length) await db.putMany('budgets', toCopy);
  return toCopy.length;
}

/** 'ok' | 'warn' (≥80%) | 'over' (≥100%) */
export function levelFor(spentMinor, budgetMinor) {
  if (!budgetMinor) return 'none';
  const p = percentOf(spentMinor, budgetMinor);
  if (p >= OVER_PERCENT) return 'over';
  if (p >= WARN_PERCENT) return 'warn';
  return 'ok';
}

export function progress(spentMinor, budgetMinor) {
  return {
    budget: budgetMinor,
    spent: spentMinor,
    remaining: budgetMinor - spentMinor,
    percent: percentOf(spentMinor, budgetMinor),
    level: levelFor(spentMinor, budgetMinor),
  };
}

/**
 * Builds a full budget summary for a month.
 * @param budgets  budget records of the month
 * @param expenseByCategory Map categoryId → spent minor
 * @param totalExpense total expenses of the month
 */
export function summarize(budgets, expenseByCategory, totalExpense) {
  const total = budgets.find((b) => !b.categoryId);
  const categories = budgets
    .filter((b) => b.categoryId)
    .map((b) => ({ categoryId: b.categoryId, ...progress(expenseByCategory.get(b.categoryId) || 0, b.amountMinor) }))
    .sort((a, b) => b.percent - a.percent);
  return {
    total: total ? progress(totalExpense, total.amountMinor) : null,
    categories,
    alerts: [
      ...(total && levelFor(totalExpense, total.amountMinor) !== 'ok' ? [{ categoryId: null, ...progress(totalExpense, total.amountMinor) }] : []),
      ...categories.filter((c) => c.level === 'warn' || c.level === 'over'),
    ],
  };
}

/**
 * Detects whether adding an expense crossed a threshold (used to show an instant toast).
 * Returns 'warn' | 'over' | null.
 */
export function crossedThreshold(beforeSpent, afterSpent, budgetMinor) {
  if (!budgetMinor) return null;
  const before = levelFor(beforeSpent, budgetMinor);
  const after = levelFor(afterSpent, budgetMinor);
  if (after === before) return null;
  if (after === 'over') return 'over';
  if (after === 'warn' && before === 'ok') return 'warn';
  return null;
}
