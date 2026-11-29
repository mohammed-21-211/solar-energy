import { describe, expect, it } from 'vitest'
import type { DateRange } from '../dateRange'
import {
  bucketize, computeCrmReport, computeFinanceReport, computeOpsReport, computeSalesReport, daysBetween, rangeLastDay,
  type ReportLead, type ReportSaleOrder,
} from './reports'
import { crmDoc, docToCsvSections, financeDoc, money, moneyText, opsDoc, salesDoc } from './reportDocs'
import { toCsv } from './csv'

// الفترة: ١٠–٢٠ تشرين الثاني ٢٠٢٦ (١٠ أيام) والسابقة ٣٠ تشرين الأول–١٠ تشرين الثاني
const range: DateRange = { from: new Date(2026, 10, 10), to: new Date(2026, 10, 20) }
const at = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h).toISOString()

describe('bucketize / rangeLastDay', () => {
  it('آخر يوم مشمول = اليوم قبل نهاية الفترة', () => {
    expect(rangeLastDay(range)).toBe('2026-11-19')
  })
  it('دلاء يومية للفترة القصيرة وشهرية للطويلة', () => {
    expect(bucketize(range).bucket).toBe('day')
    expect(bucketize(range).slots).toHaveLength(10)
    const long = bucketize({ from: new Date(2026, 0, 1), to: new Date(2026, 11, 1) })
    expect(long.bucket).toBe('month')
    expect(long.slots).toHaveLength(11)
    expect(long.keyOf('2026-03-15')).toBe('2026-03')
  })
  it('daysBetween', () => {
    expect(daysBetween('2026-11-01', '2026-11-30')).toBe(29)
    expect(daysBetween('2026-11-30', '2026-11-01')).toBe(-29)
    expect(daysBetween('x', '2026-11-01')).toBeNull()
  })
})

const order = (id: string, created: string, total: number, over: Partial<ReportSaleOrder> = {}): ReportSaleOrder => ({
  id, created_at: created, total_amount: total, status: 'confirmed', channel: 'manual', currency: 'SYP', items: [], ...over,
})

describe('computeSalesReport', () => {
  const orders = [
    order('a', at(11, 11), 1_000_000, { channel: 'online', items: [{ product_id: 'p1', name: 'لوح 550W', quantity: 2, unit_price: 500_000 }] }),
    order('b', at(11, 15), 50, {
      currency: 'USD', exchange_rate: 14000, total_syp: 700_000,
      items: [{ product_id: 'p1', name: 'لوح 550W', quantity: 1, unit_price: 50, line_total: 50 }],
    }),
    order('c', at(11, 16), 999, { status: 'cancelled' }),
    order('d', at(11, 2), 400_000), // الفترة السابقة
    order('e', at(10, 1), 9_999_999), // خارج الفترتين
  ]
  const r = computeSalesReport(orders, range)

  it('الإيراد بمعادل الليرة ويستثني الملغى، مع مقارنة بالفترة السابقة', () => {
    expect(r.revenue.current).toBe(1_700_000)
    expect(r.revenue.previous).toBe(400_000)
    expect(r.revenue.ratio).toBeCloseTo(3.25)
    expect(r.orders.current).toBe(2)
    expect(r.averageOrder).toBe(850_000)
  })

  it('الإلغاء ونسبته من طلبات الفترة', () => {
    expect(r.cancelled).toBe(1)
    expect(r.cancelRate).toBeCloseTo(1 / 3)
  })

  it('أعلى المنتجات: يجمع المنتج نفسه عبر الطلبات ويحوّل الدولار بسعر الصرف المثبَّت', () => {
    expect(r.topProducts).toHaveLength(1)
    expect(r.topProducts[0]).toMatchObject({ name: 'لوح 550W', quantity: 3 })
    expect(r.topProducts[0].revenueSyp).toBe(1_000_000 + 50 * 14000)
  })

  it('القنوات والحالات', () => {
    expect(r.byChannel.map(c => c.channel)).toEqual(['online', 'manual'])
    expect(r.byStatus.find(s => s.status === 'cancelled')?.count).toBe(1)
  })

  it('بلا طلبات: لا متوسط ولا نسبة إلغاء (لا قيم وهمية)', () => {
    const empty = computeSalesReport([], range)
    expect(empty.averageOrder).toBeNull()
    expect(empty.cancelRate).toBeNull()
    expect(empty.revenue.ratio).toBeNull()
  })
})

