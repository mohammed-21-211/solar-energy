import { describe, expect, it } from 'vitest'
import {
  activePaid, allowedOrderTransitions, appliedAmount, emptyExpenseForm, emptyPaymentForm, expensePayload,
  hasErrors, orderBalance, orderLabel, orderTotalSyp, paymentArgs, paymentStatusOf, salesErrorMessage,
  summarizeFinance, validateExpense, validatePayment,
} from './sales'
import type { Order } from '../types'

const order = (over: Partial<Order> = {}): Order => ({
  id: 'abcdef12-0000-0000-0000-000000000000', user_id: null, status: 'confirmed', total_amount: 2_205_000,
  shipping_address: '', phone: '', items: [], created_at: '2026-11-29T10:00:00Z', updated_at: '', ...over,
})

describe('قراءة الطلب (متوافقة مع الطلبات القديمة)', () => {
  it('رقم العرض: order_number أو معرّف مختصر', () => {
    expect(orderLabel(order({ order_number: 'S-2026-0007' }))).toBe('S-2026-0007')
    expect(orderLabel(order())).toBe('#ABCDEF12')
  })

  it('الإجمالي بالليرة: total_syp إن وُجد وإلا الإجمالي (طلب قديم)', () => {
    expect(orderTotalSyp({ total_amount: 451.5, total_syp: 6_321_000 })).toBe(6_321_000)
    expect(orderTotalSyp({ total_amount: 900_000 })).toBe(900_000)
    expect(orderTotalSyp({ total_amount: 900_000, total_syp: 0 })).toBe(900_000)
  })

  it('المتبقي لا يقل عن صفر ويُصفَّر للملغى', () => {
    expect(orderBalance(order({ paid_amount: 1_000_000 }))).toBe(1_205_000)
    expect(orderBalance(order({ paid_amount: 2_205_000 }))).toBe(0)
    expect(orderBalance(order({ status: 'cancelled', paid_amount: 0 }))).toBe(0)
    expect(orderBalance(order())).toBe(2_205_000)
  })

  it('حالة الدفع: المخزَّنة أولاً ثم المحسوبة', () => {
    expect(paymentStatusOf(order({ payment_status: 'partial' }))).toBe('partial')
    expect(paymentStatusOf(order())).toBe('unpaid')
    expect(paymentStatusOf(order({ paid_amount: 1 }))).toBe('partial')
    expect(paymentStatusOf(order({ paid_amount: 2_205_000 }))).toBe('paid')
  })

  it('الانتقالات المسموحة مطابقة للخادم', () => {
    expect(allowedOrderTransitions('pending')).toEqual(['confirmed', 'cancelled'])
    expect(allowedOrderTransitions('confirmed')).toEqual(['shipped', 'cancelled'])
    expect(allowedOrderTransitions('shipped')).toEqual(['delivered', 'cancelled'])
    expect(allowedOrderTransitions('delivered')).toEqual([])
    expect(allowedOrderTransitions('cancelled')).toEqual([])
  })
})

