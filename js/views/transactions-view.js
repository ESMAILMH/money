/**
 * transactions-view.js — سجل العمليات: search, filters, sorting, grouped list.
 */
import { t } from '../i18n.js';
import { state, fmt, emit } from '../state.js';
import { icon, esc, emptyState, on } from '../ui.js';
import { getByMonth, getAllTransactions, filterTransactions, totals } from '../transactions.js';
import { categoryName } from '../categories.js';
import { debounce, isValidISODate } from '../utilities.js';
import { openTransactionForm } from './transaction-form.js';
import { txRow, bindTxRows } from './dashboard.js';

// Filters survive re-renders (e.g. after editing a transaction) during the session.
const filters = { search: '', type: 'all', categoryId: 'all', period: 'month', from: '', to: '', sort: 'date-desc' };

function categoryOptions() {
  const groups = ['expense', 'income'].map((type) => {
    const opts = state.categories.filter((c) => c.type === type)
      .map((c) => `<option value="${esc(c.id)}" ${filters.categoryId === c.id ? 'selected' : ''}>${esc(c.icon)} ${esc(categoryName(c))}</option>`).join('');
    return `<optgroup label="${esc(t(type === 'expense' ? 'tx.expenses' : 'tx.incomes'))}">${opts}</optgroup>`;
  });
  return `<option value="all">${esc(t('tx.allCategories'))}</option>${groups.join('')}`;
}

async function loadSource() {
  return filters.period === 'month' ? getByMonth(state.month) : getAllTransactions();
}

