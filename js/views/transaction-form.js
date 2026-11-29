/**
 * transaction-form.js — Quick add / edit transaction modal and transaction details modal.
 */
import { t } from '../i18n.js';
import { state, fmt, emit } from '../state.js';
import { openModal, confirmDialog, toast, icon, esc, showFieldErrors, setBusy } from '../ui.js';
import { saveTransaction, validateTransaction, deleteTransaction, restoreTransaction, getByMonth, totals } from '../transactions.js';
import { getBudgetsForMonth, crossedThreshold } from '../budgets.js';
import { categoryName } from '../categories.js';
import { parseAmountToMinor, minorToInputString, todayISO, monthKeyOf, currentMonthKey, monthRange } from '../utilities.js';

function defaultDate() {
  if (state.month === currentMonthKey()) return todayISO();
  return state.month < currentMonthKey() ? monthRange(state.month).end : monthRange(state.month).start;
}

function categoryChips(type, selectedId) {
  const cats = state.categories.filter((c) => c.type === type);
  return cats.map((c) => `
    <label class="chip-option">
      <input type="radio" name="categoryId" value="${esc(c.id)}" ${c.id === selectedId ? 'checked' : ''}>
      <span class="chip" style="--chip-color:${esc(c.color)}"><span class="chip-icon" aria-hidden="true">${esc(c.icon)}</span>${esc(categoryName(c))}</span>
    </label>`).join('');
}