describe('الدفعات: المبلغ بعملة الطلب (الأرقام نفسها في اختبار القاعدة)', () => {
  it('نفس العملة: بلا تحويل وبتقريب عملة الطلب', () => {
    expect(appliedAmount(1_000_000, 'SYP', 'SYP', null)).toBe(1_000_000)
    expect(appliedAmount(10.005, 'USD', 'USD', null)).toBe(10.01)
  })

  it('دولار على طلب بالليرة: 50$ × 14,000 = 700,000', () => {
    expect(appliedAmount(50, 'USD', 'SYP', 14_000)).toBe(700_000)
  })

  it('ليرة على طلب بالدولار: 3,000,000 ÷ 14,000 = 214.29$', () => {
    expect(appliedAmount(3_000_000, 'SYP', 'USD', 14_000)).toBe(214.29)
  })

  it('بلا سعر صرف أو بمبلغ غير صالح ⇒ null', () => {
    expect(appliedAmount(50, 'USD', 'SYP', null)).toBeNull()
    expect(appliedAmount(0, 'SYP', 'SYP', null)).toBeNull()
    expect(appliedAmount(NaN, 'SYP', 'SYP', null)).toBeNull()
  })

  it('التحقق: مبلغ مطلوب وسعر الصرف عند اختلاف العملة ولا يتجاوز المتبقي', () => {
    const o = order({ paid_amount: 1_000_000 })
    const base = emptyPaymentForm(o, '2026-11-29')
    expect(validatePayment(base, o).amount).toBeTruthy()
    expect(validatePayment({ ...base, amount: '1205000' }, o)).toEqual({})
    expect(validatePayment({ ...base, amount: '1205001' }, o).amount).toMatch(/أكبر من المتبقي/)
    expect(validatePayment({ ...base, amount: '50', currency: 'USD' }, o).exchange_rate).toBeTruthy()
    expect(validatePayment({ ...base, amount: '50', currency: 'USD', exchange_rate: '14000' }, o)).toEqual({})
    expect(validatePayment({ ...base, amount: '100', currency: 'USD', exchange_rate: '14000' }, o).amount).toMatch(/أكبر من المتبقي/)
    expect(validatePayment({ ...base, amount: '١٠٠٠', paid_on: '' }, o).paid_on).toBeTruthy()
    expect(hasErrors({})).toBe(false)
  })

  it('وسائط RPC: أرقام لاتينية وسعر الصرف فارغ عند نفس العملة', () => {
    const o = order()
    const form = { ...emptyPaymentForm(o, '2026-11-29'), amount: '١٬٠٠٠٫٥', reference: ' H-1 ' }
    expect(paymentArgs('o1', form)).toMatchObject({
      p_order_id: 'o1', p_amount: 1000.5, p_currency: 'SYP', p_exchange_rate: null, p_method: 'cash', p_reference: 'H-1',
    })
  })

  it('مجموع الدفعات الفعّالة يستثني الملغاة', () => {
    expect(activePaid([
      { applied_amount: 1_000_000, voided_at: null },
      { applied_amount: 700_000, voided_at: '2026-11-29T00:00:00Z' },
      { applied_amount: 505_000, voided_at: null },
    ])).toBe(1_505_000)
  })
})

describe('المصاريف', () => {
  it('التحقق: وصف ومبلغ وتاريخ', () => {
    const f = emptyExpenseForm('2026-11-29')
    expect(Object.keys(validateExpense(f)).sort()).toEqual(['amount', 'description'])
    expect(validateExpense({ ...f, description: 'وقود', amount: '250000' })).toEqual({})
    expect(validateExpense({ ...f, description: 'وقود', amount: '-5' }).amount).toBeTruthy()
  })

  it('الحمولة: أرقام لاتينية وروابط فارغة ⇒ null', () => {
    const f = { ...emptyExpenseForm('2026-11-29'), category: 'fuel' as const, description: ' وقود ', amount: '٢٥٠٠٠٠' }
    expect(expensePayload(f)).toEqual({
      category: 'fuel', description: 'وقود', amount: 250000, currency: 'SYP', expense_date: '2026-11-29',
      payment_method: 'cash', supplier_id: null, order_id: null, reference: '',
    })
  })
})

describe('مصروف مرتبط بمشروع', () => {
  it('project_id يُرسل عند الربط فقط (فلا يكسر التسجيل قبل تطبيق الترحيل 10)', () => {
    const base = { ...emptyExpenseForm('2026-11-29'), description: 'مواد', amount: '100' }
    expect('project_id' in expensePayload(base)).toBe(false)
    expect(expensePayload({ ...base, project_id: 'pr1' })).toMatchObject({ project_id: 'pr1' })
  })
})

