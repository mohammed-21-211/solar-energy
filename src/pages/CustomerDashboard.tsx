import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calculator as CalculatorIcon, ChevronDown, Package, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { useMyOrders } from '../hooks/useOrders'
import { useSolarCalculator } from '../hooks/useSolarCalculator'
import { formatCurrency, formatDate, formatNumber, formatUnit } from '../lib/format'
import { cn } from '../lib/cn'
import { PAYMENT_STATUS_META, orderBalance, orderCurrency, orderLabel } from '../lib/sales'
import type { Order, SavedCalculation } from '../types'
import { SYSTEM_TYPES, isDetailedResult } from '../lib/solar'
import type { SolarSystemResult } from '../lib/solar'
import { SitePageHeader } from '../components/site/SectionHeading'
import { Tabs, TabPanel } from '../components/ui/Tabs'
import { OrderStatusBadge } from '../components/ui/Badge'
import { ConfirmDialog } from '../components/ui/Dialog'
import { SkeletonRows } from '../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../components/ui/States'
import { buttonClasses } from '../components/ui/buttonStyles'

// ======================================================
// حسابي — تبويبات: طلباتي / حسابات الطاقة / بياناتي
// ======================================================

type TabKey = 'orders' | 'calculations' | 'profile'

export default function CustomerDashboard() {
  const { profile, user } = useAuth()
  const { orders, isLoading: ordersLoading, error: ordersError } = useMyOrders()
  const { savedCalculations, isLoadingSaved, fetchSavedCalculations, deleteCalculation } = useSolarCalculator()
  const [tab, setTab] = useState<TabKey>('orders')

  useEffect(() => { fetchSavedCalculations() }, [fetchSavedCalculations])

  const firstName = profile?.full_name?.split(' ')[0]

  return (
    <>
      <SitePageHeader title={firstName ? `أهلاً، ${firstName}` : 'حسابي'} description="طلباتك وحسابات الطاقة المحفوظة وبياناتك في مكان واحد." />
      <div className="site-container py-6 sm:py-10">
        <Tabs<TabKey>
          label="أقسام الحساب"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'orders', label: 'طلباتي', count: ordersLoading ? undefined : orders.length },
            { key: 'calculations', label: 'حسابات الطاقة', count: isLoadingSaved ? undefined : savedCalculations.length },
            { key: 'profile', label: 'بياناتي' },
          ]}
        />
        <TabPanel>
          {tab === 'orders' && <OrdersTab orders={orders} loading={ordersLoading} error={ordersError} />}
          {tab === 'calculations' && <CalculationsTab items={savedCalculations} loading={isLoadingSaved} onDelete={deleteCalculation} />}
          {tab === 'profile' && (
            <dl className="bg-surface border border-line rounded-xl divide-y divide-line max-w-xl">
              {[
                { label: 'الاسم', value: profile?.full_name || '—' },
                { label: 'البريد الإلكتروني', value: profile?.email || user?.email || '—', ltr: true },
                { label: 'الهاتف', value: profile?.phone || '—', ltr: true },
                { label: 'تاريخ التسجيل', value: formatDate(profile?.created_at) },
              ].map(r => (
                <div key={r.label} className="flex flex-wrap justify-between gap-2 px-5 py-4">
                  <dt className="text-sm text-fg-muted">{r.label}</dt>
                  <dd className="text-sm font-medium text-fg" dir={r.ltr ? 'ltr' : undefined}>{r.value}</dd>
                </div>
              ))}
              <div className="px-5 py-4 text-sm text-fg-muted">
                لتغيير كلمة المرور استخدم <Link to="/forgot-password" className="font-bold text-primary-600 hover:underline">استعادة كلمة المرور</Link>.
              </div>
            </dl>
          )}
        </TabPanel>
      </div>
    </>
  )
}

