/**
 * dashboard.js — الرئيسية: monthly overview.
 */
import { t } from '../i18n.js';
import { state, fmt } from '../state.js';
import { icon, esc, emptyState, progressBar, on } from '../ui.js';
import { getByMonth, totals, byCategory, recent } from '../transactions.js';
import { getBudgetsForMonth, summarize } from '../budgets.js';
import { categoryName } from '../categories.js';
import { getSetting } from '../settings.js';
import { percentOf } from '../utilities.js';
import { doughnut } from '../charts.js';
import { openTransactionForm, openTransactionDetails } from './transaction-form.js';

export function txRow(tx) {
  const cat = state.categoryMap.get(tx.categoryId);
  const signed = tx.type === 'expense' ? -tx.amountMinor : tx.amountMinor;
  return `
    <li>
      <button type="button" class="tx-row" data-tx="${esc(tx.id)}" aria-label="${esc(`${tx.title} ${fmt.money(signed, { signed: true })}`)}">
        <span class="cat-badge" style="--chip-color:${esc(cat?.color || '#64748b')}" aria-hidden="true">${esc(cat?.icon || '📦')}</span>
        <span class="tx-main">
          <span class="tx-title">${esc(tx.title)}</span>
          <span class="tx-meta">${esc(categoryName(cat))} · ${esc(fmt.date(tx.date, 'short'))}</span>
        </span>
        <span class="tx-amount amount-${tx.type}">${esc(fmt.money(signed, { signed: true }))}</span>
      </button>
    </li>`;
}

export function bindTxRows(root, list) {
  on(root, 'click', '[data-tx]', (e, el) => {
    const tx = list.find((x) => x.id === el.dataset.tx);
    if (tx) openTransactionDetails(tx);
  });
}

