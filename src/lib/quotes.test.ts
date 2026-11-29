import { describe, expect, it } from 'vitest'
import {
  addDays, allowedTransitions, computeQuoteTotals, convertAmount, currencyScale, daysUntilExpiry,
  duplicateForm, effectiveStatus, emptyItem, emptyQuoteForm, equivalentTotal, formToPayload,
  hasQuoteErrors, itemFromProduct, lastUsedRate, parseDecimal, parseForm, quoteErrorMessage,
  quoteToForm, roundHalfAway, summarizeQuotes, validateQuote, type QuoteForm,
} from './quotes'
import type { Quote, QuoteItem } from '../types'

const baseQuote = (over: Partial<Quote> = {}): Quote => ({
  id: 'q1', organization_id: 'o', quote_number: 'Q-2026-0001', title: '', status: 'draft',
  customer_id: null, lead_id: null, recipient_name: 'مصنع الأمل', recipient_phone: '0911', recipient_email: '',
  recipient_address: '', currency: 'SYP', exchange_rate: null, issue_date: '2026-11-29', valid_until: '2026-12-14',
  issued_at: null, responded_at: null, discount_type: 'none', discount_value: 0, tax_rate: 0,
  subtotal: 0, discount_amount: 0, tax_amount: 0, total: 0, cost_total: null, uncosted_items: 0,
  notes: '', terms: '', source_quote_id: null, created_by: null, created_at: '2026-11-29T10:00:00Z',
  updated_at: '2026-11-29T10:00:00Z', ...over,
})

describe('التقريب والتحويل', () => {
  it('الليرة بلا كسور والدولار منزلتان', () => {
    expect(currencyScale('SYP')).toBe(0)
    expect(currencyScale('USD')).toBe(2)
  })

  it('التقريب نصف بعيداً عن الصفر مثل PostgreSQL', () => {
    expect(roundHalfAway(499999.5, 0)).toBe(500000)
    expect(roundHalfAway(2.5, 0)).toBe(3)
    expect(roundHalfAway(-2.5, 0)).toBe(-3)
    expect(roundHalfAway(1.005, 2)).toBe(1.01) // خطأ الفاصلة العائمة المعروف
    expect(roundHalfAway(10, 2)).toBe(10)
  })

  it('تحويل العملة: دولار⇒ليرة ضرب، ليرة⇒دولار قسمة، ونفس العملة بلا تغيير', () => {
    expect(convertAmount(50, 'USD', 'SYP', 14000)).toBe(700000)
    expect(convertAmount(700000, 'SYP', 'USD', 14000)).toBe(50)
    expect(convertAmount(123, 'SYP', 'SYP', 14000)).toBe(123)
  })
})

