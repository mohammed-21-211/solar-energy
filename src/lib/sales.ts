// ======================================================
// المبيعات والمدفوعات والمصاريف (المرحلة 6) — منطق خالص بلا React
//
// ⚠️ المرجع الملزِم هو القاعدة (الترحيل 9). ما هنا للعرض والمعاينة والتحقق قبل الإرسال فقط:
//   • الأسعار والمجاميع تُحسب في الخادم (place_order / create_sale)؛ الواجهة لا ترسل مجموعاً.
//   • مبلغ الدفعة بعملة الطلب = المُدخل (نفس العملة) أو تحويل بسعر الصرف المُدخل:
//     دولار→ليرة ضرباً، ليرة→دولار قسمةً (مطابق لـ record_payment).
//   • لا سعر صرف مكتوب في الكود: يدخله المدير في كل دفعة بعملة مختلفة.
// ======================================================

import { convertAmount, currencyScale, parseDecimal, roundHalfAway } from './quotes'
import type { BadgeTone } from './status'
import type {
  Expense, ExpenseCategory, Order, OrderStatus, Payment, PaymentMethod, PaymentStatus, QuoteCurrency,
} from '../types'

// ------------------------------------------------------
// الحالات والتسميات
// ------------------------------------------------------
export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  unpaid:  { label: 'غير مدفوع',   tone: 'danger' },
  partial: { label: 'مدفوع جزئياً', tone: 'warning' },
  paid:    { label: 'مدفوع',       tone: 'success' },
}

export const PAYMENT_METHODS: Record<PaymentMethod, string> = {
  cash: 'نقداً',
  bank_transfer: 'تحويل مصرفي',
  transfer_office: 'حوالة (مكتب صرافة)',
  cheque: 'شيك',
  other: 'أخرى',
}
export const PAYMENT_METHOD_LIST = Object.keys(PAYMENT_METHODS) as PaymentMethod[]

export const EXPENSE_CATEGORIES: Record<ExpenseCategory, string> = {
  rent: 'إيجار',
  salaries: 'رواتب وأجور',
  transport: 'نقل وشحن',
  fuel: 'وقود',
  marketing: 'تسويق وإعلان',
  utilities: 'كهرباء وماء واتصالات',
  maintenance: 'صيانة',
  supplies: 'مستلزمات',
  taxes: 'ضرائب ورسوم',
  materials: 'مواد وتجهيزات',
  labor: 'عمالة وأجور ميدانية',
  subcontract: 'مقاولو الباطن',
  other: 'أخرى',
}
export const EXPENSE_CATEGORY_LIST = Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]

export const CHANNEL_LABELS = { online: 'المتجر', manual: 'بيع مباشر', quote: 'من عرض سعر' } as const

/** الانتقالات المسموحة للمدير (مطابقة لـ set_order_status) */
export function allowedOrderTransitions(status: OrderStatus): OrderStatus[] {
  switch (status) {
    case 'pending': return ['confirmed', 'cancelled']
    case 'confirmed': return ['shipped', 'cancelled']
    case 'shipped': return ['delivered', 'cancelled']
    default: return []
  }
}

// ------------------------------------------------------
// قراءة الطلب (متوافقة مع الطلبات قبل الترحيل 9)
// ------------------------------------------------------
export const orderCurrency = (o: Pick<Order, 'currency'>): QuoteCurrency => o.currency ?? 'SYP'

/** رقم العرض للمستخدم: order_number أو معرّف مختصر للطلبات القديمة */
export function orderLabel(o: Pick<Order, 'id' | 'order_number'>): string {
  return o.order_number || `#${o.id.slice(0, 8).toUpperCase()}`
}

/** الإجمالي بالليرة للتحليلات (الطلبات القديمة كلها بالليرة) */
export function orderTotalSyp(o: Pick<Order, 'total_amount' | 'total_syp'>): number {
  return o.total_syp && o.total_syp > 0 ? o.total_syp : o.total_amount ?? 0
}

export function orderBuyerName(o: Pick<Order, 'customer_name'> & { user?: { full_name: string | null } | null }): string {
  return o.customer_name || o.user?.full_name || 'عميل'
}

export function orderPaid(o: Pick<Order, 'paid_amount'>): number {
  return o.paid_amount ?? 0
}

/** المتبقي بعملة الطلب (لا يقل عن صفر) */
export function orderBalance(o: Pick<Order, 'total_amount' | 'paid_amount' | 'status'>): number {
  if (o.status === 'cancelled') return 0
  return Math.max(0, roundHalfAway((o.total_amount ?? 0) - orderPaid(o), 2))
}

