/**
 * savings-view.js — أهداف الادخار.
 */
import { t } from '../i18n.js';
import { state, fmt, emit } from '../state.js';
import { icon, esc, emptyState, progressBar, on, openModal, confirmDialog, toast, showFieldErrors } from '../ui.js';
import { listGoals, getGoal, goalProgress, saveGoal, deleteGoal, addContribution, removeContribution } from '../savings.js';
import { invalidateCache } from '../categories.js';
import { parseAmountToMinor, minorToInputString, todayISO } from '../utilities.js';

const GOAL_ICONS = ['🎯', '🏠', '🚗', '✈️', '🎓', '💍', '📱', '💻', '🕋', '🏥', '👶', '🛡️'];

function openGoalForm(goal = null) {
  const cur = fmt.currency();
  const markup = `
    <form novalidate>
      <label class="field"><span class="label">${esc(t('savings.name'))}</span>
        <input class="input" name="name" maxlength="60" dir="auto" autofocus value="${esc(goal?.name || '')}" placeholder="${esc(t('savings.namePlaceholder'))}">
        <span class="field-error" data-error-for="name"></span>
      </label>
      <label class="field"><span class="label">${esc(t('savings.target'))}</span>
        <span class="amount-input">
          <input class="input input-xl" name="target" inputmode="decimal" dir="ltr" autocomplete="off" placeholder="0" value="${goal ? esc(minorToInputString(goal.targetMinor, cur.minorDigits)) : ''}">
          <span class="amount-currency">${esc(cur.symbol)}</span>
        </span>
        <span class="field-error" data-error-for="target"></span>
      </label>
      <fieldset class="field"><legend class="label">${esc(t('cat.icon'))}</legend>
        <div class="icon-grid">${GOAL_ICONS.map((ic, i) => `<label class="icon-option"><input type="radio" name="icon" value="${ic}" ${(goal?.icon || GOAL_ICONS[0]) === ic || (!goal && i === 0) ? 'checked' : ''}><span>${ic}</span></label>`).join('')}</div>
      </fieldset>
      <label class="field"><span class="label">${esc(t('savings.deadline'))}</span>
        <input class="input" type="date" name="deadline" value="${esc(goal?.deadline || '')}">
        <span class="field-error" data-error-for="deadline"></span>
      </label>
      <div class="modal-actions">
        <button type="submit" class="btn btn-primary">${icon('action-confirm', { size: 's' })}<span>${esc(t('common.save'))}</span></button>
        <button type="button" class="btn btn-ghost" data-cancel>${esc(t('common.cancel'))}</button>
      </div>
    </form>`;
  const m = openModal({ title: goal ? t('savings.editGoal') : t('savings.newGoal'), content: markup, size: 'sm' });
  const form = m.body.querySelector('form');
  form.querySelector('[data-cancel]').addEventListener('click', () => m.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const parsed = parseAmountToMinor(form.target.value, cur.minorDigits);
    const errors = {};
    if (!form.name.value.trim()) errors.name = t('err.nameRequired');
    if (!parsed.ok) errors.target = t(parsed.error, parsed.params);
    if (Object.keys(errors).length) { showFieldErrors(form, errors); return; }
    try {
      await saveGoal({ id: goal?.id, name: form.name.value, targetMinor: parsed.value, icon: form.icon.value, deadline: form.deadline.value || null });
      toast(t('savings.saved'), { type: 'success' });
      emit('data-changed', { store: 'savingsGoals' });
      m.close();
    } catch (err) {
      if (err.fields) showFieldErrors(form, Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, t(v)])));
      else toast(t('err.saveFailed'), { type: 'error' });
    }
  });
}

