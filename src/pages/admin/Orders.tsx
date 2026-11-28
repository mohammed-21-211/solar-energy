import { useMemo, useState } from 'react'
import { MapPin, Phone, ShoppingCart, StickyNote, User } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAllOrders, useUpdateOrderStatus } from '../../hooks/useOrders'
import { orderItemCount } from '../../lib/analytics'
import { presetRange, isInRange, type DatePreset, type DateRange } from '../../lib/dateRange'
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '../../lib/format'
import { ORDER_STATUS_META } from '../../lib/status'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import Button from '../../components/ui/Button'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Field, Select } from '../../components/ui/Field'
import type { Order, OrderStatus } from '../../types'

// ======================================================
// إدارة الطلبات — جدول بالبحث والفلترة والترقيم،
// والتفاصيل في درج جانبي، وتغيير الحالة بتأكيد صريح.
// ======================================================

// الطلب كما يُجلب للأدمن مع بيانات العميل (join على profiles)
type OrderRow = Order & {
  user?: { full_name: string | null; email: string | null; phone: string | null } | null
}

const STATUS_OPTIONS: Array<{ value: OrderStatus; label: string }> = (
  Object.keys(ORDER_STATUS_META) as OrderStatus[]
).map(value => ({ value, label: ORDER_STATUS_META[value].label }))

const shortId = (id: string) => `#${id.slice(0, 8).toUpperCase()}`