/** Opens the add/edit form. Resolves when the modal closes. */
export function openTransactionForm({ tx = null, type = 'expense' } = {}) {
  const isEdit = Boolean(tx);
  let currentType = tx?.type || type;
  const cur = fmt.currency();

  const markup = `
    <form class="tx-form" novalidate>
      <div class="segmented" role="radiogroup" aria-label="${esc(t('tx.type'))}">
        <label class="seg seg-expense"><input type="radio" name="type" value="expense" ${currentType === 'expense' ? 'checked' : ''}><span>${icon('content-expense', { size: 'xs' })}${esc(t('tx.expense'))}</span></label>
        <label class="seg seg-income"><input type="radio" name="type" value="income" ${currentType === 'income' ? 'checked' : ''}><span>${icon('content-income', { size: 'xs' })}${esc(t('tx.income'))}</span></label>
      </div>

      <label class="field field-amount">
        <span class="label">${esc(t('tx.amount'))}</span>
        <span class="amount-input">
          <input class="input input-xl" name="amount" inputmode="decimal" autocomplete="off" dir="ltr"
            placeholder="0" value="${tx ? esc(minorToInputString(tx.amountMinor, cur.minorDigits)) : ''}" autofocus
            aria-describedby="amount-hint" required>
          <span class="amount-currency">${esc(cur.symbol)}</span>
        </span>
        <span class="hint" id="amount-hint">${esc(t('tx.amountHint', { digits: cur.minorDigits }))}</span>
        <span class="field-error" data-error-for="amount" aria-live="polite"></span>
      </label>

      <fieldset class="field">
        <legend class="label">${esc(t('tx.category'))}</legend>
        <div class="chip-grid" data-chips>${categoryChips(currentType, tx?.categoryId)}</div>
        <span class="field-error" data-error-for="categoryId" aria-live="polite"></span>
      </fieldset>

      <div class="form-row">
        <label class="field">
          <span class="label">${esc(t('tx.title'))}</span>
          <input class="input" name="title" maxlength="80" autocomplete="off" dir="auto" value="${tx ? esc(tx.title) : ''}" placeholder="${esc(t('tx.titlePlaceholder'))}">
          <span class="field-error" data-error-for="title" aria-live="polite"></span>
        </label>
        <label class="field">
          <span class="label">${esc(t('tx.date'))}</span>
          <input class="input" type="date" name="date" value="${esc(tx?.date || defaultDate())}" required>
          <span class="field-error" data-error-for="date" aria-live="polite"></span>
        </label>
      </div>

      <label class="field">
        <span class="label">${esc(t('tx.note'))}</span>
        <textarea class="input" name="note" rows="2" maxlength="500" dir="auto" placeholder="${esc(t('tx.notePlaceholder'))}">${tx ? esc(tx.note || '') : ''}</textarea>
      </label>

      <div class="modal-actions">
        <button type="submit" class="btn btn-primary" data-save>${icon('action-confirm', { size: 's' })}<span>${esc(isEdit ? t('common.saveChanges') : t('common.save'))}</span></button>
        ${isEdit ? '' : `<button type="button" class="btn btn-soft" data-save-more>${esc(t('tx.saveAndAdd'))}</button>`}
        <button type="button" class="btn btn-ghost" data-cancel>${esc(t('common.cancel'))}</button>
      </div>
    </form>`;

  const title = isEdit ? t('tx.editTitle') : t('tx.addTitle');
  return new Promise((resolve) => {
    const m = openModal({ title, content: markup, size: 'md', onClose: resolve, className: 'modal-sheet' });
    const form = m.body.querySelector('form');
    const chips = form.querySelector('[data-chips]');

    form.addEventListener('change', (e) => {
      if (e.target.name === 'type') {
        currentType = e.target.value;
        chips.innerHTML = categoryChips(currentType, null);
        form.querySelector('[data-error-for="categoryId"]').textContent = '';
      }
    });
    form.querySelector('[data-cancel]').addEventListener('click', () => m.close());

    const submit = async (addAnother) => {
      const fd = new FormData(form);
      const parsed = parseAmountToMinor(fd.get('amount'), cur.minorDigits);
      const categoryId = fd.get('categoryId');
      const cat = state.categoryMap.get(categoryId);
      const draft = {
        id: tx?.id,
        type: fd.get('type'),
        amountMinor: parsed.ok ? parsed.value : NaN,
        categoryId,
        title: String(fd.get('title') || '').trim() || (cat ? categoryName(cat) : ''),
        date: String(fd.get('date') || ''),
        note: String(fd.get('note') || ''),
      };
      const errors = {};
      for (const [k, v] of Object.entries(validateTransaction(draft, state.categoryMap))) errors[k] = t(v);
      if (!parsed.ok) errors.amount = t(parsed.error, parsed.params);
      try {
        if (Object.keys(errors).length) throw Object.assign(new Error('validation'), { fields: {} });
        const saveBtn = form.querySelector('[data-save]');
        setBusy(saveBtn, true);
        const before = draft.type === 'expense' ? await spentSnapshot(monthKeyOf(draft.date), categoryId, tx) : null;
        const { record, isNew } = await saveTransaction(draft, { categoryMap: state.categoryMap, currency: state.currency });
        setBusy(saveBtn, false);
        emit('data-changed', { store: 'transactions' });
        toast(isNew ? t('tx.added') : t('tx.updated'), { type: 'success' });
        if (record.type === 'expense' && before) await budgetAlert(before, record);
        if (addAnother) {
          form.amount.value = '';
          form.title.value = '';
          form.note.value = '';
          form.amount.focus();
        } else {
          m.close(record);
        }
      } catch (err) {
        setBusy(form.querySelector('[data-save]'), false);
        if (err.fields) {
          const translated = { ...errors };
          for (const [k, v] of Object.entries(err.fields)) translated[k === 'amountMinor' ? 'amount' : k] = translated[k] || t(v);
          showFieldErrors(form, translated);
        } else {
          console.error(err);
          toast(t('err.saveFailed'), { type: 'error' });
        }
      }
    };

    form.addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
    form.querySelector('[data-save-more]')?.addEventListener('click', () => submit(true));
  });
}

/** Spending (excluding the edited record) for budget threshold detection. */
async function spentSnapshot(month, categoryId, editing) {
  const [list, budgets] = await Promise.all([getByMonth(month), getBudgetsForMonth(month)]);
  const others = list.filter((x) => x.id !== editing?.id && x.type === 'expense');
  return {
    month,
    budgets,
    total: totals(others).expense,
    category: others.filter((x) => x.categoryId === categoryId).reduce((s, x) => s + x.amountMinor, 0),
  };
}

