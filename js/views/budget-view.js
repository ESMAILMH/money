/**
 * budget-view.js — الميزانية: general monthly budget + per-category budgets.
 */
import { t } from '../i18n.js';
import { state, fmt, emit } from '../state.js';
import { icon, esc, emptyState, progressBar, on, openModal, confirmDialog, toast, showFieldErrors } from '../ui.js';
import { getByMonth, byCategory, totals } from '../transactions.js';
import { getBudgetsForMonth, summarize, setBudget, deleteBudget, copyFromPreviousMonth, WARN_PERCENT } from '../budgets.js';
import { categoryName } from '../categories.js';
import { parseAmountToMinor, minorToInputString, addMonths } from '../utilities.js';

function levelText(level) {
  return { ok: t('budget.lvlOk'), warn: t('budget.lvlWarn'), over: t('budget.lvlOver') }[level] || '';
}

/** mode: 'general' | 'new-cat' | 'edit-cat' */
function openBudgetForm({ mode, categoryId = null, current = null, usedCategoryIds = new Set() }) {
  const cur = fmt.currency();
  const isGeneral = mode === 'general';
  const expenseCats = state.categories.filter((c) => c.type === 'expense');
  const selectable = expenseCats.filter((c) => !usedCategoryIds.has(c.id) || c.id === categoryId);
  const title = current ? t('budget.editTitle') : (isGeneral ? t('budget.setGeneral') : t('budget.addCategory'));

  const markup = `
    <form novalidate>
      ${mode === 'new-cat' ? `
      <label class="field"><span class="label">${esc(t('tx.category'))}</span>
        <select class="input" name="categoryId" required>
          <option value="">${esc(t('budget.chooseCategory'))}</option>
          ${selectable.map((c) => `<option value="${esc(c.id)}">${esc(c.icon)} ${esc(categoryName(c))}</option>`).join('')}
        </select>
        <span class="field-error" data-error-for="categoryId"></span>
      </label>` : `<p class="muted">${esc(categoryId ? `${state.categoryMap.get(categoryId)?.icon || ''} ${categoryName(state.categoryMap.get(categoryId))}` : t('budget.general'))} · ${esc(fmt.month(state.month))}</p>`}
      <label class="field">
        <span class="label">${esc(t('budget.amount'))}</span>
        <span class="amount-input">
          <input class="input input-xl" name="amount" inputmode="decimal" dir="ltr" autocomplete="off" autofocus placeholder="0"
            value="${current ? esc(minorToInputString(current.amountMinor, cur.minorDigits)) : ''}">
          <span class="amount-currency">${esc(cur.symbol)}</span>
        </span>
        <span class="field-error" data-error-for="amount"></span>
      </label>
      <div class="modal-actions">
        <button type="submit" class="btn btn-primary">${icon('action-confirm', { size: 's' })}<span>${esc(t('common.save'))}</span></button>
        <button type="button" class="btn btn-ghost" data-cancel>${esc(t('common.cancel'))}</button>
      </div>
    </form>`;
  const m = openModal({ title, content: markup, size: 'sm' });
  const form = m.body.querySelector('form');
  form.querySelector('[data-cancel]').addEventListener('click', () => m.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errors = {};
    const cid = form.categoryId ? form.categoryId.value : categoryId;
    if (form.categoryId && !cid) errors.categoryId = t('err.categoryRequired');
    const parsed = parseAmountToMinor(form.amount.value, cur.minorDigits);
    if (!parsed.ok) errors.amount = t(parsed.error, parsed.params);
    if (Object.keys(errors).length) { showFieldErrors(form, errors); return; }
    try {
      await setBudget({ month: state.month, categoryId: cid || null, amountMinor: parsed.value });
      toast(t('budget.saved'), { type: 'success' });
      emit('data-changed', { store: 'budgets' });
      m.close();
    } catch (err) {
      console.error(err);
      toast(t('err.saveFailed'), { type: 'error' });
    }
  });
}

