/**
 * categories.js — Category business logic (default seed, CRUD, safe deletion).
 */
import * as db from './database.js';
import { uid, nowISO, clampString } from './utilities.js';

export const CATEGORY_TYPES = ['expense', 'income'];

/** IDs are stable so backups, budgets and future migrations can reference them. */
export const DEFAULT_CATEGORIES = [
  { id: 'food', type: 'expense', nameAr: 'أكل وشرب', nameEn: 'Food & Drinks', icon: '🍽️', color: '#f59e0b' },
  { id: 'transport', type: 'expense', nameAr: 'مواصلات', nameEn: 'Transportation', icon: '🚗', color: '#3b82f6' },
  { id: 'home', type: 'expense', nameAr: 'البيت والفواتير', nameEn: 'Home & Bills', icon: '🏠', color: '#8b5cf6' },
  { id: 'shopping', type: 'expense', nameAr: 'تسوق', nameEn: 'Shopping', icon: '🛍️', color: '#ec4899' },
  { id: 'health', type: 'expense', nameAr: 'صحة', nameEn: 'Health', icon: '💊', color: '#10b981' },
  { id: 'education', type: 'expense', nameAr: 'تعليم', nameEn: 'Education', icon: '📚', color: '#06b6d4' },
  { id: 'entertainment', type: 'expense', nameAr: 'ترفيه', nameEn: 'Entertainment', icon: '🎮', color: '#f97316' },
  { id: 'other', type: 'expense', nameAr: 'أخرى', nameEn: 'Other', icon: '📦', color: '#64748b' },
  { id: 'salary', type: 'income', nameAr: 'المرتب', nameEn: 'Salary', icon: '💼', color: '#16a34a' },
  { id: 'extra-work', type: 'income', nameAr: 'شغل إضافي', nameEn: 'Additional Work', icon: '🛠️', color: '#0d9488' },
  { id: 'business', type: 'income', nameAr: 'دخل تجاري', nameEn: 'Business Income', icon: '🏪', color: '#2563eb' },
  { id: 'gifts', type: 'income', nameAr: 'هدايا', nameEn: 'Gifts', icon: '🎁', color: '#db2777' },
  { id: 'other-income', type: 'income', nameAr: 'دخل آخر', nameEn: 'Other Income', icon: '💰', color: '#65a30d' },
];

/** Created on demand when a savings contribution is also recorded as an expense. */
export const SAVINGS_CATEGORY = { id: 'savings', type: 'expense', nameAr: 'ادخار', nameEn: 'Savings', icon: '🐷', color: '#6366f1' };

/** Fallback categories cannot be deleted (they guarantee every type always has a category). */
export const PROTECTED_IDS = new Set(['other', 'other-income']);

export const ICON_CHOICES = ['🍽️', '☕', '🛒', '🚗', '⛽', '🚕', '🏠', '💡', '💧', '📱', '🌐', '🛍️', '👕', '💊', '🏥', '📚', '🎓', '🎮', '🎬', '✈️', '🎁', '👶', '🐾', '🕌', '🤝', '💳', '🔧', '📦', '💼', '🛠️', '🏪', '💰', '📈', '🐷'];
export const COLOR_CHOICES = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#16a34a', '#10b981', '#0d9488', '#06b6d4', '#3b82f6', '#64748b'];

let cache = null;

export function invalidateCache() {
  cache = null;
}

function buildDefault(def, order) {
  const ts = nowISO();
  return { ...def, isDefault: true, order, createdAt: ts, updatedAt: ts };
}

/** Seeds default categories when the store is empty (first run or after clearing data). */
export async function ensureDefaults() {
  const n = await db.count('categories');
  if (n > 0) return false;
  await db.putMany('categories', DEFAULT_CATEGORIES.map(buildDefault));
  invalidateCache();
  return true;
}

export function defaultCategoryRecords() {
  return DEFAULT_CATEGORIES.map(buildDefault);
}

