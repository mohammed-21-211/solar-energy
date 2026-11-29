import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Package, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCustomers, useLeads } from '../../hooks/useCrm'
import { useProducts } from '../../hooks/useProducts'
import { useProductCosts } from '../../hooks/useInventory'
import { useQuoteSettings, useQuotes } from '../../hooks/useQuotes'
import { useRecentRates } from '../../hooks/useExchangeRates'
import { latestRate } from '../../lib/exchangeRates'
import { useSalesActions } from '../../hooks/useSales'
import {
  CURRENCY_LIST, QUOTE_CURRENCIES, computeQuoteTotals, emptyItem, emptyQuoteForm, formToPayload, hasQuoteErrors,
  itemFromProduct, lastUsedRate, parseDecimal, parseForm, validateQuote, type QuoteErrors, type QuoteForm, type QuoteItemForm,
} from '../../lib/quotes'
import { formatCurrency, formatNumber } from '../../lib/format'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { CostOnly, ProfitPanel, TotalsBlock } from '../../components/quotes/QuoteBits'
import type { QuoteCurrency } from '../../types'

// ======================================================
// أمر بيع جديد (بيع مباشر): يُنشأ مؤكَّداً ويخصم مخزون البنود المرتبطة بمنتجات.
// المجاميع هنا معاينة فقط؛ الحفظ عبر create_sale والخادم يعيد حسابها ويرفض المخزون غير الكافي.
// للبيع بعد عرض سعر استخدم «تحويل إلى أمر بيع» من صفحة العرض المقبول.
// ======================================================

