/**
 * app.js — Bootstrap, shell, router, global events, PWA registration.
 */
import { t, setLanguage } from './i18n.js';
import { state, emit, onEvent, fmt } from './state.js';
import { icon, esc, toast, isModalOpen, closeAllModals, spinner } from './ui.js';
import { openDatabase } from './database.js';
import { ensureDefaults, listCategories, invalidateCache } from './categories.js';
import { getCurrencyCode, getPrefs } from './settings.js';
import { addMonths, currentMonthKey, isValidMonthKey } from './utilities.js';
import { destroyAll, destroyDetached } from './charts.js';
import { openTransactionForm } from './views/transaction-form.js';
import * as dashboardView from './views/dashboard.js';
import * as transactionsView from './views/transactions-view.js';
import * as budgetView from './views/budget-view.js';
import * as reportsView from './views/reports-view.js';
import * as savingsView from './views/savings-view.js';
import * as settingsView from './views/settings-view.js';

const ROUTES = {
  dashboard: { view: dashboardView, icon: 'navigation-home', label: 'nav.dashboard' },
  transactions: { view: transactionsView, icon: 'navigation-transactions', label: 'nav.transactions', short: 'nav.short.transactions' },
  budget: { view: budgetView, icon: 'navigation-budget', label: 'nav.budget' },
  reports: { view: reportsView, icon: 'navigation-reports', label: 'nav.reports' },
  savings: { view: savingsView, icon: 'navigation-savings', label: 'nav.savings', short: 'nav.short.savings' },
  settings: { view: settingsView, icon: 'navigation-settings', label: 'nav.settings' },
};
const MONTH_KEY = 'wayn-msha:month';

/* ------------------------------------------------------------------ */
/* Theme & preferences                                                 */
/* ------------------------------------------------------------------ */