export default function AdminOrders() {
  const { orders, isLoading, error, refetch } = useAllOrders()
  const { updateStatus, isUpdating } = useUpdateOrderStatus()

  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all')
  const [preset, setPreset] = useState<DatePreset>('last30')
  const [range, setRange] = useState<DateRange>(() => presetRange('last30'))
  const [selected, setSelected] = useState<OrderRow | null>(null)
  const [pendingStatus, setPendingStatus] = useState<OrderStatus | null>(null)

  const rows = useMemo(() => {
    return (orders as OrderRow[]).filter(o =>
      (statusFilter === 'all' || o.status === statusFilter) && isInRange(o.created_at, range),
    )
  }, [orders, statusFilter, range])

  const columns = useMemo<Column<OrderRow>[]>(() => [
    {
      key: 'id',
      header: 'الطلب',
      cell: o => <span className="font-medium nums" dir="ltr">{shortId(o.id)}</span>,
      sortValue: o => o.id,
    },
    {
      key: 'customer',
      header: 'العميل',
      cell: o => (
        <div className="min-w-0">
          <p className="truncate">{o.user?.full_name ?? 'عميل'}</p>
          <p className="text-xs text-neutral-500 nums" dir="ltr">{o.user?.phone ?? o.phone}</p>
        </div>
      ),
      sortValue: o => o.user?.full_name ?? '',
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
      cell: o => <span className="font-bold nums">{formatCurrency(o.total_amount)}</span>,
      sortValue: o => o.total_amount,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: o => <OrderStatusBadge status={o.status} />,
      sortValue: o => ORDER_STATUS_META[o.status]?.label ?? o.status,
    },
  ], [])

  const confirmStatusChange = async () => {
    if (!selected || !pendingStatus) return
    const { error: updateError } = await updateStatus(selected.id, pendingStatus)
    if (updateError) {
      toast.error(updateError)
      return
    }
    toast.success('تم تحديث حالة الطلب')
    setSelected({ ...selected, status: pendingStatus })
    setPendingStatus(null)
    refetch()
  }

  const items = selected?.items ?? []

  return (
    <div>
      <PageHeader
        title="الطلبات"
        description={isLoading || error ? undefined : `${formatNumber(rows.length, 0)} طلب في الفترة المختارة`}
      />

      <DataTable<OrderRow>
        rows={rows}
        columns={columns}
        getRowId={o => o.id}
        caption="طلبات العملاء"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={setSelected}
        searchText={o => `${shortId(o.id)} ${o.user?.full_name ?? ''} ${o.user?.phone ?? ''} ${o.phone} ${o.shipping_address}`}
        searchPlaceholder="بحث برقم الطلب أو العميل أو الهاتف..."
        initialSort={{ key: 'date', dir: 'desc' }}
        pageSize={15}
        empty={{
          title: statusFilter === 'all' ? 'لا طلبات في هذه الفترة' : 'لا طلبات بهذه الحالة',
          description: 'وسّع الفترة أو أعد ضبط فلتر الحالة لرؤية طلبات أخرى.',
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
            <DateRangeFilter value={preset} onChange={(p, r) => { setPreset(p); setRange(r) }} />
          </>
        }
      />

      {/* تفاصيل الطلب */}
      <Drawer
        open={!!selected}
        onClose={() => { setSelected(null); setPendingStatus(null) }}
        title={selected ? `الطلب ${shortId(selected.id)}` : ''}
        description={selected ? formatDateTime(selected.created_at) : undefined}
        footer={
          <Button variant="secondary" onClick={() => { setSelected(null); setPendingStatus(null) }}>إغلاق</Button>
        }
      >
        {selected && (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
              <OrderStatusBadge status={selected.status} />
              <span className="text-lg font-bold text-fg nums">{formatCurrency(selected.total_amount)}</span>
            </div>

            {/* بيانات العميل */}
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-start gap-2.5">
                <User className="w-4 h-4 mt-0.5 text-neutral-500 flex-shrink-0" aria-hidden />
                <dt className="sr-only">العميل</dt>
                <dd className="text-fg">{selected.user?.full_name ?? 'عميل'}</dd>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 mt-0.5 text-neutral-500 flex-shrink-0" aria-hidden />
                <dt className="sr-only">الهاتف</dt>
                <dd className="text-fg nums" dir="ltr">{selected.user?.phone ?? selected.phone}</dd>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 mt-0.5 text-neutral-500 flex-shrink-0" aria-hidden />
                <dt className="sr-only">عنوان التوصيل</dt>
                <dd className="text-fg">{selected.shipping_address}</dd>
              </div>
              {selected.notes && (
                <div className="flex items-start gap-2.5">
                  <StickyNote className="w-4 h-4 mt-0.5 text-neutral-500 flex-shrink-0" aria-hidden />
                  <dt className="sr-only">ملاحظات</dt>
                  <dd className="text-fg">{selected.notes}</dd>
                </div>
              )}
            </dl>

            {/* بنود الطلب */}
            <section>
              <h3 className="text-sm font-bold text-fg mb-2">بنود الطلب</h3>
              {items.length === 0 ? (
                <p className="text-sm text-neutral-600">لا بنود مسجّلة لهذا الطلب.</p>
              ) : (
                <table className="w-full text-sm">
                  <caption className="sr-only">بنود الطلب {shortId(selected.id)}</caption>
                  <thead className="text-neutral-600">
                    <tr>
                      <th scope="col" className="text-start font-medium pb-2">المنتج</th>
                      <th scope="col" className="text-center font-medium pb-2">الكمية</th>
                      <th scope="col" className="text-end font-medium pb-2">المجموع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {items.map(item => (
                      <tr key={item.id}>
                        <td className="py-2 text-fg">{item.product?.name ?? 'منتج'}</td>
                        <td className="py-2 text-center text-fg nums">{formatNumber(item.quantity, 0)}</td>
                        <td className="py-2 text-end text-fg nums">{formatCurrency(item.unit_price * item.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line">
                      <td className="pt-2.5 font-bold text-fg" colSpan={2}>الإجمالي</td>
                      <td className="pt-2.5 text-end font-bold text-fg nums">{formatCurrency(selected.total_amount)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </section>

            {/* تغيير الحالة */}
            <Field label="تغيير حالة الطلب" hint="يُطلب تأكيد قبل الحفظ.">
              <Select
                value={selected.status}
                disabled={isUpdating}
                onChange={e => {
                  const next = e.target.value as OrderStatus
                  if (next !== selected.status) setPendingStatus(next)
                }}
              >
                {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!pendingStatus}
        onClose={() => setPendingStatus(null)}
        onConfirm={confirmStatusChange}
        loading={isUpdating}
        tone={pendingStatus === 'cancelled' ? 'danger' : 'primary'}
        confirmLabel="تحديث الحالة"
        title="تأكيد تغيير الحالة"
        description={
          selected && pendingStatus
            ? `سيصبح الطلب ${shortId(selected.id)} بحالة «${ORDER_STATUS_META[pendingStatus].label}»${pendingStatus === 'cancelled' ? ' ويُستثنى من الإيرادات.' : '.'}`
            : undefined
        }
      />
    </div>
  )
}
