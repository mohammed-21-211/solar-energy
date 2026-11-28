// ======================================================
// الكتالوج والمخزون — منطق خالص بلا React (قابل للاختبار منفرداً)
// ======================================================

import type { MovementType, ProductCategory } from '../types'

// ------------------------------------------------------
// أكواد "الجدول/الدالة غير موجودة" ⇒ الترحيل لم يُطبَّق بعد
// ------------------------------------------------------
export const MISSING_OBJECT_CODES = ['42P01', '42883', 'PGRST202', 'PGRST205']

export function isMissingObjectError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (error.code && MISSING_OBJECT_CODES.includes(error.code)) return true
  return /does not exist|could not find/i.test(error.message ?? '')
}

// ------------------------------------------------------
// الـ slug: الحروف العربية تُنقحر إلى لاتينية لأن القيد يقبل a-z0-9- فقط
// ------------------------------------------------------
const TRANSLITERATION: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'a', آ: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z',
  ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', ة: 'h',
  و: 'w', ؤ: 'w', ي: 'y', ى: 'a', ئ: 'y', ء: 'a', ' ': '-', _: '-',
}

/** يحوّل أي اسم إلى slug صالح (a-z0-9-). الفراغ ⇒ '' ليتولّاه المستدعي. */
export function slugify(name: string): string {
  const out = [...name.trim().toLowerCase()]
    .map(ch => {
      if (/[a-z0-9]/.test(ch)) return ch
      if (TRANSLITERATION[ch] !== undefined) return TRANSLITERATION[ch]
      if (/[٠-٩]/.test(ch)) return String(ch.charCodeAt(0) & 0x0f)
      return '-'
    })
    .join('')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return out
}

/** slug فريد ضمن قائمة موجودة؛ يضيف رقماً عند التكرار، ويولّد بديلاً للاسم غير القابل للنقحرة */
export function uniqueSlug(name: string, taken: string[]): string {
  const base = slugify(name) || 'category'
  if (!taken.includes(base)) return base
  let i = 2
  while (taken.includes(`${base}-${i}`)) i++
  return `${base}-${i}`
}

// ------------------------------------------------------
// الفئات الافتراضية (زر "أنشئ الفئات الافتراضية" في الإعدادات)
// ------------------------------------------------------
export const DEFAULT_CATEGORIES: Array<{ name: string; slug: string; legacy_key: ProductCategory; sort_order: number }> = [
  { name: 'ألواح شمسية', slug: 'panels', legacy_key: 'panel', sort_order: 1 },
  { name: 'بطاريات', slug: 'batteries', legacy_key: 'battery', sort_order: 2 },
  { name: 'إنفرترات', slug: 'inverters', legacy_key: 'inverter', sort_order: 3 },
  { name: 'ملحقات وإكسسوارات', slug: 'accessories', legacy_key: 'accessory', sort_order: 4 },
]

export const LEGACY_KEY_LABELS: Record<ProductCategory, string> = {
  panel: 'ألواح شمسية',
  battery: 'بطاريات',
  inverter: 'إنفرترات',
  accessory: 'ملحقات',
}

// ------------------------------------------------------
// حركات المخزون
// ------------------------------------------------------
export interface MovementTypeInfo {
  label: string
  /** اتجاه الحركة: زيادة، نقص، أو حرّ (تسوية) */
  direction: 'in' | 'out' | 'both'
}

export const MOVEMENT_TYPES: Record<MovementType, MovementTypeInfo> = {
  initial: { label: 'رصيد افتتاحي', direction: 'in' },
  purchase: { label: 'توريد (شراء)', direction: 'in' },
  return: { label: 'مرتجع', direction: 'in' },
  sale: { label: 'بيع', direction: 'out' },
  damage: { label: 'تالف', direction: 'out' },
  loss: { label: 'فاقد', direction: 'out' },
  adjustment: { label: 'تسوية جرد', direction: 'both' },
}

/** أنواع الحركة التي يختارها المدير يدوياً (البيع يأتي من الطلبات في المرحلة 6) */
export const MANUAL_MOVEMENT_TYPES: MovementType[] = ['purchase', 'return', 'initial', 'damage', 'loss']

/** إشارة التغيير الصحيحة لنوع الحركة: الوارد موجب والصادر سالب */
export function signedQuantity(type: MovementType, quantity: number): number {
  const magnitude = Math.abs(Math.round(quantity))
  return MOVEMENT_TYPES[type].direction === 'out' ? -magnitude : magnitude
}

