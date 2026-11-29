import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, Ban, CheckCircle2, CreditCard, FolderKanban, PackageCheck, Truck } from 'lucide-react'
import toast from 'react-hot-toast'
import { useOrder, useSalesActions } from '../../hooks/useSales'
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '../../lib/format'
import { lastUsedRate } from '../../lib/quotes'
import { useQuotes } from '../../hooks/useQuotes'
import { useProjectForOrder } from '../../hooks/useProjects'
import { ProjectFormDrawer } from '../../components/projects/ProjectsBits'
import {
  CHANNEL_LABELS, PAYMENT_METHODS, allowedOrderTransitions, orderBalance, orderBuyerName, orderCurrency, orderLabel,
  orderPaid, paymentStatusOf,
} from '../../lib/sales'
import { whatsappLink } from '../../lib/crm'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { ProfitPanel, TotalsBlock } from '../../components/quotes/QuoteBits'
import { PaymentDialog, PaymentStatusBadge, SalesMigrationNotice, VoidPaymentDialog } from '../../components/sales/SalesBits'
import type { OrderStatus } from '../../types'

// ======================================================
// صفحة الطلب: البنود، المجاميع (محسوبة في الخادم)، الدفعات الجزئية، الربح الداخلي، وانتقالات الحالة.
// التأكيد يخصم المخزون والإلغاء يعيده (دوال القاعدة) — الواجهة لا تغيّر المخزون ولا المبالغ بنفسها.
// ======================================================

const ACTIONS: Record<Exclude<OrderStatus, 'pending'>, { label: string; icon: typeof Truck }> = {
  confirmed: { label: 'تأكيد الطلب', icon: CheckCircle2 },
  shipped: { label: 'تم الشحن', icon: Truck },
  delivered: { label: 'تم التسليم', icon: PackageCheck },
  cancelled: { label: 'إلغاء الطلب', icon: Ban },
}

const CONFIRM_COPY: Record<OrderStatus, { title: string; label: string }> = {
  pending: { title: '', label: '' },
  confirmed: { title: 'تأكيد الطلب؟', label: 'تأكيد' },
  shipped: { title: 'تسجيل الشحن؟', label: 'تسجيل الشحن' },
  delivered: { title: 'تسجيل التسليم؟', label: 'تسجيل التسليم' },
  cancelled: { title: 'إلغاء الطلب؟', label: 'إلغاء الطلب' },
}