describe('computeFinanceReport', () => {
  const payments = [
    { amount: 1000, currency: 'SYP' as const, voided_at: null, paid_on: '2026-11-11', method: 'cash' },
    { amount: 500, currency: 'USD' as const, voided_at: null, paid_on: '2026-11-12', method: 'bank_transfer' },
    { amount: 9999, currency: 'SYP' as const, voided_at: '2026-11-13T00:00:00Z', paid_on: '2026-11-13', method: 'cash' }, // ملغاة
    { amount: 7777, currency: 'SYP' as const, voided_at: null, paid_on: '2026-11-20', method: 'cash' }, // خارج الفترة (to غير مشمول)
  ]
  const expenses = [
    { amount: 300, currency: 'SYP' as const, category: 'rent' as const, expense_date: '2026-11-11' },
    { amount: 40, currency: 'USD' as const, category: 'fuel' as const, expense_date: '2026-11-19' },
  ]
  const r = computeFinanceReport(payments, expenses, range)

  it('كل عملة على حدة، والملغاة والخارجة عن الفترة مستثناة', () => {
    expect(r.summary.collected).toEqual({ SYP: 1000, USD: 500 })
    expect(r.summary.expenses).toEqual({ SYP: 300, USD: 40 })
    expect(r.summary.net).toEqual({ SYP: 700, USD: 460 })
    expect(r.currencies).toEqual(['SYP', 'USD'])
  })

  it('السلسلة تتطابق مع الملخص (مجموع النقاط = المجموع)', () => {
    for (const c of r.currencies) {
      const sum = (k: 'collected' | 'expenses') => r.series[c].reduce((s, p) => s + p[k], 0)
      expect(sum('collected')).toBe(r.summary.collected[c])
      expect(sum('expenses')).toBe(r.summary.expenses[c])
    }
    expect(r.series.SYP.find(p => p.key === '2026-11-11')).toMatchObject({ collected: 1000, expenses: 300 })
  })

  it('بلا حركة: لا عملات', () => {
    expect(computeFinanceReport([], [], range).currencies).toEqual([])
  })
})

const lead = (over: Partial<ReportLead>): ReportLead => ({
  stage: 'new', source: 'website', expected_value: null, currency: 'SYP', lost_reason: '', closed_at: null, created_at: at(11, 12), ...over,
})

describe('computeCrmReport', () => {
  const leads = [
    lead({}),
    lead({ stage: 'won', closed_at: at(11, 14), source: 'phone' }),
    lead({ stage: 'won', closed_at: at(11, 15) }),
    lead({ stage: 'lost', lost_reason: 'السعر', closed_at: at(11, 16) }),
    lead({ stage: 'negotiation', expected_value: 5000, currency: 'USD' }),
    lead({ stage: 'quoted', expected_value: 2_000_000, created_at: at(9, 1) }), // قديم لكنه مفتوح الآن
    lead({ stage: 'new', created_at: at(11, 2) }), // الفترة السابقة
  ]
  const quotes = [
    { status: 'accepted' as const, total: 1000, currency: 'SYP' as const, created_at: at(11, 12) },
    { status: 'rejected' as const, total: 500, currency: 'SYP' as const, created_at: at(11, 13) },
    { status: 'sent' as const, total: 40, currency: 'USD' as const, created_at: at(11, 14) },
    { status: 'draft' as const, total: 1, currency: 'SYP' as const, created_at: at(11, 14) },
  ]
  const r = computeCrmReport(leads, quotes, range)

  it('معدل الفوز من الصفقات المغلقة داخل الفترة', () => {
    expect(r.won).toBe(2)
    expect(r.lost).toBe(1)
    expect(r.winRate).toBeCloseTo(2 / 3)
  })

  it('جدد الفترة مقابل السابقة، والقمع بالمرحلة الحالية', () => {
    expect(r.newLeads.current).toBe(5)
    expect(r.newLeads.previous).toBe(1)
    expect(r.funnel.find(f => f.stage === 'won')?.count).toBe(2)
    expect(r.funnel.find(f => f.stage === 'new')?.count).toBe(1)
  })

  it('الصفقات المفتوحة الآن بقيمها لكل عملة، وبلا قيمة تُعدّ منفصلة', () => {
    expect(r.pipeline.open).toBe(4)
    expect(r.pipeline.value).toEqual({ USD: 5000, SYP: 2_000_000 })
    expect(r.pipeline.withoutValue).toBe(2)
  })

  it('أسباب الخسارة وعروض الأسعار', () => {
    expect(r.lostReasons).toEqual([{ reason: 'السعر', count: 1 }])
    expect(r.quotes.acceptRate).toBe(0.5)
    expect(r.quotes.acceptedValue).toEqual({ SYP: 1000 })
    expect(r.quotes.sentValue).toEqual({ USD: 40 })
  })

  it('لا صفقات مغلقة ولا ردود: نسب فارغة لا صفر مضلّل', () => {
    const e = computeCrmReport([], [], range)
    expect(e.winRate).toBeNull()
    expect(e.quotes.acceptRate).toBeNull()
  })
})