export function paymentStatusOf(o: Pick<Order, 'payment_status' | 'total_amount' | 'paid_amount'>): PaymentStatus {
  if (o.payment_status) return o.payment_status
  const paid = orderPaid(o)
  if (o.total_amount > 0 && paid <= 0) return 'unpaid'
  return paid >= o.total_amount ? 'paid' : 'partial'
}

export function orderSearchText(o: Order & { user?: { full_name: string | null; phone: string | null } | null }): string {
  return [orderLabel(o), orderBuyerName(o), o.user?.phone ?? '', o.phone, o.shipping_address].join(' ')
}

// ------------------------------------------------------
// الدفعات
// ------------------------------------------------------
export interface PaymentForm {
  amount: string
  currency: QuoteCurrency
  exchange_rate: string
  method: PaymentMethod
  paid_on: string
  reference: string
  note: string
}

export function emptyPaymentForm(order: Pick<Order, 'currency'>, today: string): PaymentForm {
  return { amount: '', currency: orderCurrency(order), exchange_rate: '', method: 'cash', paid_on: today, reference: '', note: '' }
}

/** المبلغ المحسوب بعملة الطلب؛ null إن تعذّر (مبلغ غير صالح أو سعر صرف ناقص) */
export function appliedAmount(
  amount: number, paymentCurrency: QuoteCurrency, orderCurrencyCode: QuoteCurrency, rate: number | null,
): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  const scale = currencyScale(orderCurrencyCode)
  if (paymentCurrency === orderCurrencyCode) return roundHalfAway(amount, scale)
  if (!rate || rate <= 0) return null
  return roundHalfAway(convertAmount(amount, paymentCurrency, orderCurrencyCode, rate), scale)
}

export type PaymentErrors = Partial<Record<'amount' | 'exchange_rate' | 'paid_on', string>>

export function validatePayment(form: PaymentForm, order: Pick<Order, 'currency' | 'total_amount' | 'paid_amount' | 'status'>): PaymentErrors {
  const errors: PaymentErrors = {}
  const amount = parseDecimal(form.amount)
  const rate = parseDecimal(form.exchange_rate)
  const target = orderCurrency(order)

  if (!Number.isFinite(amount) || amount <= 0) errors.amount = 'أدخل مبلغاً أكبر من صفر'
  if (form.currency !== target && (!Number.isFinite(rate) || rate <= 0)) {
    errors.exchange_rate = 'أدخل سعر الصرف لتحويل الدفعة إلى عملة الطلب'
  }
  if (!form.paid_on) errors.paid_on = 'اختر تاريخ الدفع'

  if (!errors.amount && !errors.exchange_rate) {
    const applied = appliedAmount(amount, form.currency, target, Number.isFinite(rate) ? rate : null)
    if (applied === null || applied <= 0) errors.amount = 'المبلغ صغير جداً بعد التحويل'
    else if (applied > orderBalance(order)) errors.amount = 'المبلغ أكبر من المتبقي على الطلب'
  }
  return errors
}

export const hasErrors = (e: object) => Object.keys(e).length > 0

export function paymentArgs(orderId: string, form: PaymentForm) {
  const rate = parseDecimal(form.exchange_rate)
  return {
    p_order_id: orderId,
    p_amount: parseDecimal(form.amount),
    p_currency: form.currency,
    p_exchange_rate: Number.isFinite(rate) && rate > 0 ? rate : null,
    p_method: form.method,
    p_paid_on: form.paid_on,
    p_reference: form.reference.trim(),
    p_note: form.note.trim(),
  }
}

/** مجموع الدفعات الفعّالة (غير الملغاة) بعملة الطلب */
export function activePaid(payments: Pick<Payment, 'applied_amount' | 'voided_at'>[]): number {
  return roundHalfAway(payments.filter(p => !p.voided_at).reduce((s, p) => s + p.applied_amount, 0), 2)
}

// ------------------------------------------------------
// المصاريف
// ------------------------------------------------------
export interface ExpenseForm {
  category: ExpenseCategory
  description: string
  amount: string
  currency: QuoteCurrency
  expense_date: string
  payment_method: PaymentMethod
  supplier_id: string
  order_id: string
  /** مشروع التركيب (اختياري) */
  project_id: string
  reference: string
}

export function emptyExpenseForm(today: string): ExpenseForm {
  return {
    category: 'other', description: '', amount: '', currency: 'SYP', expense_date: today,
    payment_method: 'cash', supplier_id: '', order_id: '', project_id: '', reference: '',
  }
}