export default function AdminOrderDetail() {
  const { id } = useParams<{ id: string }>()
  const { order, payments, financial, isLoading, error, missingTable, refetch } = useOrder(id)
  const { quotes } = useQuotes()
  const navigate = useNavigate()
  const { project: linkedProject } = useProjectForOrder(id)
  const [projectOpen, setProjectOpen] = useState(false)
  const { setStatus, isSubmitting } = useSalesActions()
  const [pending, setPending] = useState<OrderStatus | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [payOpen, setPayOpen] = useState(false)
  const [voidId, setVoidId] = useState<string | null>(null)

  const suggestedRate = useMemo(() => lastUsedRate(quotes), [quotes])

  if (isLoading) return <SkeletonRows columns={3} />
  if (error) return <ErrorState message={error} onRetry={refetch} />
  if (!order) {
    return <EmptyState title="الطلب غير موجود" action={<Link to="/admin/orders" className="btn-secondary text-sm">العودة إلى الطلبات</Link>} />
  }

  const currency = orderCurrency(order)
  const items = order.items ?? []
  const paid = orderPaid(order)
  const balance = orderBalance(order)
  const payStatus = paymentStatusOf(order)
  const transitions = allowedOrderTransitions(order.status)
  const canPay = order.status !== 'cancelled' && balance > 0 && !missingTable
  const wa = order.phone ? whatsappLink(order.phone) : null
  const buyer = orderBuyerName(order)
  const net = (order.subtotal ?? order.total_amount) - (order.discount_amount ?? 0)

  const run = async () => {
    if (!pending) return
    const { error: err } = await setStatus(order.id, pending, pending === 'cancelled' ? cancelReason.trim() : '')
    if (err) { toast.error(err); setPending(null); return }
    toast.success(pending === 'cancelled' ? 'أُلغي الطلب' : 'تم تحديث حالة الطلب')
    setPending(null)
    setCancelReason('')
    refetch()
  }

  const confirmDescription = (s: OrderStatus): string => {
    if (s === 'confirmed') return 'يُخصم مخزون المنتجات في هذه اللحظة. إن كان المخزون غير كافٍ يُرفض التأكيد ولا يتغير شيء.'
    if (s === 'cancelled') return order.stock_deducted && items.some(i => i.product_id) ? 'يُعاد مخزون المنتجات إلى المستودع. لا يمكن التراجع عن الإلغاء.' : 'لا يمكن التراجع عن الإلغاء.'
    return 'لا يمكن الرجوع إلى حالة سابقة.'
  }

  return (
    <div>
      <Link to="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> كل الطلبات
      </Link>

      {missingTable && <SalesMigrationNotice />}

      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl text-fg flex flex-wrap items-center gap-3">
            <span dir="ltr" className="font-mono">{orderLabel(order)}</span>
            <OrderStatusBadge status={order.status} />
            {order.status !== 'cancelled' && !missingTable && <PaymentStatusBadge status={payStatus} />}
          </h1>
          <p className="text-sm text-neutral-600 mt-1.5">
            {order.channel ? CHANNEL_LABELS[order.channel] : 'المتجر'} · {formatDateTime(order.created_at)}
          </p>
          {order.status === 'cancelled' && (
            <p className="text-xs text-danger-700 mt-1">
              ألغي {order.cancelled_at ? formatDate(order.cancelled_at) : ''}{order.cancel_reason ? ` — ${order.cancel_reason}` : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {linkedProject ? (
            <Link to={`/admin/projects/${linkedProject.id}`} className="btn-secondary text-sm inline-flex items-center gap-2">
              <FolderKanban className="w-4 h-4" aria-hidden /> المشروع <span dir="ltr" className="font-mono">{linkedProject.project_number}</span>
            </Link>
          ) : order.status !== 'cancelled' && !missingTable && (
            <Button variant="secondary" icon={<FolderKanban className="w-4 h-4" aria-hidden />} onClick={() => setProjectOpen(true)}>إنشاء مشروع تركيب</Button>
          )}
          {canPay && (
            <Button icon={<CreditCard className="w-4 h-4" aria-hidden />} onClick={() => setPayOpen(true)}>تسجيل دفعة</Button>
          )}
          {transitions.map(s => {
            const meta = ACTIONS[s as Exclude<OrderStatus, 'pending'>]
            const Icon = meta.icon
            return (
              <Button key={s} variant={s === 'cancelled' ? 'danger' : 'secondary'} icon={<Icon className="w-4 h-4" aria-hidden />}
                onClick={() => setPending(s)}>
                {meta.label}
              </Button>
            )
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        <div className="space-y-6 min-w-0">
          <Card title="المشتري">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              <Info label="الاسم">
                {order.customer_id
                  ? <Link to={`/admin/customers/${order.customer_id}`} className="text-primary-700 hover:underline">{buyer}</Link>
                  : buyer}
              </Info>
              <Info label="الهاتف">
                {order.phone || order.user?.phone ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <a href={`tel:${order.phone}`} dir="ltr" className="nums text-primary-700 hover:underline">{order.phone || order.user?.phone}</a>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-success-700 hover:underline">واتساب</a>}
                  </span>
                ) : '—'}
              </Info>
              <Info label="العنوان">{order.shipping_address || '—'}</Info>
              <Info label="العملة">
                {currency === 'USD' ? 'دولار أمريكي' : 'ليرة سورية'}
                {order.exchange_rate ? <span className="text-fg-muted nums"> — سعر الصرف {formatCurrency(order.exchange_rate, 'SYP')}/$</span> : null}
              </Info>
              {order.source_quote_id && (
                <Info label="المصدر">
                  <Link to={`/admin/quotes/${order.source_quote_id}`} className="text-primary-700 hover:underline">عرض السعر الأصلي</Link>
                </Info>
              )}
              {order.confirmed_at && <Info label="تاريخ التأكيد">{formatDate(order.confirmed_at)}</Info>}
              {order.shipped_at && <Info label="تاريخ الشحن">{formatDate(order.shipped_at)}</Info>}
              {order.delivered_at && <Info label="تاريخ التسليم">{formatDate(order.delivered_at)}</Info>}
            </dl>
            {order.notes && <p className="mt-4 text-sm text-fg whitespace-pre-line border-t border-line pt-3">{order.notes}</p>}
          </Card>

          <Card title="البنود" flush>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">بنود الطلب {orderLabel(order)}</caption>
                <thead className="bg-bg">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-start">البند</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-center">الكمية</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-end">سعر الوحدة</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-end">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-neutral-600">لا بنود مسجّلة لهذا الطلب.</td></tr>
                  )}
                  {items.map(i => (
                    <tr key={i.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-fg">{i.name || i.product?.name || 'منتج'}</p>
                        {i.description && <p className="text-xs text-neutral-600 mt-0.5">{i.description}</p>}
                      </td>
                      <td className="px-4 py-3 text-center nums">{formatNumber(i.quantity, 3)} {i.unit ?? ''}</td>
                      <td className="px-4 py-3 text-end nums">{formatCurrency(i.unit_price, currency)}</td>
                      <td className="px-4 py-3 text-end nums font-medium">{formatCurrency(i.line_total ?? i.unit_price * i.quantity, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {!missingTable && (
            <Card title="الدفعات" description="سجل إلحاقي: الدفعة الملغاة تبقى ظاهرة بسبب إلغائها ولا تُحتسب." flush>
              {payments.length === 0 ? (
                <p className="px-5 py-6 text-sm text-neutral-600">لا دفعات مسجّلة بعد.</p>
              ) : (
                <ul className="divide-y divide-line" aria-label="دفعات الطلب">
                  {payments.map(p => (
                    <li key={p.id} className="px-5 py-3.5 flex flex-wrap items-start justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className={p.voided_at ? 'font-medium text-neutral-500 line-through nums' : 'font-medium text-fg nums'}>
                          {formatCurrency(p.amount, p.currency)}
                          {p.currency !== currency && (
                            <span className="no-underline text-fg-muted text-xs"> ← {formatCurrency(p.applied_amount, currency)} بسعر {formatNumber(p.exchange_rate ?? 0, 4)}</span>
                          )}
                        </p>
                        <p className="text-xs text-neutral-600 mt-0.5">
                          {PAYMENT_METHODS[p.method]} · {formatDate(p.paid_on)}
                          {p.reference && <> · <span dir="ltr">{p.reference}</span></>}
                          {p.note && <> · {p.note}</>}
                        </p>
                        {p.voided_at && (
                          <p className="text-xs text-danger-700 mt-1">ملغاة {formatDate(p.voided_at)} — {p.void_reason}</p>
                        )}
                      </div>
                      {!p.voided_at && (
                        <Button variant="ghost" size="sm" onClick={() => setVoidId(p.id)} aria-label={`إلغاء دفعة ${formatCurrency(p.amount, p.currency)}`}>
                          إلغاء الدفعة
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4" aria-label="ملخص الطلب">
          <Card title="الإجمالي">
            <TotalsBlock
              totals={{
                subtotal: order.subtotal ?? order.total_amount, discount: order.discount_amount ?? 0,
                tax: order.tax_amount ?? 0, total: order.total_amount,
              }}
              currency={currency}
              rate={order.exchange_rate ?? null}
              discountLabel={order.discount_type === 'percent' ? `الخصم (${formatNumber(order.discount_value ?? 0, 2)}%)` : 'الخصم'}
            />
            {!missingTable && order.status !== 'cancelled' && (
              <dl className="mt-4 pt-4 border-t border-line text-sm space-y-2">
                <div className="flex justify-between gap-3"><dt className="text-fg-muted">المدفوع</dt><dd className="font-medium text-success-700 nums">{formatCurrency(paid, currency)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-fg-muted">المتبقي</dt><dd className={balance > 0 ? 'font-bold text-warning-700 nums' : 'font-medium text-fg nums'}>{formatCurrency(balance, currency)}</dd></div>
              </dl>
            )}
          </Card>

          {financial && (
            <ProfitPanel
              currency={currency}
              totals={{
                costTotal: financial.cost_total,
                profit: financial.profit,
                uncostedItems: financial.uncosted_items,
                margin: financial.profit === null || net <= 0 ? null : financial.profit / net,
              }}
            />
          )}
        </aside>
      </div>

      <PaymentDialog open={payOpen} onClose={() => setPayOpen(false)} order={order} suggestedRate={suggestedRate} onSaved={refetch} />
      <VoidPaymentDialog paymentId={voidId} onClose={() => setVoidId(null)} onDone={refetch} />

      {/* الإلغاء بسبب اختياري يُحفظ في الطلب */}
      <Dialog
        open={pending === 'cancelled'}
        onClose={() => setPending(null)}
        title={CONFIRM_COPY.cancelled.title}
        description={confirmDescription('cancelled')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>رجوع</Button>
            <Button variant="danger" onClick={run} loading={isSubmitting}>{CONFIRM_COPY.cancelled.label}</Button>
          </>
        }
      >
        <Field label="سبب الإلغاء" hint="اختياري — يُحفظ في سجل الطلب">
          <Textarea rows={3} value={cancelReason} onChange={e => setCancelReason(e.target.value)} />
        </Field>
      </Dialog>

      <ConfirmDialog
        open={pending !== null && pending !== 'cancelled'}
        onClose={() => setPending(null)}
        onConfirm={run}
        title={pending ? CONFIRM_COPY[pending].title : ''}
        description={pending ? confirmDescription(pending) : undefined}
        confirmLabel={pending ? CONFIRM_COPY[pending].label : undefined}
        tone="primary"
        loading={isSubmitting}
      />

      <ProjectFormDrawer
        open={projectOpen}
        onClose={() => setProjectOpen(false)}
        initial={{
          name: `تركيب منظومة — ${buyer}`, order_id: order.id, customer_id: order.customer_id ?? '',
          address: order.shipping_address ?? '', currency: currency,
        }}
        onSaved={newId => { if (newId) navigate(`/admin/projects/${newId}`) }}
      />
    </div>
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-fg-muted text-xs mb-0.5">{label}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  )
}