function openContributionForm(goal) {
  const cur = fmt.currency();
  const markup = `
    <form novalidate>
      <p class="muted">${esc(goal.icon)} ${esc(goal.name)}</p>
      <label class="field"><span class="label">${esc(t('savings.contribAmount'))}</span>
        <span class="amount-input">
          <input class="input input-xl" name="amount" inputmode="decimal" dir="ltr" autocomplete="off" autofocus placeholder="0">
          <span class="amount-currency">${esc(cur.symbol)}</span>
        </span>
        <span class="field-error" data-error-for="amount"></span>
      </label>
      <div class="form-row">
        <label class="field"><span class="label">${esc(t('tx.date'))}</span>
          <input class="input" type="date" name="date" value="${todayISO()}">
          <span class="field-error" data-error-for="date"></span>
        </label>
        <label class="field"><span class="label">${esc(t('tx.note'))}</span>
          <input class="input" name="note" maxlength="200" dir="auto">
        </label>
      </div>
      <label class="check">
        <input type="checkbox" name="asExpense">
        <span><strong>${esc(t('savings.asExpense'))}</strong><br><span class="muted small">${esc(t('savings.asExpenseHint'))}</span></span>
      </label>
      <div class="modal-actions">
        <button type="submit" class="btn btn-primary">${icon('action-add', { size: 's' })}<span>${esc(t('savings.addContribution'))}</span></button>
        <button type="button" class="btn btn-ghost" data-cancel>${esc(t('common.cancel'))}</button>
      </div>
    </form>`;
  const m = openModal({ title: t('savings.addContribution'), content: markup, size: 'sm' });
  const form = m.body.querySelector('form');
  form.querySelector('[data-cancel]').addEventListener('click', () => m.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const parsed = parseAmountToMinor(form.amount.value, cur.minorDigits);
    if (!parsed.ok) { showFieldErrors(form, { amount: t(parsed.error, parsed.params) }); return; }
    try {
      const res = await addContribution(goal.id, { amountMinor: parsed.value, date: form.date.value, note: form.note.value, asExpense: form.asExpense.checked }, { currency: state.currency });
      if (res.transaction) invalidateCache();
      const p = goalProgress(res.goal);
      toast(p.completed ? t('savings.completedToast') : t('savings.contribAdded'), { type: 'success' });
      emit('data-changed', { store: 'savingsGoals', categories: Boolean(res.transaction) });
      m.close();
    } catch (err) {
      if (err.fields) showFieldErrors(form, Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, t(v)])));
      else toast(t('err.saveFailed'), { type: 'error' });
    }
  });
}

