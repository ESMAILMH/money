# وين مشى المرتب؟ — Wayn Msha Al-Ratib?

> **راتبك تعبك.. اعرف وين يمشي.**

A personal finance and expense tracker for Libya, in Arabic with a right-to-left layout. It runs fully offline and has no backend, no accounts, no trackers, and no runtime dependencies. All financial data stays in the browser's IndexedDB on the user's own device.

- **Currency:** Libyan Dinar (د.ل, 3 decimal places, so 1 د.ل = 1000 درهم). USD, EUR, TND and EGP are also available.
- **Stack:** HTML5, CSS3, vanilla JavaScript (ES modules), IndexedDB, LocalStorage (preferences only), Service Worker with the Cache API, and Chart.js 4.4.7 bundled locally. The Cairo font is bundled locally too.
- **Installable PWA.** It works offline after the first visit.

---

## Quick start

A Service Worker needs `http://localhost` or HTTPS. Opening `index.html` from `file://` loads the UI but does not give you offline mode.

```bash
node scripts/serve.mjs 8080
```

Then open <http://localhost:8080>. The `npm start` script does the same thing. Any static server works, for example `python3 -m http.server 8080`.

### Deploy

Upload the folder as-is to any static host with HTTPS (GitHub Pages, Netlify, Cloudflare Pages, or an Nginx/Apache server). There is no build step. When you change any file, bump `CACHE_VERSION` in `sw.js` so users get the update. The app shows "يتوفر إصدار جديد" with an **تحديث** button.

### Install on a phone

1. Open the site once while online.
2. Android Chrome: menu → *Install app* (or **الإعدادات ← تثبيت التطبيق**). iPhone Safari: Share → *Add to Home Screen*.
3. From then on the app opens and works with no internet connection.

---

## Features

| Module | What it does |
|---|---|
| **الرئيسية** (Dashboard) | Monthly income, expenses and balance (`Income − Expenses`); budget, % used and remaining; expense distribution chart; recent transactions; 80%/100% budget alerts; a backup reminder; an empty state. |
| **سجل العمليات** (Transactions) | Add, edit, delete (with **undo**) and view details. Search covers title, note and category, and ignores Arabic diacritics and alef/taa-marbuta spelling variants. Filters: type, category, period (selected month / all / custom date range). Sort by date or amount. Results are grouped by day with totals. |
| Quick add | A floating **+** button, or press **N**: type amount → tap category → Enter. The title is optional and defaults to the category name. "حفظ وإضافة أخرى" keeps the form open for another entry. |
| **الميزانية** (Budget) | A general monthly budget plus per-category budgets, each tied to a month. Progress bars change at 80% (warning) and 100% (exceeded). A toast appears as soon as an expense crosses a threshold. You can copy budgets from the previous month. |
| **التقارير** (Reports) | Monthly income, expenses, net and savings rate; highest expense; average daily spend; transaction count; % change from the previous month; category share table and doughnut chart; daily cumulative spending trend against the budget; 6-month comparison chart and table; CSV export. |
| **أهداف الادخار** (Savings) | Goals with a target, optional deadline, contributions, progress, remaining amount and %. Goals are independent of income/expenses unless a contribution is explicitly recorded *as an expense*. That writes the contribution and the transaction together in one atomic IndexedDB transaction. |
| **الإعدادات** (Settings) | Theme (system/light/dark); Western or Arabic-Indic digits; language (Arabic, with English scaffolded); hide amounts; currency; category management (custom categories with icon and colour); JSON backup/restore; CSV export; storage usage and a *persistent storage* request; privacy info; version, DB version and plan; clear all data (you must type "حذف" to confirm). |

### Data safety rules
- **Money is integers.** Every amount is stored as integer minor units (`amountMinor`). Input is parsed with string arithmetic and never `parseFloat`. Zero, negative, NaN, exponent notation and too many decimal places are all rejected. Arabic-Indic digits (`١٥٠٫٥`) are accepted.
- **Categories cannot be lost.** A category that transactions use cannot be deleted directly. The user must choose a category to move those transactions to, and the move plus the delete run in one atomic transaction. "أخرى" and "دخل آخر" are permanent fallback categories.
- **Imports are all-or-nothing.** The whole file is parsed and validated in memory first: structure, types, integer amounts, valid dates, category references, duplicate IDs and file size. Only then does a single IndexedDB transaction replace every store. If the file is invalid or corrupted, nothing is written and the user sees a list of the problems.
- **CSV export** includes a UTF-8 BOM so Excel shows Arabic correctly, and it guards against spreadsheet formula injection.

