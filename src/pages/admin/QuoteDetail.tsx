import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Copy, Download, Pencil, Send, Share2, ShoppingCart, Trash2, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCompany } from '../../context/CompanyContext'
import { useQuote, useQuoteActions } from '../../hooks/useQuotes'
import { useOrderForQuote, useSalesActions } from '../../hooks/useSales'
import {
  QUOTE_STATUS_META, computeQuoteTotals, daysUntilExpiry, effectiveStatus, isEditable, todayISO,
} from '../../lib/quotes'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import { whatsappLink } from '../../lib/crm'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { ProfitPanel, QuoteStatusBadge, QuotesMigrationNotice, TotalsBlock } from '../../components/quotes/QuoteBits'
import type { QuoteStatus } from '../../types'

// ======================================================
// تفاصيل عرض السعر: الإجراءات حسب الحالة، البنود، المجاميع، الربح الداخلي، وملف PDF
// ======================================================

type Pending = { kind: 'send' | 'accepted' | 'rejected' | 'delete' | 'convert' } | null

export default function AdminQuoteDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const company = useCompany()
  const { quote, items, isLoading, error, missingTable, refetch } = useQuote(id)
  const { setStatus, deleteQuote, isSubmitting } = useQuoteActions()
  const { order: linkedOrder, refetch: refetchOrder } = useOrderForQuote(id)
  const { createSaleFromQuote, isSubmitting: converting } = useSalesActions()
  const [pending, setPending] = useState<Pending>(null)
  const [pdfBusy, setPdfBusy] = useState(false)

  const totals = useMemo(() => {
    if (!quote) return null
    // نعرض ما حسبه الخادم وحُفظ (المرجع)، ونستخدم المحرك للهامش فقط
    const base = computeQuoteTotals({
      currency: quote.currency, exchangeRate: quote.exchange_rate, discountType: quote.discount_type,
      discountValue: quote.discount_value, taxRate: quote.tax_rate,
      items: items.map(i => ({ quantity: i.quantity, unit_price: i.unit_price, unit_cost: i.unit_cost, cost_currency: i.cost_currency })),
    })
    return {
      ...base,
      subtotal: quote.subtotal, discount: quote.discount_amount, tax: quote.tax_amount, total: quote.total,
      costTotal: quote.cost_total, uncostedItems: quote.uncosted_items,
      profit: quote.cost_total === null ? null : quote.subtotal - quote.discount_amount - quote.cost_total,
      margin: quote.cost_total === null || quote.subtotal - quote.discount_amount <= 0
        ? null : (quote.subtotal - quote.discount_amount - quote.cost_total) / (quote.subtotal - quote.discount_amount),
    }
  }, [quote, items])

  if (isLoading) return <SkeletonRows columns={3} />
  if (missingTable) return <QuotesMigrationNotice />
  if (error) return <ErrorState message={error} onRetry={refetch} />
  if (!quote || !totals) {
    return <EmptyState title="العرض غير موجود" action={<Link to="/admin/quotes" className="btn-secondary text-sm">العودة إلى العروض</Link>} />
  }

  const display = effectiveStatus(quote)
  const days = quote.status === 'sent' ? daysUntilExpiry(quote.valid_until, todayISO()) : null
  const wa = quote.recipient_phone ? whatsappLink(quote.recipient_phone) : null

  const buildPdf = async () => {
    const { generateQuotePdf, quotePdfFileName } = await import('../../lib/pdf/quotePdf')
    const bytes = await generateQuotePdf({ quote, items, company })
    return { bytes, name: quotePdfFileName(quote) }
  }

  const download = async () => {
    setPdfBusy(true)
    try {
      const { bytes, name } = await buildPdf()
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      toast.error(e instanceof Error ? `تعذّر إنشاء الملف: ${e.message}` : 'تعذّر إنشاء ملف PDF')
    } finally {
      setPdfBusy(false)
    }
  }

  // مشاركة الملف نفسه (واتساب وغيره) حيث يدعمها الجهاز، وإلا ينزّل الملف
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
  const share = async () => {
    setPdfBusy(true)
    try {
      const { bytes, name } = await buildPdf()
      const file = new File([bytes as BlobPart], name, { type: 'application/pdf' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `عرض سعر ${quote.quote_number}` })
      } else {
        toast('جهازك لا يدعم مشاركة الملفات، استخدم «تنزيل PDF»', { icon: 'ℹ️' })
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast.error('تعذّرت المشاركة')
    } finally {
      setPdfBusy(false)
    }
  }

  const run = async () => {
    if (!pending) return
    if (pending.kind === 'delete') {
      const { error: err } = await deleteQuote(quote.id)
      if (err) { toast.error(err); return }
      toast.success('حُذفت المسودة')
      navigate('/admin/quotes')
      return
    }
    if (pending.kind === 'convert') {
      const res = await createSaleFromQuote(quote.id)
      setPending(null)
      if (res.error) { toast.error(res.error); return }
      toast.success('حُوِّل العرض إلى أمر بيع وخُصم المخزون')
      refetchOrder()
      navigate(`/admin/orders/${res.id}`)
      return
    }
    const target: QuoteStatus = pending.kind === 'send' ? 'sent' : pending.kind
    const { error: err } = await setStatus(quote.id, target)
    if (err) { toast.error(err); setPending(null); return }
    toast.success(target === 'sent' ? 'صدر العرض وأصبح محتواه مثبّتاً' : target === 'accepted' ? 'سُجّل العرض مقبولاً' : 'سُجّل العرض مرفوضاً')
    setPending(null)
    refetch()
  }

  const confirmCopy: Record<NonNullable<Pending>['kind'], { title: string; description: string; label: string; tone: 'primary' | 'danger' }> = {
    send: { title: 'إصدار العرض؟', description: 'بعد الإصدار يُثبَّت المحتوى ولا يمكن تعديله. إن احتجت تغييراً انسخه كمسودة جديدة.', label: 'إصدار', tone: 'primary' },
    accepted: { title: 'تسجيل العرض مقبولاً؟', description: 'لا يمكن تغيير الحالة بعد ذلك.', label: 'تسجيل القبول', tone: 'primary' },
    rejected: { title: 'تسجيل العرض مرفوضاً؟', description: 'لا يمكن تغيير الحالة بعد ذلك.', label: 'تسجيل الرفض', tone: 'danger' },
    convert: { title: 'تحويل العرض إلى أمر بيع؟', description: 'يُنشأ أمر بيع مؤكَّد بنفس بنود العرض وأسعاره المثبَّتة، ويُخصم مخزون المنتجات. إن كان المخزون غير كافٍ يُرفض التحويل ولا يتغير شيء.', label: 'تحويل إلى أمر بيع', tone: 'primary' },
    delete: { title: 'حذف المسودة؟', description: 'تُحذف المسودة وبنودها نهائياً. العروض الصادرة لا تُحذف.', label: 'حذف', tone: 'danger' },
  }

  return (
    <div>
      <Link to="/admin/quotes" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> كل العروض
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl text-fg flex flex-wrap items-center gap-3">
            <span dir="ltr" className="font-mono">{quote.quote_number}</span>
            <QuoteStatusBadge status={display} />
          </h1>
          <p className="text-sm text-neutral-600 mt-1.5">{quote.title || `عرض سعر لـ ${quote.recipient_name}`}</p>
          {days !== null && display === 'sent' && (
            <p className="text-xs text-neutral-600 mt-1">{days === 0 ? 'ينتهي اليوم' : `ينتهي بعد ${formatNumber(days, 0)} يوم`}</p>
          )}
          {display === 'expired' && <p className="text-xs text-warning-700 mt-1">انتهت صلاحية العرض ولم يُرَدّ عليه. يمكنك تسجيل الرد أو نسخه كمسودة بتاريخ جديد.</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" loading={pdfBusy} icon={<Download className="w-4 h-4" aria-hidden />} onClick={download}>تنزيل PDF</Button>
          {canShareFiles && (
            <Button variant="secondary" loading={pdfBusy} icon={<Share2 className="w-4 h-4" aria-hidden />} onClick={share}>مشاركة</Button>
          )}
          <Button variant="secondary" icon={<Copy className="w-4 h-4" aria-hidden />} onClick={() => navigate(`/admin/quotes/new?from=${quote.id}`)}>نسخ كمسودة</Button>
          {isEditable(quote.status) && (
            <>
              <Button variant="secondary" icon={<Pencil className="w-4 h-4" aria-hidden />} onClick={() => navigate(`/admin/quotes/${quote.id}/edit`)}>تعديل</Button>
              <Button icon={<Send className="w-4 h-4" aria-hidden />} onClick={() => setPending({ kind: 'send' })}>إصدار العرض</Button>
              <Button variant="danger" icon={<Trash2 className="w-4 h-4" aria-hidden />} onClick={() => setPending({ kind: 'delete' })}>حذف</Button>
            </>
          )}
          {quote.status === 'accepted' && (linkedOrder
            ? <Link to={`/admin/orders/${linkedOrder.id}`} className="btn-secondary text-sm inline-flex items-center gap-2">
                <ShoppingCart className="w-4 h-4" aria-hidden /> أمر البيع <span dir="ltr" className="font-mono">{linkedOrder.order_number}</span>
              </Link>
            : <Button icon={<ShoppingCart className="w-4 h-4" aria-hidden />} onClick={() => setPending({ kind: 'convert' })}>تحويل إلى أمر بيع</Button>)}
          {quote.status === 'sent' && (
            <>
              <Button icon={<CheckCircle2 className="w-4 h-4" aria-hidden />} onClick={() => setPending({ kind: 'accepted' })}>قبله العميل</Button>
              <Button variant="danger" icon={<XCircle className="w-4 h-4" aria-hidden />} onClick={() => setPending({ kind: 'rejected' })}>رفضه العميل</Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        <div className="space-y-6 min-w-0">
          <Card title="المستلم">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              <Info label="الاسم">
                {quote.customer_id
                  ? <Link to={`/admin/customers/${quote.customer_id}`} className="text-primary-700 hover:underline">{quote.recipient_name}</Link>
                  : quote.recipient_name}
              </Info>
              <Info label="الهاتف">
                {quote.recipient_phone ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <a href={`tel:${quote.recipient_phone}`} dir="ltr" className="nums text-primary-700 hover:underline">{quote.recipient_phone}</a>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-success-700 hover:underline">واتساب</a>}
                  </span>
                ) : '—'}
              </Info>
              <Info label="البريد">{quote.recipient_email || '—'}</Info>
              <Info label="العنوان">{quote.recipient_address || '—'}</Info>
              <Info label="تاريخ العرض">{formatDate(quote.issue_date)}</Info>
              <Info label="صالح حتى">{quote.valid_until ? formatDate(quote.valid_until) : '—'}</Info>
              {quote.issued_at && <Info label="تاريخ الإصدار">{formatDate(quote.issued_at)}</Info>}
              {quote.responded_at && <Info label={quote.status === 'accepted' ? 'تاريخ القبول' : 'تاريخ الرفض'}>{formatDate(quote.responded_at)}</Info>}
              <Info label="العملة">
                {quote.currency === 'USD' ? 'دولار أمريكي' : 'ليرة سورية'}
                {quote.exchange_rate ? <span className="text-fg-muted nums"> — سعر الصرف {formatCurrency(quote.exchange_rate, 'SYP')}/$</span> : null}
              </Info>
            </dl>
          </Card>

          <Card title="البنود" flush>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">بنود عرض السعر</caption>
                <thead className="bg-bg">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-start">البند</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-center">الكمية</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-end">سعر الوحدة</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-neutral-600 text-end">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map(i => (
                    <tr key={i.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-fg">{i.name}</p>
                        {i.description && <p className="text-xs text-neutral-600 mt-0.5">{i.description}</p>}
                      </td>
                      <td className="px-4 py-3 text-center nums">{formatNumber(i.quantity, 3)} {i.unit}</td>
                      <td className="px-4 py-3 text-end nums">{formatCurrency(i.unit_price, quote.currency)}</td>
                      <td className="px-4 py-3 text-end nums font-medium">{formatCurrency(i.line_total, quote.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {(quote.terms || quote.notes) && (
            <Card title="الشروط والملاحظات">
              {quote.terms && <p className="text-sm text-fg whitespace-pre-line">{quote.terms}</p>}
              {quote.notes && <p className="text-sm text-fg-muted whitespace-pre-line mt-3">{quote.notes}</p>}
            </Card>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4" aria-label="ملخص العرض">
          <Card title="الإجمالي">
            <TotalsBlock
              totals={totals}
              currency={quote.currency}
              rate={quote.exchange_rate}
              discountLabel={quote.discount_type === 'percent' ? `الخصم (${formatNumber(quote.discount_value, 2)}%)` : 'الخصم'}
            />
          </Card>
          <ProfitPanel totals={totals} currency={quote.currency} />
          <p className="text-xs text-neutral-600">
            الحالة الحالية: {QUOTE_STATUS_META[display].label}. الأرقام أعلاه محسوبة في الخادم وقت الحفظ.
          </p>
        </aside>
      </div>

      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        onConfirm={run}
        title={pending ? confirmCopy[pending.kind].title : ''}
        description={pending ? confirmCopy[pending.kind].description : undefined}
        confirmLabel={pending ? confirmCopy[pending.kind].label : undefined}
        tone={pending ? confirmCopy[pending.kind].tone : 'primary'}
        loading={isSubmitting || converting}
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