function openHistory(goal) {
  const items = [...(goal.contributions || [])].sort((a, b) => b.date.localeCompare(a.date));
  const markup = items.length ? `
    <ul class="tx-list">${items.map((c) => `
      <li class="contrib-row" data-id="${esc(c.id)}">
        <div class="tx-main"><span class="tx-title">${esc(fmt.money(c.amountMinor))}</span>
          <span class="tx-meta">${esc(fmt.date(c.date))}${c.note ? ' · ' + esc(c.note) : ''}${c.transactionId ? ' · ' + esc(t('savings.recordedAsExpense')) : ''}</span></div>
        <button type="button" class="icon-btn" data-remove aria-label="${esc(t('common.delete'))}">${icon('action-delete', { size: 's' })}</button>
      </li>`).join('')}</ul>` : `<p class="muted center">${esc(t('savings.noContributions'))}</p>`;
  const m = openModal({ title: t('savings.history', { name: goal.name }), content: markup, size: 'sm' });
  on(m.body, 'click', '[data-remove]', async (e, el) => {
    const cid = el.closest('[data-id]').dataset.id;
    const c = items.find((x) => x.id === cid);
    const ok = await confirmDialog({
      title: t('savings.removeContribTitle'),
      message: c.transactionId ? t('savings.removeContribLinked') : t('savings.removeContribConfirm'),
      confirmText: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    await removeContribution(goal.id, cid);
    toast(t('savings.contribRemoved'), { type: 'success' });
    emit('data-changed', { store: 'savingsGoals' });
    m.close();
  });
}

export async function render(container) {
  const goals = await listGoals();
  const totalsSaved = goals.reduce((s, g) => s + goalProgress(g).saved, 0);
  const totalsTarget = goals.reduce((s, g) => s + g.targetMinor, 0);

  container.innerHTML = `
    <section class="page" aria-labelledby="page-title">
      <div class="page-head">
        <div>
          <h1 id="page-title" class="page-title">${esc(t('nav.savings'))}</h1>
          <p class="page-sub">${esc(t('savings.sub'))}</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-primary" data-action="new-goal">${icon('action-add', { size: 's' })}<span>${esc(t('savings.newGoal'))}</span></button>
        </div>
      </div>
      ${goals.length ? `
        <article class="card savings-summary">
          <div><span class="muted">${esc(t('savings.totalSaved'))}</span><strong class="amount-income">${esc(fmt.money(totalsSaved))}</strong></div>
          <div><span class="muted">${esc(t('savings.totalTarget'))}</span><strong>${esc(fmt.money(totalsTarget))}</strong></div>
          <div><span class="muted">${esc(t('savings.goalsCount'))}</span><strong>${esc(fmt.number(goals.length, 0))}</strong></div>
        </article>
        <div class="goal-grid">
          ${goals.map((g) => {
            const p = goalProgress(g);
            return `
            <article class="card goal-card ${p.completed ? 'is-done' : ''}" data-goal="${esc(g.id)}">
              <div class="goal-head">
                <span class="goal-icon" aria-hidden="true">${esc(g.icon)}</span>
                <div class="goal-name"><h2>${esc(g.name)}</h2>
                  ${g.deadline ? `<span class="muted small">${icon('content-calendar', { size: 'xs' })} ${esc(t('savings.until', { date: fmt.date(g.deadline) }))}</span>` : ''}</div>
                ${p.completed ? `<span class="pill pill-income">${icon('status-success', { size: 'xs' })}${esc(t('savings.completed'))}</span>` : `<span class="pill">${esc(fmt.percent(p.percent))}</span>`}
              </div>
              ${progressBar(p.percent, p.completed ? 'ok' : 'neutral', g.name)}
              <dl class="goal-stats">
                <div><dt>${esc(t('savings.saved'))}</dt><dd class="amount-income">${esc(fmt.money(p.saved))}</dd></div>
                <div><dt>${esc(t('savings.target'))}</dt><dd>${esc(fmt.money(g.targetMinor))}</dd></div>
                <div><dt>${esc(t('savings.remaining'))}</dt><dd>${esc(fmt.money(p.remaining))}</dd></div>
              </dl>
              <div class="row-actions">
                <button type="button" class="btn btn-primary btn-sm" data-action="contribute">${icon('action-add', { size: 'xs' })}<span>${esc(t('savings.contribute'))}</span></button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="history">${icon('navigation-transactions', { size: 'xs' })}<span>${esc(t('savings.historyBtn'))}</span></button>
                <button type="button" class="icon-btn" data-action="edit-goal" aria-label="${esc(t('common.edit'))}">${icon('action-edit', { size: 's' })}</button>
                <button type="button" class="icon-btn" data-action="delete-goal" aria-label="${esc(t('common.delete'))}">${icon('action-delete', { size: 's' })}</button>
              </div>
            </article>`;
          }).join('')}
        </div>` : `<div class="card">${emptyState({ title: t('savings.emptyTitle'), text: t('savings.emptyText'), actionLabel: t('savings.newGoal'), action: 'new-goal' })}</div>`}
    </section>`;

  const goalOf = async (el) => getGoal(el.closest('[data-goal]').dataset.goal);
  on(container, 'click', '[data-action="new-goal"]', () => openGoalForm());
  on(container, 'click', '[data-action="edit-goal"]', async (e, el) => openGoalForm(await goalOf(el)));
  on(container, 'click', '[data-action="contribute"]', async (e, el) => openContributionForm(await goalOf(el)));
  on(container, 'click', '[data-action="history"]', async (e, el) => openHistory(await goalOf(el)));
  on(container, 'click', '[data-action="delete-goal"]', async (e, el) => {
    const goal = await goalOf(el);
    const ok = await confirmDialog({ title: t('savings.deleteTitle'), message: t('savings.deleteConfirm', { name: goal.name }), confirmText: t('common.delete'), danger: true });
    if (!ok) return;
    await deleteGoal(goal.id);
    toast(t('savings.deleted'), { type: 'success' });
    emit('data-changed', { store: 'savingsGoals' });
  });
}
