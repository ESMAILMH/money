/**
 * reports.js — Analytics computed from IndexedDB records (pure calculations + one loader).
 */
import { getByMonthRange, totals, byCategory } from './transactions.js';
import {
  addMonths, daysInMonth, elapsedDaysInMonth, divideMinor, percentOf, todayISO, sumMinor,
} from './utilities.js';

/** Monthly report for `month`, plus `history` months of comparison data. */
export async function buildMonthlyReport(month, { history = 6, today = todayISO() } = {}) {
  const firstMonth = addMonths(month, -(history - 1));
  const all = await getByMonthRange(firstMonth, month);
  return computeReport(all, month, { history, today });
}

export function computeReport(all, month, { history = 6, today = todayISO() } = {}) {
  const list = all.filter((t) => t.month === month);
  const t = totals(list);
  const expenses = list.filter((x) => x.type === 'expense');

  const categories = byCategory(list, 'expense').map((c) => ({ ...c, percent: percentOf(c.amountMinor, t.expense) }));
  const incomeCategories = byCategory(list, 'income').map((c) => ({ ...c, percent: percentOf(c.amountMinor, t.income) }));

  const highest = expenses.reduce((max, x) => (!max || x.amountMinor > max.amountMinor ? x : max), null);
  const elapsed = elapsedDaysInMonth(month, today);
  const avgDaily = elapsed ? divideMinor(t.expense, elapsed) : 0;

  // Daily series for the trend chart.
  const days = daysInMonth(month);
  const daily = Array.from({ length: days }, () => 0);
  for (const x of expenses) daily[Number(x.date.slice(8, 10)) - 1] += x.amountMinor;
  const cumulative = [];
  daily.reduce((acc, v, i) => (cumulative[i] = acc + v), 0);
  const lastDay = elapsed || days;

  // Month-over-month comparison.
  const months = [];
  for (let i = history - 1; i >= 0; i--) {
    const m = addMonths(month, -i);
    const mt = totals(all.filter((x) => x.month === m));
    months.push({ month: m, income: mt.income, expense: mt.expense, balance: mt.balance });
  }
  const prev = months.length > 1 ? months[months.length - 2] : null;
  const expenseChange = prev && prev.expense ? percentOf(t.expense - prev.expense, prev.expense) : null;
  const incomeChange = prev && prev.income ? percentOf(t.income - prev.income, prev.income) : null;

  const activeMonths = months.filter((m) => m.income || m.expense);
  const avgMonthlyExpense = activeMonths.length ? divideMinor(sumMinor(activeMonths.map((m) => m.expense)), activeMonths.length) : 0;

  return {
    month,
    income: t.income,
    expense: t.expense,
    balance: t.balance,
    count: t.count,
    expenseCount: expenses.length,
    savingsRate: t.income ? percentOf(t.balance, t.income) : null,
    categories,
    incomeCategories,
    highest,
    avgDaily,
    elapsedDays: elapsed,
    daily,
    cumulative: cumulative.slice(0, lastDay),
    months,
    expenseChange,
    incomeChange,
    avgMonthlyExpense,
  };
}
