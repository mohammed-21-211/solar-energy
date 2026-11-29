import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Package, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCustomers, useLeads } from '../../hooks/useCrm'
import { useProducts } from '../../hooks/useProducts'
import { useProductCosts } from '../../hooks/useInventory'
import { useQuote, useQuoteActions, useQuoteSettings, useQuotes } from '../../hooks/useQuotes'
import { useRecentRates } from '../../hooks/useExchangeRates'
import { latestRate } from '../../lib/exchangeRates'
import {
  CURRENCY_LIST, QUOTE_CURRENCIES, computeQuoteTotals, duplicateForm, emptyItem, emptyQuoteForm,
  formToPayload, hasQuoteErrors, itemFromProduct, lastUsedRate, parseDecimal, parseForm, quoteToForm,
  validateQuote, type QuoteErrors, type QuoteForm, type QuoteItemForm,
} from '../../lib/quotes'
import { formatCurrency, formatNumber } from '../../lib/format'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { CostOnly, ProfitPanel, QuotesMigrationNotice, TotalsBlock } from '../../components/quotes/QuoteBits'
import type { QuoteCurrency } from '../../types'

// ======================================================
// محرّر عرض السعر: مسودة جديدة، تعديل مسودة، أو نسخة من عرض سابق (?from=)
// المجاميع هنا معاينة فقط؛ الحفظ عبر save_quote والخادم يعيد حسابها.
// ======================================================