export default function AdminSaleEditor() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { settings, isLoading: settingsLoading } = useQuoteSettings()
  const { quotes } = useQuotes()
  const { customers } = useCustomers()
  const { leads } = useLeads()
  const { products } = useProducts({ maxPrice: 1_000_000_000_000 })
  const { costs } = useProductCosts()
  const { createSale, isSubmitting } = useSalesActions()

  const [draft, setDraft] = useState<QuoteForm | null>(null)
  const [errors, setErrors] = useState<QuoteErrors>({})
  const [stockErrors, setStockErrors] = useState<Record<string, string>>({})
  const [productQuery, setProductQuery] = useState('')

  // النموذج الأولي من الإعدادات والعميل/العميل المحتمل المختارين في الرابط (يُحسب مرة واحدة عند جاهزية الإعدادات)
  const initial = useMemo<QuoteForm | null>(() => {
    if (settingsLoading) return null
    const base = emptyQuoteForm(settings)
    const customer = customers.find(c => c.id === params.get('customer'))
    const lead = leads.find(l => l.id === params.get('lead'))
    return {
      ...base,
      customer_id: customer?.id ?? '', lead_id: lead?.id ?? '',
      recipient_name: customer?.name ?? lead?.name ?? '',
      recipient_phone: customer?.phone ?? lead?.phone ?? '',
      recipient_email: customer?.email ?? lead?.email ?? '',
      recipient_address: customer?.address ?? '',
      // البيع المباشر بلا شروط عرض ولا تاريخ صلاحية
      terms: '', valid_until: '', notes: '',
    }
  }, [settingsLoading, settings, customers, leads, params])

  const form = draft ?? initial
  const parsed = useMemo(() => (form ? parseForm(form) : null), [form])
  const totals = useMemo(() => (parsed ? computeQuoteTotals(parsed) : null), [parsed])
  // الاقتراح: أحدث سعر مسجَّل في جدول أسعار الصرف، وإلا آخر سعر استُخدم في عرض سابق
  const recentRates = useRecentRates()
  const tableRate = useMemo(() => latestRate(recentRates), [recentRates])
  const suggestedRate = useMemo(() => tableRate ?? lastUsedRate(quotes), [tableRate, quotes])

  if (!form || !parsed || !totals) return <SkeletonRows columns={3} />

  const patch = (next: Partial<QuoteForm>) => setDraft({ ...form, ...next })
  const set = <K extends keyof QuoteForm>(key: K, value: QuoteForm[K]) => patch({ [key]: value } as Partial<QuoteForm>)
  const setItem = (key: string, change: Partial<QuoteItemForm>) =>
    patch({ items: form.items.map(i => (i.key === key ? { ...i, ...change } : i)) })

  const rate = parsed.exchangeRate
  const currency = form.currency
  const productById = (id: string | null) => products.find(p => p.id === id)

  const pickRecipient = (kind: 'customer' | 'lead', value: string) => {
    if (kind === 'customer') {
      const c = customers.find(x => x.id === value)
      patch({ customer_id: value, ...(c ? { recipient_name: c.name, recipient_phone: c.phone, recipient_email: c.email, recipient_address: c.address } : {}) })
    } else {
      const l = leads.find(x => x.id === value)
      patch({ lead_id: value, ...(l && !form.customer_id ? { recipient_name: l.name, recipient_phone: l.phone, recipient_email: l.email } : {}) })
    }
  }

  const changeCurrency = (next: QuoteCurrency) => {
    patch({
      currency: next,
      items: form.items.map(i => {
        const p = productById(i.product_id)
        return p ? { ...i, unit_price: itemFromProduct(p, undefined, next, parseDecimal(form.exchange_rate)).unit_price } : i
      }),
    })
  }

  const addProduct = (productId: string) => {
    const p = productById(productId)
    if (!p) return
    const item = itemFromProduct(p, costs[p.id], currency, rate)
    const onlyBlank = form.items.length === 1 && form.items[0].name.trim() === '' && form.items[0].unit_price.trim() === ''
    patch({ items: onlyBlank ? [item] : [...form.items, item] })
    setProductQuery('')
    if (currency === 'USD' && !item.unit_price) toast('أدخل سعر الصرف أولاً ليُحوَّل سعر المنتج إلى الدولار', { icon: 'ℹ️' })
  }

  const removeItem = (key: string) =>
    patch({ items: form.items.length > 1 ? form.items.filter(i => i.key !== key) : [emptyItem(form.currency)] })

  // تنبيه قبل الإرسال: كمية كسرية أو أكبر من المخزون (الخادم هو المرجع ويرفضها أيضاً)
  const checkStock = (): Record<string, string> => {
    const out: Record<string, string> = {}
    for (const item of form.items) {
      const p = productById(item.product_id)
      if (!p) continue
      const q = parseDecimal(item.quantity)
      if (Number.isFinite(q) && q !== Math.trunc(q)) out[item.key] = 'كمية المنتج المخزني عدد صحيح'
      else if (Number.isFinite(q) && q > p.stock_quantity) out[item.key] = `المتوفر في المخزون ${formatNumber(p.stock_quantity, 0)} فقط`
    }
    return out
  }

  const submit = async () => {
    const e = validateQuote(form)
    const s = checkStock()
    setErrors(e)
    setStockErrors(s)
    if (hasQuoteErrors(e) || Object.keys(s).length) {
      toast.error('راجع الحقول المظلّلة')
      return
    }
    const result = await createSale(formToPayload(form))
    if (result.error) { toast.error(result.error); return }
    toast.success('سُجّل أمر البيع وخُصم المخزون')
    navigate(`/admin/orders/${result.id}`)
  }

  const matches = productQuery.trim()
    ? products.filter(p => p.name.includes(productQuery.trim()) || (p.sku ?? '').includes(productQuery.trim()) || (p.model ?? '').includes(productQuery.trim())).slice(0, 6)
    : []

  const discountLabel = form.discount_type === 'percent' ? `الخصم (${formatNumber(parsed.discountValue, 2)}%)` : 'الخصم'

  return (
    <div>
      <Link to="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> كل الطلبات
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl text-fg">أمر بيع جديد</h1>
          <p className="text-sm text-neutral-600 mt-1.5">بيع مباشر: يُسجَّل مؤكَّداً ويخصم المخزون فوراً. بعد عرض سعر؟ حوّله من صفحة العرض.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => navigate('/admin/orders')}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>تسجيل البيع</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        <div className="space-y-6 min-w-0">
          <Card title="المشتري">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="ربط بعميل" hint="اختياري — يملأ البيانات تلقائياً">
                <Select value={form.customer_id} onChange={e => pickRecipient('customer', e.target.value)}>
                  <option value="">بدون ربط</option>
                  {customers.filter(c => c.is_active || c.id === form.customer_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="ربط بعميل محتمل" hint="يصبح «تم البيع» عند التسجيل">
                <Select value={form.lead_id} onChange={e => pickRecipient('lead', e.target.value)}>
                  <option value="">بدون ربط</option>
                  {leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              </Field>
              <Field label="اسم المشتري" required error={errors.recipient_name}>
                <Input value={form.recipient_name} onChange={e => set('recipient_name', e.target.value)} />
              </Field>
              <Field label="الهاتف">
                <Input dir="ltr" value={form.recipient_phone} onChange={e => set('recipient_phone', e.target.value)} />
              </Field>
              <Field label="العنوان / موقع التسليم" className="sm:col-span-2">
                <Input value={form.recipient_address} onChange={e => set('recipient_address', e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card title="العملة">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="عملة البيع">
                <Select value={form.currency} onChange={e => changeCurrency(e.target.value as QuoteCurrency)}>
                  {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].label}</option>)}
                </Select>
              </Field>
              <Field
                label="سعر صرف الدولار (ليرة لكل 1$)"
                error={errors.exchange_rate}
                hint={form.currency === 'USD' ? 'مطلوب — يُثبَّت في الطلب' : 'يلزم فقط إن كانت تكلفة بعض البنود بالدولار'}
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
            </div>
          </Card>

          <Card title="البنود" description="السعر بعملة البيع. بند مرتبط بمنتج يخصم من مخزونه؛ البند اليدوي (خدمة، تركيب) لا يمسّ المخزون.">
            <div className="relative mb-4">
              <label htmlFor="sale-product-picker" className="sr-only">إضافة منتج من الكتالوج</label>
              <div className="relative">
                <Package className="absolute top-1/2 -translate-y-1/2 start-3 w-4 h-4 text-neutral-500 pointer-events-none" aria-hidden />
                <input
                  id="sale-product-picker"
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
                        <span className="truncate text-fg">{p.name} <span className="text-fg-muted text-xs">(المتوفر {formatNumber(p.stock_quantity, 0)})</span></span>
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
                const lineError = errors.itemErrors?.[item.key] ?? stockErrors[item.key]
                const line = totals.lineTotals[index] ?? 0
                const stockProduct = productById(item.product_id)
                return (
                  <li key={item.key} className="rounded-lg border border-line p-3">
                    <div className="grid gap-3 sm:grid-cols-12">
                      <Field label="البند" className="sm:col-span-6">
                        <Input value={item.name} onChange={e => setItem(item.key, { name: e.target.value })} aria-label={`اسم البند ${index + 1}`} />
                      </Field>
                      <Field label="الكمية" className="sm:col-span-2" hint={stockProduct ? `متوفر ${formatNumber(stockProduct.stock_quantity, 0)}` : undefined}>
                        <Input inputMode="decimal" dir="ltr" value={item.quantity} onChange={e => setItem(item.key, { quantity: e.target.value })} aria-label={`كمية البند ${index + 1}`} />
                      </Field>
                      <Field label="الوحدة" className="sm:col-span-2">
                        <Input value={item.unit} onChange={e => setItem(item.key, { unit: e.target.value })} />
                      </Field>
                      <div className="sm:col-span-2 flex items-end justify-end pb-1">
                        <Button variant="ghost" size="sm" onClick={() => removeItem(item.key)} aria-label={`حذف البند ${index + 1}`}
                          icon={<Trash2 className="w-4 h-4" aria-hidden />} />
                      </div>
                      <Field label={`سعر الوحدة (${QUOTE_CURRENCIES[currency].symbol})`} className="sm:col-span-4">
                        <Input inputMode="decimal" dir="ltr" value={item.unit_price} onChange={e => setItem(item.key, { unit_price: e.target.value })} aria-label={`سعر البند ${index + 1}`} />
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
                      <div className="sm:col-span-3 flex items-end pb-1 text-sm">
                        <div>
                          <span className="text-fg-muted text-xs block">الإجمالي</span>
                          <span className="font-bold text-fg nums">{formatCurrency(line, currency)}</span>
                        </div>
                      </div>
                    </div>
                    {lineError && <p role="alert" className="mt-2 text-sm text-danger-600">{lineError}</p>}
                  </li>
                )
              })}
            </ul>
            <div className="mt-4">
              <Button variant="secondary" size="sm" icon={<Plus className="w-4 h-4" aria-hidden />}
                onClick={() => patch({ items: [...form.items, emptyItem(form.currency)] })}>
                بند يدوي
              </Button>
            </div>
          </Card>

          <Card title="ملاحظات">
            <Field label="ملاحظات الطلب">
              <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
            </Field>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4" aria-label="ملخص أمر البيع">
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