describe('حساب المجاميع — نفس حالات اختبار القاعدة (save_quote)', () => {
  it('ليرة: بنود، خصم 10%، ضريبة 5%، تكلفة بالدولار وبند بلا تكلفة', () => {
    const t = computeQuoteTotals({
      currency: 'SYP', exchangeRate: 14000, discountType: 'percent', discountValue: 10, taxRate: 5,
      items: [
        { quantity: 2, unit_price: 1000000, unit_cost: 50, cost_currency: 'USD' },
        { quantity: 1.5, unit_price: 333333, unit_cost: null, cost_currency: 'SYP' },
      ],
    })
    expect(t.lineTotals).toEqual([2000000, 500000])
    expect(t.subtotal).toBe(2500000)
    expect(t.discount).toBe(250000)
    expect(t.tax).toBe(112500)
    expect(t.total).toBe(2362500)
    expect(t.costTotal).toBe(1400000)
    expect(t.uncostedItems).toBe(1)
    expect(t.rateMissing).toBe(false)
  })

  it('دولار: خصم مبلغ وتكلفة بالليرة تُقسَم على سعر الصرف', () => {
    const t = computeQuoteTotals({
      currency: 'USD', exchangeRate: 14000, discountType: 'amount', discountValue: 1.5, taxRate: 0,
      items: [{ quantity: 3, unit_price: 100.5, unit_cost: 700000, cost_currency: 'SYP' }],
    })
    expect(t.subtotal).toBe(301.5)
    expect(t.discount).toBe(1.5)
    expect(t.total).toBe(300)
    expect(t.costTotal).toBe(150)
    expect(t.profit).toBe(150)
    expect(t.margin).toBeCloseTo(0.5)
  })

  it('الربح قبل الضريبة ويحتسب الخصم: ضريبة المبيعات ليست ربحاً', () => {
    const t = computeQuoteTotals({
      currency: 'SYP', exchangeRate: null, discountType: 'amount', discountValue: 100, taxRate: 10,
      items: [{ quantity: 1, unit_price: 1000, unit_cost: 600, cost_currency: 'SYP' }],
    })
    expect(t.total).toBe(990) // (1000−100) + 90
    expect(t.profit).toBe(300) // 900 − 600
  })

  it('بلا أي تكلفة معروفة: الربح والهامش null (لا يُختلق رقم)', () => {
    const t = computeQuoteTotals({
      currency: 'SYP', exchangeRate: null, discountType: 'none', discountValue: 0, taxRate: 0,
      items: [{ quantity: 1, unit_price: 1000, unit_cost: null, cost_currency: 'SYP' }],
    })
    expect(t.costTotal).toBeNull()
    expect(t.profit).toBeNull()
    expect(t.margin).toBeNull()
    expect(t.uncostedItems).toBe(1)
  })

  it('يعلّم نقص سعر الصرف (عرض بالدولار، أو تكلفة بعملة مختلفة)', () => {
    expect(computeQuoteTotals({
      currency: 'USD', exchangeRate: null, discountType: 'none', discountValue: 0, taxRate: 0,
      items: [{ quantity: 1, unit_price: 10, unit_cost: null, cost_currency: 'SYP' }],
    }).rateMissing).toBe(true)
    expect(computeQuoteTotals({
      currency: 'SYP', exchangeRate: null, discountType: 'none', discountValue: 0, taxRate: 0,
      items: [{ quantity: 1, unit_price: 10, unit_cost: 1, cost_currency: 'USD' }],
    }).rateMissing).toBe(true)
  })

  it('خصم أكبر من المجموع يُعلَّم ولا يُنتج مجموعاً سالباً مقبولاً', () => {
    const t = computeQuoteTotals({
      currency: 'SYP', exchangeRate: null, discountType: 'amount', discountValue: 5000, taxRate: 0,
      items: [{ quantity: 1, unit_price: 1000, unit_cost: null, cost_currency: 'SYP' }],
    })
    expect(t.discountExceeds).toBe(true)
  })

  it('المعادل بالعملة الأخرى يتطلب سعر صرف', () => {
    expect(equivalentTotal(2362500, 'SYP', 14000)).toEqual({ currency: 'USD', amount: 168.75 })
    expect(equivalentTotal(300, 'USD', 14000)).toEqual({ currency: 'SYP', amount: 4200000 })
    expect(equivalentTotal(300, 'USD', null)).toBeNull()
  })
})