export function expenseToForm(e: Expense): ExpenseForm {
  return {
    category: e.category, description: e.description, amount: String(e.amount), currency: e.currency,
    expense_date: e.expense_date, payment_method: e.payment_method, supplier_id: e.supplier_id ?? '',
    order_id: e.order_id ?? '', project_id: e.project_id ?? '', reference: e.reference,
  }
}

export type ExpenseErrors = Partial<Record<'description' | 'amount' | 'expense_date', string>>

export function validateExpense(form: ExpenseForm): ExpenseErrors {
  const errors: ExpenseErrors = {}
  if (!form.description.trim()) errors.description = 'أدخل وصف المصروف'
  const amount = parseDecimal(form.amount)
  if (!Number.isFinite(amount) || amount <= 0) errors.amount = 'أدخل مبلغاً أكبر من صفر'
  if (!form.expense_date) errors.expense_date = 'اختر التاريخ'
  return errors
}

export function expensePayload(form: ExpenseForm) {
  return {
    category: form.category,
    description: form.description.trim(),
    amount: parseDecimal(form.amount),
    currency: form.currency,
    expense_date: form.expense_date,
    payment_method: form.payment_method,
    supplier_id: form.supplier_id || null,
    order_id: form.order_id || null,
    // العمود من الترحيل 10: لا يُرسل إلا عند الربط بمشروع (فيعمل تسجيل المصروف قبل تطبيق الترحيل)
    ...(form.project_id ? { project_id: form.project_id } : {}),
    reference: form.reference.trim(),
  }
}

// ------------------------------------------------------
// الملخص المالي — لكل عملة على حدة (لا تُجمع عملات مختلفة ولا سعر صرف في الكود)
// ------------------------------------------------------
export type ByCurrency = Partial<Record<QuoteCurrency, number>>

export interface FinanceSummary {
  /** المقبوض فعلاً في الفترة (دفعات غير ملغاة) بعملة الاستلام */
  collected: ByCurrency
  expenses: ByCurrency
  /** المقبوض − المصاريف لكل عملة */
  net: ByCurrency
  /** المتبقي على الطلبات غير الملغاة بعملة كل طلب (كل الفترات) */
  receivables: ByCurrency
  /** عدد الطلبات التي عليها متبقٍّ */
  unpaidOrders: number
  expensesByCategory: Array<{ category: ExpenseCategory; currency: QuoteCurrency; total: number }>
}

const add = (map: ByCurrency, currency: QuoteCurrency, value: number) => {
  map[currency] = roundHalfAway((map[currency] ?? 0) + value, 2)
}

export function summarizeFinance(input: {
  payments: Pick<Payment, 'amount' | 'currency' | 'voided_at' | 'paid_on'>[]
  expenses: Pick<Expense, 'amount' | 'currency' | 'category' | 'expense_date'>[]
  orders: Pick<Order, 'status' | 'total_amount' | 'paid_amount' | 'currency'>[]
  /** نطاق التاريخ ISO (شاملاً) للمقبوضات والمصاريف؛ المتبقي لا يتأثر به */
  from?: string
  to?: string
}): FinanceSummary {
  const inRange = (d: string) => (!input.from || d >= input.from) && (!input.to || d <= input.to)
  const collected: ByCurrency = {}
  const expenses: ByCurrency = {}
  const receivables: ByCurrency = {}
  const byCat = new Map<string, { category: ExpenseCategory; currency: QuoteCurrency; total: number }>()

  for (const p of input.payments) {
    if (!p.voided_at && inRange(p.paid_on)) add(collected, p.currency, p.amount)
  }
  for (const e of input.expenses) {
    if (!inRange(e.expense_date)) continue
    add(expenses, e.currency, e.amount)
    const key = `${e.category}|${e.currency}`
    const row = byCat.get(key) ?? { category: e.category, currency: e.currency, total: 0 }
    row.total = roundHalfAway(row.total + e.amount, 2)
    byCat.set(key, row)
  }
  let unpaidOrders = 0
  for (const o of input.orders) {
    const balance = orderBalance(o)
    if (balance > 0) {
      add(receivables, orderCurrency(o), balance)
      unpaidOrders++
    }
  }

  const net: ByCurrency = {}
  for (const c of ['SYP', 'USD'] as const) {
    if (collected[c] !== undefined || expenses[c] !== undefined) {
      net[c] = roundHalfAway((collected[c] ?? 0) - (expenses[c] ?? 0), 2)
    }
  }
  return {
    collected, expenses, net, receivables, unpaidOrders,
    expensesByCategory: [...byCat.values()].sort((a, b) => b.total - a.total),
  }
}