async function budgetAlert(before, record) {
  const total = before.budgets.find((b) => !b.categoryId);
  const catBudget = before.budgets.find((b) => b.categoryId === record.categoryId);
  const messages = [];
  if (total) {
    const lvl = crossedThreshold(before.total, before.total + record.amountMinor, total.amountMinor);
    if (lvl) messages.push({ lvl, text: t(lvl === 'over' ? 'budget.toastOverTotal' : 'budget.toastWarnTotal') });
  }
  if (catBudget) {
    const lvl = crossedThreshold(before.category, before.category + record.amountMinor, catBudget.amountMinor);
    const name = categoryName(state.categoryMap.get(record.categoryId));
    if (lvl) messages.push({ lvl, text: t(lvl === 'over' ? 'budget.toastOverCat' : 'budget.toastWarnCat', { name }) });
  }
  for (const msg of messages) toast(msg.text, { type: msg.lvl === 'over' ? 'error' : 'warn', duration: 6000 });
}

/** Read-only details with edit / delete actions. */
export function openTransactionDetails(tx) {
  const cat = state.categoryMap.get(tx.categoryId);
  const markup = `
    <div class="tx-details">
      <div class="tx-details-head">
        <span class="cat-badge cat-badge-lg" style="--chip-color:${esc(cat?.color || '#64748b')}" aria-hidden="true">${esc(cat?.icon || '📦')}</span>
        <div>
          <div class="tx-details-amount amount-${tx.type}">${esc(fmt.money(tx.type === 'expense' ? -tx.amountMinor : tx.amountMinor, { signed: true }))}</div>
          <div class="muted">${esc(tx.title)}</div>
        </div>
      </div>
      <dl class="details-list">
        <div><dt>${esc(t('tx.type'))}</dt><dd><span class="pill pill-${tx.type}">${esc(t(tx.type === 'income' ? 'tx.income' : 'tx.expense'))}</span></dd></div>
        <div><dt>${esc(t('tx.category'))}</dt><dd>${esc(categoryName(cat))}</dd></div>
        <div><dt>${esc(t('tx.date'))}</dt><dd>${esc(fmt.date(tx.date, 'long'))}</dd></div>
        ${tx.note ? `<div><dt>${esc(t('tx.note'))}</dt><dd class="pre">${esc(tx.note)}</dd></div>` : ''}
        ${tx.savingsGoalId ? `<div><dt>${esc(t('savings.title'))}</dt><dd>${esc(t('tx.linkedToGoal'))}</dd></div>` : ''}
        <div><dt>${esc(t('tx.createdAt'))}</dt><dd>${esc(fmt.date(tx.createdAt, 'datetime'))}</dd></div>
        ${tx.updatedAt !== tx.createdAt ? `<div><dt>${esc(t('tx.updatedAt'))}</dt><dd>${esc(fmt.date(tx.updatedAt, 'datetime'))}</dd></div>` : ''}
      </dl>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" data-edit>${icon('action-edit', { size: 's' })}<span>${esc(t('common.edit'))}</span></button>
        <button type="button" class="btn btn-danger-soft" data-delete>${icon('action-delete', { size: 's' })}<span>${esc(t('common.delete'))}</span></button>
      </div>
    </div>`;
  const m = openModal({ title: t('tx.detailsTitle'), content: markup, size: 'sm' });
  m.body.querySelector('[data-edit]').addEventListener('click', () => {
    m.close();
    openTransactionForm({ tx });
  });
  m.body.querySelector('[data-delete]').addEventListener('click', async () => {
    m.close();
    await confirmAndDelete(tx);
  });
}

export async function confirmAndDelete(tx) {
  const ok = await confirmDialog({
    title: t('tx.deleteTitle'),
    message: t('tx.deleteConfirm', { title: tx.title, amount: fmt.money(tx.amountMinor, { reveal: true }) }),
    confirmText: t('common.delete'),
    danger: true,
  });
  if (!ok) return false;
  try {
    const removed = await deleteTransaction(tx.id);
    emit('data-changed', { store: 'transactions' });
    toast(t('tx.deleted'), {
      type: 'success',
      action: removed && !removed.savingsGoalId ? {
        label: t('common.undo'),
        onClick: async () => {
          await restoreTransaction(removed);
          emit('data-changed', { store: 'transactions' });
          toast(t('tx.restored'), { type: 'success' });
        },
      } : null,
    });
    return true;
  } catch (err) {
    console.error(err);
    toast(t('err.deleteFailed'), { type: 'error' });
    return false;
  }
}