describe('الحالات والتواريخ', () => {
  it('«مُرسل» بعد تاريخ الصلاحية يُعرض منتهياً، غير ذلك كما هو', () => {
    expect(effectiveStatus({ status: 'sent', valid_until: '2026-11-01' }, '2026-11-29')).toBe('expired')
    expect(effectiveStatus({ status: 'sent', valid_until: '2026-11-29' }, '2026-11-29')).toBe('sent')
    expect(effectiveStatus({ status: 'accepted', valid_until: '2026-01-01' }, '2026-11-29')).toBe('accepted')
    expect(effectiveStatus({ status: 'draft', valid_until: '2026-01-01' }, '2026-11-29')).toBe('draft')
    expect(effectiveStatus({ status: 'sent', valid_until: null }, '2026-11-29')).toBe('sent')
  })

  it('الانتقالات المسموحة تطابق القاعدة', () => {
    expect(allowedTransitions('draft')).toEqual(['sent'])
    expect(allowedTransitions('sent')).toEqual(['accepted', 'rejected'])
    expect(allowedTransitions('accepted')).toEqual([])
    expect(allowedTransitions('rejected')).toEqual([])
  })

  it('إضافة الأيام عبر الشهور والسنوات', () => {
    expect(addDays('2026-11-29', 15)).toBe('2026-12-14')
    expect(addDays('2026-12-25', 10)).toBe('2027-01-04')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('الأيام المتبقية للصلاحية', () => {
    expect(daysUntilExpiry('2026-12-04', '2026-11-29')).toBe(5)
    expect(daysUntilExpiry('2026-11-28', '2026-11-29')).toBe(-1)
    expect(daysUntilExpiry(null, '2026-11-29')).toBeNull()
  })
})

describe('إدخال الأرقام', () => {
  it('يقبل الهندية والفاصلة العربية وفواصل الآلاف', () => {
    expect(parseDecimal('١٢٣٤')).toBe(1234)
    expect(parseDecimal('١٬٢٣٤٫٥')).toBe(1234.5)
    expect(parseDecimal('1,500,000')).toBe(1500000)
    expect(parseDecimal('0.5')).toBe(0.5)
  })

  it('يرفض غير الأرقام والفارغ', () => {
    expect(parseDecimal('')).toBeNaN()
    expect(parseDecimal('abc')).toBeNaN()
    expect(parseDecimal('1.2.3')).toBeNaN()
    expect(parseDecimal('12abc')).toBeNaN()
  })
})

const validForm = (over: Partial<QuoteForm> = {}): QuoteForm => ({
  ...emptyQuoteForm({ validity_days: 15, tax_rate: 0 }, '2026-11-29'),
  recipient_name: 'مصنع الأمل',
  items: [{ ...emptyItem(), name: 'لوح 550W', quantity: '2', unit_price: '1000000' }],
  ...over,
})

describe('النموذج والتحقق', () => {
  it('النموذج الجديد يأخذ الصلاحية والضريبة والشروط من الإعدادات', () => {
    const f = emptyQuoteForm({ validity_days: 30, tax_rate: 5, default_terms: 'الدفع عند التسليم', default_notes: 'شكراً' }, '2026-11-29')
    expect(f.valid_until).toBe('2026-12-29')
    expect(f.tax_rate).toBe('5')
    expect(f.terms).toBe('الدفع عند التسليم')
    expect(f.notes).toBe('شكراً')
    expect(f.items).toHaveLength(1)
  })

  it('بلا إعدادات: صلاحية 15 يوماً وضريبة صفر', () => {
    const f = emptyQuoteForm(null, '2026-11-29')
    expect(f.valid_until).toBe('2026-12-14')
    expect(f.tax_rate).toBe('0')
  })

  it('نموذج صالح بلا أخطاء', () => {
    expect(hasQuoteErrors(validateQuote(validForm()))).toBe(false)
  })

  it('يطلب اسم المستلم وبنداً واحداً على الأقل', () => {
    const e = validateQuote(validForm({ recipient_name: ' ', items: [emptyItem()] }))
    expect(e.recipient_name).toBeTruthy()
    expect(e.items).toBeTruthy()
  })

  it('خطأ لكل بند بمفتاحه: كمية صفر وسعر غير صالح', () => {
    const a = { ...emptyItem(), name: 'أ', quantity: '0', unit_price: '10' }
    const b = { ...emptyItem(), name: 'ب', quantity: '1', unit_price: 'x' }
    const c = { ...emptyItem(), name: 'ج', quantity: '1', unit_price: '5' }
    const e = validateQuote(validForm({ items: [a, b, c] }))
    expect(e.itemErrors?.[a.key]).toMatch(/الكمية/)
    expect(e.itemErrors?.[b.key]).toMatch(/سعر/)
    expect(e.itemErrors?.[c.key]).toBeUndefined()
  })

  it('السطر الفارغ بجانب بنود صالحة يُتجاهل', () => {
    const e = validateQuote(validForm({ items: [...validForm().items, emptyItem()] }))
    expect(e.itemErrors).toBeUndefined()
  })

  it('عرض بالدولار يتطلب سعر صرف', () => {
    expect(validateQuote(validForm({ currency: 'USD', exchange_rate: '' })).exchange_rate).toMatch(/سعر صرف/)
    expect(validateQuote(validForm({ currency: 'USD', exchange_rate: '14000' })).exchange_rate).toBeUndefined()
  })

  it('تكلفة بعملة مختلفة تتطلب سعر صرف أيضاً', () => {
    const items = [{ ...emptyItem(), name: 'أ', unit_price: '10', unit_cost: '5', cost_currency: 'USD' as const }]
    expect(validateQuote(validForm({ items, exchange_rate: '' })).exchange_rate).toBeTruthy()
    expect(validateQuote(validForm({ items, exchange_rate: '14000' })).exchange_rate).toBeUndefined()
  })

  it('سعر الصرف الصفري أو السالب أو النصي مرفوض', () => {
    for (const bad of ['0', '-5', 'abc']) {
      expect(validateQuote(validForm({ exchange_rate: bad })).exchange_rate).toBeTruthy()
    }
  })

  it('الخصم: نسبة فوق 100 أو مبلغ يتجاوز المجموع مرفوضان', () => {
    expect(validateQuote(validForm({ discount_type: 'percent', discount_value: '150' })).discount_value).toMatch(/100/)
    expect(validateQuote(validForm({ discount_type: 'amount', discount_value: '999999999' })).discount_value).toMatch(/أكبر/)
    expect(validateQuote(validForm({ discount_type: 'percent', discount_value: '10' })).discount_value).toBeUndefined()
  })

  it('الضريبة بين 0 و100 والصلاحية لا تسبق تاريخ العرض', () => {
    expect(validateQuote(validForm({ tax_rate: '101' })).tax_rate).toBeTruthy()
    expect(validateQuote(validForm({ valid_until: '2026-01-01' })).valid_until).toBeTruthy()
  })

  it('بريد المستلم يُتحقق منه إن أُدخل', () => {
    expect(validateQuote(validForm({ recipient_email: 'x' })).recipient_email).toBeTruthy()
    expect(validateQuote(validForm({ recipient_email: 'a@b.co' })).recipient_email).toBeUndefined()
  })

  it('parseForm يعلّم الأرقام غير الصالحة ولا يرمي', () => {
    const p = parseForm(validForm({ items: [{ ...emptyItem(), name: 'أ', quantity: 'x', unit_price: '5' }] }))
    expect(p.invalidItems).toBe(true)
  })
})

describe('الحمولة المرسلة إلى save_quote', () => {
  it('أرقام لاتينية، وبنود فارغة تُهمل، وبلا خصم يعني 0', () => {
    const form = validForm({
      customer_id: 'c1', exchange_rate: '١٤٠٠٠', discount_type: 'none', discount_value: '55',
      items: [
        { ...emptyItem(), name: ' لوح ', quantity: '٢', unit_price: '1,000,000', unit_cost: '50', cost_currency: 'USD' },
        emptyItem(),
      ],
    })
    const p = formToPayload(form) as Record<string, unknown> & { items: Record<string, unknown>[] }
    expect(p.customer_id).toBe('c1')
    expect(p.lead_id).toBeNull()
    expect(p.exchange_rate).toBe(14000)
    expect(p.discount_value).toBe(0)
    expect(p.items).toHaveLength(1)
    expect(p.items[0]).toMatchObject({ name: 'لوح', quantity: 2, unit_price: 1000000, unit_cost: 50, cost_currency: 'USD' })
  })

  it('الحمولة لا تحوي أي مجاميع: الخادم وحده يحسبها', () => {
    const p = formToPayload(validForm())
    for (const key of ['subtotal', 'total', 'tax_amount', 'discount_amount', 'cost_total', 'status', 'quote_number']) {
      expect(p).not.toHaveProperty(key)
    }
  })

  it('تكلفة فارغة ⇒ null وليست صفراً', () => {
    const p = formToPayload(validForm()) as { items: { unit_cost: number | null }[] }
    expect(p.items[0].unit_cost).toBeNull()
  })
})

describe('من منتج ومن عرض محفوظ', () => {
  const product = { id: 'p1', name: 'لوح 550W', price: 1800000, model: 'JKM550', warranty_months: 120 }

  it('بالليرة: السعر كما هو والتكلفة بعملتها', () => {
    const i = itemFromProduct(product, { purchase_price: 90, cost_currency: 'USD' }, 'SYP', null)
    expect(i).toMatchObject({ product_id: 'p1', name: 'لوح 550W', unit_price: '1800000', unit_cost: '90', cost_currency: 'USD' })
    expect(i.description).toBe('JKM550 — ضمان 120 شهراً')
  })

  it('بالدولار: السعر يُقسم على سعر الصرف المثبَّت', () => {
    const i = itemFromProduct(product, undefined, 'USD', 18000)
    expect(i.unit_price).toBe('100')
    expect(i.unit_cost).toBe('')
  })

  it('بالدولار بلا سعر صرف: السعر يُترك فارغاً بدل رقم مختلق', () => {
    expect(itemFromProduct(product, undefined, 'USD', null).unit_price).toBe('')
  })

  it('تعديل عرض محفوظ يعيد النموذج بالترتيب نفسه', () => {
    const items: QuoteItem[] = [
      { id: 'b', organization_id: 'o', quote_id: 'q1', position: 2, product_id: null, name: 'ثاني', description: '', unit: 'قطعة', quantity: 1, unit_price: 5, unit_cost: null, cost_currency: 'SYP', line_total: 5 },
      { id: 'a', organization_id: 'o', quote_id: 'q1', position: 1, product_id: 'p1', name: 'أول', description: 'د', unit: 'متر', quantity: 2.5, unit_price: 10, unit_cost: 4, cost_currency: 'USD', line_total: 25 },
    ]
    const form = quoteToForm(baseQuote({ discount_type: 'percent', discount_value: 10, exchange_rate: 14000 }), items)
    expect(form.items.map(i => i.name)).toEqual(['أول', 'ثاني'])
    expect(form.items[0]).toMatchObject({ quantity: '2.5', unit_cost: '4', cost_currency: 'USD', unit: 'متر' })
    expect(form.discount_value).toBe('10')
    expect(form.exchange_rate).toBe('14000')
  })

  it('نسخ عرض: تاريخ اليوم وصلاحية جديدة وسعر الصرف يُترك للمراجعة', () => {
    const form = duplicateForm(baseQuote({ currency: 'USD', exchange_rate: 14000, issue_date: '2026-01-01' }), [], { validity_days: 10 }, '2026-11-29')
    expect(form.issue_date).toBe('2026-11-29')
    expect(form.valid_until).toBe('2026-12-09')
    expect(form.exchange_rate).toBe('')
    expect(form.recipient_name).toBe('مصنع الأمل')
  })
})

describe('الملخصات', () => {
  const q = (over: Partial<Quote>) => baseQuote({ id: Math.random().toString(), ...over })

  it('يعدّ الحالات ويفصل العملات ويستثني المنتهي من الساري', () => {
    const s = summarizeQuotes([
      q({ status: 'draft' }),
      q({ status: 'sent', total: 100, currency: 'USD', valid_until: '2026-12-30' }),
      q({ status: 'sent', total: 5000, currency: 'SYP', valid_until: '2026-12-30' }),
      q({ status: 'sent', total: 999, currency: 'SYP', valid_until: '2026-10-01' }), // منتهٍ
      q({ status: 'accepted', total: 700, currency: 'SYP' }),
      q({ status: 'rejected' }),
      q({ status: 'rejected' }),
    ], '2026-11-29')
    expect(s.counts).toEqual({ draft: 1, sent: 2, accepted: 1, rejected: 2, expired: 1 })
    expect(s.pendingValue).toEqual({ USD: 100, SYP: 5000 })
    expect(s.acceptedValue).toEqual({ SYP: 700 })
    expect(s.acceptanceRate).toBeCloseTo(1 / 3)
  })

  it('نسبة القبول null قبل أي رد', () => {
    expect(summarizeQuotes([q({ status: 'sent', valid_until: '2027-01-01' })], '2026-11-29').acceptanceRate).toBeNull()
    expect(summarizeQuotes([]).acceptanceRate).toBeNull()
  })

  it('آخر سعر صرف مستخدم: الأحدث إنشاءً وليس الأعلى', () => {
    expect(lastUsedRate([
      { exchange_rate: 14000, created_at: '2026-11-01T00:00:00Z' },
      { exchange_rate: 13500, created_at: '2026-11-20T00:00:00Z' },
      { exchange_rate: null, created_at: '2026-11-28T00:00:00Z' },
    ])).toBe(13500)
    expect(lastUsedRate([])).toBeNull()
  })
})

describe('رسائل الأخطاء', () => {
  it('ترجمة أكواد القاعدة', () => {
    expect(quoteErrorMessage('QUOTE_LOCKED')).toMatch(/انسخه/)
    expect(quoteErrorMessage('RATE_REQUIRED')).toMatch(/سعر صرف/)
    expect(quoteErrorMessage('new row violates row-level security policy')).toMatch(/صلاحية/)
    expect(quoteErrorMessage(null)).toBe('تعذّر تنفيذ العملية')
    expect(quoteErrorMessage('خطأ غريب')).toBe('خطأ غريب')
  })
})
