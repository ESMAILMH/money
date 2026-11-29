/**
 * ui.js — Reusable UI components: icons, modals, confirm dialogs, toasts, empty states.
 * No business logic and no database access.
 */
import { t } from './i18n.js';
import { escapeHtml } from './utilities.js';

/* Icons live in icons.js (the icon system); re-exported here for the views. */
export { icon } from './icons.js';
import { icon } from './icons.js';

/* ------------------------------------------------------------------ */
/* DOM helpers                                                         */
/* ------------------------------------------------------------------ */

export function html(strings, ...values) {
  return strings.reduce((out, s, i) => out + s + (i < values.length ? values[i] : ''), '');
}

export const esc = escapeHtml;

export function fragment(markup) {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup.trim();
  return tpl.content;
}

export function qs(sel, root = document) {
  return root.querySelector(sel);
}

export function qsa(sel, root = document) {
  return [...root.querySelectorAll(sel)];
}

/** Event delegation: on(root, 'click', '[data-action="x"]', handler) */
export function on(root, type, selector, handler) {
  root.addEventListener(type, (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) handler(e, target);
  });
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

export function toast(message, { type = 'info', duration = 3500, action = null } = {}) {
  const region = document.getElementById('toasts');
  if (!region) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const iconName = { success: 'status-success', error: 'status-warning', warn: 'status-warning', info: 'status-info' }[type] || 'status-info';
  el.innerHTML = `${icon(iconName, { size: 's' })}<span class="toast-msg">${esc(message)}</span>`;
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    el.classList.add('toast-out');
    setTimeout(() => el.remove(), 200);
  };
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => { dismiss(); action.onClick(); });
    el.appendChild(btn);
  }
  region.appendChild(el);
  timer = setTimeout(dismiss, action ? Math.max(duration, 6000) : duration);
  return dismiss;
}

/* ------------------------------------------------------------------ */
/* Modals                                                              */
/* ------------------------------------------------------------------ */

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const openStack = [];

/**
 * Opens an accessible modal dialog.
 * @returns {{ el, body, close }}
 */
