/**
 * reports-view.js — التقارير: monthly analytics with charts (all computed from IndexedDB).
 */
import { t } from '../i18n.js';
import { state, fmt } from '../state.js';
import { icon, esc, emptyState, progressBar, on } from '../ui.js';
import { buildMonthlyReport } from '../reports.js';
import { getBudgetsForMonth } from '../budgets.js';
import { categoryName } from '../categories.js';
import { doughnut, monthlyBars, trendLine, chartsAvailable } from '../charts.js';
import { exportAs, downloadBlob } from '../backup.js';
import { toast } from '../ui.js';

function changeBadge(change, invert = false) {
  if (change === null) return `<span class="muted small">${esc(t('rep.noPrev'))}</span>`;
  const up = change > 0;
  const good = invert ? !up : up;
  const cls = change === 0 ? '' : good ? 'good' : 'bad';
  return `<span class="change ${cls}">${icon(up ? 'content-income' : 'content-expense', { size: 'xs' })}${esc(fmt.percent(Math.abs(change)))} <span class="muted">${esc(t('rep.vsPrev'))}</span></span>`;
}

export async function render(container) {
  const [r, budgets] = await Promise.all([buildMonthlyReport(state.month, { history: 6 }), getBudgetsForMonth(state.month)]);
  const general = budgets.find((b) => !b.categoryId);
  const hasHistory = r.months.some((m) => m.income || m.expense);

  const head = `
    <div class="page-head">
      <div>
        <h1 id="page-title" class="page-title">${esc(t('nav.reports'))}</h1>
        <p class="page-sub">${esc(fmt.month(state.month))}</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-soft" data-action="csv" ${r.count ? '' : 'disabled'}>${icon('file-export', { size: 's' })}<span>${esc(t('rep.exportCsv'))}</span></button>
      </div>
    </div>`;

  if (!r.count && !hasHistory) {
    container.innerHTML = `<section class="page" aria-labelledby="page-title">${head}<div class="card">${emptyState({ title: t('rep.emptyTitle'), text: t('rep.emptyText') })}</div></section>`;
    return;
  }

  const highest = r.highest;
  const highestCat = highest ? state.categoryMap.get(highest.categoryId) : null;

  container.innerHTML = `
    <section class="page reports" aria-labelledby="page-title">
      ${head}
      <div class="grid-kpi">
        <article class="card kpi"><span class="stat-label">${esc(t('rep.income'))}</span><strong class="amount-income" data-testid="rep-income">${esc(fmt.money(r.income))}</strong>${changeBadge(r.incomeChange)}</article>
        <article class="card kpi"><span class="stat-label">${esc(t('rep.expenses'))}</span><strong class="amount-expense" data-testid="rep-expense">${esc(fmt.money(r.expense))}</strong>${changeBadge(r.expenseChange, true)}</article>
        <article class="card kpi"><span class="stat-label">${esc(t('rep.net'))}</span><strong class="${r.balance < 0 ? 'amount-expense' : ''}" data-testid="rep-net">${esc(fmt.money(r.balance))}</strong>
          <span class="muted small">${r.savingsRate === null ? '' : esc(t('rep.savingsRate', { rate: fmt.percent(r.savingsRate) }))}</span></article>
        <article class="card kpi"><span class="stat-label">${esc(t('rep.avgDaily'))}</span><strong data-testid="rep-avg">${esc(fmt.money(r.avgDaily))}</strong>
          <span class="muted small">${esc(t('rep.overDays', { days: fmt.number(r.elapsedDays, 0) }))}</span></article>
        <article class="card kpi"><span class="stat-label">${esc(t('rep.highest'))}</span>
          ${highest ? `<strong class="amount-expense">${esc(fmt.money(highest.amountMinor))}</strong><span class="muted small">${esc(highestCat?.icon || '')} ${esc(highest.title)} · ${esc(fmt.date(highest.date, 'short'))}</span>` : `<strong>—</strong>`}
        </article>
        <article class="card kpi"><span class="stat-label">${esc(t('rep.count'))}</span><strong>${esc(fmt.number(r.count, 0))}</strong>
          <span class="muted small">${esc(t('rep.avgMonthly', { amount: fmt.money(r.avgMonthlyExpense) }))}</span></article>
      </div>

      ${!chartsAvailable() ? `<div class="alert alert-warn">${icon('status-warning', { size: 's' })}<span>${esc(t('rep.chartsUnavailable'))}</span></div>` : ''}

      <div class="grid-2">
        <article class="card">
          <h2 class="card-title">${icon('navigation-reports', { size: 's' })}${esc(t('rep.byCategory'))}</h2>
          ${r.categories.length ? `
            <div class="chart-box chart-doughnut"><canvas id="rep-cat" role="img" aria-label="${esc(t('rep.byCategory'))}"></canvas>
              <div class="doughnut-center"><span class="muted">${esc(t('rep.expenses'))}</span><strong>${esc(fmt.money(r.expense))}</strong></div></div>
            <table class="table">
              <caption class="sr-only">${esc(t('rep.byCategory'))}</caption>
              <thead><tr><th scope="col">${esc(t('tx.category'))}</th><th scope="col">${esc(t('tx.amount'))}</th><th scope="col">${esc(t('rep.share'))}</th></tr></thead>
              <tbody>
                ${r.categories.map((c) => {
                  const cat = state.categoryMap.get(c.categoryId);
                  return `<tr><td><span class="dot" style="background:${esc(cat?.color || '#64748b')}"></span> ${esc(cat?.icon || '')} ${esc(categoryName(cat))}</td><td>${esc(fmt.money(c.amountMinor))}</td>
                    <td class="share-cell"><span>${esc(fmt.percent(c.percent))}</span>${progressBar(c.percent, 'neutral', categoryName(cat))}</td></tr>`;
                }).join('')}
              </tbody>
            </table>` : `<p class="muted center">${esc(t('dash.noExpenses'))}</p>`}
        </article>

        <article class="card">
          <h2 class="card-title">${icon('content-calendar', { size: 's' })}${esc(t('rep.trend'))}</h2>
          ${r.expenseCount ? `<div class="chart-box chart-tall"><canvas id="rep-trend" role="img" aria-label="${esc(t('rep.trend'))}"></canvas></div>` : `<p class="muted center">${esc(t('dash.noExpenses'))}</p>`}
          ${r.incomeCategories.length ? `
            <h3 class="sub-title">${esc(t('rep.incomeSources'))}</h3>
            <ul class="legend-list">${r.incomeCategories.map((c) => {
              const cat = state.categoryMap.get(c.categoryId);
              return `<li><span class="dot" style="background:${esc(cat?.color || '#16a34a')}"></span><span class="legend-name">${esc(cat?.icon || '')} ${esc(categoryName(cat))}</span><span class="legend-val">${esc(fmt.money(c.amountMinor))}</span></li>`;
            }).join('')}</ul>` : ''}
        </article>
      </div>

      <article class="card">
        <h2 class="card-title">${icon('navigation-reports', { size: 's' })}${esc(t('rep.comparison'))}</h2>
        <div class="chart-box chart-tall"><canvas id="rep-months" role="img" aria-label="${esc(t('rep.comparison'))}"></canvas></div>
        <div class="table-wrap" tabindex="0" role="region" aria-label="${esc(t('rep.comparison'))}">
          <table class="table">
            <caption class="sr-only">${esc(t('rep.comparison'))}</caption>
            <thead><tr><th scope="col">${esc(t('rep.month'))}</th><th scope="col">${esc(t('rep.income'))}</th><th scope="col">${esc(t('rep.expenses'))}</th><th scope="col">${esc(t('rep.net'))}</th></tr></thead>
            <tbody>${[...r.months].reverse().map((m) => `
              <tr class="${m.month === state.month ? 'is-current' : ''}"><td>${esc(fmt.month(m.month))}</td><td class="amount-income">${esc(fmt.money(m.income))}</td><td class="amount-expense">${esc(fmt.money(m.expense))}</td><td>${esc(fmt.money(m.balance))}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </article>
    </section>`;

  const catCanvas = container.querySelector('#rep-cat');
  if (catCanvas) {
    doughnut('rep-cat', catCanvas, r.categories.map((c) => {
      const cat = state.categoryMap.get(c.categoryId);
      return { label: categoryName(cat), value: c.amountMinor, color: cat?.color || '#64748b' };
    }));
  }
  const trendCanvas = container.querySelector('#rep-trend');
  if (trendCanvas) trendLine('rep-trend', trendCanvas, { daily: r.daily.slice(0, r.cumulative.length), cumulative: r.cumulative, budget: general?.amountMinor || null });
  monthlyBars('rep-months', container.querySelector('#rep-months'), r.months);

  on(container, 'click', '[data-action="csv"]', async () => {
    try {
      const { blob, filename, count } = await exportAs('csv', { month: state.month });
      downloadBlob(blob, filename);
      toast(t('backup.csvDone', { count: fmt.number(count, 0) }), { type: 'success' });
    } catch (err) {
      console.error(err);
      toast(t('err.exportFailed'), { type: 'error' });
    }
  });
}
