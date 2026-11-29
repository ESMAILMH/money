# Icon System — وين مشى المرتب؟

**Version 1.0.0**, tracked in `ICON_SYSTEM_VERSION` in `js/icons.js` and released together with the app version.
**Source of truth:** `js/icons.js` · **Visual catalog:** `docs/icons.html` (open it via the local server) · **Guard rails:** `tests/icons.test.mjs`

---

## 1. Foundations

### Grid and keylines
| Rule | Value |
|---|---|
| Canvas | 24 × 24 viewBox |
| Live area | 20 × 20 (2-unit padding). Strokes may touch the 2-unit edge only for full-bleed shapes such as the warning triangle. |
| Circle keyline | Ø 18 (r = 9) for circular icons (`status-info`, `navigation-savings`) |
| Square keyline | 18 × 18 / rounded rect 19 × 14 for landscape objects (`navigation-budget`) |
| Corner radius | 2 – 2.5 units on rectangles |
| Coordinates | Every path stays inside 0–24. The test suite enforces this. |

### Stroke
- **Outline only**, with `fill="none"`, `stroke-linecap="round"` and `stroke-linejoin="round"`.
- Colour is always `currentColor`, so an icon inherits the text colour of its control. Contrast therefore follows the text contrast rules, and dark mode works without extra code.
- **Optical stroke per size.** Thin strokes disappear at small sizes, so the stroke width (in viewBox units) is set per size:

| Token | Size | Stroke | Rendered stroke | Typical use |
|---|---|---|---|---|
| `xs` | 16 px | 2.25 | ≈ 1.5 px | Inside pills, checklists, small buttons, trend badges |
| `s` | 20 px | 2 | ≈ 1.67 px | **Default.** Buttons, toasts, card titles, sidebar |
| `m` | 24 px | 2 | 2 px | Bottom navigation, FAB |
| `l` | 32 px | 1.75 | ≈ 2.3 px | Error and empty states |
| `xl` | 48 px | 1.5 | 3 px | Reserved for illustrations and onboarding |

### Style: when to use what
- **Stroke (outline):** every UI icon in this app. It is quiet and minimal, and it suits the brief's "simple icons".
- **Filled:** not used in v1. If a filled variant is added later, its only purpose is the selected state of a navigation item. Name it with the variant suffix, e.g. `navigation-home-filled`.
- **Duotone:** not used. Colourful meaning comes from category **emoji** (🍽️ 🚗 🏠), which users pick themselves. Emoji are content, not part of this icon set.

---

## 2. Naming

```
[category]-[name](-[variant])          e.g.  action-delete · navigation-chevron-right · navigation-home-filled
```
- Lowercase kebab-case.
- Names describe **meaning**, not shape: `action-delete`, not `trash`; `content-income`, not `arrow-up`. When two meanings share a shape, each meaning gets its own name. For example, `action-confirm` (on a save button) and `status-success` (in a toast or checklist) look the same but are separate icons, so either can be redesigned later without touching the other.
- The rendered class is `icon icon-[name] icon-[size]`, and the sprite id is `#icon-[name]`.

### Categories and inventory (30 icons)
| Category | Purpose | Icons |
|---|---|---|
| `navigation` | Sections and movement | `home` · `transactions` · `budget` · `reports` · `savings` · `settings` · `chevron-right` · `chevron-left` |
| `action` | Things the user does | `add` · `subtract` · `edit` · `delete` · `search` · `close` · `confirm` · `copy` · `reset` |
| `content` | Financial and data concepts | `income` · `expense` · `category` · `calendar` · `appearance` |
| `status` | Feedback and state | `success` · `warning` · `info` · `secure` |
| `file` | Data in and out of the device | `export` · `import` · `database` |
| `device` | Platform features | `install` |

The skill's `communication` and `social` categories are not used: the app has no messaging and no sharing. If those features are ever added, use those prefixes.

### RTL
The app is right-to-left. Directional icons carry `rtl: 'mirror'` in the registry. The month switcher uses the **physical** chevrons deliberately: in RTL, `navigation-chevron-right` means *previous* and `navigation-chevron-left` means *next*. Non-directional icons (search, delete, calendar) are never mirrored.

---

## 3. Delivery

| Format | Where |
|---|---|
| **SVG source** | `ICONS` in `js/icons.js` holds the path data for each icon plus an Arabic description |
| **Sprite sheet** | `ensureSprite()` injects one hidden `<svg>` of `<symbol>`s on first use. Each icon is then a tiny `<svg><use href="#icon-…"/></svg>`. This works offline and under the strict CSP, with no network request. |
| **Component wrapper** | `icon(name, { size, label, cls })`, re-exported from `js/ui.js` |
| **Figma library** | *Not created yet.* Recommended next step: import `docs/icons.html` (or the sprite) into a Figma library page with the 24-grid frame, and keep the names identical. |

```js
icon('action-delete')                                   // decorative, 20 px
icon('navigation-home', { size: 'm' })                  // 24 px
icon('status-secure', { size: 's', label: 'تصنيف أساسي' }) // meaningful standalone icon
```

---

## 4. Accessibility
1. **Every icon is labelled or hidden.** Icons are `aria-hidden="true"` by default. Pass `label` only when the icon carries meaning on its own; it then becomes `role="img"` with an `aria-label`.
2. **Icon-only buttons carry the label on the button**, not on the icon: `<button aria-label="حذف">${icon('action-delete')}</button>`.
3. **Critical actions pair the icon with text.** Saving, deleting a transaction, clearing data and restoring a backup all show text. The few icon-only destructive buttons (in budget rows and goal cards) always open a text confirmation dialog first.
4. **Contrast.** Icons use `currentColor`, so they meet the same contrast as their text: muted icon buttons use `--text-muted`, which is ≥ 4.5:1 on `--surface` in both themes.
5. **Touch targets are at least 44 × 44 px.** This covers icon buttons, chips, segmented controls, icon and colour pickers, and, on touch devices (`pointer: coarse`), small buttons, tabs and links too.

---

## 5. Contribution workflow
1. **Check the inventory first.** Reuse an existing meaning before drawing a new shape.
2. Draw on the 24 grid inside the 20 × 20 live area, outline only, with round caps and joins. Export clean path data with no transforms, fills or colours.
3. Add the icon to `ICONS` under the correct category, with an `ar` description, and add `rtl: 'mirror'` if it is directional.
4. Use it via `icon('category-name', { size: '<token>' })`. Never use raw pixel sizes.
5. Run `npm test`. The governance tests fail on unregistered icons, **unused icons**, bad names, raw sizes or out-of-grid coordinates.
6. Check `docs/icons.html` at every size (xs → xl) in light and dark mode.
7. Bump `ICON_SYSTEM_VERSION` (minor for an addition, major for a rename or removal) and bump `CACHE_VERSION` in `sw.js`.

## 6. Audit log
| Version | Change |
|---|---|
| 1.0.0 | Adopted the system. Renamed 28 icons to `[category]-[name]`. Split `check` into `action-confirm` and `status-success`. **Removed 4 unused icons** (`moon`, `eye`, `eye-off`, `filter`). Moved from repeated inline paths to a sprite. Replaced 7 ad-hoc pixel sizes (14–32) with 5 tokens. Raised every touch target to 44 px. Labelled the protected-category icon. |
