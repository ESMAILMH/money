/**
 * savings.js — Savings goals. Independent from income/expense totals, unless the user explicitly
 * chooses to record a contribution as an expense (then a linked transaction is created atomically).
 *
 * Goal: { id, name, icon, color, targetMinor, deadline|null, note,
 *         contributions: [{ id, amountMinor, date, note, transactionId|null, createdAt }],
 *         createdAt, updatedAt }
 */
import * as db from './database.js';
import { ensureSavingsCategory, categoryName } from './categories.js';
import {
  uid, nowISO, clampString, isValidMinor, isValidISODate, sumMinor, percentOf, monthKeyOf,
} from './utilities.js';

export function listGoals() {
  return db.getAll('savingsGoals').then((goals) => goals.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
}

export function getGoal(id) {
  return db.get('savingsGoals', id);
}

export function goalProgress(goal) {
  const saved = sumMinor((goal.contributions || []).map((c) => c.amountMinor));
  const remaining = Math.max(0, goal.targetMinor - saved);
  return {
    saved,
    remaining,
    percent: Math.min(100, percentOf(saved, goal.targetMinor)),
    rawPercent: percentOf(saved, goal.targetMinor),
    completed: saved >= goal.targetMinor,
  };
}

export function validateGoal(input) {
  const errors = {};
  if (!clampString(input.name, 60)) errors.name = 'err.nameRequired';
  if (!isValidMinor(input.targetMinor)) errors.target = 'err.amountPositive';
  if (input.deadline && !isValidISODate(input.deadline)) errors.deadline = 'err.dateInvalid';
  return errors;
}

export async function saveGoal(input) {
  const errors = validateGoal(input);
  if (Object.keys(errors).length) throw Object.assign(new Error('validation'), { fields: errors });
  const prev = input.id ? await getGoal(input.id) : null;
  const ts = nowISO();
  const rec = {
    id: prev?.id || uid('goal-'),
    name: clampString(input.name, 60),
    icon: input.icon || prev?.icon || '🎯',
    color: input.color || prev?.color || '#6366f1',
    targetMinor: input.targetMinor,
    deadline: input.deadline || null,
    note: clampString(input.note, 300),
    contributions: prev?.contributions || [],
    createdAt: prev?.createdAt || ts,
    updatedAt: ts,
  };
  await db.put('savingsGoals', rec);
  return rec;
}

/** Deletes a goal; linked expense transactions are kept but unlinked (they are real spending). */
export async function deleteGoal(id) {
  const goal = await getGoal(id);
  if (!goal) return;
  const linked = (goal.contributions || []).map((c) => c.transactionId).filter(Boolean);
  await db.runTransaction(['savingsGoals', 'transactions'], 'readwrite', (s) => {
    s.savingsGoals.delete(id);
    for (const txId of linked) {
      s.transactions.get(txId).onsuccess = (e) => {
        const tx = e.target.result;
        if (!tx) return;
        delete tx.savingsGoalId;
        s.transactions.put(tx);
      };
    }
  });
}

/**
 * Adds a contribution. When `asExpense` is true an expense transaction is written in the SAME
 * IndexedDB transaction, so either both exist or neither does.
 */
export async function addContribution(goalId, { amountMinor, date, note = '', asExpense = false }, { currency }) {
  const errors = {};
  if (!isValidMinor(amountMinor)) errors.amount = 'err.amountPositive';
  if (!isValidISODate(date)) errors.date = 'err.dateInvalid';
  if (Object.keys(errors).length) throw Object.assign(new Error('validation'), { fields: errors });

  const goal = await getGoal(goalId);
  if (!goal) throw new Error('goal-not-found');
  const cat = asExpense ? await ensureSavingsCategory() : null;
  const ts = nowISO();
  const contribution = { id: uid('ctr-'), amountMinor, date, note: clampString(note, 200), transactionId: null, createdAt: ts };
  let txRecord = null;
  if (asExpense) {
    txRecord = {
      id: uid('tx-'),
      title: `${categoryName(cat)}: ${goal.name}`.slice(0, 80),
      amountMinor,
      currency,
      type: 'expense',
      categoryId: cat.id,
      date,
      month: monthKeyOf(date),
      note: contribution.note,
      savingsGoalId: goal.id,
      createdAt: ts,
      updatedAt: ts,
    };
    contribution.transactionId = txRecord.id;
  }
  const updated = { ...goal, contributions: [...(goal.contributions || []), contribution], updatedAt: ts };
  await db.runTransaction(['savingsGoals', 'transactions'], 'readwrite', (s) => {
    s.savingsGoals.put(updated);
    if (txRecord) s.transactions.put(txRecord);
  });
  return { goal: updated, contribution, transaction: txRecord };
}

/** Removes a contribution and (atomically) its linked expense transaction, if any. */
export async function removeContribution(goalId, contributionId) {
  const goal = await getGoal(goalId);
  if (!goal) return;
  const c = (goal.contributions || []).find((x) => x.id === contributionId);
  if (!c) return;
  const updated = { ...goal, contributions: goal.contributions.filter((x) => x.id !== contributionId), updatedAt: nowISO() };
  await db.runTransaction(['savingsGoals', 'transactions'], 'readwrite', (s) => {
    s.savingsGoals.put(updated);
    if (c.transactionId) s.transactions.delete(c.transactionId);
  });
}
