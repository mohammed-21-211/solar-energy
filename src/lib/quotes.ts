// ======================================================
// عروض الأسعار (المرحلة 5) — منطق خالص بلا React (قابل للاختبار منفرداً)
//
// ⚠️ حساب المجاميع هنا للمعاينة الفورية في النموذج فقط. المرجع الملزِم هو
// الدالة save_quote في القاعدة (الترحيل 8)، وتطابقان بالمعادلة نفسها:
//   • سطر البند = تقريب(كمية × سعر الوحدة)
//   • الخصم نسبة أو مبلغ (لا يتجاوز المجموع) ثم الضريبة على الباقي
//   • التقريب: الليرة بلا كسور، والدولار منزلتان، نصف بعيداً عن الصفر
//   • التكلفة تُحوَّل بسعر الصرف المثبَّت في العرض: دولار→ليرة ضرباً، ليرة→دولار قسمةً
// سعر الصرف = عدد الليرات في الدولار الواحد. لا سعر صرف مكتوب في الكود: يدخله المدير لكل عرض.
// ======================================================

import { normalizeArabic } from './text'
import type { BadgeTone } from './status'
import type {
  DiscountType, Product, Quote, QuoteCurrency, QuoteItem, QuoteSettings, QuoteStatus,
} from '../types'

// ------------------------------------------------------
// العملات والتقريب والتحويل
// ------------------------------------------------------
export const QUOTE_CURRENCIES: Record<QuoteCurrency, { label: string; symbol: string }> = {
  SYP: { label: 'ليرة سورية', symbol: 'ل.س' },
  USD: { label: 'دولار أمريكي', symbol: '$' },
}

export const CURRENCY_LIST = Object.keys(QUOTE_CURRENCIES) as QuoteCurrency[]

/** خانات الكسور: الليرة بلا كسور، والدولار منزلتان (مطابق لـ round(x, scale) في القاعدة) */
export function currencyScale(currency: QuoteCurrency): number {
  return currency === 'SYP' ? 0 : 2
}

/** تقريب نصف بعيداً عن الصفر كما يفعل numeric في PostgreSQL */
export function roundHalfAway(value: number, scale: number): number {
  const factor = 10 ** scale
  const sign = value < 0 ? -1 : 1
  // 1e-9: يعالج أخطاء الفاصلة العائمة مثل 1.005 × 100 = 100.49999…
  return (sign * Math.round(Math.abs(value) * factor + 1e-9)) / factor
}

/** تحويل مبلغ بين الليرة والدولار بسعر الصرف المثبَّت (ليرات لكل دولار) */
export function convertAmount(amount: number, from: QuoteCurrency, to: QuoteCurrency, rate: number): number {
  if (from === to) return amount
  return from === 'USD' ? amount * rate : amount / rate
}

/** العملة الأخرى (للمعادل المعروض في العرض) */
export function otherCurrency(currency: QuoteCurrency): QuoteCurrency {
  return currency === 'SYP' ? 'USD' : 'SYP'
}

// ------------------------------------------------------
// الحالات
// ------------------------------------------------------
export type QuoteDisplayStatus = QuoteStatus | 'expired'

export const QUOTE_STATUS_META: Record<QuoteDisplayStatus, { label: string; tone: BadgeTone }> = {
  draft:    { label: 'مسودة',  tone: 'neutral' },
  sent:     { label: 'مُرسل',  tone: 'info' },
  accepted: { label: 'مقبول',  tone: 'success' },
  rejected: { label: 'مرفوض',  tone: 'danger' },
  expired:  { label: 'منتهي',  tone: 'warning' },
}

export const QUOTE_STATUSES: QuoteStatus[] = ['draft', 'sent', 'accepted', 'rejected']

/** تاريخ اليوم بصيغة YYYY-MM-DD بالتوقيت المحلي */
export function todayISO(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** يضيف أياماً إلى تاريخ YYYY-MM-DD ويعيد YYYY-MM-DD (بلا انزياح توقيت) */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return todayISO(new Date(y, m - 1, d + days))
}