export async function render(container) {
  container.innerHTML = `
    <section class="page" aria-labelledby="page-title">
      <div class="page-head">
        <div>
          <h1 id="page-title" class="page-title">${esc(t('nav.transactions'))}</h1>
          <p class="page-sub" data-sub></p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-primary" data-action="add">${icon('action-add', { size: 's' })}<span>${esc(t('tx.add'))}</span></button>
        </div>
      </div>

      <div class="card filters" role="search">
        <label class="search-box">
          ${icon('action-search', { size: 's' })}
          <span class="sr-only">${esc(t('tx.search'))}</span>
          <input type="search" class="input" name="search" placeholder="${esc(t('tx.searchPlaceholder'))}" value="${esc(filters.search)}" autocomplete="off">
        </label>
        <div class="filter-grid">
          <label class="field field-compact"><span class="label">${esc(t('tx.type'))}</span>
            <select class="input" name="type">
              <option value="all">${esc(t('tx.allTypes'))}</option>
              <option value="expense" ${filters.type === 'expense' ? 'selected' : ''}>${esc(t('tx.expenses'))}</option>
              <option value="income" ${filters.type === 'income' ? 'selected' : ''}>${esc(t('tx.incomes'))}</option>
            </select>
          </label>
          <label class="field field-compact"><span class="label">${esc(t('tx.category'))}</span>
            <select class="input" name="categoryId">${categoryOptions()}</select>
          </label>
          <label class="field field-compact"><span class="label">${esc(t('tx.period'))}</span>
            <select class="input" name="period">
              <option value="month" ${filters.period === 'month' ? 'selected' : ''}>${esc(t('tx.periodMonth', { month: fmt.month(state.month) }))}</option>
              <option value="all" ${filters.period === 'all' ? 'selected' : ''}>${esc(t('tx.periodAll'))}</option>
              <option value="range" ${filters.period === 'range' ? 'selected' : ''}>${esc(t('tx.periodRange'))}</option>
            </select>
          </label>
          <label class="field field-compact"><span class="label">${esc(t('tx.sort'))}</span>
            <select class="input" name="sort">
              ${['date-desc', 'date-asc', 'amount-desc', 'amount-asc'].map((s) => `<option value="${s}" ${filters.sort === s ? 'selected' : ''}>${esc(t('tx.sort.' + s))}</option>`).join('')}
            </select>
          </label>
          <label class="field field-compact" data-range ${filters.period === 'range' ? '' : 'hidden'}><span class="label">${esc(t('tx.from'))}</span>
            <input type="date" class="input" name="from" value="${esc(filters.from)}">
          </label>
          <label class="field field-compact" data-range ${filters.period === 'range' ? '' : 'hidden'}><span class="label">${esc(t('tx.to'))}</span>
            <input type="date" class="input" name="to" value="${esc(filters.to)}">
          </label>
        </div>
        <div class="filter-foot">
          <div class="filter-totals" data-totals aria-live="polite"></div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="reset">${icon('action-reset', { size: 'xs' })}<span>${esc(t('tx.resetFilters'))}</span></button>
        </div>
      </div>

      <div data-results></div>
    </section>`;

  const results = container.querySelector('[data-results]');
  const totalsEl = container.querySelector('[data-totals]');
  const sub = container.querySelector('[data-sub]');
  let source = await loadSource();
  let current = [];

  const draw = () => {
    const range = filters.period === 'range';
    const from = range && isValidISODate(filters.from) ? filters.from : '';
    const to = range && isValidISODate(filters.to) ? filters.to : '';
    current = filterTransactions(source, { ...filters, from, to }, state.categoryMap);
    const tot = totals(current);
    sub.textContent = t('tx.countLabel', { count: fmt.number(current.length, 0) });
    totalsEl.innerHTML = `
      <span>${esc(t('dash.income'))}: <b class="amount-income">${esc(fmt.money(tot.income))}</b></span>
      <span>${esc(t('dash.expenses'))}: <b class="amount-expense">${esc(fmt.money(tot.expense))}</b></span>
      <span>${esc(t('dash.net'))}: <b>${esc(fmt.money(tot.balance))}</b></span>`;

    if (!source.length) {
      results.innerHTML = `<div class="card">${emptyState({ title: t('tx.emptyTitle'), text: t('tx.emptyText'), actionLabel: t('tx.add'), action: 'add' })}</div>`;
      return;
    }
    if (!current.length) {
      results.innerHTML = `<div class="card">${emptyState({ title: t('tx.noResults'), text: t('tx.noResultsText') })}</div>`;
      return;
    }
    // Group by day only when sorted by date.
    if (filters.sort.startsWith('date')) {
      const groups = new Map();
      for (const tx of current) {
        if (!groups.has(tx.date)) groups.set(tx.date, []);
        groups.get(tx.date).push(tx);
      }
      results.innerHTML = [...groups.entries()].map(([date, items]) => {
        const day = totals(items);
        return `
          <div class="card day-group">
            <div class="day-head"><h2>${esc(fmt.date(date, 'dayHeader'))}</h2><span class="muted">${esc(fmt.money(day.balance, { signed: true }))}</span></div>
            <ul class="tx-list">${items.map(txRow).join('')}</ul>
          </div>`;
      }).join('');
    } else {
      results.innerHTML = `<div class="card"><ul class="tx-list">${current.map(txRow).join('')}</ul></div>`;
    }
  };

  const onFilter = async (e) => {
    const { name, value } = e.target;
    if (!(name in filters)) return;
    filters[name] = value;
    if (name === 'period') {
      container.querySelectorAll('[data-range]').forEach((el) => { el.hidden = value !== 'range'; });
      source = await loadSource();
    }
    draw();
  };
  const debounced = debounce(onFilter, 150);
  container.addEventListener('input', (e) => (e.target.name === 'search' ? debounced(e) : null));
  container.addEventListener('change', (e) => (e.target.name !== 'search' ? onFilter(e) : null));

  on(container, 'click', '[data-action="add"]', () => openTransactionForm({ type: filters.type === 'income' ? 'income' : 'expense' }));
  on(container, 'click', '[data-action="reset"]', () => {
    Object.assign(filters, { search: '', type: 'all', categoryId: 'all', period: 'month', from: '', to: '', sort: 'date-desc' });
    emit('refresh');
  });
  // Rows always look up the latest filtered list.
  bindTxRows(results, { find: (fn) => current.find(fn) });
  draw();
}
