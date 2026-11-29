import type { Access } from './permissions'

// ======================================================
// خريطة الوصول لأقسام لوحة التحكم — مصدر واحد للقائمة الجانبية وحراس المسارات (المرحلة 10)
// access = من يفتح الصفحة · writeArea = قسم الكتابة (قراءة فقط ⇒ تنبيه)
// ======================================================

export type AdminSection =
  | 'overview' | 'customers' | 'leads' | 'followUps' | 'quotes' | 'orders' | 'products' | 'catalog' | 'inventory'
  | 'projects' | 'team' | 'maintenance' | 'warranties' | 'finance' | 'expenses' | 'analytics'
  | 'settings' | 'exchangeRates' | 'staff' | 'audit'

export interface SectionAccess {
  access?: Access
  writeArea?: string
}

export const SECTION_ACCESS: Record<AdminSection, SectionAccess> = {
  overview: {},
  customers: { access: { read: ['crm'] }, writeArea: 'crm' },
  leads: { access: { read: ['crm'] }, writeArea: 'crm' },
  followUps: { access: { read: ['crm'] }, writeArea: 'crm' },
  quotes: { access: { read: ['quotes'] }, writeArea: 'quotes' },
  orders: { access: { read: ['sales'] }, writeArea: 'sales' },
  products: { writeArea: 'catalog' },      // المنتجات علنية أصلاً (المتجر)
  catalog: { writeArea: 'catalog' },
  inventory: { access: { read: ['inventory'] }, writeArea: 'inventory' },
  projects: { access: { read: ['projects'] }, writeArea: 'projects' },
  team: { access: { read: ['projects'] }, writeArea: 'projects' },
  maintenance: { access: { read: ['maintenance'] }, writeArea: 'maintenance' },
  warranties: { access: { read: ['maintenance'] }, writeArea: 'maintenance' },
  finance: { access: { anyRead: ['payments', 'expenses'] } },
  expenses: { access: { read: ['expenses'] }, writeArea: 'expenses' },
  // التحليلات تجمع المبيعات والمالية والعملاء والتشغيل: لمن يقرأها كلها (المالك/المدير ومدير التشغيل)
  analytics: { access: { read: ['sales', 'payments', 'crm', 'quotes', 'projects', 'maintenance'] } },
  settings: { access: { perm: 'settings' } },
  exchangeRates: { access: { perm: 'settings' } },
  staff: { access: { perm: 'users' } },
  audit: { access: { perm: 'audit' } },
}