---

## Architecture

```
wayn-msha-alratib/
├── index.html              App shell (strict CSP: same-origin scripts only)
├── manifest.webmanifest    PWA manifest (RTL, Arabic, icons, shortcuts)
├── sw.js                   Service Worker: precache, cache-first, versioned cleanup
├── offline.html            Fallback if the shell was never cached
├── css/
│   ├── main.css            Design tokens (light/dark), shell, buttons, cards, modal, toast
│   ├── forms.css           Inputs, segmented controls, category chips, pickers
│   ├── dashboard.css       Dashboard, lists, charts, budgets, reports, savings, settings
│   └── responsive.css      Mobile-first breakpoints (360 / 600 / 900 / 1024 / 1440)
├── js/
│   ├── app.js              Bootstrap, shell, hash router, PWA registration, shortcuts
│   ├── state.js            Shared UI state, event bus, locale-aware formatters
│   ├── i18n.js             Arabic dictionary, English scaffold, RTL/LTR switch
│   ├── icons.js            Icon system: registry, size tokens, sprite (docs/icon-system.md)
│   ├── ui.js               Accessible modal, confirm dialog, toasts, empty states
│   ├── charts.js           Chart.js wrapper (RTL, theme colours, lifecycle)
│   ├── utilities.js        Money engine, dates, digits, search normalisation (pure)
│   ├── database.js         IndexedDB layer + versioned migrations (no business logic)
│   ├── transactions.js     Validation, CRUD, queries, filters, totals
│   ├── categories.js       Defaults, CRUD, safe deletion with reassignment
│   ├── budgets.js          Monthly budgets, levels (80% / 100%), summaries
│   ├── reports.js          Analytics computed from IndexedDB records
│   ├── savings.js          Goals and contributions (atomic link to expenses)
│   ├── backup.js           JSON/CSV exporters registry, validated atomic import
│   ├── settings.js         Preferences (LocalStorage) + financial settings (IndexedDB)
│   ├── license.js          Free/Pro tier definitions (separate from the engine)
│   ├── theme-init.js       Applies the saved theme before first paint
│   └── views/              One module per screen + the transaction form
├── assets/
│   ├── icons/              SVG + PNG (192, 512, maskable, apple-touch)
│   ├── fonts/              Cairo (Arabic + Latin, 400/600/700) — SIL OFL
│   ├── vendor/             chart.umd.min.js 4.4.7 — MIT
│   └── images/
├── docs/
│   ├── icon-system.md      Icon system spec (grid, sizes, naming, a11y, contribution)
│   └── icons.html          Visual icon catalog at every size
├── scripts/serve.mjs       Zero-dependency static server
└── tests/
    ├── unit.test.mjs       Money/date/budget/report/backup unit tests (node:test)
    ├── icons.test.mjs      Icon governance (no unused/unregistered icons, naming, sizes)
    └── e2e.mjs             Real-browser end-to-end tests (Playwright)
```

**Layers:** `database.js` handles storage only. The service modules (`transactions`, `categories`, `budgets`, `reports`, `savings`, `backup`, `settings`) hold the business rules and never touch the DOM. `views/*` hold the UI and talk to the services. After a write, a view emits `data-changed`, and the router re-renders the current screen with fresh data.

### IndexedDB: `WaynMshaDB` (version 2)

| Store | Key | Indexes | Notes |
|---|---|---|---|
| `transactions` | `id` | `date`, `type`, `categoryId`, `month` (v2), `month_type` (v2) | `{ id, title, amountMinor, currency, type, categoryId, date, month, note, savingsGoalId?, createdAt, updatedAt }` |
| `categories` | `id` | `type` (v2) | Stable IDs for defaults (`food`, `salary`, …) |
| `budgets` | `id` = `"YYYY-MM\|categoryId"` (`__total` = general budget) | `month` | |
| `settings` | `key` | — | `currency`, `lastBackupAt` |
| `savingsGoals` | `id` | — | Contributions are embedded |