/** «مُرسل» انتهت صلاحيته يُعرض «منتهي»؛ الحالة المخزّنة لا تتغير */
export function effectiveStatus(q: Pick<Quote, 'status' | 'valid_until'>, today: string = todayISO()): QuoteDisplayStatus {
  if (q.status === 'sent' && q.valid_until && q.valid_until < today) return 'expired'
  return q.status
}

/** الانتقالات المسموحة (تطابق set_quote_status في القاعدة) */
export function allowedTransitions(status: QuoteStatus): QuoteStatus[] {
  if (status === 'draft') return ['sent']
  if (status === 'sent') return ['accepted', 'rejected']
  return []
}

/** المسودة وحدها قابلة للتعديل والحذف */
export function isEditable(status: QuoteStatus): boolean {
  return status === 'draft'
}

/** أيام متبقية لانتهاء الصلاحية (سالب = منتهٍ)؛ null بلا تاريخ */
export function daysUntilExpiry(validUntil: string | null, today: string = todayISO()): number | null {
  if (!validUntil) return null
  const a = new Date(`${today}T00:00:00`).getTime()
  const b = new Date(`${validUntil}T00:00:00`).getTime()
  return Math.round((b - a) / 86_400_000)
}

// ------------------------------------------------------
// حساب المجاميع (معاينة؛ المرجع save_quote في القاعدة)
// ------------------------------------------------------
export interface TotalsItem {
  quantity: number
  unit_price: number
  unit_cost: number | null
  cost_currency: QuoteCurrency
}

export interface TotalsInput {
  items: TotalsItem[]
  currency: QuoteCurrency
  exchangeRate: number | null
  discountType: DiscountType
  discountValue: number
  taxRate: number
}

export interface QuoteTotals {
  lineTotals: number[]
  subtotal: number
  discount: number
  taxable: number
  tax: number
  total: number
  /** مجموع التكلفة بعملة العرض للبنود المعروفة التكلفة؛ null إن لم يُعرف أي بند */
  costTotal: number | null
  uncostedItems: number
  /** الربح قبل الضريبة = الصافي بعد الخصم − التكلفة؛ null بلا تكاليف */
  profit: number | null
  /** هامش الربح من الصافي بعد الخصم (كسر عشري)؛ null إن تعذّر */
  margin: number | null
  /** ناقص: يلزم سعر صرف ولم يُدخل (عرض بالدولار أو تكلفة بعملة مختلفة) */
  rateMissing: boolean
  /** الخصم المطلوب أكبر من المجموع (يرفضه الخادم) */
  discountExceeds: boolean
}

export function computeQuoteTotals(input: TotalsInput): QuoteTotals {
  const { currency, exchangeRate, discountType, discountValue, taxRate } = input
  const scale = currencyScale(currency)
  const rate = exchangeRate && exchangeRate > 0 ? exchangeRate : null
  let rateMissing = currency === 'USD' && rate === null

  const lineTotals = input.items.map(i => roundHalfAway(i.quantity * i.unit_price, scale))
  const subtotal = lineTotals.reduce((a, b) => a + b, 0)

  let costSum = 0
  let costed = 0
  let uncosted = 0
  for (const item of input.items) {
    if (item.unit_cost === null) { uncosted++; continue }
    let unitCost = item.unit_cost
    if (item.cost_currency !== currency) {
      if (rate === null) { rateMissing = true; continue }
      unitCost = convertAmount(unitCost, item.cost_currency, currency, rate)
    }
    costSum += item.quantity * unitCost
    costed++
  }

  let discount = 0
  if (discountType === 'percent') discount = roundHalfAway((subtotal * discountValue) / 100, scale)
  else if (discountType === 'amount') discount = roundHalfAway(discountValue, scale)
  const discountExceeds = discount > subtotal

  const taxable = subtotal - discount
  const tax = roundHalfAway((taxable * taxRate) / 100, scale)
  const total = taxable + tax

  const costTotal = costed > 0 ? roundHalfAway(costSum, scale) : null
  const profit = costTotal === null ? null : taxable - costTotal
  const margin = profit === null || taxable <= 0 ? null : profit / taxable

  return { lineTotals, subtotal, discount, taxable, tax, total, costTotal, uncostedItems: uncosted, profit, margin, rateMissing, discountExceeds }
}