export async function listCategories() {
  if (!cache) {
    const all = await db.getAll('categories');
    all.sort((a, b) => (a.type === b.type ? (a.order ?? 0) - (b.order ?? 0) : a.type.localeCompare(b.type)));
    cache = all;
  }
  return cache;
}

export async function listByType(type) {
  return (await listCategories()).filter((c) => c.type === type);
}

export async function getCategoryMap() {
  return new Map((await listCategories()).map((c) => [c.id, c]));
}

export function categoryName(cat, lang = 'ar') {
  if (!cat) return lang === 'ar' ? 'غير مصنف' : 'Uncategorized';
  return (lang === 'en' ? cat.nameEn || cat.nameAr : cat.nameAr || cat.nameEn) || '';
}

export function validateCategory(input, existing) {
  const errors = {};
  const name = clampString(input.nameAr, 40);
  if (!name) errors.nameAr = 'err.nameRequired';
  if (!CATEGORY_TYPES.includes(input.type)) errors.type = 'err.typeInvalid';
  const dup = existing.find((c) => c.type === input.type && c.id !== input.id && c.nameAr.trim() === name);
  if (name && dup) errors.nameAr = 'err.categoryDuplicate';
  return errors;
}

export async function saveCategory(input) {
  const all = await listCategories();
  const errors = validateCategory(input, all);
  if (Object.keys(errors).length) {
    const err = new Error('validation');
    err.fields = errors;
    throw err;
  }
  const ts = nowISO();
  const prev = input.id ? all.find((c) => c.id === input.id) : null;
  const record = prev
    ? { ...prev, nameAr: clampString(input.nameAr, 40), icon: input.icon || prev.icon, color: input.color || prev.color, updatedAt: ts }
    : {
        id: uid('cat-'),
        type: input.type,
        nameAr: clampString(input.nameAr, 40),
        nameEn: '',
        icon: input.icon || '📦',
        color: input.color || '#6366f1',
        isDefault: false,
        order: all.filter((c) => c.type === input.type).length + 100,
        createdAt: ts,
        updatedAt: ts,
      };
  await db.put('categories', record);
  invalidateCache();
  return record;
}

/** How many transactions use this category. */
export function usageCount(categoryId) {
  return db.countByIndex('transactions', 'categoryId', categoryId);
}

/**
 * Deletes a category.
 * - Protected fallback categories cannot be deleted.
 * - If transactions use it, `reassignTo` is REQUIRED: transactions are moved and the category
 *   deleted in one atomic transaction. Category budgets for it are removed in the same transaction.
 */
export async function deleteCategory(categoryId, reassignTo = null) {
  if (PROTECTED_IDS.has(categoryId)) throw Object.assign(new Error('protected'), { code: 'err.categoryProtected' });
  const used = await usageCount(categoryId);
  const all = await listCategories();
  const cat = all.find((c) => c.id === categoryId);
  if (!cat) return;
  if (used > 0) {
    const target = all.find((c) => c.id === reassignTo);
    if (!target || target.type !== cat.type || target.id === categoryId) {
      throw Object.assign(new Error('in-use'), { code: 'err.categoryInUse', count: used });
    }
  }
  const ts = nowISO();
  await db.runTransaction(['transactions', 'categories', 'budgets'], 'readwrite', (s) => {
    if (used > 0) {
      s.transactions.index('categoryId').openCursor(IDBKeyRange.only(categoryId)).onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) return;
        cursor.update({ ...cursor.value, categoryId: reassignTo, updatedAt: ts });
        cursor.continue();
      };
    }
    s.budgets.openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      if (cursor.value.categoryId === categoryId) cursor.delete();
      cursor.continue();
    };
    s.categories.delete(categoryId);
  });
  invalidateCache();
}

export async function ensureSavingsCategory() {
  const existing = (await listCategories()).find((c) => c.id === SAVINGS_CATEGORY.id);
  if (existing) return existing;
  const rec = buildDefault(SAVINGS_CATEGORY, 50);
  await db.put('categories', rec);
  invalidateCache();
  return rec;
}
