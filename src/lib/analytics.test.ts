import { describe, expect, it } from 'vitest'
import {
  computeDashboardAnalytics, delta, lowStockProducts, orderItemCount,
  revenueOf, salesByCategory, salesSeries, type AnalyticsOrder, type AnalyticsProduct,
} from './analytics'
import type { DateRange } from './dateRange'

const order = (
  id: string,
  created_at: string,
  total_amount: number,
  status: AnalyticsOrder['status'] = 'confirmed',
  items: AnalyticsOrder['items'] = [],
): AnalyticsOrder => ({ id, created_at, total_amount, status, items })

// الفترة: ١٠–٢٠ تشرين الثاني ٢٠٢٦ (محلي)، والفترة السابقة بنفس الطول
const range: DateRange = { from: new Date(2026, 10, 10), to: new Date(2026, 10, 20) }

describe('delta', () => {
  it('يحسب نسبة التغيّر', () => {
    expect(delta(150, 100).ratio).toBeCloseTo(0.5)
    expect(delta(50, 100).ratio).toBeCloseTo(-0.5)
  })

  it('لا نسبة عندما تكون الفترة السابقة صفراً', () => {
    expect(delta(80, 0).ratio).toBeNull()
  })
})

describe('revenueOf', () => {
  it('يستثني الطلبات الملغاة', () => {
    const orders = [
      order('a', '2026-11-11T10:00:00Z', 100),
      order('b', '2026-11-12T10:00:00Z', 400, 'cancelled'),
      order('c', '2026-11-13T10:00:00Z', 50, 'delivered'),
    ]
    expect(revenueOf(orders)).toBe(150)
  })
})

describe('salesByCategory', () => {
  it('يجمع البنود لكل فئة ويرتّبها تنازلياً', () => {
    const orders = [
      order('a', '2026-11-11T10:00:00Z', 0, 'confirmed', [
        { quantity: 2, unit_price: 100, product: { category: 'panel' } },
        { quantity: 1, unit_price: 50, product: { category: 'battery' } },
      ]),
      order('b', '2026-11-12T10:00:00Z', 0, 'delivered', [
        { quantity: 1, unit_price: 30, product: { category: 'battery' } },
      ]),
      order('c', '2026-11-13T10:00:00Z', 0, 'cancelled', [
        { quantity: 9, unit_price: 999, product: { category: 'inverter' } },
      ]),
    ]
    expect(salesByCategory(orders)).toEqual([
      { category: 'panel', value: 200 },
      { category: 'battery', value: 80 },
    ])
  })

  it('يتجاهل البنود بلا فئة', () => {
    const orders = [order('a', '2026-11-11T10:00:00Z', 0, 'confirmed', [{ quantity: 1, unit_price: 10, product: null }])]
    expect(salesByCategory(orders)).toEqual([])
  })
})

describe('salesSeries', () => {
  it('دلاء يومية للفترات القصيرة مع إبقاء الأيام الفارغة', () => {
    const orders = [
      order('a', new Date(2026, 10, 11, 9).toISOString(), 100),
      order('b', new Date(2026, 10, 11, 20).toISOString(), 25),
    ]
    const { points, bucket } = salesSeries(orders, range)
    expect(bucket).toBe('day')
    expect(points).toHaveLength(10)
    expect(points[0].key).toBe('2026-11-10')
    expect(points[0].value).toBe(0)
    expect(points[1].value).toBe(125)
  })

  it('دلاء شهرية للفترات الطويلة', () => {
    const long: DateRange = { from: new Date(2026, 7, 1), to: new Date(2026, 10, 1) }
    const orders = [order('a', new Date(2026, 8, 15).toISOString(), 300)]
    const { points, bucket } = salesSeries(orders, long)
    expect(bucket).toBe('month')
    expect(points.map(p => p.key)).toEqual(['2026-08', '2026-09', '2026-10'])
    expect(points[1].value).toBe(300)
  })
})