export default function AdminQuoteEditor() {
  const { id } = useParams<{ id: string }>()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const fromId = params.get('from') ?? undefined
  const editing = Boolean(id)

  const { settings, isLoading: settingsLoading } = useQuoteSettings()
  const { quotes } = useQuotes()
  const existing = useQuote(id ?? fromId)
  const { customers } = useCustomers()
  const { leads } = useLeads()
  const { products } = useProducts({ maxPrice: 1_000_000_000_000 })
  const { costs } = useProductCosts()
  const { saveQuote, isSubmitting } = useQuoteActions()

  const [form, setForm] = useState<QuoteForm | null>(null)
  const [errors, setErrors] = useState<QuoteErrors>({})
  const [productQuery, setProductQuery] = useState('')
  const initialised = useRef(false)

  const sourceLoading = (editing || Boolean(fromId)) && existing.isLoading
  const ready = !settingsLoading && !sourceLoading

  // تهيئة النموذج مرة واحدة بعد جاهزية الإعدادات والعرض المصدر
  useEffect(() => {
    if (!ready || initialised.current) return
    if (editing || fromId) {
      if (!existing.quote) return
      initialised.current = true
      setForm(editing ? quoteToForm(existing.quote, existing.items) : duplicateForm(existing.quote, existing.items, settings))
      return
    }
    initialised.current = true
    const base = emptyQuoteForm(settings)
    const customer = customers.find(c => c.id === params.get('customer'))
    const lead = leads.find(l => l.id === params.get('lead'))
    setForm({
      ...base,
      customer_id: customer?.id ?? '',
      lead_id: lead?.id ?? '',
      recipient_name: customer?.name ?? lead?.name ?? '',
      recipient_phone: customer?.phone ?? lead?.phone ?? '',
      recipient_email: customer?.email ?? lead?.email ?? '',
      recipient_address: customer?.address ?? '',
    })
  }, [ready, editing, fromId, existing.quote, existing.items, settings, customers, leads, params])

  const parsed = useMemo(() => (form ? parseForm(form) : null), [form])
  const totals = useMemo(() => (parsed ? computeQuoteTotals(parsed) : null), [parsed])
  // الاقتراح: أحدث سعر مسجَّل في جدول أسعار الصرف، وإلا آخر سعر استُخدم في عرض سابق
  const recentRates = useRecentRates()
  const tableRate = useMemo(() => latestRate(recentRates), [recentRates])
  const suggestedRate = useMemo(() => tableRate ?? lastUsedRate(quotes), [tableRate, quotes])

  if (!ready || (!form && (editing || fromId) && !existing.error && !existing.missingTable && !existing.quote && existing.isLoading)) {
    return <SkeletonRows columns={3} />
  }
  if (existing.missingTable) return <QuotesMigrationNotice />
  if (existing.error) return <ErrorState message={existing.error} onRetry={existing.refetch} />
  if ((editing || fromId) && !existing.quote) {
    return <EmptyState title="العرض غير موجود" action={<Link to="/admin/quotes" className="btn-secondary text-sm">العودة إلى العروض</Link>} />
  }
  if (editing && existing.quote && existing.quote.status !== 'draft') {
    return (
      <EmptyState
        title="العرض صادر ولا يمكن تعديله"
        description="محتوى العرض الصادر مثبّت. انسخه كمسودة جديدة لإجراء أي تغيير."
        action={<Link to={`/admin/quotes/${existing.quote.id}`} className="btn-secondary text-sm">عرض العرض</Link>}
      />
    )
  }
  if (!form || !parsed || !totals) return <SkeletonRows columns={3} />

  const set = <K extends keyof QuoteForm>(key: K, value: QuoteForm[K]) => setForm(f => (f ? { ...f, [key]: value } : f))
  const setItem = (key: string, patch: Partial<QuoteItemForm>) =>
    setForm(f => (f ? { ...f, items: f.items.map(i => (i.key === key ? { ...i, ...patch } : i)) } : f))

  const rate = parsed.exchangeRate
  const currency = form.currency

  const pickRecipient = (kind: 'customer' | 'lead', value: string) => {
    if (kind === 'customer') {
      const c = customers.find(x => x.id === value)
      setForm(f => f && {
        ...f, customer_id: value,
        ...(c ? { recipient_name: c.name, recipient_phone: c.phone, recipient_email: c.email, recipient_address: c.address } : {}),
      })
    } else {
      const l = leads.find(x => x.id === value)
      setForm(f => f && {
        ...f, lead_id: value,
        ...(l && !f.customer_id ? { recipient_name: l.name, recipient_phone: l.phone, recipient_email: l.email } : {}),
      })
    }
  }

  // تغيير العملة: أسعار البنود المأخوذة من الكتالوج تُعاد حسابها بالعملة الجديدة
  const changeCurrency = (next: QuoteCurrency) => {
    setForm(f => {
      if (!f) return f
      const items = f.items.map(i => {
        if (!i.product_id) return i
        const p = products.find(x => x.id === i.product_id)
        return p ? { ...i, unit_price: itemFromProduct(p, undefined, next, parseDecimal(f.exchange_rate)).unit_price } : i
      })
      return { ...f, currency: next, items }
    })
  }

  const addProduct = (productId: string) => {
    const p = products.find(x => x.id === productId)
    if (!p) return
    const item = itemFromProduct(p, costs[p.id], currency, rate)
    setForm(f => {
      if (!f) return f
      // نستبدل السطر الفارغ الوحيد بدل ترك سطر فارغ قبل المنتج
      const onlyBlank = f.items.length === 1 && f.items[0].name.trim() === '' && f.items[0].unit_price.trim() === ''
      return { ...f, items: onlyBlank ? [item] : [...f.items, item] }
    })
    setProductQuery('')
    if (currency === 'USD' && !item.unit_price) toast('أدخل سعر الصرف أولاً ليُحوَّل سعر المنتج إلى الدولار', { icon: 'ℹ️' })
  }

  const removeItem = (key: string) =>
    setForm(f => (f ? { ...f, items: f.items.length > 1 ? f.items.filter(i => i.key !== key) : [emptyItem(f.currency)] } : f))

  const submit = async () => {
    const e = validateQuote(form)
    setErrors(e)
    if (hasQuoteErrors(e)) {
      toast.error('راجع الحقول المظلّلة')
      return
    }
    const result = await saveQuote(editing ? id! : null, formToPayload(form))
    if (result.error) { toast.error(result.error); return }
    toast.success('حُفظ العرض كمسودة')
    navigate(`/admin/quotes/${result.id}`)
  }

  const matches = productQuery.trim()
    ? products.filter(p => p.name.includes(productQuery.trim()) || (p.sku ?? '').includes(productQuery.trim()) || (p.model ?? '').includes(productQuery.trim())).slice(0, 6)
    : []

  const discountLabel = form.discount_type === 'percent' ? `الخصم (${formatNumber(parsed.discountValue, 2)}%)` : 'الخصم'

  return (
    <div>
      <Link to={editing ? `/admin/quotes/${id}` : '/admin/quotes'} className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> {editing ? 'العودة إلى العرض' : 'كل العروض'}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl text-fg">{editing ? 'تعديل المسودة' : fromId ? 'نسخة جديدة من عرض' : 'عرض سعر جديد'}</h1>
          <p className="text-sm text-neutral-600 mt-1.5">يُرقَّم العرض تلقائياً عند الحفظ، ويثبّت محتواه عند الإصدار.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => navigate(editing ? `/admin/quotes/${id}` : '/admin/quotes')}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>حفظ كمسودة</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        <div className="space-y-6 min-w-0">
          <Card title="المستلم">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="ربط بعميل" hint="اختياري — يملأ البيانات تلقائياً">
                <Select value={form.customer_id} onChange={e => pickRecipient('customer', e.target.value)}>
                  <option value="">بدون ربط</option>
                  {customers.filter(c => c.is_active || c.id === form.customer_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="ربط بعميل محتمل" hint="يتقدّم إلى «عرض سعر» عند إصدار العرض">
                <Select value={form.lead_id} onChange={e => pickRecipient('lead', e.target.value)}>
                  <option value="">بدون ربط</option>
                  {leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              </Field>
              <Field label="اسم المستلم" required error={errors.recipient_name}>
                <Input value={form.recipient_name} onChange={e => set('recipient_name', e.target.value)} />
              </Field>
              <Field label="الهاتف">
                <Input dir="ltr" value={form.recipient_phone} onChange={e => set('recipient_phone', e.target.value)} />
              </Field>
              <Field label="البريد الإلكتروني" error={errors.recipient_email}>
                <Input dir="ltr" value={form.recipient_email} onChange={e => set('recipient_email', e.target.value)} />
              </Field>
              <Field label="العنوان / موقع التركيب">
                <Input value={form.recipient_address} onChange={e => set('recipient_address', e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card title="بيانات العرض">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="عنوان العرض" hint="مثل: منظومة 5kW لمنزل في دمشق" className="sm:col-span-2">
                <Input value={form.title} onChange={e => set('title', e.target.value)} />
              </Field>
              <Field label="العملة">
                <Select value={form.currency} onChange={e => changeCurrency(e.target.value as QuoteCurrency)}>
                  {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].label}</option>)}
                </Select>
              </Field>
              <Field
                label="سعر صرف الدولار (ليرة لكل 1$)"
                error={errors.exchange_rate}
                hint={form.currency === 'USD' ? 'مطلوب — يُثبَّت في العرض' : 'يلزم فقط إن كانت تكلفة بعض البنود بالدولار، أو لإظهار المعادل'}
              >
                <Input inputMode="decimal" dir="ltr" value={form.exchange_rate} onChange={e => set('exchange_rate', e.target.value)} placeholder="سعر اليوم" />
              </Field>
              {suggestedRate && !form.exchange_rate && (
                <p className="sm:col-span-2 -mt-2 text-xs text-neutral-600">
                  {tableRate ? 'أحدث سعر مسجَّل في جدول أسعار الصرف:' : 'آخر سعر استخدمته في عرض سابق:'}{' '}
                  <button type="button" className="font-bold text-primary-700 underline nums" onClick={() => set('exchange_rate', String(suggestedRate))}>
                    {suggestedRate}
                  </button>
                  {' '}— راجعه، فالسعر يتغير.
                </p>
              )}
              <Field label="تاريخ العرض" required error={errors.issue_date}>
                <Input type="date" value={form.issue_date} onChange={e => set('issue_date', e.target.value)} />
              </Field>
              <Field label="صالح حتى" error={errors.valid_until}>
                <Input type="date" value={form.valid_until} onChange={e => set('valid_until', e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card title="البنود" description="سعر الوحدة بعملة العرض. التكلفة (اختيارية) داخلية وتُستخدم لحساب الربح فقط.">
            <div className="relative mb-4">
              <label htmlFor="product-picker" className="sr-only">إضافة منتج من الكتالوج</label>
              <div className="relative">
                <Package className="absolute top-1/2 -translate-y-1/2 start-3 w-4 h-4 text-neutral-500 pointer-events-none" aria-hidden />
                <input
                  id="product-picker"
                  value={productQuery}
                  onChange={e => setProductQuery(e.target.value)}
                  placeholder="ابحث في الكتالوج لإضافة منتج (اسم، SKU، موديل)…"
                  className="w-full h-10 ps-9 pe-3 rounded-lg bg-surface border border-neutral-300 text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/25"
                />
              </div>
              {productQuery.trim() && (
                <ul className="absolute z-10 mt-1 w-full bg-surface border border-line rounded-lg shadow-lg overflow-hidden" role="listbox" aria-label="نتائج الكتالوج">
                  {matches.length === 0 ? (
                    <li className="px-3 py-3 text-sm text-neutral-600">لا منتجات مطابقة. أضف بنداً يدوياً أدناه.</li>
                  ) : matches.map(p => (
                    <li key={p.id} role="option" aria-selected={false}>
                      <button type="button" onClick={() => addProduct(p.id)}
                        className="w-full text-start px-3 py-2.5 hover:bg-bg flex items-center justify-between gap-3 text-sm">
                        <span className="truncate text-fg">{p.name}</span>
                        <span className="nums text-fg-muted flex-shrink-0">{formatCurrency(p.price, 'SYP')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {errors.items && <p role="alert" className="mb-3 text-sm text-danger-600">{errors.items}</p>}

            <ul className="space-y-3">
              {form.items.map((item, index) => {
                const lineError = errors.itemErrors?.[item.key]
                const line = totals.lineTotals[index] ?? 0
                return (
                  <li key={item.key} className="rounded-lg border border-line p-3">
                    <div className="grid gap-3 sm:grid-cols-12">
                      <Field label="البند" className="sm:col-span-6">
                        <Input value={item.name} onChange={e => setItem(item.key, { name: e.target.value })} aria-label={`اسم البند ${index + 1}`} />
                      </Field>
                      <Field label="الكمية" className="sm:col-span-2">
                        <Input inputMode="decimal" dir="ltr" value={item.quantity} onChange={e => setItem(item.key, { quantity: e.target.value })} />
                      </Field>
                      <Field label="الوحدة" className="sm:col-span-2">
                        <Input value={item.unit} onChange={e => setItem(item.key, { unit: e.target.value })} />
                      </Field>
                      <Field label={`سعر الوحدة (${QUOTE_CURRENCIES[currency].symbol})`} className="sm:col-span-4">
                        <Input inputMode="decimal" dir="ltr" value={item.unit_price} onChange={e => setItem(item.key, { unit_price: e.target.value })} />
                      </Field>
                      <CostOnly>
                      <Field label="التكلفة (داخلي)" className="sm:col-span-3">
                        <Input inputMode="decimal" dir="ltr" value={item.unit_cost} onChange={e => setItem(item.key, { unit_cost: e.target.value })} placeholder="اختياري" />
                      </Field>
                      <Field label="عملة التكلفة" className="sm:col-span-2">
                        <Select value={item.cost_currency} onChange={e => setItem(item.key, { cost_currency: e.target.value as QuoteCurrency })}>
                          {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].symbol}</option>)}
                        </Select>
                      </Field>
                      </CostOnly>
                      <div className="sm:col-span-3 flex items-end justify-between gap-2 pb-1">
                        <div className="text-sm">
                          <span className="text-fg-muted text-xs block">الإجمالي</span>
                          <span className="font-bold text-fg nums">{formatCurrency(line, currency)}</span>
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => removeItem(item.key)} aria-label={`حذف البند ${index + 1}`}
                          icon={<Trash2 className="w-4 h-4" aria-hidden />} />
                      </div>
                      <Field label="وصف إضافي (يظهر في العرض)" className="sm:col-span-12">
                        <Input value={item.description} onChange={e => setItem(item.key, { description: e.target.value })} />
                      </Field>
                    </div>
                    {lineError && <p role="alert" className="mt-2 text-sm text-danger-600">{lineError}</p>}
                  </li>
                )
              })}
            </ul>
            <div className="mt-4">
              <Button variant="secondary" size="sm" icon={<Plus className="w-4 h-4" aria-hidden />}
                onClick={() => setForm(f => f && { ...f, items: [...f.items, emptyItem(f.currency)] })}>
                بند يدوي
              </Button>
            </div>
          </Card>

          <Card title="الشروط والملاحظات">
            <div className="grid gap-4">
              <Field label="الشروط والأحكام">
                <Textarea rows={5} value={form.terms} onChange={e => set('terms', e.target.value)} />
              </Field>
              <Field label="ملاحظات">
                <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
              </Field>
            </div>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4" aria-label="ملخص العرض">
          <Card title="الخصم والضريبة">
            <div className="grid gap-4">
              <Field label="نوع الخصم">
                <Select value={form.discount_type} onChange={e => set('discount_type', e.target.value as QuoteForm['discount_type'])}>
                  <option value="none">بلا خصم</option>
                  <option value="percent">نسبة مئوية</option>
                  <option value="amount">مبلغ ثابت</option>
                </Select>
              </Field>
              {form.discount_type !== 'none' && (
                <Field label={form.discount_type === 'percent' ? 'نسبة الخصم (%)' : `مبلغ الخصم (${QUOTE_CURRENCIES[currency].symbol})`} error={errors.discount_value}>
                  <Input inputMode="decimal" dir="ltr" value={form.discount_value} onChange={e => set('discount_value', e.target.value)} />
                </Field>
              )}
              <Field label="الضريبة (%)" error={errors.tax_rate} hint="0 إن لم تُطبَّق ضريبة">
                <Input inputMode="decimal" dir="ltr" value={form.tax_rate} onChange={e => set('tax_rate', e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card title="الإجمالي">
            <TotalsBlock totals={totals} currency={currency} rate={rate} discountLabel={discountLabel} />
          </Card>

          <ProfitPanel totals={totals} currency={currency} />
        </aside>
      </div>
    </div>
  )
}