Migrations live in `upgradeSchema()` and run step by step: `if (oldVersion < N)`. Version 2 adds the `month` field and indexes and backfills `month` on every v1 record. No data is ever dropped. To add version 3, increment `DB_VERSION` and add an `if (oldVersion < 3)` block.

LocalStorage holds only `wayn-msha:prefs`: theme, digits, language and hide-amounts. sessionStorage remembers the selected month.

### Backup file format
```json
{
  "app": "wayn-msha-alratib", "format": 1, "schemaVersion": 2, "appVersion": "1.0.0",
  "exportedAt": "2026-11-29T10:00:00.000Z", "currency": "LYD",
  "data": { "transactions": [], "categories": [], "budgets": [], "settings": [], "savingsGoals": [] }
}
```
To add a new export format (PDF or Excel for Pro), register it in `EXPORTERS` (`js/backup.js`). An exporter receives a data snapshot and returns `{ blob, filename }`.

### Privacy and security
- The app sends no network requests except for its own files. The CSP blocks any third-party script, font or connection.
- There are no accounts, analytics or ads.
- **PIN or encryption is not implemented in v1.0.** A PIN stored in LocalStorage would not be encryption. If encryption is added, it should derive a key from a passphrase with Web Crypto **PBKDF2 (≥310k iterations, random salt)**, encrypt records with **AES-GCM**, store only the salt and the encrypted data, and never store the key. Losing the passphrase means losing the data, and the UI must say so clearly.
- The browser can delete local data (clearing site data, uninstalling, iOS storage eviction). The app explains this, asks for persistent storage, and reminds the user to back up when the last backup is older than 30 days.

### Freemium preparation
`js/license.js` defines the tiers. Every feature in this release is **free**. The planned Pro features (advanced analytics, advanced budgets, PDF/Excel export, multiple local profiles, customisation) are listed in Settings for information only. There are no payment buttons and no fake unlocks. A future licensing provider only needs to replace `currentTier()`.

---

## Testing

```bash
npm test
```
This runs 23 tests: 15 for the money engine, dates, budgets, reports, savings and backup validation, plus 8 icon-system governance tests.

```bash
npm i -D playwright && npx playwright install chromium
```
Run this once. It installs the browser for the end-to-end tests.

```bash
npm run test:e2e
```
This runs 24 end-to-end tests in real Chromium. Set `SHOTS=./shots` to also save screenshots.

### Testing checklist (all automated in `tests/e2e.mjs` and passing)

| # | Scenario | Status |
|---|---|---|
| 1 | Add a new expense | ✅ |
| 2 | Add a new income | ✅ |
| 3 | Edit a transaction | ✅ |
| 4 | Delete a transaction (+ undo) | ✅ |
| 5 | Correct balance (`2500 − 200 − 45.125 = 2,254.875`) | ✅ |
| 6 | Monthly expenses | ✅ |
| 7 | Switch between months (isolation) | ✅ |
| 8 | Set and update budgets, 80% / 100% alerts | ✅ |
| 9 | Category spending and percentages in reports | ✅ |
| 10 | Export JSON backup (integer amounts) | ✅ |
| 11 | Import a valid backup (after clearing everything) | ✅ |
| 12 | Reject invalid / corrupted backups, data unchanged | ✅ |
| 13 | Reload the browser → data persists | ✅ |
| 14 | Offline: reload, navigate every screen, add a transaction, export, open a new tab | ✅ |
| 15 | Mobile (390px) and desktop (1440px) layouts, no horizontal overflow, dark mode | ✅ |
| 16 | No external requests (all same-origin) | ✅ |
| 17 | DB upgrade v1 → v2 keeps existing records | ✅ |
| + | Validation (0 / negative / text), search, filters, sort, savings→expense link, category reassignment, CSV export, no runtime errors | ✅ |

**Manual checks worth repeating on real devices:** installing to the home screen (Android and iOS), the update prompt after bumping `CACHE_VERSION`, and screen-reader navigation (VoiceOver / TalkBack).

---

## Licences
- App code: MIT.
- Chart.js: MIT (`assets/vendor/chart.js-LICENSE.md`).
- Cairo font: SIL Open Font License (`assets/fonts/OFL-LICENSE.txt`).
