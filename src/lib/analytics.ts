import type { OrderStatus, ProductCategory } from '../types'
import { isInRange, previousRange, type DateRange } from './dateRange'

// ======================================================
// حساب مؤشرات لوحة التحكم — منطق خالص بلا React ولا Supabase
// كل الأرقام تُشتق من بيانات حقيقية؛ لا قيم وهمية ولا تقديرات.
// الطلبات الملغاة تُستثنى من الإيرادات ومن تحليل الفئات.
// ======================================================

/** حدّ تنبيه المخزون المنخفض — يصبح إعداداً للشركة في R4 */
export const LOW_STOCK_THRESHOLD = 5

export interface AnalyticsOrderItem {
  quantity: number
  unit_price: number
  product?: { category?: ProductCategory | null } | null
}

export interface AnalyticsOrder {
  id: string
  status: OrderStatus
  total_amount: number
  /** الإجمالي بالليرة بسعر الصرف المثبَّت (الترحيل 9). الطلبات القديمة بلا قيمة ⇒ total_amount (كلها بالليرة) */
  total_syp?: number | null
  currency?: 'SYP' | 'USD' | null
  exchange_rate?: number | null
  created_at: string
  items?: AnalyticsOrderItem[] | null
}

export interface AnalyticsProduct {
  id: string
  name: string
  category: ProductCategory
  stock_quantity: number
}

/** تغيّر مؤشر بين فترتين — null عندما لا توجد قاعدة للمقارنة */
export interface Delta {
  /** نسبة التغيّر ككسر عشري (0.25 ⇒ +٢٥٪)، أو null إن كانت الفترة السابقة صفراً */
  ratio: number | null
  current: number
  previous: number
}

export interface SeriesPoint {
  /** مفتاح فريد للنقطة (YYYY-MM-DD أو YYYY-MM) */
  key: string
  label: string
  value: number
}

export interface CategorySlice {
  category: ProductCategory
  value: number
}

export interface DashboardAnalytics {
  revenue: Delta
  orders: Delta
  pendingOrders: number
  lowStock: AnalyticsProduct[]
  outOfStock: number
  totalProducts: number
  salesSeries: SeriesPoint[]
  /** حجم دلو السلسلة — يُستخدم لعنوان الرسم */
  seriesBucket: 'day' | 'month'
  byCategory: CategorySlice[]
}

const isCounted = (o: AnalyticsOrder) => o.status !== 'cancelled'

/** قيمة الطلب بالليرة: لا تُجمع الدولارات مع الليرات بلا تحويل */
const valueSyp = (o: AnalyticsOrder) => (o.total_syp && o.total_syp > 0 ? o.total_syp : o.total_amount ?? 0)
/** معامل تحويل بنود الطلب إلى الليرة (بنود طلب بالدولار تُضرب بسعر صرفه المثبَّت) */
const itemFactor = (o: AnalyticsOrder) => (o.currency === 'USD' && o.exchange_rate && o.exchange_rate > 0 ? o.exchange_rate : 1)

export function delta(current: number, previous: number): Delta {
  return { current, previous, ratio: previous === 0 ? null : (current - previous) / previous }
}

export function ordersInRange(orders: AnalyticsOrder[], range: DateRange): AnalyticsOrder[] {
  return orders.filter(o => isInRange(o.created_at, range))
}

export function revenueOf(orders: AnalyticsOrder[]): number {
  return orders.filter(isCounted).reduce((sum, o) => sum + valueSyp(o), 0)
}