describe('lowStockProducts', () => {
  const products: AnalyticsProduct[] = [
    { id: '1', name: 'لوح', category: 'panel', stock_quantity: 12 },
    { id: '2', name: 'بطارية', category: 'battery', stock_quantity: 0 },
    { id: '3', name: 'إنفرتر', category: 'inverter', stock_quantity: 5 },
  ]

  it('يُرجع ما بلغ الحدّ الأدنى أو أقل، الأقل أولاً', () => {
    expect(lowStockProducts(products).map(p => p.id)).toEqual(['2', '3'])
  })
})

describe('computeDashboardAnalytics', () => {
  const products: AnalyticsProduct[] = [
    { id: '1', name: 'لوح', category: 'panel', stock_quantity: 30 },
    { id: '2', name: 'بطارية', category: 'battery', stock_quantity: 0 },
  ]

  it('يقارن الفترة بالفترة السابقة ويحسب المعلّقة والمخزون', () => {
    const orders = [
      // داخل الفترة
      order('in1', new Date(2026, 10, 11).toISOString(), 200),
      order('in2', new Date(2026, 10, 12).toISOString(), 100, 'pending'),
      order('in3', new Date(2026, 10, 13).toISOString(), 900, 'cancelled'),
      // الفترة السابقة (٣١ تشرين الأول – ٩ تشرين الثاني)
      order('prev1', new Date(2026, 10, 5).toISOString(), 150),
      // خارج الفترتين
      order('old', new Date(2026, 5, 1).toISOString(), 10_000),
    ]
    const a = computeDashboardAnalytics(orders, products, range)

    expect(a.revenue.current).toBe(300)
    expect(a.revenue.previous).toBe(150)
    expect(a.revenue.ratio).toBeCloseTo(1)
    expect(a.orders.current).toBe(3)
    expect(a.orders.previous).toBe(1)
    expect(a.pendingOrders).toBe(1)
    expect(a.outOfStock).toBe(1)
    expect(a.lowStock.map(p => p.id)).toEqual(['2'])
    expect(a.totalProducts).toBe(2)
    expect(a.seriesBucket).toBe('day')
  })

  it('متجر بلا طلبات: أصفار بلا نسب مقارنة', () => {
    const a = computeDashboardAnalytics([], [], range)
    expect(a.revenue.current).toBe(0)
    expect(a.revenue.ratio).toBeNull()
    expect(a.byCategory).toEqual([])
    expect(a.salesSeries.every(p => p.value === 0)).toBe(true)
  })
})

describe('orderItemCount', () => {
  it('يجمع الكميات', () => {
    expect(orderItemCount({ items: [{ quantity: 2 }, { quantity: 3 }] })).toBe(5)
    expect(orderItemCount({ items: null })).toBe(0)
  })
})

describe('طلبات بالدولار (المرحلة 6): لا خلط بين العملتين', () => {
  const usd = (id: string, total: number, totalSyp: number): AnalyticsOrder => ({
    id, created_at: '2026-11-12T10:00:00', total_amount: total, total_syp: totalSyp, currency: 'USD', exchange_rate: 14000,
    status: 'confirmed', items: [{ quantity: 3, unit_price: 150.5, product: { category: 'panel' } }],
  })

  it('الإيراد يستخدم الإجمالي بالليرة المثبَّت لا مبلغ الدولار', () => {
    expect(revenueOf([order('a', '2026-11-12T10:00:00', 1_000_000), usd('b', 451.5, 6_321_000)])).toBe(7_321_000)
  })

  it('الطلب القديم بلا total_syp يُحتسب بإجماليه (كله بالليرة)', () => {
    expect(revenueOf([order('a', '2026-11-12T10:00:00', 900_000)])).toBe(900_000)
  })

  it('الفئات: بنود طلب الدولار تُضرب بسعر صرفه المثبَّت', () => {
    expect(salesByCategory([usd('b', 451.5, 6_321_000)])).toEqual([{ category: 'panel', value: 6_321_000 }])
  })

  it('السلسلة الزمنية تجمع بالليرة', () => {
    const { points } = salesSeries([usd('b', 451.5, 6_321_000)], range)
    expect(points.reduce((s, p) => s + p.value, 0)).toBe(6_321_000)
  })

  it('الطلب الملغى لا يدخل الإيراد ولو بالدولار', () => {
    expect(revenueOf([{ ...usd('b', 451.5, 6_321_000), status: 'cancelled' }])).toBe(0)
  })
})
