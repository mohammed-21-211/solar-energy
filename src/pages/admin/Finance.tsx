import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, Hourglass, Receipt, Scale } from 'lucide-react'
import { useAllOrders } from '../../hooks/useOrders'
import { useExpenses, usePayments } from '../../hooks/useSales'
import { presetRange, type DatePreset, type DateRange } from '../../lib/dateRange'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import { CURRENCY_LIST } from '../../lib/quotes'
import {
  EXPENSE_CATEGORIES, orderBalance, orderBuyerName, orderCurrency, orderLabel, summarizeFinance, type ByCurrency,
} from '../../lib/sales'
import { toInputValue } from '../../lib/dateRange'
import PageHeader from '../../components/ui/PageHeader'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import StatCard from '../../components/ui/StatCard'
import Card from '../../components/ui/Card'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { SalesMigrationNotice } from '../../components/sales/SalesBits'
import type { Order } from '../../types'

// ======================================================
// الملخص المالي: المقبوض (دفعات غير ملغاة) والمصاريف والصافي في الفترة، والمتبقي على الطلبات.
// كل رقم لكل عملة على حدة: لا تُجمع الليرة والدولار ولا سعر صرف مكتوب في الكود.
// ليس نظاماً محاسبياً قانونياً: أرقام تشغيلية من الدفعات والمصاريف المسجَّلة فعلاً.
// ======================================================

/** «١٬٠٠٠٬٠٠٠ ل.س + ٥٠٫٠٠ $» — أو «—» إن لم توجد أرقام */
function money(map: ByCurrency): string {
  const parts = CURRENCY_LIST.filter(c => map[c] !== undefined).map(c => formatCurrency(map[c], c))
  return parts.length ? parts.join(' + ') : '—'
}

export default function AdminFinance() {
  const { orders, isLoading: ordersLoading, error: ordersError, refetch } = useAllOrders()
  const { payments, isLoading: paymentsLoading, error: paymentsError, missingTable } = usePayments()
  const { expenses, isLoading: expensesLoading, error: expensesError } = useExpenses()

  const [preset, setPreset] = useState<DatePreset>('thisMonth')
  const [range, setRange] = useState<DateRange>(() => presetRange('thisMonth'))

  const summary = useMemo(() => summarizeFinance({
    payments, expenses, orders,
    from: toInputValue(range.from),
    to: toInputValue(new Date(range.to.getTime() - 1)),
  }), [payments, expenses, orders, range])

  const unpaid = useMemo(
    () => (orders as Order[]).filter(o => orderBalance(o) > 0).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [orders],
  )

  const loading = ordersLoading || paymentsLoading || expensesLoading
  const error = ordersError ?? paymentsError ?? expensesError

  return (
    <div>
      {missingTable && <SalesMigrationNotice />}
      <PageHeader
        title="المالية"
        description="المقبوض والمصاريف والمتبقي من الدفعات والمصاريف المسجَّلة. كل عملة منفصلة."
        actions={<DateRangeFilter value={preset} onChange={(p, r) => { setPreset(p); setRange(r) }} />}
      />

      {loading ? (
        <SkeletonRows columns={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : (
        <div className="space-y-8">
          <section aria-label="مؤشرات الفترة" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="المقبوض في الفترة" value={money(summary.collected)} icon={Banknote} hint="دفعات غير ملغاة بتاريخ الدفع" />
            <StatCard label="المصاريف في الفترة" value={money(summary.expenses)} icon={Receipt} />
            <StatCard label="الصافي (مقبوض − مصاريف)" value={money(summary.net)} icon={Scale} hint="قبل مستحقات الطلبات غير المدفوعة" />
            <StatCard
              label="المتبقي على الطلبات"
              value={money(summary.receivables)}
              icon={Hourglass}
              hint={summary.unpaidOrders ? `${formatNumber(summary.unpaidOrders, 0)} طلب غير مسدّد (كل الفترات)` : 'لا ديون مستحقة'}
            />
          </section>

          <div className="grid gap-6 lg:grid-cols-2 items-start">
            <Card title="المصاريف حسب الفئة" description="في الفترة المختارة">
              {summary.expensesByCategory.length === 0 ? (
                <p className="text-sm text-neutral-600">لا مصاريف في هذه الفترة.</p>
              ) : (
                <table className="w-full text-sm">
                  <caption className="sr-only">المصاريف حسب الفئة</caption>
                  <tbody className="divide-y divide-line">
                    {summary.expensesByCategory.map(r => (
                      <tr key={`${r.category}-${r.currency}`}>
                        <th scope="row" className="py-2.5 text-start font-normal text-fg">{EXPENSE_CATEGORIES[r.category]}</th>
                        <td className="py-2.5 text-end font-medium nums">{formatCurrency(r.total, r.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <Link to="/admin/expenses" className="mt-4 inline-block text-sm font-medium text-primary-600 hover:underline">كل المصاريف</Link>
            </Card>

            <Card title="طلبات بمتبقٍ مستحق" description="الأقدم أولاً">
              {unpaid.length === 0 ? (
                <EmptyState title="لا طلبات غير مسدّدة" description="كل الطلبات الفعّالة مدفوعة بالكامل." />
              ) : (
                <ul className="divide-y divide-line" aria-label="طلبات غير مسدّدة">
                  {unpaid.slice(0, 10).map(o => (
                    <li key={o.id}>
                      <Link to={`/admin/orders/${o.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-bg -mx-2 px-2 rounded-lg">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-fg nums" dir="ltr">{orderLabel(o)}</span>
                          <span className="block text-xs text-neutral-600 truncate">
                            {orderBuyerName(o as Order & { user?: { full_name: string | null } | null })} · {formatDate(o.created_at)}
                          </span>
                        </span>
                        <span className="text-sm font-bold text-warning-700 nums whitespace-nowrap">{formatCurrency(orderBalance(o), orderCurrency(o))}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {unpaid.length > 10 && <p className="mt-3 text-xs text-neutral-600">يُعرض أقدم 10 من {unpaid.length}. افتح «الطلبات» وفلتر «غير مدفوع» لرؤية الباقي.</p>}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