/** المعادل بالعملة الأخرى للعرض (للعرض والـ PDF)؛ null بلا سعر صرف */
export function equivalentTotal(total: number, currency: QuoteCurrency, rate: number | null): { currency: QuoteCurrency; amount: number } | null {
  if (!rate || rate <= 0) return null
  const to = otherCurrency(currency)
  return { currency: to, amount: roundHalfAway(convertAmount(total, currency, to, rate), currencyScale(to)) }
}

// ------------------------------------------------------
// إدخال الأرقام (يقبل الأرقام الهندية والفاصلة العربية)
// ------------------------------------------------------
/** نص ⇒ رقم؛ NaN إن لم يكن رقماً صالحاً. الفارغ = NaN أيضاً (يقرّر المستدعي معناه) */
export function parseDecimal(raw: string): number {
  const latin = raw
    .replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.')
    .replace(/[٬,\s]/g, '')
  if (latin === '' || !/^-?\d*\.?\d+$/.test(latin)) return NaN
  return Number(latin)
}

// ------------------------------------------------------
// النموذج
// ------------------------------------------------------
export interface QuoteItemForm {
  /** مفتاح ثابت للواجهة (لا يُحفظ) */
  key: string
  product_id: string | null
  name: string
  description: string
  unit: string
  quantity: string
  unit_price: string
  unit_cost: string
  cost_currency: QuoteCurrency
}

export interface QuoteForm {
  customer_id: string
  lead_id: string
  recipient_name: string
  recipient_phone: string
  recipient_email: string
  recipient_address: string
  title: string
  currency: QuoteCurrency
  exchange_rate: string
  issue_date: string
  valid_until: string
  discount_type: DiscountType
  discount_value: string
  tax_rate: string
  notes: string
  terms: string
  items: QuoteItemForm[]
}

let keyCounter = 0
export function newItemKey(): string {
  keyCounter += 1
  return `item-${Date.now().toString(36)}-${keyCounter}`
}

export function emptyItem(currency: QuoteCurrency = 'SYP'): QuoteItemForm {
  return {
    key: newItemKey(), product_id: null, name: '', description: '', unit: 'قطعة',
    quantity: '1', unit_price: '', unit_cost: '', cost_currency: currency,
  }
}

/** نموذج جديد بافتراضيات إعدادات العروض (الصلاحية والضريبة والشروط) */
export function emptyQuoteForm(settings: Partial<QuoteSettings> | null | undefined, today: string = todayISO()): QuoteForm {
  const validity = settings?.validity_days ?? 15
  return {
    customer_id: '', lead_id: '', recipient_name: '', recipient_phone: '', recipient_email: '', recipient_address: '',
    title: '', currency: 'SYP', exchange_rate: '', issue_date: today, valid_until: addDays(today, validity),
    discount_type: 'none', discount_value: '', tax_rate: String(settings?.tax_rate ?? 0),
    notes: settings?.default_notes ?? '', terms: settings?.default_terms ?? '',
    items: [emptyItem()],
  }
}

/** عرض محفوظ ⇒ نموذج (للتعديل) */
export function quoteToForm(quote: Quote, items: QuoteItem[]): QuoteForm {
  return {
    customer_id: quote.customer_id ?? '', lead_id: quote.lead_id ?? '',
    recipient_name: quote.recipient_name, recipient_phone: quote.recipient_phone,
    recipient_email: quote.recipient_email, recipient_address: quote.recipient_address,
    title: quote.title, currency: quote.currency,
    exchange_rate: quote.exchange_rate === null ? '' : String(quote.exchange_rate),
    issue_date: quote.issue_date, valid_until: quote.valid_until ?? '',
    discount_type: quote.discount_type, discount_value: quote.discount_type === 'none' ? '' : String(quote.discount_value),
    tax_rate: String(quote.tax_rate), notes: quote.notes, terms: quote.terms,
    items: [...items].sort((a, b) => a.position - b.position).map(i => ({
      key: newItemKey(), product_id: i.product_id, name: i.name, description: i.description, unit: i.unit,
      quantity: String(i.quantity), unit_price: String(i.unit_price),
      unit_cost: i.unit_cost === null ? '' : String(i.unit_cost), cost_currency: i.cost_currency,
    })),
  }
}

