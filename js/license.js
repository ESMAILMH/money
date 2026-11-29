/**
 * license.js — Freemium tier definitions, kept separate from the local financial engine.
 *
 * No payment or activation exists in this release (and none is faked). Every feature that
 * ships today is part of the FREE tier. Future Pro modules should call hasFeature() and the
 * licensing provider can replace `currentTier()` without touching any financial code.
 */

export const TIERS = { FREE: 'free', PRO: 'pro' };

export const FEATURES = {
  // Free tier — available now
  tracking: { tier: TIERS.FREE, nameAr: 'تسجيل الدخل والمصروفات' },
  dashboard: { tier: TIERS.FREE, nameAr: 'لوحة التحكم' },
  categories: { tier: TIERS.FREE, nameAr: 'التصنيفات الأساسية والمخصصة' },
  budgets: { tier: TIERS.FREE, nameAr: 'الميزانيات الشهرية' },
  reports: { tier: TIERS.FREE, nameAr: 'التقارير الأساسية' },
  backupJson: { tier: TIERS.FREE, nameAr: 'النسخ الاحتياطي والاستعادة (JSON)' },
  exportCsv: { tier: TIERS.FREE, nameAr: 'تصدير CSV' },
  savings: { tier: TIERS.FREE, nameAr: 'أهداف الادخار' },
  // Pro tier — planned, not implemented
  advancedAnalytics: { tier: TIERS.PRO, nameAr: 'تحليلات متقدمة', planned: true },
  advancedBudgets: { tier: TIERS.PRO, nameAr: 'ميزانيات متقدمة', planned: true },
  exportPdfExcel: { tier: TIERS.PRO, nameAr: 'تقارير PDF و Excel', planned: true },
  profiles: { tier: TIERS.PRO, nameAr: 'ملفات مالية متعددة على نفس الجهاز', planned: true },
  customization: { tier: TIERS.PRO, nameAr: 'تخصيص متقدم', planned: true },
};

export function currentTier() {
  return TIERS.FREE;
}

export function hasFeature(key) {
  const f = FEATURES[key];
  if (!f || f.planned) return false;
  return f.tier === TIERS.FREE || currentTier() === TIERS.PRO;
}

export function plannedProFeatures() {
  return Object.values(FEATURES).filter((f) => f.tier === TIERS.PRO);
}