// ------------------------------------------------------
// أخطاء القاعدة بالعربية
// ------------------------------------------------------
/** نص خطأ RPC مع التفاصيل (اسم المنتج عند نقص المخزون يأتي في details) */
export function rpcText(error: { message?: string; details?: string | null }): string {
  return [error.message, error.details].filter(Boolean).join(' ')
}

export function salesErrorMessage(raw: string | null | undefined): string {
  const m = raw ?? ''
  if (/INSUFFICIENT_STOCK/.test(m)) {
    // place_order يضع اسم المنتج في التفاصيل («الاسم available=… requested=…»)؛ adjust_stock لا يضعه
    const after = m.replace(/^[\s\S]*?INSUFFICIENT_STOCK/, '').replace(/^\s*(DETAIL:)?\s*/, '')
    const name = after.match(/^(.+?)\s+available=/)?.[1]
    return name ? `المخزون غير كافٍ لـ «${name}»` : 'المخزون غير كافٍ لأحد المنتجات'
  }
  if (/FRACTIONAL_STOCK_QUANTITY/.test(m)) return 'البند المرتبط بمنتج مخزني يجب أن تكون كميته عدداً صحيحاً'
  if (/INVALID_TRANSITION/.test(m)) return 'هذا الانتقال غير مسموح لحالة الطلب الحالية'
  if (/ORDER_HAS_PAYMENTS/.test(m)) return 'على الطلب دفعات فعّالة. ألغِها أولاً (بسبب) ثم ألغِ الطلب'
  if (/ORDER_CANCELLED/.test(m)) return 'الطلب ملغى ولا يقبل دفعات'
  if (/OVERPAYMENT/.test(m)) return 'المبلغ أكبر من المتبقي على الطلب'
  if (/RATE_REQUIRED/.test(m)) return 'أدخل سعر صرف الدولار'
  if (/INVALID_AMOUNT/.test(m)) return 'المبلغ غير صالح'
  if (/ALREADY_VOIDED/.test(m)) return 'هذه الدفعة ملغاة سابقاً'
  if (/VOID_REASON_REQUIRED/.test(m)) return 'اذكر سبب إلغاء الدفعة'
  if (/QUOTE_NOT_ACCEPTED/.test(m)) return 'لا يُحوَّل إلا عرض مقبول'
  if (/QUOTE_ALREADY_CONVERTED/.test(m)) return 'حُوِّل هذا العرض إلى أمر بيع من قبل'
  if (/SALE_NEEDS_ITEMS|ORDER_NEEDS_ITEMS/.test(m)) return 'أضف بنداً واحداً على الأقل'
  if (/RECIPIENT_REQUIRED|orders_has_buyer/.test(m)) return 'أدخل اسم المشتري'
  if (/ITEM_NAME_REQUIRED/.test(m)) return 'لكل بند اسم'
  if (/DISCOUNT_EXCEEDS_SUBTOTAL/.test(m)) return 'الخصم أكبر من مجموع البنود'
  if (/INVALID_QUANTITY/.test(m)) return 'الكمية غير صالحة'
  if (/INVALID_PRICE/.test(m)) return 'سعر الوحدة غير صالح'
  if (/PRODUCT_UNAVAILABLE/.test(m)) return 'أحد المنتجات لم يعد متاحاً للطلب'
  if (/PRODUCT_NOT_FOUND/.test(m)) return 'أحد المنتجات غير موجود'
  if (/CUSTOMER_NOT_FOUND/.test(m)) return 'العميل غير موجود'
  if (/LEAD_NOT_FOUND/.test(m)) return 'العميل المحتمل غير موجود'
  if (/SUPPLIER_NOT_FOUND/.test(m)) return 'المورّد غير موجود'
  if (/QUOTE_NOT_FOUND/.test(m)) return 'العرض غير موجود'
  if (/ORDER_NOT_FOUND/.test(m)) return 'الطلب غير موجود'
  if (/PAYMENT_NOT_FOUND/.test(m)) return 'الدفعة غير موجودة'
  if (/ADDRESS_REQUIRED/.test(m)) return 'أدخل عنوان التوصيل'
  if (/PHONE_REQUIRED/.test(m)) return 'أدخل رقم الهاتف'
  if (/FIELD_TOO_LONG/.test(m)) return 'أحد الحقول أطول من المسموح'
  if (/NOT_AUTHENTICATED/.test(m)) return 'يجب تسجيل الدخول أولاً'
  if (/NOT_AUTHORIZED|row-level security|permission denied/i.test(m)) return 'لا تملك صلاحية تنفيذ هذا الإجراء'
  if (/expenses_amount_positive/.test(m)) return 'المبلغ يجب أن يكون أكبر من صفر'
  if (!m) return 'تعذّر تنفيذ العملية'
  return m
}
