import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { computeDashboardAnalytics, type AnalyticsOrder, type AnalyticsProduct } from '../lib/analytics'
import type { DateRange } from '../lib/dateRange'
import type { OrderStatus, ProductCategory } from '../types'

// ======================================================
// بيانات صفحة "نظرة عامة" — جلب واحد للطلبات والمنتجات،
// ثم تُحسب كل المؤشرات محلياً لكل فترة يختارها المدير بلا جلب جديد.
// (عدد الطلبات في متجر واحد صغير؛ إن كبر يُنقل التجميع إلى القاعدة بنفس الواجهة.)
// ======================================================

export interface RecentOrder {
  id: string
  status: OrderStatus
  total_amount: number
  /** من الترحيل 9: الإجمالي بالليرة وعملة الطلب (غائبة في الطلبات القديمة) */
  total_syp?: number | null
  currency?: 'SYP' | 'USD' | null
  exchange_rate?: number | null
  order_number?: string
  customer_name?: string
  created_at: string
  items?: Array<{ quantity: number; unit_price: number; product?: { category?: ProductCategory | null } | null }> | null
  user?: { full_name: string | null } | null
}

export function useAdminAnalytics(range: DateRange) {
  const [orders, setOrders] = useState<RecentOrder[]>([])
  const [products, setProducts] = useState<AnalyticsProduct[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchAll = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [ordersRes, productsRes] = await Promise.all([
        supabase
          .from('orders')
          .select(`
            *,
            items:order_items(quantity, unit_price, product:products(category)),
            user:profiles!orders_user_id_fkey(full_name)
          `)
          .eq('organization_id', ORGANIZATION_ID)
          .order('created_at', { ascending: false }),
        supabase
          .from('products')
          .select('id, name, category, stock_quantity')
          .eq('organization_id', ORGANIZATION_ID),
      ])

      if (ordersRes.error) throw ordersRes.error
      if (productsRes.error) throw productsRes.error

      setOrders((ordersRes.data as unknown as RecentOrder[]) ?? [])
      setProducts((productsRes.data as unknown as AnalyticsProduct[]) ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل جلب بيانات لوحة التحكم')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const analytics = useMemo(
    () => computeDashboardAnalytics(orders as AnalyticsOrder[], products, range),
    [orders, products, range],
  )

  /** آخر الطلبات داخل الفترة المختارة (الأحدث أولاً) */
  const recentOrders = useMemo(() => {
    const from = range.from.getTime()
    const to = range.to.getTime()
    return orders
      .filter(o => {
        const t = new Date(o.created_at).getTime()
        return t >= from && t < to
      })
      .slice(0, 8)
  }, [orders, range])

  return { analytics, recentOrders, isLoading, error, refetch: fetchAll }
}