/** مجموع المبيعات لكل فئة منتج (من بنود الطلب) — مرتبة تنازلياً، والفئات الصفرية تُحذف */
export function salesByCategory(orders: AnalyticsOrder[]): CategorySlice[] {
  const totals = new Map<ProductCategory, number>()
  for (const order of orders) {
    if (!isCounted(order)) continue
    for (const item of order.items ?? []) {
      const category = item.product?.category
      if (!category) continue
      totals.set(category, (totals.get(category) ?? 0) + item.unit_price * item.quantity * itemFactor(order))
    }
  }
  return [...totals.entries()]
    .filter(([, value]) => value > 0)
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value)
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`

const MONTH_NAMES = [
  'كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول',
]

/** اسم الشهر العربي (تقويم ميلادي، تسميات بلاد الشام) */
export function monthLabel(month: number): string {
  return MONTH_NAMES[month] ?? ''
}

const DAY_MS = 86_400_000

/**
 * سلسلة المبيعات داخل الفترة: دلاء يومية للفترات ≤ 62 يوماً، وشهرية لما هو أطول.
 * تُرجَع كل الدلاء حتى الفارغة ليبقى الرسم بياناً زمنياً صحيحاً.
 */
export function salesSeries(
  orders: AnalyticsOrder[],
  range: DateRange,
): { points: SeriesPoint[]; bucket: 'day' | 'month' } {
  const days = Math.max(1, Math.round((range.to.getTime() - range.from.getTime()) / DAY_MS))
  const bucket: 'day' | 'month' = days <= 62 ? 'day' : 'month'

  const points: SeriesPoint[] = []
  const index = new Map<string, SeriesPoint>()

  if (bucket === 'day') {
    for (let i = 0; i < days; i++) {
      const d = new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate() + i)
      const point: SeriesPoint = { key: dayKey(d), label: `${d.getDate()} ${monthLabel(d.getMonth())}`, value: 0 }
      points.push(point)
      index.set(point.key, point)
    }
  } else {
    const cursor = new Date(range.from.getFullYear(), range.from.getMonth(), 1)
    const last = new Date(range.to.getTime() - 1)
    while (cursor <= last) {
      const point: SeriesPoint = {
        key: monthKey(cursor),
        label: `${monthLabel(cursor.getMonth())} ${cursor.getFullYear()}`,
        value: 0,
      }
      points.push(point)
      index.set(point.key, point)
      cursor.setMonth(cursor.getMonth() + 1)
    }
  }

  for (const order of orders) {
    if (!isCounted(order)) continue
    const d = new Date(order.created_at)
    if (Number.isNaN(d.getTime())) continue
    const point = index.get(bucket === 'day' ? dayKey(d) : monthKey(d))
    if (point) point.value += valueSyp(order)
  }

  return { points, bucket }
}

/** المنتجات التي بلغ مخزونها الحدّ الأدنى أو أقل — الأقل مخزوناً أولاً */
export function lowStockProducts(products: AnalyticsProduct[], threshold = LOW_STOCK_THRESHOLD): AnalyticsProduct[] {
  return products
    .filter(p => p.stock_quantity <= threshold)
    .sort((a, b) => a.stock_quantity - b.stock_quantity)
}

/** كل مؤشرات صفحة النظرة العامة لفترة محددة، مع مقارنة بالفترة السابقة بنفس الطول */
export function computeDashboardAnalytics(
  orders: AnalyticsOrder[],
  products: AnalyticsProduct[],
  range: DateRange,
): DashboardAnalytics {
  const current = ordersInRange(orders, range)
  const previous = ordersInRange(orders, previousRange(range))
  const series = salesSeries(current, range)

  return {
    revenue: delta(revenueOf(current), revenueOf(previous)),
    orders: delta(current.length, previous.length),
    pendingOrders: current.filter(o => o.status === 'pending').length,
    lowStock: lowStockProducts(products),
    outOfStock: products.filter(p => p.stock_quantity === 0).length,
    totalProducts: products.length,
    salesSeries: series.points,
    seriesBucket: series.bucket,
    byCategory: salesByCategory(current),
  }
}

/** عدد بنود الطلب (مجموع الكميات) */
export function orderItemCount(order: { items?: Array<{ quantity: number }> | null }): number {
  return (order.items ?? []).reduce((sum, i) => sum + i.quantity, 0)
}