/** نسخة جديدة من عرض (مراجعة): مسودة بتاريخ اليوم وصلاحية جديدة؛ سعر الصرف يُترك ليُراجَع */
export function duplicateForm(
  quote: Quote, items: QuoteItem[], settings: Partial<QuoteSettings> | null | undefined, today: string = todayISO(),
): QuoteForm {
  const form = quoteToForm(quote, items)
  return {
    ...form,
    issue_date: today,
    valid_until: addDays(today, settings?.validity_days ?? 15),
    exchange_rate: '',
  }
}

/** بند من منتج الكتالوج: السعر بالليرة يُحوَّل لعملة العرض، والتكلفة تؤخذ بعملتها الأصلية */
export function itemFromProduct(
  product: Pick<Product, 'id' | 'name' | 'price' | 'model' | 'warranty_months'>,
  cost: { purchase_price: number | null; cost_currency: string } | undefined,
  currency: QuoteCurrency,
  rate: number | null,
): QuoteItemForm {
  const scale = currencyScale(currency)
  // أسعار المنتجات مخزّنة بالليرة السورية
  const price = currency === 'SYP' ? product.price : rate && rate > 0 ? roundHalfAway(product.price / rate, scale) : NaN
  const costCurrency: QuoteCurrency = cost?.cost_currency === 'USD' ? 'USD' : 'SYP'
  const details = [product.model, product.warranty_months ? `ضمان ${product.warranty_months} شهراً` : '']
    .filter(Boolean).join(' — ')
  return {
    key: newItemKey(), product_id: product.id, name: product.name, description: details, unit: 'قطعة',
    quantity: '1', unit_price: Number.isFinite(price) ? String(price) : '',
    unit_cost: cost?.purchase_price != null ? String(cost.purchase_price) : '', cost_currency: costCurrency,
  }
}

export interface ParsedForm extends TotalsInput {
  /** إدخالات غير صالحة (NaN) في البنود */
  invalidItems: boolean
}

/** يحوّل نص النموذج إلى مدخلات الحساب (الفارغ ⇒ 0، وغير الصالح يُعلَّم) */
export function parseForm(form: QuoteForm): ParsedForm {
  let invalidItems = false
  const items: TotalsItem[] = form.items.map(i => {
    const quantity = parseDecimal(i.quantity)
    const unitPrice = parseDecimal(i.unit_price)
    const costRaw = i.unit_cost.trim()
    const unitCost = costRaw === '' ? null : parseDecimal(costRaw)
    if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice) || (unitCost !== null && !Number.isFinite(unitCost))) invalidItems = true
    return {
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unit_price: Number.isFinite(unitPrice) ? unitPrice : 0,
      unit_cost: unitCost !== null && Number.isFinite(unitCost) ? unitCost : null,
      cost_currency: i.cost_currency,
    }
  })
  const rate = parseDecimal(form.exchange_rate)
  const discountValue = form.discount_type === 'none' ? 0 : parseDecimal(form.discount_value)
  const taxRate = parseDecimal(form.tax_rate.trim() === '' ? '0' : form.tax_rate)
  return {
    items,
    currency: form.currency,
    exchangeRate: Number.isFinite(rate) ? rate : null,
    discountType: form.discount_type,
    discountValue: Number.isFinite(discountValue) ? discountValue : 0,
    taxRate: Number.isFinite(taxRate) ? taxRate : 0,
    invalidItems,
  }
}

export type QuoteErrors = Partial<Record<Exclude<keyof QuoteForm, 'items'> | 'items', string>> & {
  /** خطأ لكل بند بمفتاحه */
  itemErrors?: Record<string, string>
}