export async function render(container) {
  const [list, budgets, lastBackupAt] = await Promise.all([
    getByMonth(state.month),
    getBudgetsForMonth(state.month),
    getSetting('lastBackupAt', null),
  ]);
  const tot = totals(list);
  const cats = byCategory(list, 'expense');
  const summary = summarize(budgets, new Map(cats.map((c) => [c.categoryId, c.amountMinor])), tot.expense);
  const totalBudget = summary.total;

  const alerts = summary.alerts.map((a) => {
    const name = a.categoryId ? categoryName(state.categoryMap.get(a.categoryId)) : t('budget.general');
    const key = a.level === 'over' ? 'dash.alertOver' : 'dash.alertWarn';
    return `<div class="alert alert-${a.level}" role="status">${icon('status-warning', { size: 's' })}<span>${esc(t(key, { name, percent: fmt.percent(a.percent) }))}</span></div>`;
  });
  const backupDays = lastBackupAt ? Math.floor((Date.now() - Date.parse(lastBackupAt)) / 86400000) : null;
  if (tot.count > 0 && (backupDays === null || backupDays > 30)) {
    alerts.push(`<div class="alert alert-info">${icon('status-secure', { size: 's' })}<span>${esc(backupDays === null ? t('dash.backupNever') : t('dash.backupOld', { days: fmt.number(backupDays, 0) }))}</span><a href="#/settings" class="alert-link">${esc(t('dash.backupNow'))}</a></div>`);
  }

  const budgetCard = totalBudget
    ? `
      <div class="stat-row">
        <div><span class="muted">${esc(t('dash.monthlyBudget'))}</span><strong>${esc(fmt.money(totalBudget.budget))}</strong></div>
        <div><span class="muted">${esc(t('dash.budgetUsed'))}</span><strong class="lvl-${totalBudget.level}">${esc(fmt.percent(totalBudget.percent))}</strong></div>
        <div><span class="muted">${esc(t('dash.budgetRemaining'))}</span><strong class="${totalBudget.remaining < 0 ? 'amount-expense' : ''}">${esc(fmt.money(totalBudget.remaining))}</strong></div>
      </div>
      ${progressBar(totalBudget.percent, totalBudget.level, t('dash.budgetUsed'))}`
    : `<p class="muted">${esc(t('dash.noBudget'))}</p><a class="btn btn-soft btn-sm" href="#/budget">${icon('navigation-budget', { size: 'xs' })}<span>${esc(t('dash.setBudget'))}</span></a>`;

  const distItems = cats.map((c) => {
    const cat = state.categoryMap.get(c.categoryId);
    return { label: categoryName(cat), value: c.amountMinor, color: cat?.color || '#64748b', icon: cat?.icon || '📦', percent: percentOf(c.amountMinor, tot.expense) };
  });

  container.innerHTML = `
    <section class="page dashboard" aria-labelledby="page-title">
      <div class="page-head">
        <div>
          <h1 id="page-title" class="page-title">${esc(t('nav.dashboard'))}</h1>
          <p class="page-sub">${esc(t('app.tagline'))}</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-expense" data-action="add-expense">${icon('action-subtract', { size: 's' })}<span>${esc(t('dash.addExpense'))}</span></button>
          <button type="button" class="btn btn-income" data-action="add-income">${icon('action-add', { size: 's' })}<span>${esc(t('dash.addIncome'))}</span></button>
        </div>
      </div>

      ${alerts.length ? `<div class="alerts">${alerts.join('')}</div>` : ''}

      <div class="grid-stats">
        <article class="card hero-card">
          <span class="hero-label">${esc(t('dash.balance'))} · ${esc(fmt.month(state.month))}</span>
          <strong class="hero-value" data-testid="balance">${esc(fmt.money(tot.balance))}</strong>
          <div class="hero-split">
            <span>${icon('content-income', { size: 'xs' })} ${esc(t('dash.income'))}: <b>${esc(fmt.money(tot.income))}</b></span>
            <span>${icon('content-expense', { size: 'xs' })} ${esc(t('dash.expenses'))}: <b>${esc(fmt.money(tot.expense))}</b></span>
          </div>
        </article>
        <article class="card stat-card">
          <span class="stat-icon stat-icon-income">${icon('content-income')}</span>
          <span class="stat-label">${esc(t('dash.income'))}</span>
          <strong class="stat-value amount-income" data-testid="income">${esc(fmt.money(tot.income))}</strong>
        </article>
        <article class="card stat-card">
          <span class="stat-icon stat-icon-expense">${icon('content-expense')}</span>
          <span class="stat-label">${esc(t('dash.expenses'))}</span>
          <strong class="stat-value amount-expense" data-testid="expense">${esc(fmt.money(tot.expense))}</strong>
        </article>
        <article class="card budget-card">
          <h2 class="card-title">${icon('navigation-budget', { size: 's' })}${esc(t('dash.budgetTitle'))}</h2>
          ${budgetCard}
        </article>
      </div>

      ${tot.count === 0 ? `<div class="card">${emptyState({ title: t('dash.emptyTitle'), text: t('dash.emptyText'), actionLabel: t('dash.addFirst'), action: 'add-expense' })}</div>` : `
      <div class="grid-2">
        <article class="card">
          <h2 class="card-title">${icon('navigation-reports', { size: 's' })}${esc(t('dash.distribution'))}</h2>
          ${distItems.length ? `
          <div class="dist">
            <div class="chart-box chart-doughnut"><canvas id="dash-dist" aria-label="${esc(t('dash.distribution'))}" role="img"></canvas>
              <div class="doughnut-center"><span class="muted">${esc(t('dash.expenses'))}</span><strong>${esc(fmt.money(tot.expense))}</strong></div>
            </div>
            <ul class="legend-list">
              ${distItems.map((d) => `<li><span class="dot" style="background:${esc(d.color)}"></span><span class="legend-name">${esc(d.icon)} ${esc(d.label)}</span><span class="legend-val">${esc(fmt.percent(d.percent))}</span></li>`).join('')}
            </ul>
          </div>` : `<p class="muted center">${esc(t('dash.noExpenses'))}</p>`}
        </article>
        <article class="card">
          <div class="card-head">
            <h2 class="card-title">${icon('navigation-transactions', { size: 's' })}${esc(t('dash.recent'))}</h2>
            <a href="#/transactions" class="link">${esc(t('dash.viewAll'))}</a>
          </div>
          <ul class="tx-list" data-recent>${recent(list, 6).map(txRow).join('')}</ul>
        </article>
      </div>`}
    </section>`;

  on(container, 'click', '[data-action="add-expense"]', () => openTransactionForm({ type: 'expense' }));
  on(container, 'click', '[data-action="add-income"]', () => openTransactionForm({ type: 'income' }));
  bindTxRows(container, list);
  const canvas = container.querySelector('#dash-dist');
  if (canvas) doughnut('dash-dist', canvas, distItems);
}
