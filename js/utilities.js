/**
 * utilities.js — Pure helpers shared by every module.
 * No DOM access and no database access here, so this file can be unit-tested in Node.
 *
 * MONEY RULE: every amount in the app is an integer number of *minor units*
 * (LYD has 3 minor digits: 1 د.ل = 1000 درهم). Floats are never used for arithmetic.
 */

/* ------------------------------------------------------------------ */
/* Currencies                                                          */
/* ------------------------------------------------------------------ */

export const CURRENCIES = {
  LYD: { code: 'LYD', symbol: 'د.ل', nameAr: 'دينار ليبي', nameEn: 'Libyan Dinar', minorDigits: 3 },
  USD: { code: 'USD', symbol: '$', nameAr: 'دولار أمريكي', nameEn: 'US Dollar', minorDigits: 2 },
  EUR: { code: 'EUR', symbol: '€', nameAr: 'يورو', nameEn: 'Euro', minorDigits: 2 },
  TND: { code: 'TND', symbol: 'د.ت', nameAr: 'دينار تونسي', nameEn: 'Tunisian Dinar', minorDigits: 3 },
  EGP: { code: 'EGP', symbol: 'ج.م', nameAr: 'جنيه مصري', nameEn: 'Egyptian Pound', minorDigits: 2 },
};

export const DEFAULT_CURRENCY = 'LYD';

/** Largest amount accepted for a single record (in major units). Keeps every sum a safe integer. */
export const MAX_MAJOR_AMOUNT = 1_000_000_000; // مليار

export function getCurrency(code) {
  return CURRENCIES[code] || CURRENCIES[DEFAULT_CURRENCY];
}

/* ------------------------------------------------------------------ */
/* Digit normalisation (Arabic-Indic & Persian digits → ASCII)        */
/* ------------------------------------------------------------------ */

const DIGIT_MAP = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

export function normalizeDigits(value) {
  return String(value ?? '').replace(/[٠-٩۰-۹]/g, (d) => DIGIT_MAP[d]);
}

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */

/**
 * Parse user input into integer minor units using string arithmetic only.
 * Accepts "150", "150.5", "1,250.750", "١٥٠٫٥", "150,5" (single comma treated as decimal).
 * Returns { ok: true, value } or { ok: false, error } where error is an i18n key.
 */
export function parseAmountToMinor(input, minorDigits = 3) {
  let s = normalizeDigits(input).trim().replace(/\s+/g, '');
  if (s === '') return { ok: false, error: 'err.amountRequired' };

  s = s.replace(/٫/g, '.').replace(/٬/g, ',');
  // "1,250.5" → thousands separators; "150,5" → decimal comma.
  if (s.includes('.') && s.includes(',')) s = s.replace(/,/g, '');
  else if ((s.match(/,/g) || []).length === 1 && !/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(',', '.');
  else s = s.replace(/,/g, '');

  if (s.startsWith('-')) return { ok: false, error: 'err.amountPositive' };
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, error: 'err.amountInvalid' };

  const [intPart, fracPart = ''] = s.split('.');
  if (fracPart.length > minorDigits) return { ok: false, error: 'err.amountTooPrecise', params: { digits: minorDigits } };

  const intClean = intPart.replace(/^0+(?=\d)/, '');
  if (intClean.length > String(MAX_MAJOR_AMOUNT).length ||
      Number(intClean) > MAX_MAJOR_AMOUNT) return { ok: false, error: 'err.amountTooLarge' };

  const minor = Number(intClean) * 10 ** minorDigits + Number(fracPart.padEnd(minorDigits, '0') || 0);
  if (!Number.isSafeInteger(minor)) return { ok: false, error: 'err.amountInvalid' };
  if (minor <= 0) return { ok: false, error: 'err.amountPositive' };
  return { ok: true, value: minor };
}

/** True when the value is a valid, strictly positive, safe integer amount. */
export function isValidMinor(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_MAJOR_AMOUNT * 1000;
}

