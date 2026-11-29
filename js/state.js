/**
 * state.js — Shared application state, a tiny event bus and locale-aware formatters.
 * Views read from here; services never import it (keeps business logic UI-free).
 */
import { getPrefs } from './settings.js';
import { getLocale } from './i18n.js';
import {
  formatMoney, formatDate, formatMonth, formatNumber, formatPercent, currentMonthKey, getCurrency, DEFAULT_CURRENCY,
} from './utilities.js';

export const state = {
  month: currentMonthKey(),
  currency: DEFAULT_CURRENCY,
  categories: [],
  categoryMap: new Map(),
  prefs: getPrefs(),
  route: 'dashboard',
  dbReady: false,
};

const listeners = new Map();

export function onEvent(name, fn) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(fn);
  return () => listeners.get(name).delete(fn);
}

export function emit(name, payload) {
  for (const fn of listeners.get(name) || []) {
    try { fn(payload); } catch (err) { console.error(err); }
  }
}

function opts() {
  return { locale: getLocale(), numberingSystem: state.prefs.digits || 'latn' };
}

export const fmt = {
  money: (minor, o = {}) => (state.prefs.hideAmounts && !o.reveal ? '••••' : formatMoney(minor, { currency: state.currency, ...opts(), ...o })),
  date: (iso, style = 'medium') => formatDate(iso, { ...opts(), style }),
  month: (key, short = false) => formatMonth(key, { ...opts(), short }),
  number: (n, maximumFractionDigits = 1) => formatNumber(n, { ...opts(), maximumFractionDigits }),
  percent: (p) => formatPercent(p, opts()),
  digits: () => getCurrency(state.currency).minorDigits,
  currency: () => getCurrency(state.currency),
};