describe('computeOpsReport', () => {
  const now = new Date(2026, 10, 29, 10)
  const projects = [
    { status: 'in_progress' as const, start_date: '2026-10-01', due_date: '2026-11-20', completed_at: null }, // متأخر
    { status: 'scheduled' as const, start_date: null, due_date: '2026-12-31', completed_at: null },
    { status: 'completed' as const, start_date: '2026-11-01', due_date: '2026-11-15', completed_at: at(11, 15) },
    { status: 'cancelled' as const, start_date: null, due_date: '2026-01-01', completed_at: null }, // لا يُحسب متأخراً
  ]
  const tickets = [
    { status: 'resolved' as const, category: 'inverter' as const, priority: 'normal' as const, created_at: at(11, 11, 0), resolved_at: at(11, 12, 12) },
    { status: 'open' as const, category: 'battery' as const, priority: 'urgent' as const, created_at: at(11, 13), resolved_at: null },
    { status: 'closed' as const, category: 'panels' as const, priority: 'low' as const, created_at: at(10, 1), resolved_at: at(10, 2) },
  ]
  const warranties = [
    { status: 'active' as const, end_date: '2026-12-10' }, // خلال 30 يوماً
    { status: 'active' as const, end_date: '2027-01-15' }, // خلال 90
    { status: 'active' as const, end_date: '2027-06-01' },
    { status: 'active' as const, end_date: '2026-11-01' }, // منتهية لم تُبطل
    { status: 'void' as const, end_date: '2027-06-01' },
  ]
  const r = computeOpsReport(projects, tickets, warranties, range, now)

  it('المشاريع: المتأخر لا يشمل المكتمل ولا الملغى، ومتوسط المدة من البدء للإكمال', () => {
    expect(r.projects.overdue).toBe(1)
    expect(r.projects.active).toBe(2)
    expect(r.projects.completed.current).toBe(1)
    expect(r.projects.avgDurationDays).toBe(14)
  })

  it('التذاكر: زمن الحل بالساعات والمفتوحة الآن والعاجلة', () => {
    expect(r.tickets.created.current).toBe(2)
    expect(r.tickets.resolved).toBe(1)
    expect(r.tickets.avgResolutionHours).toBe(36)
    expect(r.tickets.openNow).toBe(1)
    expect(r.tickets.urgentOpenNow).toBe(1)
  })

  it('الضمانات: السارية والقريبة الانتهاء والمنتهية، ولا تُحسب الملغاة', () => {
    expect(r.warranties).toEqual({ activeNow: 3, expiring30: 1, expiring90: 2, expired: 1 })
  })

  it('بلا بيانات: المتوسطات فارغة', () => {
    const e = computeOpsReport([], [], [], range, now)
    expect(e.projects.avgDurationDays).toBeNull()
    expect(e.tickets.avgResolutionHours).toBeNull()
  })
})

describe('نماذج التقارير والتصدير', () => {
  it('moneyText لكل عملة بلا جمع', () => {
    expect(moneyText({})).toBe('—')
    expect(moneyText({ SYP: 1000, USD: 5 })).toContain('+')
  })

  it('money: رمز ثابت وخانات العملة، والسالب بعلامة صريحة', () => {
    expect(money(1500000)).toContain('ل.س')
    expect(money(1500000)).not.toMatch(/ل\.س\./) // لا نقطة أخيرة (تنقلب في RTL)
    expect(money(5.5, 'USD')).toContain('$')
    expect(money(5.5, 'USD')).not.toContain('US$')
    expect(money(-400000).startsWith('− ')).toBe(true)
  })

  it('CSV يُنتَج من النموذج نفسه المعروض ويحمل الأرقام خاماً', () => {
    const fin = computeFinanceReport(
      [{ amount: 1000, currency: 'SYP', voided_at: null, paid_on: '2026-11-11', method: 'cash' }],
      [{ amount: 300, currency: 'SYP', category: 'rent', expense_date: '2026-11-11' }],
      range,
    )
    const doc = financeDoc(fin, '2026-11-10 — 2026-11-19')
    const csv = toCsv(docToCsvSections(doc))
    expect(csv).toContain('التقرير المالي')
    // سطر اليوم: الفترة، العملة، مقبوض، مصاريف، صافي — أرقام خام لا منسَّقة
    expect(csv).toMatch(/11 تشرين الثاني,SYP,1000,300,700/)
    expect(csv).toContain('إيجار,SYP,300')
  })

  it('لا تقرير يسرّب تكلفة أو ربحاً (لا مفاتيح تكلفة في المدخلات أصلاً)', () => {
    const sales = salesDoc(computeSalesReport([order('a', at(11, 11), 100)], range), 'p')
    const dump = JSON.stringify([sales, crmDoc(computeCrmReport([], [], range), 'p'), opsDoc(computeOpsReport([], [], [], range), 'p')])
    expect(dump).not.toMatch(/ربح|تكلفة|هامش|cost|profit|margin/i)
  })
})
