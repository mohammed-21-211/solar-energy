// ======================================================
// تنسيق الأرقام والعملات والتواريخ — مصدر واحد لكل التطبيق
// لا تستخدم toLocaleString مباشرة في المكوّنات؛ استخدم هذه الدوال.
//
// نظام الأرقام (هندية ١٢٣ أو عربية غربية 123) سيصبح إعداداً للشركة
// في المرحلة 10؛ حالياً يُضبط من FORMAT_DEFAULTS.
// ======================================================

export type NumberingSystem = 'arab' | 'latn'

export interface FormatOptions {
  numbering?: NumberingSystem
}

export const FORMAT_DEFAULTS: Required<FormatOptions> = {
  // يطابق ما كان يعرضه المتجر سابقاً (ar-SY / ar-SA ⇒ أرقام هندية)
  numbering: 'arab',
}

const BASE_LOCALE = 'ar-SY'

function locale(opts?: FormatOptions): string {
  const numbering = opts?.numbering ?? FORMAT_DEFAULTS.numbering
  return `${BASE_LOCALE}-u-nu-${numbering}`
}

// Intl.NumberFormat مكلف نسبياً — نخزّن النسخ حسب الإعدادات
const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>()
function numberFormatter(loc: string, o: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `n|${loc}|${JSON.stringify(o)}`
  let f = cache.get(key) as Intl.NumberFormat | undefined
  if (!f) { f = new Intl.NumberFormat(loc, o); cache.set(key, f) }
  return f
}
function dateFormatter(loc: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `d|${loc}|${JSON.stringify(o)}`
  let f = cache.get(key) as Intl.DateTimeFormat | undefined
  if (!f) { f = new Intl.DateTimeFormat(loc, o); cache.set(key, f) }
  return f
}

function isFiniteNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n)
}

/** رقم عادي مع فواصل الآلاف. القيم غير الصالحة تُعرض "—". */
export function formatNumber(value: number | null | undefined, maxFractionDigits = 2, opts?: FormatOptions): string {
  if (!isFiniteNumber(value)) return '—'
  return numberFormatter(locale(opts), { maximumFractionDigits: maxFractionDigits }).format(value)
}

/** رقم مع وحدة قياس (W، kWh، Ah…) — الوحدة تُكتب لاتينية كما هو متعارف في السوق. */
export function formatUnit(value: number | null | undefined, unit: string, maxFractionDigits = 2, opts?: FormatOptions): string {
  if (!isFiniteNumber(value)) return '—'
  return `${formatNumber(value, maxFractionDigits, opts)} ${unit}`
}

/** نسبة مئوية؛ المدخل كسر عشري (0.8 ⇒ ٨٠٪). */
export function formatPercent(fraction: number | null | undefined, maxFractionDigits = 0, opts?: FormatOptions): string {
  if (!isFiniteNumber(fraction)) return '—'
  return numberFormatter(locale(opts), { style: 'percent', maximumFractionDigits: maxFractionDigits }).format(fraction)
}

// خانات الكسور الافتراضية لكل عملة — الليرة السورية بدون كسور عملياً
const CURRENCY_FRACTION_DIGITS: Record<string, number> = { SYP: 0, USD: 2 }

/** مبلغ مالي بعملة محددة (رمز ISO مثل SYP أو USD). */
export function formatCurrency(
  amount: number | null | undefined,
  currency = 'SYP',
  opts?: FormatOptions & { fractionDigits?: number },
): string {
  if (!isFiniteNumber(amount)) return '—'
  const digits = opts?.fractionDigits ?? CURRENCY_FRACTION_DIGITS[currency] ?? 2
  return numberFormatter(locale(opts), {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount)
}

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** تاريخ فقط: ٢٨ تشرين الثاني ٢٠٢٦ */
export function formatDate(value: string | number | Date | null | undefined, opts?: FormatOptions): string {
  const d = toDate(value)
  if (!d) return '—'
  return dateFormatter(locale(opts), { year: 'numeric', month: 'long', day: 'numeric' }).format(d)
}

/** تاريخ ووقت */
export function formatDateTime(value: string | number | Date | null | undefined, opts?: FormatOptions): string {
  const d = toDate(value)
  if (!d) return '—'
  return dateFormatter(locale(opts), {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(d)
}