export function validateQuote(form: QuoteForm): QuoteErrors {
  const e: QuoteErrors = {}
  if (form.recipient_name.trim().length < 2) e.recipient_name = 'أدخل اسم المستلم'
  if (form.recipient_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.recipient_email.trim())) {
    e.recipient_email = 'بريد إلكتروني غير صالح'
  }

  if (!form.issue_date) e.issue_date = 'حدّد تاريخ العرض'
  if (form.issue_date && form.valid_until && form.valid_until < form.issue_date) {
    e.valid_until = 'تاريخ الصلاحية قبل تاريخ العرض'
  }

  const parsed = parseForm(form)
  const named = form.items.filter(i => i.name.trim() !== '')
  if (named.length === 0) e.items = 'أضف بنداً واحداً على الأقل'

  const itemErrors: Record<string, string> = {}
  for (const item of form.items) {
    const touched = item.name.trim() !== '' || item.unit_price.trim() !== ''
    if (!touched && form.items.length > 1) continue // سطر فارغ يُتجاهل عند الحفظ
    const q = parseDecimal(item.quantity)
    const p = parseDecimal(item.unit_price)
    const c = item.unit_cost.trim() === '' ? 0 : parseDecimal(item.unit_cost)
    if (item.name.trim() === '') itemErrors[item.key] = 'اسم البند مطلوب'
    else if (!Number.isFinite(q) || q <= 0) itemErrors[item.key] = 'الكمية أكبر من صفر'
    else if (!Number.isFinite(p) || p < 0) itemErrors[item.key] = 'سعر الوحدة رقم صالح'
    else if (!Number.isFinite(c) || c < 0) itemErrors[item.key] = 'التكلفة رقم صالح'
  }
  if (Object.keys(itemErrors).length) e.itemErrors = itemErrors

  const rawRate = form.exchange_rate.trim()
  const rate = parseDecimal(rawRate)
  if (rawRate && (!Number.isFinite(rate) || rate <= 0)) e.exchange_rate = 'سعر الصرف رقم أكبر من صفر'

  const totals = computeQuoteTotals(parsed)
  if (!e.exchange_rate && totals.rateMissing) {
    e.exchange_rate = form.currency === 'USD'
      ? 'أدخل سعر صرف الدولار لعرض بالدولار'
      : 'أدخل سعر الصرف: بعض التكاليف بعملة مختلفة عن عملة العرض'
  }

  if (form.discount_type !== 'none') {
    const v = parseDecimal(form.discount_value)
    if (!Number.isFinite(v) || v < 0) e.discount_value = 'قيمة الخصم رقم صالح'
    else if (form.discount_type === 'percent' && v > 100) e.discount_value = 'النسبة لا تتجاوز 100%'
    else if (totals.discountExceeds) e.discount_value = 'الخصم أكبر من مجموع البنود'
  }

  const tax = parseDecimal(form.tax_rate.trim() === '' ? '0' : form.tax_rate)
  if (!Number.isFinite(tax) || tax < 0 || tax > 100) e.tax_rate = 'نسبة الضريبة بين 0 و100'
  return e
}

export function hasQuoteErrors(e: QuoteErrors): boolean {
  return Object.keys(e).length > 0
}

/** حمولة save_quote (البنود الفارغة تُهمل، والأرقام بصيغة لاتينية) */
export function formToPayload(form: QuoteForm): Record<string, unknown> {
  const rate = parseDecimal(form.exchange_rate)
  const discountValue = form.discount_type === 'none' ? 0 : parseDecimal(form.discount_value)
  const tax = parseDecimal(form.tax_rate.trim() === '' ? '0' : form.tax_rate)
  return {
    customer_id: form.customer_id || null,
    lead_id: form.lead_id || null,
    recipient_name: form.recipient_name.trim(),
    recipient_phone: form.recipient_phone.trim(),
    recipient_email: form.recipient_email.trim(),
    recipient_address: form.recipient_address.trim(),
    title: form.title.trim(),
    currency: form.currency,
    exchange_rate: Number.isFinite(rate) ? rate : null,
    issue_date: form.issue_date,
    valid_until: form.valid_until || null,
    discount_type: form.discount_type,
    discount_value: Number.isFinite(discountValue) ? discountValue : 0,
    tax_rate: Number.isFinite(tax) ? tax : 0,
    notes: form.notes.trim(),
    terms: form.terms.trim(),
    items: form.items
      .filter(i => i.name.trim() !== '')
      .map(i => ({
        product_id: i.product_id,
        name: i.name.trim(),
        description: i.description.trim(),
        unit: i.unit.trim() || 'قطعة',
        quantity: parseDecimal(i.quantity),
        unit_price: parseDecimal(i.unit_price),
        unit_cost: i.unit_cost.trim() === '' ? null : parseDecimal(i.unit_cost),
        cost_currency: i.cost_currency,
      })),
  }
}