/** رسائل أخطاء دوال المخزون بالعربية */
export function stockErrorMessage(raw: string | null | undefined): string {
  const message = raw ?? ''
  if (/INSUFFICIENT_STOCK/.test(message)) {
    const detail = /available=(\d+)\s+requested=(\d+)/.exec(message)
    return detail
      ? `المخزون لا يكفي: المتاح ${detail[1]} والمطلوب ${detail[2]}`
      : 'المخزون لا يكفي لهذه الحركة'
  }
  if (/NOT_AUTHORIZED/.test(message)) return 'لا تملك صلاحية تعديل المخزون'
  if (/PRODUCT_NOT_FOUND/.test(message)) return 'المنتج غير موجود'
  if (/ZERO_CHANGE/.test(message)) return 'أدخل كمية أكبر من صفر'
  if (/NEGATIVE_STOCK/.test(message)) return 'الكمية لا يمكن أن تكون سالبة'
  if (!message) return 'تعذّر تنفيذ الحركة'
  return message
}

// ------------------------------------------------------
// تحقق نماذج الكتالوج
// ------------------------------------------------------
export interface CategoryForm {
  name: string
  slug: string
  description: string
  legacy_key: ProductCategory | ''
  sort_order: string
  is_active: boolean
}

export interface BrandForm {
  name: string
  country: string
  website: string
  is_active: boolean
}

export interface SupplierForm {
  name: string
  contact_name: string
  phone: string
  email: string
  address: string
  notes: string
  is_active: boolean
}

export const EMPTY_CATEGORY_FORM: CategoryForm = {
  name: '', slug: '', description: '', legacy_key: '', sort_order: '0', is_active: true,
}
export const EMPTY_BRAND_FORM: BrandForm = { name: '', country: '', website: '', is_active: true }
export const EMPTY_SUPPLIER_FORM: SupplierForm = {
  name: '', contact_name: '', phone: '', email: '', address: '', notes: '', is_active: true,
}

export type CategoryErrors = Partial<Record<keyof CategoryForm, string>>
export type BrandErrors = Partial<Record<keyof BrandForm, string>>
export type SupplierErrors = Partial<Record<keyof SupplierForm, string>>

export function validateCategory(form: CategoryForm, takenSlugs: string[] = []): CategoryErrors {
  const e: CategoryErrors = {}
  if (form.name.trim().length < 2) e.name = 'أدخل اسم الفئة'
  const slug = form.slug.trim()
  if (!slug) e.slug = 'المعرّف مطلوب'
  else if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) e.slug = 'المعرّف بأحرف لاتينية صغيرة وأرقام وشرطات فقط'
  else if (takenSlugs.includes(slug)) e.slug = 'هذا المعرّف مستخدم في فئة أخرى'
  const order = Number(form.sort_order)
  if (form.sort_order.trim() && (!Number.isFinite(order) || order < 0)) e.sort_order = 'الترتيب رقم موجب'
  return e
}

export function validateBrand(form: BrandForm, takenNames: string[] = []): BrandErrors {
  const e: BrandErrors = {}
  const name = form.name.trim()
  if (name.length < 2) e.name = 'أدخل اسم العلامة التجارية'
  else if (takenNames.map(n => n.toLowerCase()).includes(name.toLowerCase())) e.name = 'هذه العلامة مضافة مسبقاً'
  const site = form.website.trim()
  if (site && !/^https?:\/\/.+/i.test(site)) e.website = 'الرابط يبدأ بـ http أو https'
  return e
}

export function validateSupplier(form: SupplierForm, takenNames: string[] = []): SupplierErrors {
  const e: SupplierErrors = {}
  const name = form.name.trim()
  if (name.length < 2) e.name = 'أدخل اسم المورّد'
  else if (takenNames.map(n => n.toLowerCase()).includes(name.toLowerCase())) e.name = 'هذا المورّد مضاف مسبقاً'
  const email = form.email.trim()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = 'بريد إلكتروني غير صالح'
  const phone = form.phone.trim()
  if (phone && !/^[0-9+٠-٩\s-]{6,}$/.test(phone)) e.phone = 'رقم هاتف غير صالح'
  return e
}

export function hasAnyError(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean)
}
