/**
 * settings-view.js — الإعدادات: appearance, currency, categories, backup/restore, storage, privacy, about.
 */
import { t, LANGUAGES } from '../i18n.js';
import { state, fmt, emit } from '../state.js';
import { icon, esc, on, openModal, confirmDialog, toast, showFieldErrors, setBusy } from '../ui.js';
import {
  APP_VERSION, setPrefs, changeCurrency, requestPersistentStorage, storageInfo, getSetting, clearPrefs,
} from '../settings.js';
import {
  saveCategory, deleteCategory, usageCount, categoryName, PROTECTED_IDS, ICON_CHOICES, COLOR_CHOICES, invalidateCache, ensureDefaults,
} from '../categories.js';
import { exportAs, downloadBlob, readBackupFile, applyBackup } from '../backup.js';
import { clearAll, count, DB_VERSION, DB_NAME } from '../database.js';
import { CURRENCIES } from '../utilities.js';
import { plannedProFeatures } from '../license.js';

let catTab = 'expense';

function formatBytes(n) {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${fmt.number(n, 0)} B`;
  if (n < 1024 ** 2) return `${fmt.number(n / 1024, 1)} KB`;
  if (n < 1024 ** 3) return `${fmt.number(n / 1024 ** 2, 1)} MB`;
  return `${fmt.number(n / 1024 ** 3, 1)} GB`;
}

/* ---------------- Category form & deletion ---------------- */

function openCategoryForm(cat = null, type = 'expense') {
  const c = cat || { type, icon: type === 'income' ? '💰' : '📦', color: COLOR_CHOICES[0], nameAr: '' };
  const markup = `
    <form novalidate>
      <label class="field"><span class="label">${esc(t('cat.name'))}</span>
        <input class="input" name="nameAr" maxlength="40" dir="auto" autofocus value="${esc(cat ? categoryName(cat) : '')}">
        <span class="field-error" data-error-for="nameAr"></span>
      </label>
      <p class="muted small">${esc(t('cat.typeLabel'))}: <b>${esc(t(c.type === 'income' ? 'tx.income' : 'tx.expense'))}</b></p>
      <fieldset class="field"><legend class="label">${esc(t('cat.icon'))}</legend>
        <div class="icon-grid">${ICON_CHOICES.map((ic) => `<label class="icon-option"><input type="radio" name="icon" value="${ic}" ${c.icon === ic ? 'checked' : ''}><span>${ic}</span></label>`).join('')}</div>
      </fieldset>
      <fieldset class="field"><legend class="label">${esc(t('cat.color'))}</legend>
        <div class="color-grid">${COLOR_CHOICES.map((col) => `<label class="color-option"><input type="radio" name="color" value="${col}" ${c.color === col ? 'checked' : ''}><span style="background:${col}" aria-label="${col}"></span></label>`).join('')}</div>
      </fieldset>
      <div class="modal-actions">
        <button type="submit" class="btn btn-primary">${icon('action-confirm', { size: 's' })}<span>${esc(t('common.save'))}</span></button>
        <button type="button" class="btn btn-ghost" data-cancel>${esc(t('common.cancel'))}</button>
      </div>
    </form>`;
  const m = openModal({ title: cat ? t('cat.edit') : t('cat.add'), content: markup, size: 'sm' });
  const form = m.body.querySelector('form');
  form.querySelector('[data-cancel]').addEventListener('click', () => m.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      await saveCategory({ id: cat?.id, type: c.type, nameAr: fd.get('nameAr'), icon: fd.get('icon') || c.icon, color: fd.get('color') || c.color });
      toast(t('cat.saved'), { type: 'success' });
      emit('data-changed', { store: 'categories' });
      m.close();
    } catch (err) {
      if (err.fields) showFieldErrors(form, Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, t(v)])));
      else toast(t('err.saveFailed'), { type: 'error' });
    }
  });
}

async function startDeleteCategory(cat) {
  if (PROTECTED_IDS.has(cat.id)) {
    toast(t('err.categoryProtected'), { type: 'warn' });
    return;
  }
  const used = await usageCount(cat.id);
  if (!used) {
    const ok = await confirmDialog({ title: t('cat.deleteTitle'), message: t('cat.deleteConfirm', { name: categoryName(cat) }), confirmText: t('common.delete'), danger: true });
    if (!ok) return;
    await deleteCategory(cat.id);
    toast(t('cat.deleted'), { type: 'success' });
    emit('data-changed', { store: 'categories' });
    return;
  }
  // In use → must move its transactions first.
  const others = state.categories.filter((c) => c.type === cat.type && c.id !== cat.id);
  const markup = `
    <form novalidate>
      <div class="alert alert-warn">${icon('status-warning', { size: 's' })}<span>${esc(t('cat.inUse', { name: categoryName(cat), count: fmt.number(used, 0) }))}</span></div>
      <label class="field"><span class="label">${esc(t('cat.moveTo'))}</span>
        <select class="input" name="target">${others.map((o) => `<option value="${esc(o.id)}" ${PROTECTED_IDS.has(o.id) ? 'selected' : ''}>${esc(o.icon)} ${esc(categoryName(o))}</option>`).join('')}</select>
      </label>
      <div class="modal-actions">
        <button type="submit" class="btn btn-danger">${icon('action-delete', { size: 's' })}<span>${esc(t('cat.moveAndDelete'))}</span></button>
        <button type="button" class="btn btn-ghost" data-cancel>${esc(t('common.cancel'))}</button>
      </div>
    </form>`;
  const m = openModal({ title: t('cat.deleteTitle'), content: markup, size: 'sm' });
  const form = m.body.querySelector('form');
  form.querySelector('[data-cancel]').addEventListener('click', () => m.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await deleteCategory(cat.id, form.target.value);
      toast(t('cat.movedDeleted', { count: fmt.number(used, 0) }), { type: 'success' });
      emit('data-changed', { store: 'categories' });
      m.close();
    } catch (err) {
      console.error(err);
      toast(t(err.code || 'err.deleteFailed'), { type: 'error' });
    }
  });
}

/* ---------------- Backup flows ---------------- */

async function importFlow(file, input) {
  let validated;
  try {
    validated = await readBackupFile(file);
  } catch (err) {
    input.value = '';
    const details = err.details?.length ? err.details : null;
    openModal({
      title: t('backup.invalidTitle'),
      size: 'sm',
      content: `<div class="alert alert-over">${icon('status-warning', { size: 's' })}<span>${esc(t(err.code || 'backup.errJson'))}</span></div>
        ${details ? `<ul class="confirm-details">${details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        <p class="muted small">${esc(t('backup.nothingChanged'))}</p>`,
    });
    return;
  }
  input.value = '';
  const s = validated.summary;
  const existing = await count('transactions');
  const ok = await confirmDialog({
    title: t('backup.confirmTitle'),
    message: existing ? t('backup.confirmReplace', { count: fmt.number(existing, 0) }) : t('backup.confirmImport'),
    details: [
      t('backup.sumTx', { n: fmt.number(s.transactions, 0) }),
      t('backup.sumCat', { n: fmt.number(s.categories, 0) }),
      t('backup.sumBudgets', { n: fmt.number(s.budgets, 0) }),
      t('backup.sumGoals', { n: fmt.number(s.savingsGoals, 0) }),
      t('backup.sumCurrency', { c: CURRENCIES[s.currency].nameAr }),
      ...(s.exportedAt ? [t('backup.sumDate', { d: fmt.date(s.exportedAt, 'datetime') })] : []),
    ],
    confirmText: existing ? t('backup.replaceBtn') : t('backup.importBtn'),
    danger: existing > 0,
  });
  if (!ok) return;
  try {
    await applyBackup(validated);
    invalidateCache();
    await ensureDefaults();
    emit('data-changed', { store: '*' });
    toast(t('backup.restored', { n: fmt.number(s.transactions, 0) }), { type: 'success' });
  } catch (err) {
    console.error(err);
    toast(t('backup.applyFailed'), { type: 'error' });
  }
}

