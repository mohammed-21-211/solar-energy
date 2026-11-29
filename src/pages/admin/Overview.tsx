import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Banknote, Clock, PackageSearch, ShoppingCart } from 'lucide-react'
import { useAdminAnalytics, type RecentOrder } from '../../hooks/useAdminAnalytics'
import { getCategoryLabel } from '../../hooks/useProducts'
import { LOW_STOCK_THRESHOLD, orderItemCount } from '../../lib/analytics'
import { DATE_PRESET_LABELS, presetRange, type DatePreset, type DateRange } from '../../lib/dateRange'
import { formatCurrency, formatDateTime, formatNumber } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import Card from '../../components/ui/Card'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import DataTable, { type Column } from '../../components/ui/DataTable'
import { BarChart, HBarChart } from '../../components/ui/Chart'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../../components/ui/States'

// ======================================================
// نظرة عامة — كل الأرقام من بيانات حقيقية في القاعدة.
// بطاقات الوحدات غير المبنية (المشاريع، عروض الأسعار، الملخص المالي)
// تُضاف مع وحداتها في المراحل 4–8، ولا تُعرض الآن فارغة.
// ======================================================

export default function AdminOverview() {
  const [preset, setPreset] = useState<DatePreset>('last30')
  const [range, setRange] = useState<DateRange>(() => presetRange('last30'))
  const { analytics, recentOrders, isLoading, error, refetch } = useAdminAnalytics(range)

  const periodLabel = DATE_PRESET_LABELS[preset]

  const recentColumns = useMemo<Column<RecentOrder>[]>(() => [
    {
      key: 'id',
      header: 'الطلب',
      cell: o => <span className="font-medium nums" dir="ltr">{o.order_number || `#${o.id.slice(0, 8).toUpperCase()}`}</span>,
    },
    { key: 'customer', header: 'العميل', cell: o => o.customer_name || o.user?.full_name || 'عميل', hideOnMobile: true },
    { key: 'date', header: 'التاريخ', cell: o => formatDateTime(o.created_at), hideOnMobile: true },
    { key: 'items', header: 'البنود', align: 'center', cell: o => <span className="nums">{formatNumber(orderItemCount(o), 0)}</span> },
    { key: 'total', header: 'المبلغ', align: 'end', cell: o => <span className="font-bold nums">{formatCurrency(o.total_amount, o.currency ?? 'SYP')}</span> },
    { key: 'status', header: 'الحالة', align: 'center', cell: o => <OrderStatusBadge status={o.status} /> },
  ], [])

  if (error) {
    return (
      <div>
        <PageHeader title="نظرة عامة" />
        <ErrorState message={error} onRetry={refetch} />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="نظرة عامة"
        description="ملخص المبيعات والمخزون للفترة المختارة."
        actions={
          <DateRangeFilter
            value={preset}
            onChange={(p, r) => { setPreset(p); setRange(r) }}
          />
        }
      />

      {/* بطاقات المؤشرات */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface border border-line rounded-xl p-5">
              <Skeleton className="h-4 w-24 mb-5" />
              <Skeleton className="h-7 w-32" />
            </div>
          ))
        ) : (
          <>
            <StatCard
              label="الإيرادات"
              value={formatCurrency(analytics.revenue.current)}
              icon={Banknote}
              deltaRatio={analytics.revenue.ratio}
              hint="بدون الطلبات الملغاة"
            />
            <StatCard
              label="الطلبات"
              value={formatNumber(analytics.orders.current, 0)}
              icon={ShoppingCart}
              deltaRatio={analytics.orders.ratio}
            />
            <StatCard
              label="طلبات معلّقة"
              value={formatNumber(analytics.pendingOrders, 0)}
              icon={Clock}
              hint="بحاجة لمراجعة وتأكيد"
            />
            <StatCard
              label="مخزون منخفض"
              value={formatNumber(analytics.lowStock.length, 0)}
              icon={AlertTriangle}
              hint={`${formatNumber(LOW_STOCK_THRESHOLD, 0)} قطع أو أقل · ${formatNumber(analytics.outOfStock, 0)} نفد`}
            />
          </>
        )}
      </div>

      {/* الرسوم */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        <Card
          title="المبيعات"
          description={analytics.seriesBucket === 'day' ? `يومياً · ${periodLabel}` : `شهرياً · ${periodLabel}`}
          className="lg:col-span-2"
        >
          {isLoading ? (
            <Skeleton className="h-44 sm:h-52 w-full" />
          ) : (
            <BarChart
              points={analytics.salesSeries}
              formatValue={v => formatCurrency(v)}
              valueHeader="المبيعات"
              caption={`المبيعات ${analytics.seriesBucket === 'day' ? 'اليومية' : 'الشهرية'} خلال ${periodLabel}`}
            />
          )}
        </Card>

        <Card title="المبيعات حسب الفئة" description={periodLabel}>
          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
            </div>
          ) : analytics.byCategory.length === 0 ? (
            <p className="text-sm text-neutral-600 py-6 text-center">لا مبيعات في هذه الفترة.</p>
          ) : (
            <HBarChart
              caption={`المبيعات حسب الفئة خلال ${periodLabel}`}
              items={analytics.byCategory.map(c => ({
                key: c.category,
                label: getCategoryLabel(c.category),
                value: c.value,
              }))}
              formatValue={v => formatCurrency(v)}
            />
          )}
        </Card>
      </div>

      {/* آخر المعاملات + المخزون */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mt-4">
        <section className="xl:col-span-2">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-base font-bold text-fg">آخر المعاملات</h2>
            <Link to="/admin/orders" className="text-sm font-medium text-primary-600 hover:underline">كل الطلبات</Link>
          </div>
          <DataTable<RecentOrder>
            rows={recentOrders}
            columns={recentColumns}
            getRowId={o => o.id}
            caption="آخر الطلبات في الفترة المختارة"
            loading={isLoading}
            pageSize={8}
            empty={{
              title: 'لا طلبات في هذه الفترة',
              description: 'جرّب فترة أوسع من فلتر الفترة أعلى الصفحة.',
              icon: ShoppingCart,
            }}
          />
        </section>

        <Card
          title="نظرة على المخزون"
          description={`${formatNumber(LOW_STOCK_THRESHOLD, 0)} قطع أو أقل`}
          action={<Link to="/admin/products" className="text-sm font-medium text-primary-600 hover:underline">المنتجات</Link>}
        >
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
            </div>
          ) : analytics.totalProducts === 0 ? (
            <EmptyState
              title="لا منتجات بعد"
              description="أضف منتجاتك لتظهر حالة المخزون هنا."
              icon={PackageSearch}
            />
          ) : analytics.lowStock.length === 0 ? (
            <p className="text-sm text-neutral-600 py-6 text-center">كل المنتجات فوق الحدّ الأدنى للمخزون.</p>
          ) : (
            <ul className="divide-y divide-line -my-1">
              {analytics.lowStock.slice(0, 8).map(p => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm text-fg truncate">{p.name}</p>
                    <p className="text-xs text-neutral-500">{getCategoryLabel(p.category)}</p>
                  </div>
                  <span
                    className={
                      p.stock_quantity === 0
                        ? 'text-sm font-bold text-danger-700 nums whitespace-nowrap'
                        : 'text-sm font-bold text-warning-700 nums whitespace-nowrap'
                    }
                  >
                    {p.stock_quantity === 0 ? 'نفد' : `${formatNumber(p.stock_quantity, 0)} قطعة`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
