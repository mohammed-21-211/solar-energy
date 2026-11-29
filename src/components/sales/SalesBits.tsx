import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useSalesActions } from '../../hooks/useSales'
import { QUOTE_CURRENCIES, CURRENCY_LIST, parseDecimal, todayISO } from '../../lib/quotes'
import {
  PAYMENT_METHODS, PAYMENT_METHOD_LIST, PAYMENT_STATUS_META, appliedAmount, emptyPaymentForm, hasErrors,
  orderBalance, orderCurrency, validatePayment, type PaymentErrors, type PaymentForm,
} from '../../lib/sales'
import { formatCurrency } from '../../lib/format'
import type { Order, PaymentMethod, PaymentStatus, QuoteCurrency } from '../../types'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'

// ======================================================
// عناصر المبيعات المشتركة: شارة الدفع، تنبيه الترحيل، نافذتا تسجيل الدفعة وإلغائها
// ======================================================

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status]
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}

export function SalesMigrationNotice() {
  return (
    <div className="mb-6 flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        جداول المبيعات والمدفوعات والمصاريف غير مطبَّقة على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000009_sales_payments_expenses.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}

/** تسجيل دفعة (جزئية أو كاملة). التحويل بين العملتين بسعر صرف يُدخله المدير ويُثبَّت في الدفعة */
export function PaymentDialog({ open, onClose, order, suggestedRate, onSaved }: {
  open: boolean
  onClose: () => void
  order: Pick<Order, 'id' | 'currency' | 'total_amount' | 'paid_amount' | 'status' | 'exchange_rate'>
  /** آخر سعر صرف مستخدم (اقتراح فقط) */
  suggestedRate?: number | null
  onSaved: () => void
}) {
  const { recordPayment, isSubmitting } = useSalesActions()
  const [form, setForm] = useState<PaymentForm>(() => emptyPaymentForm(order, todayISO()))
  const [errors, setErrors] = useState<PaymentErrors>({})
  const target = orderCurrency(order)
  const balance = orderBalance(order)

  useEffect(() => {
    if (!open) return
    setForm(emptyPaymentForm(order, todayISO()))
    setErrors({})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // بعد أول محاولة إرسال: التحقق مباشر أثناء الكتابة (لا يبقى خطأ قديم ظاهراً بعد تصحيح الحقل)
  const set = <K extends keyof PaymentForm>(key: K, value: PaymentForm[K]) => {
    const next = { ...form, [key]: value }
    setForm(next)
    if (hasErrors(errors)) setErrors(validatePayment(next, order))
  }

  const preview = useMemo(() => {
    if (form.currency === target) return null
    return appliedAmount(parseDecimal(form.amount), form.currency, target, parseDecimal(form.exchange_rate) || null)
  }, [form.amount, form.currency, form.exchange_rate, target])

  const submit = async () => {
    const e = validatePayment(form, order)
    setErrors(e)
    if (hasErrors(e)) return
    const { error } = await recordPayment(order.id, form)
    if (error) { toast.error(error); return }
    toast.success('سُجّلت الدفعة')
    onSaved()
    onClose()
  }

  const rateHint = form.currency !== target
    ? (order.exchange_rate ? `سعر الطلب المثبَّت: ${order.exchange_rate}` : suggestedRate ? `آخر سعر استُخدم: ${suggestedRate} — راجعه` : 'ليرات سورية لكل 1$')
    : undefined

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="تسجيل دفعة"
      description={`المتبقي على الطلب: ${formatCurrency(balance, target)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>تسجيل الدفعة</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="المبلغ" required error={errors.amount}>
          <Input inputMode="decimal" dir="ltr" value={form.amount} onChange={e => set('amount', e.target.value)} />
        </Field>
        <Field label="عملة الدفع">
          <Select value={form.currency} onChange={e => set('currency', e.target.value as QuoteCurrency)}>
            {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].label}</option>)}
          </Select>
        </Field>
        {form.currency !== target && (
          <Field label="سعر صرف الدولار (ليرة لكل 1$)" required error={errors.exchange_rate} hint={rateHint} className="sm:col-span-2">
            <Input inputMode="decimal" dir="ltr" value={form.exchange_rate} onChange={e => set('exchange_rate', e.target.value)} />
          </Field>
        )}
        {preview !== null && (
          <p className="sm:col-span-2 -mt-1 text-sm text-fg">
            تُحتسب على الطلب: <strong className="nums">{formatCurrency(preview, target)}</strong>
          </p>
        )}
        <Field label="طريقة الدفع">
          <Select value={form.method} onChange={e => set('method', e.target.value as PaymentMethod)}>
            {PAYMENT_METHOD_LIST.map(m => <option key={m} value={m}>{PAYMENT_METHODS[m]}</option>)}
          </Select>
        </Field>
        <Field label="تاريخ الدفع" required error={errors.paid_on}>
          <Input type="date" value={form.paid_on} onChange={e => set('paid_on', e.target.value)} />
        </Field>
        <Field label="رقم المرجع" hint="رقم الحوالة أو الشيك (اختياري)">
          <Input dir="ltr" value={form.reference} onChange={e => set('reference', e.target.value)} />
        </Field>
        <Field label="ملاحظة">
          <Input value={form.note} onChange={e => set('note', e.target.value)} />
        </Field>
        {balance > 0 && (
          <div className="sm:col-span-2">
            <Button variant="ghost" size="sm" onClick={() => { setErrors({}); setForm(f => ({ ...f, currency: target, exchange_rate: '', amount: String(balance) })) }}>
              تسديد كامل المتبقي ({formatCurrency(balance, target)})
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/** إلغاء دفعة بسبب إلزامي — الدفعة تبقى في السجل ولا تُحذف */
export function VoidPaymentDialog({ paymentId, onClose, onDone }: {
  paymentId: string | null
  onClose: () => void
  onDone: () => void
}) {
  const { voidPayment, isSubmitting } = useSalesActions()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (paymentId) { setReason(''); setError(null) }
  }, [paymentId])

  const submit = async () => {
    if (!reason.trim()) { setError('اذكر سبب الإلغاء'); return }
    if (!paymentId) return
    const res = await voidPayment(paymentId, reason.trim())
    if (res.error) { toast.error(res.error); return }
    toast.success('أُلغيت الدفعة وبقيت في السجل')
    onDone()
    onClose()
  }

  return (
    <Dialog
      open={paymentId !== null}
      onClose={onClose}
      title="إلغاء الدفعة؟"
      description="تبقى الدفعة في السجل بحالة ملغاة ولا تُحتسب من المدفوع. لا يمكن التراجع عن الإلغاء."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>رجوع</Button>
          <Button variant="danger" onClick={submit} loading={isSubmitting}>إلغاء الدفعة</Button>
        </>
      }
    >
      <Field label="سبب الإلغاء" required error={error}>
        <Textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}
