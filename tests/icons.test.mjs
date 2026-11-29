/**
 * Icon-system governance tests (docs/icon-system.md). Run: node --test tests/
 * Fails when an icon is used but not registered, registered but unused, badly named,
 * uses a raw pixel size instead of a size token, or breaks the drawing rules.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ICONS, SIZES, CATEGORIES, icon, isValidIconName, spriteMarkup } from '../js/icons.js';

const files = [
  ...readdirSync('js').filter((f) => f.endsWith('.js') && f !== 'icons.js').map((f) => `js/${f}`),
  ...readdirSync('js/views').map((f) => `js/views/${f}`),
];
const sources = files.map((f) => [f, readFileSync(f, 'utf8')]);
const NAME_LITERAL = /'((?:navigation|action|content|status|file|device)-[a-z-]+)'/g;

const used = new Set();
for (const [, src] of sources) for (const m of src.matchAll(NAME_LITERAL)) used.add(m[1]);

test('every icon referenced in code is registered', () => {
  const missing = [...used].filter((n) => !(n in ICONS));
  assert.deepEqual(missing, []);
});

test('no unused icons in the registry (audit)', () => {
  const unused = Object.keys(ICONS).filter((n) => !used.has(n));
  assert.deepEqual(unused, []);
});

test('names follow [category]-[name](-[variant]) with known categories', () => {
  for (const name of Object.keys(ICONS)) {
    assert.ok(isValidIconName(name), name);
    assert.ok(CATEGORIES.includes(name.split('-')[0]), name);
    assert.ok(ICONS[name].ar, `${name} needs an Arabic description`);
  }
});

test('call sites use size tokens, never raw pixels', () => {
  for (const [file, src] of sources) {
    for (const m of src.matchAll(/icon\([^)]*size:\s*(\d+)/g)) assert.fail(`${file}: raw size ${m[1]}`);
  }
});

test('drawing rules: stroke-only paths on the 24 grid, no hard-coded colours', () => {
  for (const [name, def] of Object.entries(ICONS)) {
    assert.doesNotMatch(def.paths, /fill="(?!none)|stroke="#|style=/, `${name} hard-codes paint`);
    for (const n of def.paths.match(/-?\d+(\.\d+)?/g) || []) {
      assert.ok(Number(n) <= 24, `${name} has a coordinate outside the 24×24 grid (${n})`);
    }
  }
});

test('size tokens match the scale XS16 · S20 · M24 · L32 · XL48', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(SIZES).map(([k, [px]]) => [k, px])), { xs: 16, s: 20, m: 24, l: 32, xl: 48 });
});

test('accessibility: decorative by default, labelled when asked', () => {
  const deco = icon('action-delete');
  assert.match(deco, /aria-hidden="true"/);
  assert.doesNotMatch(deco, /role="img"/);
  const labelled = icon('status-secure', { size: 'm', label: 'تصنيف "محمي"' });
  assert.match(labelled, /role="img" aria-label="تصنيف &quot;محمي&quot;"/);
  assert.match(labelled, /width="24"/);
  assert.match(labelled, /<use href="#icon-status-secure"\/>/);
});

test('sprite contains one symbol per icon', () => {
  const sprite = spriteMarkup();
  assert.equal((sprite.match(/<symbol /g) || []).length, Object.keys(ICONS).length);
});