/** Integer-safe sum. */
export function sumMinor(values) {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/** Converts minor units to a plain editable string ("150.5" → "150.500" stays exact). */
export function minorToInputString(minor, minorDigits = 3) {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const base = 10 ** minorDigits;
  const whole = Math.floor(abs / base);
  const frac = abs % base;
  let out = String(whole);
  if (frac > 0) out += '.' + String(frac).padStart(minorDigits, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + out;
}

/**
 * Rescale minor units between currencies with different minor digits (no exchange rate).
 * Rounds half away from zero when precision is reduced.
 */
export function rescaleMinor(minor, fromDigits, toDigits) {
  if (fromDigits === toDigits) return minor;
  if (toDigits > fromDigits) return minor * 10 ** (toDigits - fromDigits);
  const factor = 10 ** (fromDigits - toDigits);
  const sign = minor < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(minor) / factor);
}

/** Integer percentage with one decimal: percentOf(750, 1000) → 75. Returns 0 when total is 0. */
export function percentOf(part, total) {
  if (!total) return 0;
  return Math.round((part * 1000) / total) / 10;
}

/** Average of an integer amount over n parts, rounded to nearest minor unit. */
export function divideMinor(minor, parts) {
  if (!parts) return 0;
  return Math.round(minor / parts);
}

/* ------------------------------------------------------------------ */
/* Number formatting                                                   */
/* ------------------------------------------------------------------ */

/**
 * With Western digits we always use "1,250.500" (the style used on Libyan receipts and bank apps);
 * the CLDR ar-LY default ("1.250,5") would make 150.5 look like 150 thousand.
 * With Arabic-Indic digits the Arabic separators are used: "١٬٢٥٠٫٥".
 */
function numberLocale(locale, numberingSystem) {
  return numberingSystem === 'latn' ? 'en-US' : locale;
}

const nfCache = new Map();
function intFormatter(locale, numberingSystem) {
  locale = numberLocale(locale, numberingSystem);
  const key = locale + '|' + numberingSystem;
  if (!nfCache.has(key)) {
    nfCache.set(key, new Intl.NumberFormat(locale, { numberingSystem, maximumFractionDigits: 0, useGrouping: true }));
  }
  return nfCache.get(key);
}

function decimalSeparator(locale, numberingSystem) {
  locale = numberLocale(locale, numberingSystem);
  const part = new Intl.NumberFormat(locale, { numberingSystem }).formatToParts(1.5).find((p) => p.type === 'decimal');
  return part ? part.value : '.';
}

function localizeDigitString(str, locale, numberingSystem) {
  if (numberingSystem === 'latn') return str;
  const f = intFormatter(locale, numberingSystem);
  return str.replace(/\d/g, (d) => f.format(Number(d)));
}

/**
 * Formats integer minor units exactly (no float rounding):
 * formatMoney(150500, {currency:'LYD'}) → "150,500 د.ل" style according to locale.
 */
export function formatMoney(minor, { currency = DEFAULT_CURRENCY, locale = 'ar-LY', numberingSystem = 'latn', showSymbol = true, signed = false, alwaysFraction = false } = {}) {
  const cur = getCurrency(currency);
  const d = cur.minorDigits;
  const base = 10 ** d;
  const value = Number(minor) || 0;
  const abs = Math.abs(value);
  const whole = Math.floor(abs / base);
  const frac = abs % base;

  let text = intFormatter(locale, numberingSystem).format(whole);
  if (frac > 0 || alwaysFraction) {
    text += decimalSeparator(locale, numberingSystem) + localizeDigitString(String(frac).padStart(d, '0'), locale, numberingSystem);
  }
  let sign = '';
  if (value < 0) sign = '-';
  else if (signed && value > 0) sign = '+';
  if (!locale.startsWith('ar')) return showSymbol ? `${sign}${text}\u00A0${cur.symbol}` : `${sign}${text}`;
  // RTL: the signed number is isolated (LRI…PDI) so "-95" never renders as "95-",
  // and word joiners keep "د.ل" from breaking across lines.
  const num = `\u2066${sign}${text}\u2069`;
  const symbol = cur.symbol.replace(/\./g, '\u2060.\u2060');
  return showSymbol ? `\u200F${num}\u00A0${symbol}` : num;
}

export function formatNumber(n, { locale = 'ar-LY', numberingSystem = 'latn', maximumFractionDigits = 1 } = {}) {
  return new Intl.NumberFormat(numberLocale(locale, numberingSystem), { numberingSystem, maximumFractionDigits }).format(n);
}

export function formatPercent(p, opts = {}) {
  return formatNumber(p, opts) + '٪';
}

/* ------------------------------------------------------------------ */
/* Dates (all records use local calendar dates "YYYY-MM-DD")           */
/* ------------------------------------------------------------------ */

const pad = (n) => String(n).padStart(2, '0');

export function toISODate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO() {
  return toISODate(new Date());
}

export function currentMonthKey() {
  return todayISO().slice(0, 7);
}

export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidMonthKey(s) {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

export function monthKeyOf(isoDate) {
  return isoDate.slice(0, 7);
}

export function parseISODate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addMonths(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}

export function daysInMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function monthRange(monthKey) {
  return { start: `${monthKey}-01`, end: `${monthKey}-${pad(daysInMonth(monthKey))}` };
}

/**
 * Number of days that count for the "average daily spend" of a month:
 * past months → full length, current month → days elapsed so far, future months → 0.
 */
export function elapsedDaysInMonth(monthKey, today = todayISO()) {
  const cur = monthKeyOf(today);
  if (monthKey < cur) return daysInMonth(monthKey);
  if (monthKey > cur) return 0;
  return Number(today.slice(8, 10));
}

const dfCache = new Map();
function dateFormatter(locale, numberingSystem, options) {
  const key = locale + numberingSystem + JSON.stringify(options);
  if (!dfCache.has(key)) dfCache.set(key, new Intl.DateTimeFormat(locale, { ...options, numberingSystem }));
  return dfCache.get(key);
}

export function formatDate(iso, { locale = 'ar-LY', numberingSystem = 'latn', style = 'medium' } = {}) {
  if (!iso) return '';
  const date = iso.length > 10 ? new Date(iso) : parseISODate(iso);
  const opts = {
    short: { day: 'numeric', month: 'short' },
    medium: { day: 'numeric', month: 'long', year: 'numeric' },
    long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
    dayHeader: { weekday: 'long', day: 'numeric', month: 'long' },
    datetime: { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' },
  }[style];
  return dateFormatter(locale, numberingSystem, opts).format(date);
}

export function formatMonth(monthKey, { locale = 'ar-LY', numberingSystem = 'latn', short = false } = {}) {
  const [y, m] = monthKey.split('-').map(Number);
  return dateFormatter(locale, numberingSystem, short ? { month: 'short' } : { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export function uid(prefix = '') {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return prefix + globalThis.crypto.randomUUID();
  const rnd = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('');
  return prefix + Date.now().toString(36) + rnd;
}

export function nowISO() {
  return new Date().toISOString();
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Normalises Arabic text for search: removes diacritics/tatweel and unifies alef/yaa/taa marbuta. */
export function normalizeSearch(text) {
  return normalizeDigits(String(text ?? ''))
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

export function clampString(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

export function debounce(fn, wait = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/** CSV cell escaping (RFC 4180) + protection against spreadsheet formula injection. */
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