describe('الملخص المالي: لكل عملة على حدة', () => {
  const payments = [
    { amount: 1_000_000, currency: 'SYP' as const, voided_at: null, paid_on: '2026-11-10' },
    { amount: 50, currency: 'USD' as const, voided_at: null, paid_on: '2026-11-12' },
    { amount: 999, currency: 'USD' as const, voided_at: '2026-11-13T00:00:00Z', paid_on: '2026-11-12' },
    { amount: 5_000_000, currency: 'SYP' as const, voided_at: null, paid_on: '2026-10-01' },
  ]
  const expenses = [
    { amount: 250_000, currency: 'SYP' as const, category: 'fuel' as const, expense_date: '2026-11-20' },
    { amount: 40, currency: 'USD' as const, category: 'transport' as const, expense_date: '2026-11-21' },
    { amount: 100_000, currency: 'SYP' as const, category: 'fuel' as const, expense_date: '2026-11-22' },
  ]
  const orders = [
    { status: 'confirmed' as const, total_amount: 2_205_000, paid_amount: 1_505_000, currency: 'SYP' as const },
    { status: 'delivered' as const, total_amount: 451.5, paid_amount: 451.5, currency: 'USD' as const },
    { status: 'confirmed' as const, total_amount: 100, paid_amount: 0, currency: 'USD' as const },
    { status: 'cancelled' as const, total_amount: 999, paid_amount: 0, currency: 'USD' as const },
  ]

  it('يستثني الدفعات الملغاة وما خارج الفترة، ولا يجمع عملتين معاً', () => {
    const s = summarizeFinance({ payments, expenses, orders, from: '2026-11-01', to: '2026-11-30' })
    expect(s.collected).toEqual({ SYP: 1_000_000, USD: 50 })
    expect(s.expenses).toEqual({ SYP: 350_000, USD: 40 })
    expect(s.net).toEqual({ SYP: 650_000, USD: 10 })
  })

  it('المتبقي على الطلبات غير الملغاة بعملة كل طلب (لا يتأثر بالفترة)', () => {
    const s = summarizeFinance({ payments, expenses, orders, from: '2026-11-01', to: '2026-11-30' })
    expect(s.receivables).toEqual({ SYP: 700_000, USD: 100 })
    expect(s.unpaidOrders).toBe(2)
  })

  it('المصاريف حسب الفئة مرتّبة تنازلياً بعملتها', () => {
    const s = summarizeFinance({ payments, expenses, orders })
    expect(s.expensesByCategory[0]).toEqual({ category: 'fuel', currency: 'SYP', total: 350_000 })
    expect(s.expensesByCategory).toHaveLength(2)
  })

  it('بلا بيانات: كل شيء فارغ', () => {
    const s = summarizeFinance({ payments: [], expenses: [], orders: [] })
    expect(s.collected).toEqual({})
    expect(s.net).toEqual({})
    expect(s.unpaidOrders).toBe(0)
  })
})

describe('رسائل أخطاء القاعدة', () => {
  it.each([
    ['INSUFFICIENT_STOCK', /المخزون غير كافٍ/],
    ['ORDER_HAS_PAYMENTS', /دفعات فعّالة/],
    ['OVERPAYMENT', /أكبر من المتبقي/],
    ['QUOTE_ALREADY_CONVERTED', /حُوِّل/],
    ['permission denied for table orders', /صلاحية/],
  ])('%s', (raw, re) => {
    expect(salesErrorMessage(raw)).toMatch(re)
  })

  it('اسم المنتج من DETAIL يظهر في رسالة المخزون', () => {
    expect(salesErrorMessage('INSUFFICIENT_STOCK DETAIL: لوح 550W available=1 requested=5')).toContain('لوح 550W')
  })

  it('تفاصيل adjust_stock بلا اسم ⇒ رسالة عامة بلا اسم مزيّف', () => {
    expect(salesErrorMessage('INSUFFICIENT_STOCK available=1 requested=5')).toBe('المخزون غير كافٍ لأحد المنتجات')
    expect(salesErrorMessage('INSUFFICIENT_STOCK لوح 550W available=1 requested=5')).toContain('لوح 550W')
  })

  it('نص غير معروف يُعاد كما هو، والفارغ برسالة عامة', () => {
    expect(salesErrorMessage('something odd')).toBe('something odd')
    expect(salesErrorMessage('')).toBe('تعذّر تنفيذ العملية')
  })
})