// ------------------------------------------------------
// القوائم والبحث والملخصات
// ------------------------------------------------------
export function quoteSearchText(q: Pick<Quote, 'quote_number' | 'recipient_name' | 'recipient_phone' | 'title'>): string {
  return normalizeArabic(`${q.quote_number} ${q.recipient_name} ${q.recipient_phone} ${q.title}`)
}

export interface QuotesSummary {
  counts: Record<QuoteDisplayStatus, number>
  /** قيمة المعروض الساري (مُرسل غير منتهٍ) لكل عملة — لا تُجمع عملات مختلفة معاً */
  pendingValue: Record<string, number>
  acceptedValue: Record<string, number>
  /** نسبة القبول بين العروض المردود عليها (مقبول ÷ مقبول+مرفوض)؛ null بلا ردود */
  acceptanceRate: number | null
}

export function summarizeQuotes(quotes: Quote[], today: string = todayISO()): QuotesSummary {
  const counts: Record<QuoteDisplayStatus, number> = { draft: 0, sent: 0, accepted: 0, rejected: 0, expired: 0 }
  const pendingValue: Record<string, number> = {}
  const acceptedValue: Record<string, number> = {}
  for (const q of quotes) {
    const status = effectiveStatus(q, today)
    counts[status]++
    if (status === 'sent') pendingValue[q.currency] = (pendingValue[q.currency] ?? 0) + q.total
    if (status === 'accepted') acceptedValue[q.currency] = (acceptedValue[q.currency] ?? 0) + q.total
  }
  const answered = counts.accepted + counts.rejected
  return { counts, pendingValue, acceptedValue, acceptanceRate: answered > 0 ? counts.accepted / answered : null }
}

// ------------------------------------------------------
// أعمدة العروض المقروءة مباشرة (المرحلة 10): أعمدة التكلفة محجوبة في القاعدة (صلاحيات أعمدة)
// وتُجلب عبر get_quote_costs لمن يملك صلاحية costs فقط. لذلك لا select('*') على العروض.
// ------------------------------------------------------
export const QUOTE_PUBLIC_COLUMNS = [
  'id', 'organization_id', 'quote_number', 'title', 'status', 'customer_id', 'lead_id',
  'recipient_name', 'recipient_phone', 'recipient_email', 'recipient_address',
  'currency', 'exchange_rate', 'issue_date', 'valid_until', 'issued_at', 'responded_at',
  'discount_type', 'discount_value', 'tax_rate', 'subtotal', 'discount_amount', 'tax_amount', 'total',
  'notes', 'terms', 'source_quote_id', 'created_by', 'created_at', 'updated_at',
].join(',')

export const QUOTE_ITEM_PUBLIC_COLUMNS = [
  'id', 'organization_id', 'quote_id', 'position', 'product_id', 'name', 'description', 'unit',
  'quantity', 'unit_price', 'line_total',
].join(',')

export interface QuoteCosts {
  cost_total: number | null
  uncosted_items: number
  items: { id: string; unit_cost: number | null; cost_currency: QuoteCurrency }[]
}

