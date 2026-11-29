/**
 * ui.js — Reusable UI components: icons, modals, confirm dialogs, toasts, empty states.
 * No business logic and no database access.
 */
import { t } from './i18n.js';
import { escapeHtml } from './utilities.js';

/* ------------------------------------------------------------------ */
/* Icons (inline SVG, stroke-based, 24×24)                             */
/* ------------------------------------------------------------------ */

const PATHS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  wallet: '<rect x="2.5" y="5.5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19"/><circle cx="16.5" cy="14.5" r="1.2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  alert: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17.2v.1"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.1"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  filter: '<path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  database: '<ellipse cx="12" cy="5.5" rx="8" ry="2.5"/><path d="M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/>',
  install: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3M10 18.5h4"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
};

export function icon(name, { size = 20, cls = '' } = {}) {
  return `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || ''}</svg>`;
}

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
  const iconName = { success: 'check', error: 'alert', warn: 'alert', info: 'info' }[type] || 'info';
  el.innerHTML = `${icon(iconName, { size: 18 })}<span class="toast-msg">${esc(message)}</span>`;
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
        <button type="button" class="icon-btn" data-close aria-label="${esc(t('common.close'))}">${icon('close')}</button>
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
      ${actionLabel ? `<button type="button" class="btn btn-primary" data-action="${esc(action)}">${icon('plus', { size: 18 })}<span>${esc(actionLabel)}</span></button>` : ''}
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
