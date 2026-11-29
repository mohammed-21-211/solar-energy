import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCart } from '../context/CartContext'
import { useCreateOrder } from '../hooks/useOrders'
import { useAuth } from '../context/AuthContext'
import { formatCurrency, formatNumber } from '../lib/format'
import {
  EMPTY_DELIVERY, GOVERNORATES, formatShippingAddress, validateDelivery,
  type DeliveryErrors, type DeliveryForm,
} from '../lib/checkout'
import { cn } from '../lib/cn'
import { ProductImage } from '../components/ProductCard'
import { SitePageHeader } from '../components/site/SectionHeading'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { EmptyState } from '../components/ui/States'
import Button from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'

// ======================================================
// السلة — خطوتان: ① مراجعة المنتجات ② بيانات التوصيل
// الطلب عبر useCreateOrder → place_order (التسعير في الخادم)
// ======================================================

type Step = 'review' | 'delivery'

export default function Cart() {
  const { items, totalItems, totalPrice, removeFromCart, updateQuantity, clearCart } = useCart()
  const { createOrder, isSubmitting } = useCreateOrder()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [step, setStep] = useState<Step>('review')
  const [form, setForm] = useState<DeliveryForm>(() => ({ ...EMPTY_DELIVERY }))
  const [errors, setErrors] = useState<DeliveryErrors>({})
  const [submitted, setSubmitted] = useState(false)

  const setField = (field: keyof DeliveryForm) => (value: string) => {
    const next = { ...form, [field]: value }
    setForm(next)
    // بعد أول محاولة إرسال: التحقق مباشر أثناء الكتابة
    if (submitted) setErrors(validateDelivery(next))
  }

  const goToDelivery = () => {
    setStep('delivery')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const errs = validateDelivery(form)
    setErrors(errs)
    if (Object.keys(errs).length > 0) {
      // التركيز على أول حقل خاطئ
      const first = (['governorate', 'address', 'phone', 'notes'] as const).find(k => errs[k])
      if (first) document.getElementById(`delivery-${first}`)?.focus()
      return
    }

    const { error } = await createOrder({
      // الأسعار والمجموع يحسبهما الخادم من جدول المنتجات؛ نرسل المعرّف والكمية فقط
      items: items.map(i => ({ productId: i.product.id, quantity: i.quantity })),
      shippingAddress: formatShippingAddress(form),
      phone: form.phone.trim(),
      notes: form.notes.trim() || undefined,
    })

    if (error) {
      toast.error(`تعذّر إرسال الطلب: ${error}`)
    } else {
      clearCart()
      toast.success('استلمنا طلبك، وسنتواصل معك لتأكيده')
      navigate('/dashboard')
    }
  }

  if (totalItems === 0) {
    return (
      <div className="site-container py-12 sm:py-16">
        <EmptyState
          icon={ShoppingBag}
          title="سلتك فارغة"
          titleAs="h1"
          description="تصفّح المنتجات وأضف ما تحتاجه، أو استخدم الحاسبة لمعرفة حجم المنظومة المناسب."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/shop" className={buttonClasses('primary')}>تصفّح المنتجات</Link>
              <Link to="/calculator" className={buttonClasses('secondary')}>الحاسبة الشمسية</Link>
            </div>
          }
        />
      </div>
    )
  }

  return (
    <>
      <SitePageHeader title="سلة التسوق">
        <ol className="mt-6 flex items-center gap-3 text-sm" aria-label="خطوات الطلب">
          <StepPill n={1} label="مراجعة المنتجات" active={step === 'review'} done={step === 'delivery'} />
          <li className="h-px w-8 bg-line" aria-hidden />
          <StepPill n={2} label="بيانات التوصيل" active={step === 'delivery'} />
        </ol>
      </SitePageHeader>

      <div className="site-container py-8 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            {step === 'review' ? (
              <ul className="bg-surface border border-line rounded-xl divide-y divide-line" aria-label="المنتجات في السلة">
                {items.map(({ product, quantity }) => (
                  <li key={product.id} className="p-4 sm:p-5 flex gap-4">
                    <Link to={`/shop/${product.id}`} className="w-20 h-20 sm:w-24 sm:h-24 flex-shrink-0 rounded-lg overflow-hidden border border-line" tabIndex={-1} aria-hidden>
                      <ProductImage product={product} compact className="w-full h-full" />
                    </Link>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-3">
                        <div className="min-w-0">
                          <Link to={`/shop/${product.id}`} className="font-bold text-fg hover:text-primary-600 line-clamp-2">{product.name}</Link>
                          <p className="text-sm text-fg-muted mt-1 nums">{formatCurrency(product.price)} للقطعة</p>
                        </div>
                        <p className="font-extrabold text-fg nums whitespace-nowrap">{formatCurrency(product.price * quantity)}</p>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="inline-flex items-center border border-neutral-300 rounded-lg h-10" role="group" aria-label={`كمية ${product.name}`}>
                          <button type="button" className="icon-btn h-full px-2.5 rounded-none" onClick={() => updateQuantity(product.id, quantity - 1)} aria-label="إنقاص الكمية">
                            <Minus className="w-4 h-4" aria-hidden />
                          </button>
                          <span className="min-w-[2.5rem] text-center font-bold text-fg nums" aria-live="polite">{formatNumber(quantity, 0)}</span>
                          <button type="button" className="icon-btn h-full px-2.5 rounded-none" onClick={() => updateQuantity(product.id, quantity + 1)} disabled={quantity >= product.stock_quantity} aria-label="زيادة الكمية">
                            <Plus className="w-4 h-4" aria-hidden />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => { removeFromCart(product.id); toast.success('أُزيل المنتج من السلة') }}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-2 rounded-lg text-sm text-fg-muted hover:text-danger-600 hover:bg-danger-50"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden />
                          حذف
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <form id="delivery-form" noValidate onSubmit={handleSubmit} className="bg-surface border border-line rounded-xl p-4 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-fg">بيانات التوصيل</h2>
                  <button type="button" onClick={() => setStep('review')} className="inline-flex items-center gap-1 text-sm font-bold text-primary-600 hover:underline">
                    <ArrowRight className="w-4 h-4" aria-hidden /> رجوع للمراجعة
                  </button>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="المحافظة" required error={errors.governorate}>
                    <Select id="delivery-governorate" value={form.governorate} onChange={e => setField('governorate')(e.target.value)}>
                      <option value="">اختر المحافظة</option>
                      {GOVERNORATES.map(g => <option key={g} value={g}>{g}</option>)}
                    </Select>
                  </Field>
                  <Field label="رقم الهاتف" required error={errors.phone} hint="سنتصل بك على هذا الرقم لتأكيد الطلب">
                    <Input id="delivery-phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={form.phone} onChange={e => setField('phone')(e.target.value)} placeholder="09XX XXX XXX" />
                  </Field>
                </div>
                <Field label="العنوان التفصيلي" required error={errors.address} hint="المدينة أو البلدة، الحي، الشارع، أقرب معلم">
                  <Input id="delivery-address" autoComplete="street-address" value={form.address} onChange={e => setField('address')(e.target.value)} />
                </Field>
                <Field label="ملاحظات (اختياري)" error={errors.notes}>
                  <Textarea id="delivery-notes" rows={3} value={form.notes} onChange={e => setField('notes')(e.target.value)} placeholder="وقت مناسب للتواصل، تفاصيل إضافية…" />
                </Field>
              </form>
            )}
          </div>

          {/* الملخص */}
          <aside className="lg:col-span-4" aria-label="ملخص الطلب">
            <div className="lg:sticky lg:top-24 bg-surface border border-line rounded-xl p-5">
              <h2 className="text-lg font-bold text-fg mb-4">ملخص الطلب</h2>
              <dl className="space-y-3 text-sm pb-4 border-b border-line">
                <div className="flex justify-between"><dt className="text-fg-muted">عدد القطع</dt><dd className="font-medium text-fg nums">{formatNumber(totalItems, 0)}</dd></div>
                <div className="flex justify-between"><dt className="text-fg-muted">التوصيل</dt><dd className="text-fg-muted">يُحدَّد عند التأكيد</dd></div>
              </dl>
              <div className="flex justify-between items-baseline py-4">
                <span className="text-sm text-fg-muted">الإجمالي</span>
                <span className="text-2xl font-extrabold text-fg nums">{formatCurrency(totalPrice)}</span>
              </div>
              <p className="-mt-2 mb-4 text-xs text-fg-muted">تقديري بأسعار عرضها المتجر؛ يُحسب المبلغ النهائي عند إرسال الطلب بأسعار اليوم.</p>

              {!user ? (
                <div className="space-y-2">
                  <Link to="/login" state={{ from: { pathname: '/cart' } }} className={buttonClasses('primary', 'lg', 'w-full')}>سجّل دخولك لإتمام الطلب</Link>
                  <Link to="/register" state={{ from: { pathname: '/cart' } }} className={buttonClasses('secondary', 'md', 'w-full')}>إنشاء حساب</Link>
                </div>
              ) : step === 'review' ? (
                <Button size="lg" className="w-full" onClick={goToDelivery}>متابعة إلى بيانات التوصيل</Button>
              ) : (
                <Button type="submit" form="delivery-form" size="lg" className="w-full" loading={isSubmitting}>
                  {isSubmitting ? 'جاري إرسال الطلب…' : 'تأكيد الطلب'}
                </Button>
              )}
              <p className="mt-3 text-xs text-fg-muted leading-relaxed">بعد إرسال الطلب نتواصل معك لتأكيده وتحديد موعد التوصيل.</p>
            </div>
          </aside>
        </div>
      </div>
    </>
  )
}

function StepPill({ n, label, active, done }: { n: number; label: string; active: boolean; done?: boolean }) {
  return (
    <li className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
      <span className={cn(
        'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold nums',
        active ? 'bg-primary-500 text-white' : done ? 'bg-primary-100 text-primary-700' : 'bg-neutral-100 text-fg-muted',
      )}>{n}</span>
      <span className={cn(active ? 'font-bold text-fg' : 'text-fg-muted')}>{label}</span>
    </li>
  )
}
