import { useEffect, useState } from 'react'
import { AlertTriangle, TrendingUp } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCan } from '../../context/AuthContext'
import { useQuoteActions } from '../../hooks/useQuotes'
import {
  QUOTE_CURRENCIES, QUOTE_STATUS_META, equivalentTotal, parseDecimal, type QuoteDisplayStatus, type QuoteTotals,
} from '../../lib/quotes'
import { formatCurrency, formatPercent } from '../../lib/format'
import type { QuoteCurrency, QuoteSettings } from '../../types'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Field, Input, Textarea } from '../ui/Field'

// ======================================================
// عناصر العروض المشتركة: الشارة، تنبيه الترحيل، المجاميع، لوحة الربح الداخلية، نافذة الإعدادات
// ======================================================

export function QuoteStatusBadge({ status }: { status: QuoteDisplayStatus }) {
  const meta = QUOTE_STATUS_META[status]
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}

export function QuotesMigrationNotice() {
  return (
    <div className="mb-6 flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        جداول عروض الأسعار غير مطبَّقة على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000008_quotes.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}

/** كتلة المجاميع: المجموع، الخصم، الضريبة، الإجمالي، والمعادل بالعملة الأخرى عند توفر سعر الصرف */
export function TotalsBlock({ totals, currency, rate, discountLabel }: {
  totals: Pick<QuoteTotals, 'subtotal' | 'discount' | 'tax' | 'total'>
  currency: QuoteCurrency
  rate: number | null
  /** مثل «خصم (10%)» */
  discountLabel?: string
}) {
  const fmt = (n: number) => formatCurrency(n, currency)
  const equiv = equivalentTotal(totals.total, currency, rate)
  return (
    <dl className="text-sm space-y-2">
      <Row label="مجموع البنود" value={fmt(totals.subtotal)} />
      {totals.discount > 0 && <Row label={discountLabel ?? 'الخصم'} value={`− ${fmt(totals.discount)}`} />}
      {totals.tax > 0 && <Row label="الضريبة" value={fmt(totals.tax)} />}
      <div className="border-t border-line pt-3 mt-1 flex items-baseline justify-between gap-3">
        <dt className="font-bold text-fg">الإجمالي</dt>
        <dd className="text-lg font-extrabold text-fg nums">{fmt(totals.total)}</dd>
      </div>
      {equiv && (
        <p className="text-xs text-neutral-600 text-end nums">
          ≈ {formatCurrency(equiv.amount, equiv.currency)} بسعر صرف {formatCurrency(rate, 'SYP')} للدولار
        </p>
      )}
    </dl>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="text-fg nums">{value}</dd>
    </div>
  )
}

/** تكلفة وربح العرض — داخلية للإدارة فقط، لا تدخل ملف PDF إطلاقاً */
/** يعرض أبناءه لمن يملك صلاحية التكلفة والربح فقط (costs) */
export function CostOnly({ children }: { children: React.ReactNode }) {
  return useCan('costs') ? <>{children}</> : null
}

export function ProfitPanel({ totals, currency }: {
  totals: Pick<QuoteTotals, 'costTotal' | 'profit' | 'margin' | 'uncostedItems'>
  currency: QuoteCurrency
}) {
  const canCosts = useCan('costs')
  if (!canCosts) return null
  return (
    <section aria-label="الربح (داخلي)" className="rounded-xl border border-dashed border-neutral-300 bg-bg p-4">
      <h3 className="flex items-center gap-2 text-sm font-bold text-fg mb-1">
        <TrendingUp className="w-4 h-4 text-primary-600" aria-hidden />
        الربح التقديري
        <span className="text-xs font-normal text-neutral-600">داخلي — لا يظهر في ملف PDF</span>
      </h3>
      {totals.profit === null ? (
        <p className="text-sm text-neutral-600 mt-2">
          لا تكلفة مُدخلة لأي بند، فلا يمكن حساب الربح. أدخل سعر الشراء لبنود العرض أو حدّده في صفحة المنتجات.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 mt-3 text-sm">
            <div>
              <dt className="text-fg-muted text-xs">التكلفة</dt>
              <dd className="font-bold text-fg nums">{formatCurrency(totals.costTotal, currency)}</dd>
            </div>
            <div>
              <dt className="text-fg-muted text-xs">الربح</dt>
              <dd className={totals.profit < 0 ? 'font-bold text-danger-700 nums' : 'font-bold text-success-700 nums'}>
                {formatCurrency(totals.profit, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted text-xs">الهامش</dt>
              <dd className="font-bold text-fg nums">{totals.margin === null ? '—' : formatPercent(totals.margin, 1)}</dd>
            </div>
          </dl>
          {totals.uncostedItems > 0 && (
            <p className="mt-3 text-xs text-warning-800 bg-warning-50 border border-warning-200 rounded-lg px-3 py-2">
              {totals.uncostedItems === 1 ? 'بند واحد بلا تكلفة' : `${totals.uncostedItems} بنود بلا تكلفة`}:
              الربح أعلاه أعلى من الحقيقي لأن تكلفتها لم تُحتسب.
            </p>
          )}
        </>
      )}
    </section>
  )
}

// ------------------------------------------------------
// إعدادات العروض (بادئة الترقيم، الصلاحية، الضريبة، الشروط)
// ------------------------------------------------------
export function QuoteSettingsDialog({ open, onClose, settings, onSaved }: {
  open: boolean
  onClose: () => void
  settings: QuoteSettings | null
  onSaved: () => void
}) {
  const { saveSettings, isSubmitting } = useQuoteActions()
  const [prefix, setPrefix] = useState('Q')
  const [validity, setValidity] = useState('15')
  const [tax, setTax] = useState('0')
  const [terms, setTerms] = useState('')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setPrefix(settings?.number_prefix ?? 'Q')
    setValidity(String(settings?.validity_days ?? 15))
    setTax(String(settings?.tax_rate ?? 0))
    setTerms(settings?.default_terms ?? '')
    setNotes(settings?.default_notes ?? '')
    setErrors({})
  }, [open, settings])

  const submit = async () => {
    const e: Record<string, string> = {}
    if (!/^[A-Za-z0-9]{1,8}$/.test(prefix.trim())) e.prefix = 'أحرف أو أرقام لاتينية فقط، حتى 8'
    const v = parseDecimal(validity)
    if (!Number.isInteger(v) || v < 1 || v > 365) e.validity = 'عدد أيام بين 1 و365'
    const t = parseDecimal(tax.trim() === '' ? '0' : tax)
    if (!Number.isFinite(t) || t < 0 || t > 100) e.tax = 'نسبة بين 0 و100'
    setErrors(e)
    if (Object.keys(e).length) return

    const { error } = await saveSettings({
      number_prefix: prefix.trim(), validity_days: v, tax_rate: t, default_terms: terms.trim(), default_notes: notes.trim(),
    })
    if (error) { toast.error(error); return }
    toast.success('حُفظت إعدادات العروض')
    onSaved()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="إعدادات عروض الأسعار"
      description="تُطبَّق على العروض الجديدة فقط. العروض الصادرة لا تتغير."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>حفظ</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="بادئة الترقيم" error={errors.prefix} hint="مثال: Q-2026-0001">
            <Input dir="ltr" value={prefix} onChange={e => setPrefix(e.target.value)} maxLength={8} />
          </Field>
          <Field label="مدة الصلاحية (أيام)" error={errors.validity}>
            <Input inputMode="numeric" value={validity} onChange={e => setValidity(e.target.value)} />
          </Field>
          <Field label="الضريبة الافتراضية (%)" error={errors.tax} hint="0 إن لم تُطبَّق ضريبة">
            <Input inputMode="decimal" value={tax} onChange={e => setTax(e.target.value)} />
          </Field>
        </div>
        <Field label="الشروط والأحكام الافتراضية" hint="تظهر في أسفل كل عرض جديد ويمكن تعديلها لكل عرض">
          <Textarea rows={5} value={terms} onChange={e => setTerms(e.target.value)} placeholder="مثال: الدفع 50% مقدماً والباقي عند التسليم…" />
        </Field>
        <Field label="ملاحظات افتراضية">
          <Textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
        <p className="text-xs text-neutral-600">
          العملات المتاحة في العروض: {Object.values(QUOTE_CURRENCIES).map(c => c.label).join(' و')}. سعر الصرف يُدخل في كل عرض ويُثبَّت فيه.
        </p>
      </div>
    </Dialog>
  )
}
