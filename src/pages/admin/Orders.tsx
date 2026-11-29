import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, ShoppingCart } from 'lucide-react'
import { useAllOrders } from '../../hooks/useOrders'
import { orderItemCount } from '../../lib/analytics'
import { presetRange, isInRange, type DatePreset, type DateRange } from '../../lib/dateRange'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import { ORDER_STATUS_META } from '../../lib/status'
import {
  CHANNEL_LABELS, PAYMENT_STATUS_META, orderBalance, orderBuyerName, orderCurrency, orderLabel, orderSearchText,
  paymentStatusOf,
} from '../../lib/sales'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { buttonClasses } from '../../components/ui/buttonStyles'
import { Select } from '../../components/ui/Field'
import { PaymentStatusBadge } from '../../components/sales/SalesBits'
import type { Order, OrderStatus, PaymentStatus } from '../../types'

// ======================================================
// أوامر البيع والطلبات — جدول بالبحث والفلترة والترقيم. التفاصيل (البنود، الدفعات، الحالة)
// في صفحة الطلب /admin/orders/:id. يجمع طلبات المتجر والبيع المباشر والمحوَّل من عروض.
// ======================================================

// الطلب كما يُجلب للأدمن مع بيانات العميل (join على profiles)
type OrderRow = Order & {
  user?: { full_name: string | null; email: string | null; phone: string | null } | null
}

const STATUS_OPTIONS: Array<{ value: OrderStatus; label: string }> = (
  Object.keys(ORDER_STATUS_META) as OrderStatus[]
).map(value => ({ value, label: ORDER_STATUS_META[value].label }))

export default function AdminOrders() {
  const { orders, isLoading, error, refetch } = useAllOrders()
  const navigate = useNavigate()

  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all')
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'all'>('all')
  const [preset, setPreset] = useState<DatePreset>('last30')
  const [range, setRange] = useState<DateRange>(() => presetRange('last30'))

  const rows = useMemo(() => {
    return (orders as OrderRow[]).filter(o =>
      (statusFilter === 'all' || o.status === statusFilter) &&
      (paymentFilter === 'all' || paymentStatusOf(o) === paymentFilter) &&
      isInRange(o.created_at, range),
    )
  }, [orders, statusFilter, paymentFilter, range])

  const columns = useMemo<Column<OrderRow>[]>(() => [
    {
      key: 'id',
      header: 'الطلب',
      cell: o => (
        <div className="min-w-0">
          <span className="font-medium nums" dir="ltr">{orderLabel(o)}</span>
          {o.channel && o.channel !== 'online' && <p className="text-xs text-neutral-500">{CHANNEL_LABELS[o.channel]}</p>}
        </div>
      ),
      sortValue: o => o.order_number || o.id,
    },
    {
      key: 'customer',
      header: 'العميل',
      cell: o => (
        <div className="min-w-0">
          <p className="truncate">{orderBuyerName(o)}</p>
          <p className="text-xs text-neutral-500 nums" dir="ltr">{o.user?.phone ?? o.phone}</p>
        </div>
      ),
      sortValue: o => orderBuyerName(o),
    },
    {
      key: 'date',
      header: 'التاريخ',
      cell: o => formatDate(o.created_at),
      sortValue: o => o.created_at,
      hideOnMobile: true,
    },
    {
      key: 'items',
      header: 'البنود',
      align: 'center',
      cell: o => <span className="nums">{formatNumber(orderItemCount(o), 0)}</span>,
      sortValue: o => orderItemCount(o),
      hideOnMobile: true,
    },
    {
      key: 'total',
      header: 'المبلغ',
      align: 'end',
      cell: o => (
        <div>
          <span className="font-bold nums">{formatCurrency(o.total_amount, orderCurrency(o))}</span>
          {orderBalance(o) > 0 && o.paid_amount !== undefined && o.paid_amount > 0 && (
            <p className="text-xs text-warning-700 nums">متبقٍ {formatCurrency(orderBalance(o), orderCurrency(o))}</p>
          )}
        </div>
      ),
      sortValue: o => o.total_syp ?? o.total_amount,
    },
    {
      key: 'payment',
      header: 'الدفع',
      align: 'center',
      cell: o => (o.status === 'cancelled' ? <span className="text-neutral-500">—</span> : <PaymentStatusBadge status={paymentStatusOf(o)} />),
      sortValue: o => PAYMENT_STATUS_META[paymentStatusOf(o)].label,
      hideOnMobile: true,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: o => <OrderStatusBadge status={o.status} />,
      sortValue: o => ORDER_STATUS_META[o.status]?.label ?? o.status,
    },
  ], [])

  return (
    <div>
      <PageHeader
        title="الطلبات والمبيعات"
        description={isLoading || error ? undefined : `${formatNumber(rows.length, 0)} طلب في الفترة المختارة`}
        actions={
          <Link to="/admin/orders/new" className={buttonClasses('primary')}>
            <Plus className="w-4 h-4" aria-hidden /> أمر بيع جديد
          </Link>
        }
      />

      <DataTable<OrderRow>
        rows={rows}
        columns={columns}
        getRowId={o => o.id}
        caption="طلبات العملاء وأوامر البيع"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={o => navigate(`/admin/orders/${o.id}`)}
        searchText={orderSearchText}
        searchPlaceholder="بحث برقم الطلب أو العميل أو الهاتف..."
        initialSort={{ key: 'date', dir: 'desc' }}
        pageSize={15}
        empty={{
          title: statusFilter === 'all' && paymentFilter === 'all' ? 'لا طلبات في هذه الفترة' : 'لا طلبات بهذه الحالة',
          description: 'وسّع الفترة أو أعد ضبط الفلاتر لرؤية طلبات أخرى، أو سجّل أمر بيع جديداً.',
          icon: ShoppingCart,
        }}
        toolbar={
          <>
            <div className="w-40">
              <Select
                aria-label="حالة الطلب"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as OrderStatus | 'all')}
              >
                <option value="all">كل الحالات</option>
                {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </div>
            <div className="w-40">
              <Select
                aria-label="حالة الدفع"
                value={paymentFilter}
                onChange={e => setPaymentFilter(e.target.value as PaymentStatus | 'all')}
              >
                <option value="all">كل حالات الدفع</option>
                {(Object.keys(PAYMENT_STATUS_META) as PaymentStatus[]).map(s => (
                  <option key={s} value={s}>{PAYMENT_STATUS_META[s].label}</option>
                ))}
              </Select>
            </div>
            <DateRangeFilter value={preset} onChange={(p, r) => { setPreset(p); setRange(r) }} />
          </>
        }
      />
    </div>
  )
}
