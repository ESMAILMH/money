/**
 * icons.js — The app's icon system (spec: docs/icon-system.md, catalog: docs/icons.html).
 *
 * Grid      24×24 viewBox, 2px live area padding (keylines: 20×20 content box, circles Ø18–20)
 * Stroke    2 units at M; optically adjusted per size (see SIZES) · round caps & joins · no fills
 * Style     Outline only. Colour always comes from `currentColor` (never hard-coded).
 * Naming    [category]-[name](-[variant]) → rendered with class `icon icon-[category]-[name]`
 * Delivery  One hidden SVG sprite of <symbol>s injected once; each icon is a tiny <use>.
 * A11y      Decorative by default (aria-hidden). Pass `label` for meaningful standalone icons.
 *
 * Adding an icon: see "Contribution workflow" in docs/icon-system.md.
 */

export const ICON_SYSTEM_VERSION = '1.0.0';

/** Size tokens → [pixel size, stroke width in viewBox units]. Smaller icons get a heavier stroke so they stay legible. */
export const SIZES = {
  xs: [16, 2.25],
  s: [20, 2],
  m: [24, 2],
  l: [32, 1.75],
  xl: [48, 1.5],
};

export const CATEGORIES = ['navigation', 'action', 'content', 'status', 'file', 'device'];

/**
 * Registry. `rtl: 'mirror'` marks directional icons that must flip in RTL contexts
 * (the app picks the physical chevron explicitly, so none are auto-mirrored today).
 */
export const ICONS = {
  // navigation — primary sections and movement
  'navigation-home': { ar: 'الرئيسية', paths: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>' },
  'navigation-transactions': { ar: 'سجل العمليات', paths: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>' },
  'navigation-budget': { ar: 'الميزانية', paths: '<rect x="2.5" y="5.5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19"/><circle cx="16.5" cy="14.5" r="1.2"/>' },
  'navigation-reports': { ar: 'التقارير', paths: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>' },
  'navigation-savings': { ar: 'أهداف الادخار', paths: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>' },
  'navigation-settings': { ar: 'الإعدادات', paths: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' },
  'navigation-chevron-right': { ar: 'سهم لليمين', rtl: 'mirror', paths: '<path d="m9 6 6 6-6 6"/>' },
  'navigation-chevron-left': { ar: 'سهم لليسار', rtl: 'mirror', paths: '<path d="m15 6-6 6 6 6"/>' },

  // action — things the user does
  'action-add': { ar: 'إضافة', paths: '<path d="M12 5v14M5 12h14"/>' },
  'action-subtract': { ar: 'طرح / مصروف', paths: '<path d="M5 12h14"/>' },
  'action-edit': { ar: 'تعديل', paths: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>' },
  'action-delete': { ar: 'حذف', paths: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>' },
  'action-search': { ar: 'بحث', paths: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>' },
  'action-close': { ar: 'إغلاق', paths: '<path d="M6 6l12 12M18 6 6 18"/>' },
  'action-confirm': { ar: 'حفظ / تأكيد', paths: '<path d="m5 12.5 4.5 4.5L19 7.5"/>' },
  'action-copy': { ar: 'نسخ', paths: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>' },
  'action-reset': { ar: 'إعادة ضبط', paths: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>' },

  // content — data concepts shown in the UI
  'content-income': { ar: 'دخل / ارتفاع', paths: '<path d="M12 19V5M6 11l6-6 6 6"/>' },
  'content-expense': { ar: 'مصروف / انخفاض', paths: '<path d="M12 5v14M6 13l6 6 6-6"/>' },
  'content-category': { ar: 'تصنيف', paths: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z"/><circle cx="7.5" cy="7.5" r="1.5"/>' },
  'content-calendar': { ar: 'تاريخ', paths: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' },
  'content-appearance': { ar: 'المظهر', paths: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' },

  // status — feedback and state
  'status-success': { ar: 'نجاح', paths: '<path d="m5 12.5 4.5 4.5L19 7.5"/>' },
  'status-warning': { ar: 'تحذير', paths: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17.2v.1"/>' },
  'status-info': { ar: 'معلومة', paths: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.1"/>' },
  'status-secure': { ar: 'آمن / خصوصية', paths: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>' },

  // file — data in and out of the device
  'file-export': { ar: 'تصدير', paths: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>' },
  'file-import': { ar: 'استيراد', paths: '<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>' },
  'file-database': { ar: 'قاعدة البيانات / نسخ احتياطي', paths: '<ellipse cx="12" cy="5.5" rx="8" ry="2.5"/><path d="M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/>' },

  // device — platform features
  'device-install': { ar: 'تثبيت التطبيق', paths: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3M10 18.5h4"/>' },
};

const NAME_RE = new RegExp(`^(${CATEGORIES.join('|')})-[a-z]+(-[a-z]+)*$`);

export function isValidIconName(name) {
  return NAME_RE.test(name) && name in ICONS;
}

/** Builds the sprite markup (exported for the catalog page and tests). */
export function spriteMarkup() {
  const symbols = Object.entries(ICONS)
    .map(([name, def]) => `<symbol id="icon-${name}" viewBox="0 0 24 24">${def.paths}</symbol>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">${symbols}</svg>`;
}

let spriteInjected = false;
/** Injects the sprite once. Safe to call repeatedly; no-op outside the browser. */
export function ensureSprite() {
  if (spriteInjected || typeof document === 'undefined' || !document.body) return;
  document.body.insertAdjacentHTML('afterbegin', spriteMarkup());
  spriteInjected = true;
}

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Returns the markup for one icon.
 * @param {string} name  registered icon name, e.g. 'action-delete'
 * @param {object} opts  { size: 'xs'|'s'|'m'|'l'|'xl', label?: string, cls?: string }
 *   - without `label` the icon is decorative (aria-hidden) — the surrounding control must carry the text/label
 *   - with `label` it becomes role="img" with an accessible name (for standalone meaningful icons)
 */
export function icon(name, { size = 's', label = '', cls = '' } = {}) {
  if (!ICONS[name]) {
    console.warn(`[icons] unknown icon "${name}"`);
    return '';
  }
  ensureSprite();
  const [px, stroke] = SIZES[size] || SIZES.s;
  const a11y = label ? `role="img" aria-label="${escAttr(label)}"` : 'aria-hidden="true"';
  return `<svg class="icon icon-${name} icon-${size}${cls ? ' ' + cls : ''}" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" focusable="false" ${a11y}><use href="#icon-${name}"/></svg>`;
}
