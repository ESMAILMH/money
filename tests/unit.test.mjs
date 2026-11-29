/**
 * Unit tests for the pure financial engine. Run: node --test tests/
 * (No dependencies — uses Node's built-in test runner.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAmountToMinor, formatMoney, minorToInputString, rescaleMinor, percentOf, sumMinor,
  addMonths, daysInMonth, elapsedDaysInMonth, isValidISODate, normalizeSearch, csvCell, isValidMinor,
} from '../js/utilities.js';
import { levelFor, summarize, crossedThreshold } from '../js/budgets.js';
import { totals, byCategory, filterTransactions, validateTransaction } from '../js/transactions.js';
import { computeReport } from '../js/reports.js';
import { validateBackup, BACKUP_APP_ID } from '../js/backup.js';
import { goalProgress } from '../js/savings.js';

const tx = (id, type, amountMinor, categoryId, date, title = id) => ({
  id, type, amountMinor, categoryId, date, month: date.slice(0, 7), title, note: '', currency: 'LYD', createdAt: `${date}T10:00:00.000Z`, updatedAt: `${date}T10:00:00.000Z`,
});

test('parseAmountToMinor: valid inputs (LYD, 3 digits)', () => {
  assert.deepEqual(parseAmountToMinor('150', 3), { ok: true, value: 150000 });
  assert.deepEqual(parseAmountToMinor('150.5', 3), { ok: true, value: 150500 });
  assert.deepEqual(parseAmountToMinor('0.001', 3), { ok: true, value: 1 });
  assert.deepEqual(parseAmountToMinor('١٥٠٫٧٥', 3), { ok: true, value: 150750 });
  assert.deepEqual(parseAmountToMinor('1,250.250', 3), { ok: true, value: 1250250 });
  assert.deepEqual(parseAmountToMinor('150,5', 3), { ok: true, value: 150500 });
  assert.deepEqual(parseAmountToMinor(' 20 ', 3), { ok: true, value: 20000 });
  assert.deepEqual(parseAmountToMinor('0.1', 2), { ok: true, value: 10 });
});

test('parseAmountToMinor: rejects zero, negative, NaN, garbage, excess precision', () => {
  for (const bad of ['', '0', '0.000', '-5', 'abc', 'NaN', '1e5', '12.3.4', 'Infinity', '٠']) {
    assert.equal(parseAmountToMinor(bad, 3).ok, false, `should reject "${bad}"`);
  }
  assert.equal(parseAmountToMinor('1.2345', 3).error, 'err.amountTooPrecise');
  assert.equal(parseAmountToMinor('1.234', 2).ok, false);
  assert.equal(parseAmountToMinor('99999999999', 3).error, 'err.amountTooLarge');
});

test('no floating point drift: 0.1 + 0.2 style sums are exact', () => {
  const values = ['0.1', '0.2', '0.3', '10.105', '20.205'].map((s) => parseAmountToMinor(s, 3).value);
  assert.equal(sumMinor(values), 30910); // 30.910
  assert.equal(minorToInputString(sumMinor(values), 3), '30.91');
});

test('formatMoney is exact and locale aware', () => {
  const f = (m, o = {}) => formatMoney(m, { locale: 'en-US', ...o });
  assert.equal(f(150500), '150.500\u00A0د.ل');
  assert.equal(f(1234567000), '1,234,567\u00A0د.ل');
  assert.equal(f(-2500), '-2.500\u00A0د.ل');
  assert.equal(f(1000, { signed: true }), '+1\u00A0د.ل');
  assert.equal(f(1999, { currency: 'USD' }), '19.99\u00A0$');
  assert.match(formatMoney(150500, { locale: 'ar-LY', numberingSystem: 'arab' }), /١٥٠/);
});

test('rescaleMinor between 3 and 2 digit currencies', () => {
  assert.equal(rescaleMinor(150500, 3, 2), 15050);
  assert.equal(rescaleMinor(150505, 3, 2), 15051);
  assert.equal(rescaleMinor(15050, 2, 3), 150500);
});

test('percentOf and budget levels (80% warn, 100% over)', () => {
  assert.equal(percentOf(750, 1000), 75);
  assert.equal(percentOf(1, 3), 33.3);
  assert.equal(percentOf(5, 0), 0);
  assert.equal(levelFor(799, 1000), 'ok');
  assert.equal(levelFor(800, 1000), 'warn');
  assert.equal(levelFor(1000, 1000), 'over');
  assert.equal(crossedThreshold(700, 850, 1000), 'warn');
  assert.equal(crossedThreshold(850, 1100, 1000), 'over');
  assert.equal(crossedThreshold(850, 900, 1000), null);
});

test('dates: months, lengths, elapsed days', () => {
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-11', 2), '2027-01');
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(elapsedDaysInMonth('2026-11', '2026-11-29'), 29);
  assert.equal(elapsedDaysInMonth('2026-10', '2026-11-29'), 31);
  assert.equal(elapsedDaysInMonth('2026-12', '2026-11-29'), 0);
  assert.equal(isValidISODate('2026-02-30'), false);
  assert.equal(isValidISODate('2026-02-28'), true);
});

const categoryMap = new Map([
  ['food', { id: 'food', type: 'expense', nameAr: 'أكل وشرب' }],
  ['home', { id: 'home', type: 'expense', nameAr: 'البيت والفواتير' }],
  ['salary', { id: 'salary', type: 'income', nameAr: 'المرتب' }],
]);

const sample = [
  tx('a', 'income', 2500000, 'salary', '2026-11-01', 'مرتب نوفمبر'),
  tx('b', 'expense', 150000, 'home', '2026-11-03', 'تسوق البيت'),
  tx('c', 'expense', 45250, 'food', '2026-11-05', 'غداء'),
  tx('d', 'expense', 30000, 'food', '2026-11-20', 'قهوة وفطور'),
  tx('e', 'expense', 100000, 'food', '2026-10-15', 'أكل أكتوبر'),
  tx('f', 'income', 2400000, 'salary', '2026-10-01'),
];

test('totals, balance and category breakdown', () => {
  const nov = sample.filter((t) => t.month === '2026-11');
  const tot = totals(nov);
  assert.equal(tot.income, 2500000);
  assert.equal(tot.expense, 225250);
  assert.equal(tot.balance, 2274750);
  assert.deepEqual(byCategory(nov), [{ categoryId: 'home', amountMinor: 150000 }, { categoryId: 'food', amountMinor: 75250 }]);
});

test('filter + search + sort', () => {
  const r = filterTransactions(sample, { search: 'قهوه', type: 'all' }, categoryMap); // taa marbuta normalised
  assert.deepEqual(r.map((t) => t.id), ['d']);
  assert.deepEqual(filterTransactions(sample, { type: 'income', sort: 'amount-asc' }).map((t) => t.id), ['f', 'a']);
  assert.deepEqual(filterTransactions(sample, { categoryId: 'food', from: '2026-11-01', to: '2026-11-30' }).map((t) => t.id), ['d', 'c']);
  assert.equal(normalizeSearch('أكل'), 'اكل');
});

test('validateTransaction catches bad data', () => {
  const ok = validateTransaction({ type: 'expense', amountMinor: 1000, title: 'x', date: '2026-11-01', categoryId: 'food' }, categoryMap);
  assert.deepEqual(ok, {});
  const bad = validateTransaction({ type: 'expense', amountMinor: 0, title: ' ', date: '2026-13-01', categoryId: 'salary' }, categoryMap);
  assert.deepEqual(Object.keys(bad).sort(), ['amount', 'categoryId', 'date', 'title']);
  assert.equal(isValidMinor(NaN), false);
  assert.equal(isValidMinor(1.5), false);
});

test('budget summary', () => {
  const budgets = [
    { id: '2026-11|__total', month: '2026-11', categoryId: null, amountMinor: 250000 },
    { id: '2026-11|food', month: '2026-11', categoryId: 'food', amountMinor: 80000 },
  ];
  const s = summarize(budgets, new Map([['food', 75250]]), 225250);
  assert.equal(s.total.percent, 90.1);
  assert.equal(s.total.level, 'warn');
  assert.equal(s.total.remaining, 24750);
  assert.equal(s.categories[0].level, 'warn');
  assert.equal(s.alerts.length, 2);
});

test('monthly report: highest, average daily, comparison', () => {
  const r = computeReport(sample, '2026-11', { history: 6, today: '2026-11-29' });
  assert.equal(r.highest.id, 'b');
  assert.equal(r.avgDaily, Math.round(225250 / 29));
  assert.equal(r.months.length, 6);
  assert.equal(r.months[5].expense, 225250);
  assert.equal(r.months[4].expense, 100000);
  assert.equal(r.expenseChange, 125.3);
  assert.equal(r.cumulative[r.cumulative.length - 1], 225250);
  assert.equal(r.categories[0].percent, 66.6);
});

test('savings progress', () => {
  const g = { targetMinor: 1000000, contributions: [{ amountMinor: 250000 }, { amountMinor: 250500 }] };
  const p = goalProgress(g);
  assert.equal(p.saved, 500500);
  assert.equal(p.remaining, 499500);
  assert.equal(p.percent, 50.1);
  assert.equal(p.completed, false);
});

test('backup validation accepts a valid file and rejects corrupt ones', () => {
  const valid = {
    app: BACKUP_APP_ID, format: 1, schemaVersion: 2, currency: 'LYD',
    data: {
      transactions: sample.slice(0, 2),
      categories: [...categoryMap.values()].map((c) => ({ ...c, icon: '🍽️', color: '#f59e0b' })),
      budgets: [{ month: '2026-11', categoryId: null, amountMinor: 100000 }],
      settings: [{ key: 'currency', value: 'LYD' }],
      savingsGoals: [],
    },
  };
  const res = validateBackup(valid);
  assert.equal(res.summary.transactions, 2);
  assert.ok(res.data.categories.find((c) => c.id === 'other'), 'protected fallback categories are added');
  assert.equal(res.data.budgets[0].id, '2026-11|__total');

  assert.throws(() => validateBackup(null), { code: 'backup.errNotObject' });
  assert.throws(() => validateBackup({ app: 'other' }), { code: 'backup.errWrongApp' });
  assert.throws(() => validateBackup({ ...valid, format: 99 }), { code: 'backup.errNewer' });
  const badAmount = structuredClone(valid);
  badAmount.data.transactions[0].amountMinor = -5;
  assert.throws(() => validateBackup(badAmount), { code: 'backup.errRecords' });
  const floatAmount = structuredClone(valid);
  floatAmount.data.transactions[0].amountMinor = 10.5;
  assert.throws(() => validateBackup(floatAmount), { code: 'backup.errRecords' });
  const missingCat = structuredClone(valid);
  missingCat.data.transactions[0].categoryId = 'ghost';
  assert.throws(() => validateBackup(missingCat), { code: 'backup.errRecords' });
  const dup = structuredClone(valid);
  dup.data.transactions[1].id = dup.data.transactions[0].id;
  assert.throws(() => validateBackup(dup), { code: 'backup.errRecords' });
  const notArray = structuredClone(valid);
  notArray.data.transactions = 'x';
  assert.throws(() => validateBackup(notArray), { code: 'backup.errStructure' });
});

test('CSV cells are escaped and formula-safe', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
});