export async function render(container) {
  const [list, budgets, prevBudgets] = await Promise.all([
    getByMonth(state.month),
    getBudgetsForMonth(state.month),
    getBudgetsForMonth(addMonths(state.month, -1)),
  ]);
  const tot = totals(list);
  const spentMap = new Map(byCategory(list, 'expense').map((c) => [c.categoryId, c.amountMinor]));
  const summary = summarize(budgets, spentMap, tot.expense);
  const used = new Set(summary.categories.map((c) => c.categoryId));
  const general = summary.total;
  const catBudgetSum = summary.categories.reduce((s, c) => s + c.budget, 0);
  const expenseCatCount = state.categories.filter((c) => c.type === 'expense').length;

  const generalCard = general ? `
    <div class="budget-general">
      <div class="budget-big">
        <span class="muted">${esc(t('budget.spentOf'))}</span>
        <strong data-testid="budget-used">${esc(fmt.money(general.spent))} <small class="muted">/ ${esc(fmt.money(general.budget))}</small></strong>
      </div>
      ${progressBar(general.percent, general.level, t('budget.general'))}
      <div class="stat-row">
        <div><span class="muted">${esc(t('dash.budgetUsed'))}</span><strong class="lvl-${general.level}">${esc(fmt.percent(general.percent))}</strong></div>
        <div><span class="muted">${esc(t('dash.budgetRemaining'))}</span><strong class="${general.remaining < 0 ? 'amount-expense' : 'amount-income'}">${esc(fmt.money(general.remaining))}</strong></div>
        <div><span class="muted">${esc(t('budget.status'))}</span><strong class="lvl-${general.level}">${esc(levelText(general.level))}</strong></div>
      </div>
      ${catBudgetSum > general.budget ? `<div class="alert alert-info">${icon('status-info', { size: 's' })}<span>${esc(t('budget.catSumExceeds', { sum: fmt.money(catBudgetSum) }))}</span></div>` : ''}
      <div class="row-actions">
        <button type="button" class="btn btn-soft btn-sm" data-action="edit-general">${icon('action-edit', { size: 'xs' })}<span>${esc(t('common.edit'))}</span></button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="delete-general">${icon('action-delete', { size: 'xs' })}<span>${esc(t('common.delete'))}</span></button>
      </div>
    </div>` : `
    <div class="empty-inline">
      <p class="muted">${esc(t('budget.noGeneral'))}</p>
      <button type="button" class="btn btn-primary" data-action="set-general">${icon('action-add', { size: 's' })}<span>${esc(t('budget.setGeneral'))}</span></button>
    </div>`;

  const catRows = summary.categories.map((c) => {
    const cat = state.categoryMap.get(c.categoryId);
    return `
      <li class="budget-item" data-cat="${esc(c.categoryId)}">
        <div class="budget-item-head">
          <span class="cat-badge" style="--chip-color:${esc(cat?.color || '#64748b')}" aria-hidden="true">${esc(cat?.icon || '📦')}</span>
          <div class="budget-item-name">
            <strong>${esc(categoryName(cat))}</strong>
            <span class="muted">${esc(fmt.money(c.spent))} / ${esc(fmt.money(c.budget))}</span>
          </div>
          <span class="pill pill-lvl-${c.level}">${esc(fmt.percent(c.percent))}</span>
        </div>
        ${progressBar(c.percent, c.level, categoryName(cat))}
        <div class="budget-item-foot">
          <span class="muted">${esc(c.remaining >= 0 ? t('budget.remainingX', { amount: fmt.money(c.remaining) }) : t('budget.overX', { amount: fmt.money(-c.remaining) }))}</span>
          <span class="row-actions">
            <button type="button" class="icon-btn" data-action="edit-cat" aria-label="${esc(t('common.edit'))}">${icon('action-edit', { size: 's' })}</button>
            <button type="button" class="icon-btn" data-action="delete-cat" aria-label="${esc(t('common.delete'))}">${icon('action-delete', { size: 's' })}</button>
          </span>
        </div>
      </li>`;
  }).join('');

  container.innerHTML = `
    <section class="page" aria-labelledby="page-title">
      <div class="page-head">
        <div>
          <h1 id="page-title" class="page-title">${esc(t('nav.budget'))}</h1>
          <p class="page-sub">${esc(t('budget.sub', { month: fmt.month(state.month), warn: WARN_PERCENT }))}</p>
        </div>
        <div class="head-actions">
          ${prevBudgets.length ? `<button type="button" class="btn btn-soft" data-action="copy-prev">${icon('action-copy', { size: 's' })}<span>${esc(t('budget.copyPrev'))}</span></button>` : ''}
        </div>
      </div>

      <article class="card">
        <h2 class="card-title">${icon('navigation-budget', { size: 's' })}${esc(t('budget.general'))}</h2>
        ${generalCard}
      </article>

      <article class="card">
        <div class="card-head">
          <h2 class="card-title">${icon('content-category', { size: 's' })}${esc(t('budget.byCategory'))}</h2>
          ${used.size < expenseCatCount ? `<button type="button" class="btn btn-primary btn-sm" data-action="add-cat">${icon('action-add', { size: 'xs' })}<span>${esc(t('budget.addCategory'))}</span></button>` : ''}
        </div>
        ${catRows ? `<ul class="budget-list">${catRows}</ul>` : emptyState({ title: t('budget.noCatTitle'), text: t('budget.noCatText') })}
      </article>
    </section>`;

  const findBudget = (cid) => budgets.find((b) => (b.categoryId || null) === cid);

  on(container, 'click', '[data-action="set-general"],[data-action="edit-general"]', () =>
    openBudgetForm({ mode: 'general', categoryId: null, current: findBudget(null) || null }));
  on(container, 'click', '[data-action="add-cat"]', () => openBudgetForm({ mode: 'new-cat', usedCategoryIds: used }));
  on(container, 'click', '[data-action="edit-cat"]', (e, el) => {
    const cid = el.closest('[data-cat]').dataset.cat;
    openBudgetForm({ mode: 'edit-cat', categoryId: cid, current: findBudget(cid) });
  });
  on(container, 'click', '[data-action="delete-general"],[data-action="delete-cat"]', async (e, el) => {
    const cid = el.closest('[data-cat]')?.dataset.cat || null;
    const name = cid ? categoryName(state.categoryMap.get(cid)) : t('budget.general');
    const ok = await confirmDialog({ title: t('budget.deleteTitle'), message: t('budget.deleteConfirm', { name }), confirmText: t('common.delete'), danger: true });
    if (!ok) return;
    await deleteBudget(state.month, cid);
    toast(t('budget.deleted'), { type: 'success' });
    emit('data-changed', { store: 'budgets' });
  });
  on(container, 'click', '[data-action="copy-prev"]', async () => {
    const n = await copyFromPreviousMonth(state.month);
    toast(n ? t('budget.copied', { count: fmt.number(n, 0) }) : t('budget.copiedNone'), { type: n ? 'success' : 'info' });
    if (n) emit('data-changed', { store: 'budgets' });
  });
}
