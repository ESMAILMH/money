/**
 * End-to-end tests in a real Chromium (Playwright). Covers the 17 required scenarios + extras.
 *
 *   node tests/e2e.mjs                 (needs `playwright` resolvable: npm i -D playwright, or a global install)
 *   SHOTS=./shots node tests/e2e.mjs   (also saves screenshots)
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from '../scripts/serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 8093;
const BASE = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✔ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.log(`  ✘ ${name}\n      ${String(err.stack || err).split('\n').slice(0, 3).join('\n      ')}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const norm = (s) => s.replace(/[\u2060\u2066\u2069]/g, '').replace(/[\u200F\u200E\u00A0]/g, ' ').replace(/\s+/g, ' ').trim();

const server = createServer().listen(PORT);
const browser = await chromium.launch();
const external = [];

async function newPage(ctx) {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('blob') && !u.protocol.startsWith('data')) external.push(r.url());
  });
  return page;
}

async function addTx(page, { type = 'expense', amount, category, title = '', date = null }) {
  await page.click('.fab');
  await page.waitForSelector('.tx-form');
  if (type === 'income') await page.click('.seg-income');
  await page.fill('.tx-form input[name=amount]', amount);
  await page.click(`.tx-form .chip:has-text("${category}")`);
  if (title) await page.fill('.tx-form input[name=title]', title);
  if (date) await page.fill('.tx-form input[name=date]', date);
  await page.click('.tx-form [data-save]');
  await page.waitForSelector('.tx-form', { state: 'detached' });
  await page.waitForTimeout(250);
}
const text = async (page, sel) => norm(await page.textContent(sel));

console.log('\nوين مشى المرتب؟ — E2E\n');

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, serviceWorkers: 'allow' });
const page = await newPage(ctx);
await page.goto(BASE);
await page.waitForSelector('.page-title');

await step('01 Add a new expense (150.500 د.ل, Home & Bills)', async () => {
  await addTx(page, { amount: '150.5', category: 'البيت والفواتير', title: 'تسوق البيت' });
  assert((await text(page, '[data-testid=expense]')) === '150.500 د.ل', 'expense total');
});

await step('02 Add a new income (2,500 د.ل salary)', async () => {
  await addTx(page, { type: 'income', amount: '2500', category: 'المرتب' });
  assert((await text(page, '[data-testid=income]')) === '2,500 د.ل', 'income total');
});

await step('Validation: rejects zero / negative / text amounts', async () => {
  await page.click('.fab');
  for (const bad of ['0', '-5', 'abc']) {
    await page.fill('.tx-form input[name=amount]', bad);
    await page.click('.tx-form [data-save]');
    const err = await text(page, '[data-error-for=amount]');
    assert(err.length > 0, `no error for ${bad}`);
  }
  assert(await page.isVisible('[data-error-for=categoryId]:not(:empty)'), 'category required error');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tx-form', { state: 'detached' });
});

await step('03 Edit a transaction (150.500 → 200)', async () => {
  await page.click('.tx-row:has-text("تسوق البيت")');
  await page.click('[data-edit]');
  await page.fill('.tx-form input[name=amount]', '200');
  await page.click('.tx-form [data-save]');
  await page.waitForSelector('.tx-form', { state: 'detached' });
  await page.waitForTimeout(200);
  assert((await text(page, '[data-testid=expense]')) === '200 د.ل', 'edited expense');
});

await step('04 Delete a transaction (+ undo restores it)', async () => {
  await addTx(page, { amount: '35.250', category: 'أكل وشرب', title: 'غداء' });
  await page.click('.tx-row:has-text("غداء")');
  await page.click('[data-delete]');
  await page.click('.modal [data-ok]');
  await page.waitForTimeout(300);
  assert(!(await page.isVisible('.tx-row:has-text("غداء")')), 'deleted row still visible');
  await page.click('.toast-action');
  await page.waitForTimeout(300);
  assert(await page.isVisible('.tx-row:has-text("غداء")'), 'undo failed');
  await page.click('.tx-row:has-text("غداء")');
  await page.click('[data-delete]');
  await page.click('.modal [data-ok]');
  await page.waitForTimeout(300);
});

await step('05 Correct balance (income − expenses)', async () => {
  await addTx(page, { amount: '45.125', category: 'أكل وشرب', title: 'قهوة' });
  // 2500 − 200 − 45.125 = 2254.875
  assert((await text(page, '[data-testid=balance]')) === '2,254.875 د.ل', `balance = ${await text(page, '[data-testid=balance]')}`);
});

await step('06 Monthly expenses total', async () => {
  assert((await text(page, '[data-testid=expense]')) === '245.125 د.ل', 'monthly expense');
});

await step('07 Switch between months (previous month isolated, then back)', async () => {
  const prevLabel = await text(page, '[data-month-label]');
  await page.click('[data-month="-1"]');
  await page.waitForTimeout(250);
  assert((await text(page, '[data-month-label]')) !== prevLabel, 'month label unchanged');
  assert(await page.isVisible('.empty-state'), 'previous month should be empty');
  await addTx(page, { amount: '100', category: 'مواصلات', title: 'بنزين الشهر الماضي' });
  assert((await text(page, '[data-testid=expense]')) === '100 د.ل', 'prev month expense');
  await page.click('[data-month="1"]');
  await page.waitForTimeout(250);
  assert((await text(page, '[data-testid=expense]')) === '245.125 د.ل', 'current month unaffected');
});

await step('08 Set and update budgets (general + category, 80% / 100% alerts)', async () => {
  await page.click('.bottom-nav [data-route=budget]');
  await page.click('[data-action=set-general]');
  await page.fill('.modal input[name=amount]', '300');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(300);
  assert((await text(page, '[data-testid=budget-used]')).startsWith('245.125 د.ل'), 'budget used');
  assert(norm(await page.textContent('.budget-general')).includes('81.7٪'), '81.7% shown');
  // update the budget
  await page.click('[data-action=edit-general]');
  await page.fill('.modal input[name=amount]', '1000');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(300);
  assert(norm(await page.textContent('.budget-general')).includes('24.5٪'), 'updated percent');
  // category budget → exceed it to trigger the over toast
  await page.click('[data-action=add-cat]');
  await page.selectOption('.modal select[name=categoryId]', 'food');
  await page.fill('.modal input[name=amount]', '50');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(300);
  await addTx(page, { amount: '10', category: 'أكل وشرب', title: 'عصير' });
  const toasts = norm(await page.textContent('#toasts'));
  assert(toasts.includes('تجاوزت ميزانية "أكل وشرب"'), `over toast missing: ${toasts}`);
  assert(await page.isVisible('.budget-item .pill-lvl-over'), 'over level pill');
});

await step('09 Category spending in reports', async () => {
  await page.click('.bottom-nav [data-route=reports]');
  await page.waitForSelector('#rep-cat');
  assert((await text(page, '[data-testid=rep-expense]')) === '255.125 د.ل', 'report expense');
  const table = norm(await page.textContent('.reports table'));
  assert(table.includes('البيت والفواتير') && table.includes('200 د.ل') && table.includes('78.4٪'), `category table: ${table}`);
  assert(table.includes('أكل وشرب') && table.includes('55.125 د.ل'), 'food row');
  assert(await page.evaluate(() => typeof window.Chart === 'function'), 'Chart.js loaded locally');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'mobile-reports.png'), fullPage: true });
});

await step('Search & filters on transactions', async () => {
  await page.click('.bottom-nav [data-route=transactions]');
  await page.fill('input[name=search]', 'قهوه');
  await page.waitForTimeout(300);
  assert((await page.locator('.tx-row').count()) === 1, 'search result count');
  await page.click('[data-action=reset]');
  await page.waitForTimeout(250);
  await page.selectOption('select[name=type]', 'income');
  await page.waitForTimeout(200);
  assert((await page.locator('.tx-row').count()) === 1, 'type filter');
  await page.selectOption('select[name=period]', 'all');
  await page.selectOption('select[name=type]', 'all');
  await page.selectOption('select[name=sort]', 'amount-desc');
  await page.waitForTimeout(250);
  assert((await page.locator('.tx-row').count()) === 5, `all periods count ${await page.locator('.tx-row').count()}`);
  assert(norm(await page.textContent('.tx-row >> nth=0')).includes('2,500'), 'sorted by amount');
  await page.click('[data-action=reset]');
});

await step('Savings goal with contribution recorded as expense (atomic link)', async () => {
  await page.click('.bottom-nav [data-route=savings]');
  await page.click('[data-action=new-goal]');
  await page.fill('.modal input[name=name]', 'سيارة');
  await page.fill('.modal input[name=target]', '1000');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(300);
  await page.click('[data-action=contribute]');
  await page.fill('.modal input[name=amount]', '250');
  await page.check('.modal input[name=asExpense]');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(300);
  assert(norm(await page.textContent('.goal-card')).includes('25٪'), 'goal 25%');
  await page.click('.bottom-nav [data-route=dashboard]');
  await page.waitForTimeout(250);
  assert((await text(page, '[data-testid=expense]')) === '505.125 د.ل', 'contribution counted as expense');
});

await step('Custom category + protected deletion with reassignment', async () => {
  await page.click('.bottom-nav [data-route=settings]');
  await page.click('[data-action=add-cat]');
  await page.fill('.modal input[name=nameAr]', 'كهرباء');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(300);
  assert(await page.isVisible('.cat-list li:has-text("كهرباء")'), 'custom category listed');
  // Delete a used category → must reassign
  await page.click('.cat-list li:has-text("أكل وشرب") [data-action=delete-cat]');
  await page.waitForSelector('.modal select[name=target]');
  await page.selectOption('.modal select[name=target]', 'other');
  await page.click('.modal [type=submit]');
  await page.waitForTimeout(400);
  assert(!(await page.isVisible('.cat-list li:has-text("أكل وشرب")')), 'category deleted');
  await page.click('.bottom-nav [data-route=dashboard]');
  await page.waitForTimeout(250);
  assert((await text(page, '[data-testid=expense]')) === '505.125 د.ل', 'totals unchanged after reassignment');
});

let backupPath = '';
await step('10 Export a JSON backup', async () => {
  await page.click('.bottom-nav [data-route=settings]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=export-json]')]);
  backupPath = join(tmpdir(), `wm-backup-${Date.now()}.json`);
  await dl.saveAs(backupPath);
  const data = JSON.parse(readFileSync(backupPath, 'utf8'));
  assert(data.app === 'wayn-msha-alratib' && data.format === 1, 'header');
  assert(data.data.transactions.length === 6, `tx count ${data.data.transactions.length}`);
  assert(data.data.transactions.every((t) => Number.isInteger(t.amountMinor)), 'integer amounts');
  // The food budget was removed together with the deleted food category → 1 budget left.
  assert(data.data.savingsGoals.length === 1 && data.data.budgets.length === 1, 'goals & budgets');
});

await step('CSV export', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=export-csv]')]);
  const p = join(tmpdir(), `wm-${Date.now()}.csv`);
  await dl.saveAs(p);
  const csv = readFileSync(p, 'utf8');
  assert(csv.charCodeAt(0) === 0xFEFF, 'BOM');
  assert(csv.split('\r\n').length === 7 && csv.includes('2500') && csv.includes('45.125'), 'csv rows');
});

await step('12 Reject invalid / corrupted backup files (no data changed)', async () => {
  const bad = join(tmpdir(), 'bad.json');
  writeFileSync(bad, '{"app":"wayn-msha-alratib","format":1,"data":{"transactions":[{"id":"x","title":"t","amountMinor":-1,"type":"expense","categoryId":"other","date":"2026-11-01"}]}}');
  await page.setInputFiles('[data-import]', bad);
  await page.waitForSelector('.modal:has-text("ملف غير صالح")');
  await page.keyboard.press('Escape');
  const junk = join(tmpdir(), 'junk.json');
  writeFileSync(junk, 'not json at all {');
  await page.setInputFiles('[data-import]', junk);
  await page.waitForSelector('.modal:has-text("ليس بصيغة JSON")');
  await page.keyboard.press('Escape');
  await page.click('.bottom-nav [data-route=dashboard]');
  await page.waitForTimeout(200);
  assert((await text(page, '[data-testid=expense]')) === '505.125 د.ل', 'data intact');
});

await step('11 Import a valid backup (after clearing all data)', async () => {
  await page.click('.bottom-nav [data-route=settings]');
  await page.click('[data-action=clear-all]');
  await page.fill('.modal [data-require]', 'حذف');
  await page.click('.modal [data-ok]');
  await page.waitForTimeout(500);
  await page.click('.bottom-nav [data-route=dashboard]');
  await page.waitForTimeout(200);
  assert((await text(page, '[data-testid=expense]')) === '0 د.ل', 'cleared');
  await page.click('.bottom-nav [data-route=settings]');
  await page.setInputFiles('[data-import]', backupPath);
  await page.waitForSelector('.modal:has-text("العمليات: 6")');
  await page.click('.modal [data-ok]');
  await page.waitForTimeout(500);
  await page.click('.bottom-nav [data-route=dashboard]');
  await page.waitForTimeout(250);
  assert((await text(page, '[data-testid=expense]')) === '505.125 د.ل', 'restored totals');
  assert(await page.isVisible('.tx-row:has-text("قهوة")'), 'restored rows');
});

await step('13 Reload the browser → data persists (IndexedDB)', async () => {
  await page.reload();
  await page.waitForSelector('[data-testid=balance]');
  assert((await text(page, '[data-testid=income]')) === '2,500 د.ل', 'income after reload');
  assert((await text(page, '[data-testid=expense]')) === '505.125 د.ل', 'expense after reload');
});

await step('14 Disable internet → app loads and works offline', async () => {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('[data-testid=balance]');
  assert(await page.isVisible('[data-offline]'), 'offline banner');
  assert((await text(page, '[data-testid=expense]')) === '505.125 د.ل', 'offline data');
  await addTx(page, { amount: '5', category: 'مواصلات', title: 'تاكسي بدون نت' });
  assert((await text(page, '[data-testid=expense]')) === '510.125 د.ل', 'offline add');
  for (const route of ['transactions', 'budget', 'reports', 'savings', 'settings']) {
    await page.click(`.bottom-nav [data-route=${route}]`);
    await page.waitForSelector('.page-title');
  }
  assert(await page.evaluate(() => typeof window.Chart === 'function'), 'charts offline');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=export-json]')]);
  assert(dl, 'backup offline');
  // A brand-new tab while offline also loads from cache
  const p2 = await newPage(ctx);
  await p2.goto(BASE + 'index.html#/reports');
  await p2.waitForSelector('[data-testid=rep-expense]');
  await p2.close();
  await ctx.setOffline(false);
});

await step('16 No external requests required (all same-origin)', async () => {
  assert(external.length === 0, `external requests: ${external.join(', ')}`);
});

await step('15 Mobile layout (390px): bottom nav, FAB, no horizontal overflow', async () => {
  await page.click('.bottom-nav [data-route=dashboard]');
  await page.waitForTimeout(300);
  assert(await page.isVisible('.bottom-nav') && await page.isVisible('.fab'), 'mobile nav');
  assert(!(await page.isVisible('.sidebar')), 'sidebar hidden');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!overflow, 'horizontal overflow on mobile');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'mobile-dashboard.png'), fullPage: true });
});

await step('15 Desktop layout (1440px): sidebar nav, no overflow, dark mode', async () => {
  const d = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const dp = await newPage(d);
  await dp.goto(BASE);
  await dp.waitForSelector('.page-title');
  assert(await dp.isVisible('.sidebar') && !(await dp.isVisible('.bottom-nav')), 'desktop nav');
  await dp.evaluate(() => localStorage.setItem('wayn-msha:prefs', JSON.stringify({ theme: 'dark' })));
  await dp.reload();
  await dp.waitForSelector('.page-title');
  const bg = await dp.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert(bg === 'rgb(11, 16, 32)', `dark bg ${bg}`);
  for (const route of ['dashboard', 'transactions', 'budget', 'reports', 'savings', 'settings']) {
    await dp.click(`.sidebar [data-route=${route}]`);
    await dp.waitForTimeout(250);
    const overflow = await dp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert(!overflow, `overflow on ${route}`);
  }
  assert(dp.errors.length === 0, `errors: ${dp.errors.join(' | ')}`);
  await d.close();
});

await step('17 Database upgrade v1 → v2 keeps existing data', async () => {
  const c = await browser.newContext();
  const p = await newPage(c);
  await p.goto(BASE + 'offline.html'); // same origin, no app code running
  await p.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('WaynMshaDB', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const t = db.createObjectStore('transactions', { keyPath: 'id' });
      t.createIndex('date', 'date'); t.createIndex('type', 'type'); t.createIndex('categoryId', 'categoryId');
      db.createObjectStore('categories', { keyPath: 'id' });
      db.createObjectStore('budgets', { keyPath: 'id' }).createIndex('month', 'month');
      db.createObjectStore('settings', { keyPath: 'key' });
      db.createObjectStore('savingsGoals', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['transactions', 'categories'], 'readwrite');
      const d = new Date();
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-05`;
      // v1 record: no "month" field
      tx.objectStore('transactions').put({ id: 'legacy-1', title: 'سجل قديم', amountMinor: 77000, currency: 'LYD', type: 'expense', categoryId: 'food', date, note: '', createdAt: d.toISOString(), updatedAt: d.toISOString() });
      tx.objectStore('categories').put({ id: 'food', type: 'expense', nameAr: 'أكل وشرب', icon: '🍽️', color: '#f59e0b', isDefault: true, order: 0 });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  }));
  await p.goto(BASE);
  await p.waitForSelector('[data-testid=expense]');
  assert((await text(p, '[data-testid=expense]')) === '77 د.ل', `upgraded total ${await text(p, '[data-testid=expense]')}`);
  assert(await p.isVisible('.tx-row:has-text("سجل قديم")'), 'legacy row visible');
  const v = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('WaynMshaDB'); q.onsuccess = () => { r(q.result.version); q.result.close(); }; }));
  assert(v === 2, `db version ${v}`);
  await c.close();
});

await step('No runtime errors in main session', async () => {
  assert(page.errors.length === 0, page.errors.join(' | '));
});

await browser.close();
server.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