export function openModal({ title, content = '', size = 'md', onClose = null, className = '' }) {
  const previouslyFocused = document.activeElement;
  const root = document.getElementById('modal-root');
  const id = `m-${Date.now().toString(36)}`;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal modal-${size} ${className}" role="dialog" aria-modal="true" aria-labelledby="${id}-title">
      <header class="modal-header">
        <h2 class="modal-title" id="${id}-title">${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close aria-label="${esc(t('common.close'))}">${icon('action-close')}</button>
      </header>
      <div class="modal-body"></div>
    </div>`;
  const body = wrap.querySelector('.modal-body');
  if (typeof content === 'string') body.innerHTML = content;
  else if (content) body.appendChild(content);

  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    wrap.classList.add('closing');
    document.removeEventListener('keydown', onKey, true);
    const idx = openStack.indexOf(api);
    if (idx >= 0) openStack.splice(idx, 1);
    setTimeout(() => {
      wrap.remove();
      if (!openStack.length) document.body.classList.remove('modal-open');
    }, 150);
    if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
    onClose?.(result);
  };

  const onKey = (e) => {
    if (openStack[openStack.length - 1] !== api) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      const items = qsa(FOCUSABLE, wrap).filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };

  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  wrap.querySelector('[data-close]').addEventListener('click', () => close());
  document.addEventListener('keydown', onKey, true);
  root.appendChild(wrap);
  document.body.classList.add('modal-open');
  const api = { el: wrap, body, close };
  openStack.push(api);

  requestAnimationFrame(() => {
    const auto = body.querySelector('[autofocus]') || qsa(FOCUSABLE, body)[0] || wrap.querySelector('[data-close]');
    auto?.focus();
  });
  return api;
}

export function closeAllModals() {
  [...openStack].reverse().forEach((m) => m.close());
}

export function isModalOpen() {
  return openStack.length > 0;
}

/**
 * Confirmation dialog. Resolves true/false.
 * requireText: user must type this exact word to enable the confirm button (for destructive actions).
 */
export function confirmDialog({ title, message, confirmText = t('common.confirm'), cancelText = t('common.cancel'), danger = false, requireText = null, details = null }) {
  return new Promise((resolve) => {
    let answered = false;
    const markup = `
      <p class="confirm-msg">${esc(message)}</p>
      ${details ? `<ul class="confirm-details">${details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
      ${requireText ? `<label class="field"><span class="label">${esc(t('common.typeToConfirm', { word: requireText }))}</span><input class="input" data-require autocomplete="off" dir="auto"></label>` : ''}
      <div class="modal-actions">
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok ${requireText ? 'disabled' : ''}>${esc(confirmText)}</button>
        <button type="button" class="btn btn-ghost" data-cancel>${esc(cancelText)}</button>
      </div>`;
    const m = openModal({ title, content: markup, size: 'sm', onClose: () => { if (!answered) resolve(false); } });
    const ok = m.body.querySelector('[data-ok]');
    if (requireText) {
      const input = m.body.querySelector('[data-require]');
      input.addEventListener('input', () => { ok.disabled = input.value.trim() !== requireText; });
      requestAnimationFrame(() => input.focus());
    } else {
      requestAnimationFrame(() => (danger ? m.body.querySelector('[data-cancel]') : ok).focus());
    }
    ok.addEventListener('click', () => { answered = true; resolve(true); m.close(); });
    m.body.querySelector('[data-cancel]').addEventListener('click', () => { answered = true; resolve(false); m.close(); });
  });
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

const EMPTY_ART = `
<svg viewBox="0 0 120 96" width="120" height="96" aria-hidden="true" class="empty-art">
  <rect x="14" y="22" width="92" height="60" rx="12" fill="var(--primary-soft)"/>
  <rect x="14" y="34" width="92" height="10" fill="var(--primary)" opacity=".18"/>
  <circle cx="86" cy="62" r="7" fill="var(--primary)" opacity=".55"/>
  <path d="M30 14h40" stroke="var(--primary)" stroke-width="4" stroke-linecap="round" opacity=".35"/>
  <path d="M28 64h30M28 72h18" stroke="var(--primary)" stroke-width="4" stroke-linecap="round" opacity=".45"/>
</svg>`;

export function emptyState({ title, text = '', actionLabel = '', action = '' }) {
  return `
    <div class="empty-state">
      ${EMPTY_ART}
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ''}
      ${actionLabel ? `<button type="button" class="btn btn-primary" data-action="${esc(action)}">${icon('action-add', { size: 's' })}<span>${esc(actionLabel)}</span></button>` : ''}
    </div>`;
}

export function progressBar(percent, level = 'ok', label = '') {
  const w = Math.max(0, Math.min(100, percent));
  return `<div class="progress progress-${level}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}" ${label ? `aria-label="${esc(label)}"` : ''}><span style="width:${w}%"></span></div>`;
}

export function spinner(label = t('common.loading')) {
  return `<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span>${esc(label)}</span></div>`;
}

/** Shows field-level validation errors inside a form. errors: { fieldName: message } */
export function showFieldErrors(form, errors) {
  qsa('.field-error', form).forEach((e) => { e.textContent = ''; });
  qsa('[aria-invalid]', form).forEach((e) => e.removeAttribute('aria-invalid'));
  let first = null;
  for (const [name, msg] of Object.entries(errors)) {
    const slot = form.querySelector(`[data-error-for="${name}"]`);
    if (slot) slot.textContent = msg;
    const input = form.querySelector(`[name="${name}"]`);
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      first = first || input;
    }
  }
  first?.focus();
}

export function setBusy(button, busy) {
  if (!button) return;
  button.disabled = busy;
  button.classList.toggle('is-busy', busy);
}