/** يقرأ ناتج get_quote_costs بأمان (لا نثق بالشكل). null = غير متاح */
export function parseQuoteCosts(raw: unknown): QuoteCosts | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { cost_total?: unknown; uncosted_items?: unknown; items?: unknown }
  const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
  const items = Array.isArray(r.items)
    ? r.items.flatMap(i => {
        const it = i as { id?: unknown; unit_cost?: unknown; cost_currency?: unknown }
        return typeof it.id === 'string'
          ? [{ id: it.id, unit_cost: num(it.unit_cost), cost_currency: (it.cost_currency === 'USD' ? 'USD' : 'SYP') as QuoteCurrency }]
          : []
      })
    : []
  return { cost_total: num(r.cost_total), uncosted_items: num(r.uncosted_items) ?? 0, items }
}

/** يدمج التكلفة (إن وُجدت) في العرض وبنوده؛ بدونها تبقى التكلفة فارغة (لا تُختلق أرقام) */
export function mergeQuoteCosts(
  quote: Quote | null, items: QuoteItem[], costs: QuoteCosts | null,
): { quote: Quote | null; items: QuoteItem[] } {
  const byId = new Map((costs?.items ?? []).map(i => [i.id, i]))
  return {
    quote: quote ? { ...quote, cost_total: costs?.cost_total ?? null, uncosted_items: costs?.uncosted_items ?? 0 } : null,
    items: items.map(i => {
      const c = byId.get(i.id)
      return { ...i, unit_cost: c?.unit_cost ?? null, cost_currency: c?.cost_currency ?? 'SYP' }
    }),
  }
}

/** آخر سعر صرف استُخدم في عروض المؤسسة (اقتراح فقط — يراجعه المدير ولا يُفرض) */
export function lastUsedRate(quotes: Pick<Quote, 'exchange_rate' | 'created_at'>[]): number | null {
  let best: { rate: number; at: string } | null = null
  for (const q of quotes) {
    if (q.exchange_rate && (!best || q.created_at > best.at)) best = { rate: q.exchange_rate, at: q.created_at }
  }
  return best ? best.rate : null
}

// ------------------------------------------------------
// أخطاء القاعدة بالعربية
// ------------------------------------------------------
export function quoteErrorMessage(raw: string | null | undefined): string {
  const m = raw ?? ''
  if (/QUOTE_LOCKED/.test(m)) return 'العرض صادر ولا يمكن تعديله. انسخه كمسودة جديدة لإجراء تغيير'
  if (/INVALID_TRANSITION/.test(m)) return 'هذا الانتقال غير مسموح لحالة العرض الحالية'
  if (/RATE_REQUIRED|quotes_usd_needs_rate/.test(m)) return 'أدخل سعر صرف الدولار'
  if (/QUOTE_NEEDS_ITEMS/.test(m)) return 'أضف بنداً واحداً على الأقل'
  if (/RECIPIENT_REQUIRED|quotes_recipient_not_blank/.test(m)) return 'أدخل اسم المستلم'
  if (/DISCOUNT_EXCEEDS_SUBTOTAL/.test(m)) return 'الخصم أكبر من مجموع البنود'
  if (/INVALID_QUANTITY/.test(m)) return 'الكمية يجب أن تكون أكبر من صفر'
  if (/INVALID_PRICE/.test(m)) return 'سعر الوحدة غير صالح'
  if (/CUSTOMER_NOT_FOUND/.test(m)) return 'العميل غير موجود'
  if (/LEAD_NOT_FOUND/.test(m)) return 'العميل المحتمل غير موجود'
  if (/PRODUCT_NOT_FOUND/.test(m)) return 'أحد المنتجات غير موجود'
  if (/QUOTE_NOT_FOUND/.test(m)) return 'العرض غير موجود'
  if (/quote_settings_prefix_format/.test(m)) return 'بادئة الترقيم أحرف أو أرقام لاتينية فقط (حتى 8)'
  if (/quote_settings_validity_range/.test(m)) return 'مدة الصلاحية بين 1 و365 يوماً'
  if (/quote_settings_tax_range|quotes_tax_range/.test(m)) return 'نسبة الضريبة بين 0 و100'
  if (/NOT_AUTHORIZED|row-level security|permission denied/i.test(m)) return 'لا تملك صلاحية تنفيذ هذا الإجراء'
  if (!m) return 'تعذّر تنفيذ العملية'
  return m
}