function applyPrefs() {
  const p = state.prefs;
  setLanguage(p.lang);
  const root = document.documentElement;
  if (p.theme === 'light' || p.theme === 'dark') root.dataset.theme = p.theme;
  else delete root.dataset.theme;
  const dark = p.theme === 'dark' || (p.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111827' : '#f4f5fa');
  document.title = t('app.name');
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

function navItems(variant) {
  return Object.entries(ROUTES).map(([key, r]) => `
    <a href="#/${key}" class="nav-link" data-route="${key}" ${state.route === key ? 'aria-current="page"' : ''}>
      ${icon(r.icon, { size: variant === 'bottom' ? 'm' : 's' })}
      <span>${esc(t(variant === 'bottom' && r.short ? r.short : r.label))}</span>
    </a>`).join('');
}

function renderShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <a class="skip-link" href="#main">${esc(t('app.skip'))}</a>
    <aside class="sidebar" aria-label="${esc(t('app.mainNav'))}">
      <div class="brand">
        <img src="assets/icons/icon.svg" alt="" width="36" height="36">
        <div><strong>${esc(t('app.name'))}</strong><span>${esc(t('app.tagline'))}</span></div>
      </div>
      <nav class="side-nav">${navItems('side')}</nav>
      <button type="button" class="btn btn-primary btn-block side-add" data-quick-add>${icon('action-add', { size: 's' })}<span>${esc(t('app.quickAdd'))}</span></button>
    </aside>
    <div class="main-col">
      <header class="topbar">
        <div class="brand brand-compact">
          <img src="assets/icons/icon.svg" alt="" width="30" height="30">
          <strong>${esc(t('app.name'))}</strong>
        </div>
        <div class="month-switch" role="group" aria-label="${esc(t('month.select'))}">
          <button type="button" class="icon-btn" data-month="-1" aria-label="${esc(t('month.prev'))}">${icon('navigation-chevron-right')}</button>
          <span class="month-label" data-month-label aria-live="polite"></span>
          <button type="button" class="icon-btn" data-month="1" aria-label="${esc(t('month.next'))}">${icon('navigation-chevron-left')}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-month="0" hidden>${esc(t('month.current'))}</button>
        </div>
      </header>
      <div class="offline-banner" data-offline hidden>${icon('status-info', { size: 'xs' })}<span>${esc(t('app.offline'))}</span></div>
      <main id="main" class="content" tabindex="-1"></main>
    </div>
    <nav class="bottom-nav" aria-label="${esc(t('app.mainNav'))}">${navItems('bottom')}</nav>
    <button type="button" class="fab" data-quick-add aria-label="${esc(t('app.quickAdd'))}" title="${esc(t('app.quickAdd'))} (N)">${icon('action-add', { size: 'm' })}</button>`;

  app.addEventListener('click', (e) => {
    const m = e.target.closest('[data-month]');
    if (m) {
      const d = Number(m.dataset.month);
      setMonth(d === 0 ? currentMonthKey() : addMonths(state.month, d));
      return;
    }
    if (e.target.closest('[data-quick-add]')) openTransactionForm({ type: 'expense' });
  });
  updateMonthLabel();
  updateOnlineStatus();
}

function updateMonthLabel() {
  const label = document.querySelector('[data-month-label]');
  if (label) label.textContent = fmt.month(state.month);
  const back = document.querySelector('[data-month="0"]');
  if (back) back.hidden = state.month === currentMonthKey();
}

function updateNavActive() {
  document.querySelectorAll('[data-route]').forEach((a) => {
    if (a.dataset.route === state.route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function setMonth(month) {
  if (!isValidMonthKey(month) || month === state.month) return;
  state.month = month;
  try { sessionStorage.setItem(MONTH_KEY, month); } catch { /* ignore */ }
  updateMonthLabel();
  renderRoute();
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

let renderToken = 0;

function routeFromHash() {
  const key = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard');
  return ROUTES[key] ? key : 'dashboard';
}

async function renderRoute({ focus = false } = {}) {
  const token = ++renderToken;
  const main = document.getElementById('main');
  const route = ROUTES[state.route];
  const page = document.createElement('div');
  page.className = 'view';
  const scrollY = focus ? 0 : window.scrollY;
  try {
    await route.view.render(page);
  } catch (err) {
    console.error(err);
    page.innerHTML = `<div class="card"><div class="alert alert-over">${icon('status-warning', { size: 's' })}<span>${esc(t('err.saveFailed'))}</span></div></div>`;
  }
  if (token !== renderToken) return; // a newer render started meanwhile
  main.replaceChildren(page);
  destroyDetached();
  if (focus) {
    window.scrollTo(0, 0);
    page.querySelector('h1')?.setAttribute('tabindex', '-1');
    page.querySelector('h1')?.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, scrollY);
  }
}

function onHashChange() {
  const next = routeFromHash();
  if (next === state.route && document.getElementById('main').childElementCount) return;
  state.route = next;
  closeAllModals();
  updateNavActive();
  renderRoute({ focus: true });
}

/* ------------------------------------------------------------------ */
/* Data reload                                                         */
/* ------------------------------------------------------------------ */

async function reloadReferenceData() {
  invalidateCache();
  const [categories, currency] = await Promise.all([listCategories(), getCurrencyCode()]);
  state.categories = categories;
  state.categoryMap = new Map(categories.map((c) => [c.id, c]));
  state.currency = currency;
}

/* ------------------------------------------------------------------ */
/* Online status, PWA                                                  */
/* ------------------------------------------------------------------ */

function updateOnlineStatus(announce = false) {
  const banner = document.querySelector('[data-offline]');
  if (banner) banner.hidden = navigator.onLine;
  if (announce && navigator.onLine) toast(t('app.online'), { type: 'info', duration: 2500 });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const promptUpdate = (worker) => {
      toast(t('app.updateReady'), {
        type: 'info',
        duration: 15000,
        action: { label: t('app.updateBtn'), onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) },
      });
    };
    if (reg.waiting && hadController) promptUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') {
          if (navigator.serviceWorker.controller) promptUpdate(worker);
          else toast(t('app.offlineReady'), { type: 'success' });
        }
      });
    });
  }).catch((err) => console.warn('SW registration failed', err));

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing || !hadController) return;
    refreshing = true;
    location.reload();
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function showFatal(message) {
  document.getElementById('app').innerHTML = `
    <div class="fatal card">
      ${icon('status-warning', { size: 'l' })}
      <h1>${esc(t('app.name'))}</h1>
      <p>${esc(message)}</p>
      <button type="button" class="btn btn-primary" data-retry>${esc(t('app.retry'))}</button>
    </div>`;
  document.querySelector('[data-retry]').addEventListener('click', () => location.reload());
}

async function boot() {
  state.prefs = getPrefs();
  applyPrefs();
  document.getElementById('app').innerHTML = `<div class="boot">${spinner(t('app.loading'))}</div>`;

  try {
    await openDatabase();
    await ensureDefaults();
    await reloadReferenceData();
  } catch (err) {
    console.error(err);
    showFatal(t('app.dbError'));
    return;
  }
  state.dbReady = true;
  try {
    const saved = sessionStorage.getItem(MONTH_KEY);
    if (isValidMonthKey(saved)) state.month = saved;
  } catch { /* ignore */ }

  state.route = routeFromHash();
  renderShell();
  await renderRoute();
  document.documentElement.classList.add('is-ready');

  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('online', () => updateOnlineStatus(true));
  window.addEventListener('offline', () => updateOnlineStatus());
  window.addEventListener('db-blocked', () => toast(t('app.blocked'), { type: 'warn', duration: 8000 }));
  window.addEventListener('db-versionchange', () => toast(t('app.versionChange'), { type: 'warn', duration: 15000, action: { label: t('app.retry'), onClick: () => location.reload() } }));
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.installPrompt = e;
    if (state.route === 'settings') emit('refresh');
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (state.prefs.theme === 'system') { applyPrefs(); renderRoute(); }
  });

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (typing || isModalOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'n' || e.key === 'N' || e.key === 'ى') {
      e.preventDefault();
      openTransactionForm({ type: 'expense' });
    }
  });

  onEvent('data-changed', async () => {
    await reloadReferenceData();
    updateMonthLabel();
    renderRoute();
  });
  onEvent('refresh', () => renderRoute());
  onEvent('prefs-changed', () => {
    applyPrefs();
    renderShell();
    renderRoute();
  });

  registerServiceWorker();
}

// Expose a tiny debug/testing hook (no data access beyond what the UI already shows).
window.__waynMsha = { state, emit, destroyCharts: destroyAll };

boot();