function OrdersTab({ orders, loading, error }: { orders: Order[]; loading: boolean; error: string | null }) {
  const [openId, setOpenId] = useState<string | null>(null)

  if (loading) return <div className="bg-surface border border-line rounded-xl"><SkeletonRows rows={4} columns={4} /></div>
  if (error) return <ErrorState title="تعذّر تحميل طلباتك" message="تحقق من اتصالك ثم أعد تحميل الصفحة." />
  if (orders.length === 0) {
    return (
      <EmptyState
        icon={Package}
        title="لا توجد طلبات بعد"
        description="عندما تطلب منتجات من المتجر ستظهر هنا مع حالتها."
        action={<Link to="/shop" className={buttonClasses('secondary')}>تصفّح المنتجات</Link>}
      />
    )
  }

  return (
    <ul className="space-y-3">
      {orders.map(order => {
        const open = openId === order.id
        const count = order.items?.reduce((s, i) => s + i.quantity, 0) ?? 0
        return (
          <li key={order.id} className="bg-surface border border-line rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenId(open ? null : order.id)}
              aria-expanded={open}
              className="w-full text-start px-4 sm:px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-2 hover:bg-neutral-50 focus-visible:outline-none focus-visible:bg-neutral-50"
            >
              <span className="min-w-[8rem]">
                <span className="block font-bold text-fg nums" dir="ltr">{orderLabel(order)}</span>
                <span className="block text-xs text-fg-muted mt-0.5">{formatDate(order.created_at)}</span>
              </span>
              <OrderStatusBadge status={order.status} />
              <span className="text-sm text-fg-muted"><span className="nums">{formatNumber(count, 0)}</span> قطعة</span>
              <span className="ms-auto flex items-center gap-3">
                <span className="font-extrabold text-fg nums">{formatCurrency(order.total_amount, orderCurrency(order))}</span>
                <ChevronDown className={cn('w-4 h-4 text-fg-muted transition-transform', open && 'rotate-180')} aria-hidden />
              </span>
            </button>
            {open && (
              <div className="border-t border-line px-4 sm:px-5 py-4 bg-neutral-50 space-y-4">
                {order.items?.length > 0 && (
                  <ul className="space-y-2 text-sm">
                    {order.items.map(item => (
                      <li key={item.id} className="flex justify-between gap-3">
                        <span className="text-fg">{item.name || item.product?.name || 'منتج'} <span className="text-fg-muted nums">× {item.quantity}</span></span>
                        <span className="font-medium text-fg nums whitespace-nowrap">{formatCurrency(item.line_total ?? item.unit_price * item.quantity, orderCurrency(order))}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <dl className="grid gap-2 sm:grid-cols-2 text-sm pt-3 border-t border-line">
                  <div><dt className="text-fg-muted inline">العنوان: </dt><dd className="inline text-fg">{order.shipping_address}</dd></div>
                  <div><dt className="text-fg-muted inline">الهاتف: </dt><dd className="inline text-fg" dir="ltr">{order.phone}</dd></div>
                  {order.payment_status && order.status !== 'cancelled' && (
                    <div className="sm:col-span-2">
                      <dt className="text-fg-muted inline">الدفع: </dt>
                      <dd className="inline text-fg">
                        {PAYMENT_STATUS_META[order.payment_status].label}
                        {order.payment_status === 'partial' && (
                          <span className="text-fg-muted"> — المتبقي <span className="nums">{formatCurrency(orderBalance(order), orderCurrency(order))}</span></span>
                        )}
                      </dd>
                    </div>
                  )}
                  {order.notes && <div className="sm:col-span-2"><dt className="text-fg-muted inline">ملاحظات: </dt><dd className="inline text-fg">{order.notes}</dd></div>}
                </dl>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function CalculationsTab({ items, loading, onDelete }: {
  items: SavedCalculation[]; loading: boolean; onDelete: (id: string) => Promise<{ error: string | null }>
}) {
  const [toDelete, setToDelete] = useState<SavedCalculation | null>(null)
  const [deleting, setDeleting] = useState(false)

  const confirmDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    const { error } = await onDelete(toDelete.id)
    setDeleting(false)
    if (error) toast.error(`تعذّر الحذف: ${error}`)
    else toast.success('حُذف الحساب')
    setToDelete(null)
  }

  if (loading) return <div className="bg-surface border border-line rounded-xl"><SkeletonRows rows={3} columns={3} /></div>
  if (items.length === 0) {
    return (
      <EmptyState
        icon={CalculatorIcon}
        title="لا توجد حسابات محفوظة"
        description="استخدم الحاسبة الشمسية واحفظ النتيجة لترجع إليها لاحقاً."
        action={<Link to="/calculator" className={buttonClasses('secondary')}>افتح الحاسبة</Link>}
      />
    )
  }

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(calc => {
          const r = calc.result_data
          const detailed = isDetailedResult(r) ? (r as unknown as SolarSystemResult) : null
          return (
            <li key={calc.id} className="bg-surface border border-line rounded-xl p-5">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <h3 className="font-bold text-fg truncate">{calc.name}</h3>
                  <p className="text-xs text-fg-muted mt-0.5">
                    {formatDate(calc.created_at)}
                    {detailed && ` · ${SYSTEM_TYPES[detailed.systemType].label}`}
                  </p>
                </div>
                <button type="button" onClick={() => setToDelete(calc)} className="icon-btn -m-1.5 hover:text-danger-600" aria-label={`حذف ${calc.name}`}>
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <Stat
                  label="الألواح"
                  value={detailed
                    ? `${formatNumber(r?.panelCount, 0)} × ${formatNumber(detailed.panel.unitWatts, 0)}W`
                    : `${formatNumber(r?.panelCount, 0)} لوح`}
                />
                <Stat
                  label="البطاريات"
                  value={detailed && !detailed.battery ? 'بلا بطاريات' : formatUnit(r?.batteryCapacityKwh, 'kWh', 1)}
                />
                <Stat label="الإنفرتر" value={formatUnit(r?.inverterKva, 'kVA', 1)} />
                <Stat label="الاستهلاك" value={formatUnit(r?.totalDailyWh, 'Wh', 0)} />
              </dl>
            </li>
          )
        })}
      </ul>
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="حذف الحساب المحفوظ؟"
        description={toDelete ? `سيُحذف "${toDelete.name}" نهائياً.` : undefined}
        confirmLabel="حذف"
      />
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-neutral-100 px-3 py-2">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="font-bold text-fg nums">{value}</dd>
    </div>
  )
}