/* ---------------- Render ---------------- */

export async function render(container) {
  const p = state.prefs;
  const [info, lastBackupAt, txCount] = await Promise.all([storageInfo(), getSetting('lastBackupAt', null), count('transactions')]);
  const swActive = Boolean(navigator.serviceWorker?.controller);
  const cats = state.categories.filter((c) => c.type === catTab);

  container.innerHTML = `
    <section class="page settings" aria-labelledby="page-title">
      <div class="page-head"><div>
        <h1 id="page-title" class="page-title">${esc(t('nav.settings'))}</h1>
        <p class="page-sub">${esc(t('set.sub'))}</p>
      </div></div>

      <div class="settings-grid">
        <article class="card">
          <h2 class="card-title">${icon('content-appearance', { size: 's' })}${esc(t('set.appearance'))}</h2>
          <div class="field"><span class="label" id="theme-l">${esc(t('set.theme'))}</span>
            <div class="segmented segmented-3" role="radiogroup" aria-labelledby="theme-l">
              ${['system', 'light', 'dark'].map((v) => `<label class="seg"><input type="radio" name="theme" value="${v}" ${p.theme === v ? 'checked' : ''}><span>${esc(t('set.theme.' + v))}</span></label>`).join('')}
            </div>
          </div>
          <div class="field"><span class="label" id="digits-l">${esc(t('set.digits'))}</span>
            <div class="segmented" role="radiogroup" aria-labelledby="digits-l">
              <label class="seg"><input type="radio" name="digits" value="latn" ${p.digits === 'latn' ? 'checked' : ''}><span>123</span></label>
              <label class="seg"><input type="radio" name="digits" value="arab" ${p.digits === 'arab' ? 'checked' : ''}><span>١٢٣</span></label>
            </div>
          </div>
          <label class="field"><span class="label">${esc(t('set.language'))}</span>
            <select class="input" name="lang">
              ${LANGUAGES.map((l) => `<option value="${l.code}" ${p.lang === l.code ? 'selected' : ''} ${l.ready ? '' : 'disabled'}>${esc(l.label)}${l.ready ? '' : ' — ' + esc(t('set.soon'))}</option>`).join('')}
            </select>
            <span class="hint">${esc(t('set.languageHint'))}</span>
          </label>
          <label class="switch"><input type="checkbox" name="hideAmounts" ${p.hideAmounts ? 'checked' : ''}><span class="switch-ui" aria-hidden="true"></span><span>${esc(t('set.hideAmounts'))}</span></label>
        </article>

        <article class="card">
          <h2 class="card-title">${icon('navigation-budget', { size: 's' })}${esc(t('set.currency'))}</h2>
          <label class="field"><span class="label">${esc(t('set.currencyLabel'))}</span>
            <select class="input" name="currency">
              ${Object.values(CURRENCIES).map((c) => `<option value="${c.code}" ${state.currency === c.code ? 'selected' : ''}>${esc(c.nameAr)} (${esc(c.symbol)})</option>`).join('')}
            </select>
            <span class="hint">${esc(t('set.currencyHint'))}</span>
          </label>
          <p class="muted small">${esc(t('set.example'))}: ${esc(fmt.money(fmt.digits() === 3 ? 1250500 : 125050, { reveal: true }))}</p>
        </article>

        <article class="card span-2">
          <div class="card-head">
            <h2 class="card-title">${icon('content-category', { size: 's' })}${esc(t('set.categories'))}</h2>
            <button type="button" class="btn btn-primary btn-sm" data-action="add-cat">${icon('action-add', { size: 'xs' })}<span>${esc(t('cat.add'))}</span></button>
          </div>
          <div class="tabs" role="tablist">
            <button type="button" role="tab" class="tab ${catTab === 'expense' ? 'is-active' : ''}" aria-selected="${catTab === 'expense'}" data-tab="expense">${esc(t('tx.expenses'))}</button>
            <button type="button" role="tab" class="tab ${catTab === 'income' ? 'is-active' : ''}" aria-selected="${catTab === 'income'}" data-tab="income">${esc(t('tx.incomes'))}</button>
          </div>
          <div role="tabpanel" aria-label="${esc(t(catTab === 'expense' ? 'tx.expenses' : 'tx.incomes'))}"><ul class="cat-list">
            ${cats.map((c) => `
              <li data-cat="${esc(c.id)}">
                <span class="cat-badge" style="--chip-color:${esc(c.color)}" aria-hidden="true">${esc(c.icon)}</span>
                <span class="cat-name">${esc(categoryName(c))}${c.isDefault ? ` <span class="pill pill-sm">${esc(t('cat.default'))}</span>` : ''}</span>
                <button type="button" class="icon-btn" data-action="edit-cat" aria-label="${esc(t('common.edit'))} ${esc(categoryName(c))}">${icon('action-edit', { size: 's' })}</button>
                ${PROTECTED_IDS.has(c.id) ? `<span class="icon-btn is-placeholder" title="${esc(t('err.categoryProtected'))}">${icon('status-secure', { size: 's', label: t('err.categoryProtected') })}</span>` : `<button type="button" class="icon-btn" data-action="delete-cat" aria-label="${esc(t('common.delete'))} ${esc(categoryName(c))}">${icon('action-delete', { size: 's' })}</button>`}
              </li>`).join('')}
          </ul></div>
        </article>

        <article class="card">
          <h2 class="card-title">${icon('file-database', { size: 's' })}${esc(t('set.backup'))}</h2>
          <p class="muted small">${esc(lastBackupAt ? t('set.lastBackup', { date: fmt.date(lastBackupAt, 'datetime') }) : t('set.noBackup'))}</p>
          <div class="stack">
            <button type="button" class="btn btn-primary" data-action="export-json">${icon('file-export', { size: 's' })}<span>${esc(t('set.exportJson'))}</span></button>
            <label class="btn btn-soft file-btn">${icon('file-import', { size: 's' })}<span>${esc(t('set.importJson'))}</span>
              <input type="file" accept="application/json,.json" data-import class="sr-only"></label>
            <button type="button" class="btn btn-ghost" data-action="export-csv" ${txCount ? '' : 'disabled'}>${icon('file-export', { size: 's' })}<span>${esc(t('set.exportCsv'))}</span></button>
          </div>
          <p class="hint">${esc(t('set.backupHint'))}</p>
        </article>

        <article class="card">
          <h2 class="card-title">${icon('status-secure', { size: 's' })}${esc(t('set.privacy'))}</h2>
          <ul class="check-list">
            <li>${icon('status-success', { size: 'xs' })}${esc(t('set.privacy1'))}</li>
            <li>${icon('status-success', { size: 'xs' })}${esc(t('set.privacy2'))}</li>
            <li>${icon('status-success', { size: 'xs' })}${esc(t('set.privacy3'))}</li>
            <li>${icon('status-warning', { size: 'xs', cls: 'warn-ic' })}${esc(t('set.privacy4'))}</li>
          </ul>
          <dl class="details-list compact">
            <div><dt>${esc(t('set.storageUsed'))}</dt><dd>${esc(formatBytes(info.usage))}${info.quota ? ` / ${esc(formatBytes(info.quota))}` : ''}</dd></div>
            <div><dt>${esc(t('set.persistent'))}</dt><dd>${esc(info.persisted === null ? t('set.unknown') : info.persisted ? t('set.yes') : t('set.no'))}</dd></div>
            <div><dt>${esc(t('set.offline'))}</dt><dd>${esc(swActive ? t('set.offlineReady') : t('set.offlineNotYet'))}</dd></div>
          </dl>
          ${info.persisted === false ? `<button type="button" class="btn btn-soft btn-sm" data-action="persist">${icon('status-secure', { size: 'xs' })}<span>${esc(t('set.requestPersist'))}</span></button>` : ''}
          ${state.installPrompt ? `<button type="button" class="btn btn-soft btn-sm" data-action="install">${icon('device-install', { size: 'xs' })}<span>${esc(t('set.install'))}</span></button>` : ''}
        </article>

        <article class="card">
          <h2 class="card-title">${icon('status-info', { size: 's' })}${esc(t('set.about'))}</h2>
          <dl class="details-list compact">
            <div><dt>${esc(t('set.appName'))}</dt><dd>${esc(t('app.name'))}</dd></div>
            <div><dt>${esc(t('set.version'))}</dt><dd dir="ltr">v${esc(APP_VERSION)}</dd></div>
            <div><dt>${esc(t('set.dbVersion'))}</dt><dd dir="ltr">${esc(DB_NAME)} v${DB_VERSION}</dd></div>
            <div><dt>${esc(t('set.plan'))}</dt><dd>${esc(t('set.planFree'))}</dd></div>
          </dl>
          <p class="muted small">${esc(t('set.proSoon'))}</p>
          <ul class="pro-list">${plannedProFeatures().map((f) => `<li>${esc(f.nameAr)}</li>`).join('')}</ul>
        </article>

        <article class="card danger-zone">
          <h2 class="card-title">${icon('status-warning', { size: 's' })}${esc(t('set.danger'))}</h2>
          <p class="muted small">${esc(t('set.clearHint'))}</p>
          <button type="button" class="btn btn-danger" data-action="clear-all">${icon('action-delete', { size: 's' })}<span>${esc(t('set.clearAll'))}</span></button>
        </article>
      </div>
    </section>`;

  /* --- preferences --- */
  container.addEventListener('change', async (e) => {
    const { name, value, checked } = e.target;
    if (name === 'theme' || name === 'digits' || name === 'lang') {
      state.prefs = setPrefs({ [name]: value });
      emit('prefs-changed');
    } else if (name === 'hideAmounts') {
      state.prefs = setPrefs({ hideAmounts: checked });
      emit('prefs-changed');
    } else if (name === 'currency') {
      const next = value;
      const ok = txCount === 0 || await confirmDialog({
        title: t('set.currencyChangeTitle'),
        message: t('set.currencyChangeMsg', { from: CURRENCIES[state.currency].nameAr, to: CURRENCIES[next].nameAr }),
        confirmText: t('common.confirm'),
      });
      if (!ok) { e.target.value = state.currency; return; }
      try {
        await changeCurrency(next);
        toast(t('set.currencyChanged'), { type: 'success' });
        emit('data-changed', { store: '*' });
      } catch (err) {
        console.error(err);
        e.target.value = state.currency;
        toast(t('err.saveFailed'), { type: 'error' });
      }
    } else if (e.target.matches('[data-import]') && e.target.files?.[0]) {
      importFlow(e.target.files[0], e.target);
    }
  });

  /* --- categories --- */
  on(container, 'click', '[data-tab]', (e, el) => { catTab = el.dataset.tab; emit('refresh'); });
  on(container, 'click', '[data-action="add-cat"]', () => openCategoryForm(null, catTab));
  on(container, 'click', '[data-action="edit-cat"]', (e, el) => openCategoryForm(state.categoryMap.get(el.closest('[data-cat]').dataset.cat)));
  on(container, 'click', '[data-action="delete-cat"]', (e, el) => startDeleteCategory(state.categoryMap.get(el.closest('[data-cat]').dataset.cat)));

  /* --- backup --- */
  on(container, 'click', '[data-action="export-json"]', async (e, el) => {
    setBusy(el, true);
    try {
      const { blob, filename } = await exportAs('json');
      downloadBlob(blob, filename);
      toast(t('backup.exported'), { type: 'success' });
      emit('refresh');
    } catch (err) {
      console.error(err);
      toast(t('err.exportFailed'), { type: 'error' });
    } finally {
      setBusy(el, false);
    }
  });
  on(container, 'click', '[data-action="export-csv"]', async () => {
    try {
      const { blob, filename, count: n } = await exportAs('csv');
      downloadBlob(blob, filename);
      toast(t('backup.csvDone', { count: fmt.number(n, 0) }), { type: 'success' });
    } catch (err) {
      console.error(err);
      toast(t('err.exportFailed'), { type: 'error' });
    }
  });

  /* --- storage / install --- */
  on(container, 'click', '[data-action="persist"]', async () => {
    const granted = await requestPersistentStorage();
    toast(granted ? t('set.persistGranted') : t('set.persistDenied'), { type: granted ? 'success' : 'warn' });
    emit('refresh');
  });
  on(container, 'click', '[data-action="install"]', async () => {
    const promptEvent = state.installPrompt;
    if (!promptEvent) return;
    promptEvent.prompt();
    await promptEvent.userChoice.catch(() => null);
    state.installPrompt = null;
    emit('refresh');
  });

  /* --- danger zone --- */
  on(container, 'click', '[data-action="clear-all"]', async () => {
    const word = t('set.clearWord');
    const ok = await confirmDialog({
      title: t('set.clearTitle'),
      message: t('set.clearConfirm'),
      confirmText: t('set.clearAll'),
      danger: true,
      requireText: word,
    });
    if (!ok) return;
    try {
      await clearAll();
      clearPrefs();
      state.prefs = setPrefs({});
      invalidateCache();
      await ensureDefaults();
      emit('prefs-changed');
      emit('data-changed', { store: '*' });
      toast(t('set.cleared'), { type: 'success' });
    } catch (err) {
      console.error(err);
      toast(t('err.deleteFailed'), { type: 'error' });
    }
  });
}
