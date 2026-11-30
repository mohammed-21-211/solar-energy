import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Check, Minus, PackageX, Plus, ShoppingCart } from 'lucide-react'
import toast from 'react-hot-toast'
import { useProduct, useRelatedProducts, getCategoryLabel } from '../hooks/useProducts'
import { useCart } from '../context/CartContext'
import { useCompany } from '../context/CompanyContext'
import { formatCurrency, formatNumber, formatUnit } from '../lib/format'
import { stockState } from '../lib/product'
import { whatsappUrl } from '../lib/whatsapp'
import ProductCard, { ProductImage } from '../components/ProductCard'
import SectionHeading from '../components/site/SectionHeading'
import WhatsAppIcon from '../components/site/WhatsAppIcon'
import { Badge } from '../components/ui/Badge'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../components/ui/States'
import Button from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'

// ======================================================
// تفاصيل منتج /shop/:id
// ======================================================

export default function ProductDetail() {
  const { id } = useParams()
  const { product, isLoading, error, notFound, refetch } = useProduct(id)
  const related = useRelatedProducts(product?.category, product?.id)

  return (
    <div className="site-container py-6 sm:py-10">
      <nav aria-label="مسار التنقل" className="mb-6 text-sm">
        <ol className="flex flex-wrap items-center gap-1.5 text-fg-muted">
          <li><Link to="/" className="hover:text-fg">الرئيسية</Link></li>
          <li aria-hidden>/</li>
          <li><Link to="/shop" className="hover:text-fg">المنتجات</Link></li>
          {product && (
            <>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-fg font-medium truncate max-w-[60vw]">{product.name}</li>
            </>
          )}
        </ol>
      </nav>

      {isLoading ? (
        <DetailSkeleton />
      ) : error ? (
        <ErrorState title="تعذّر تحميل المنتج" message="تحقق من اتصالك بالإنترنت ثم أعد المحاولة." onRetry={refetch} />
      ) : notFound || !product ? (
        <EmptyState
          icon={PackageX}
          title="المنتج غير موجود"
          titleAs="h1"
          description="ربما حُذف هذا المنتج أو أن الرابط غير صحيح."
          action={<Link to="/shop" className={buttonClasses('secondary')}><ArrowRight className="w-4 h-4" aria-hidden />العودة إلى المنتجات</Link>}
        />
      ) : (
        <>
          <ProductBody key={product.id} product={product} />
          {related.length > 0 && (
            <section className="mt-14 sm:mt-20" aria-labelledby="related-title">
              <SectionHeading title="منتجات مشابهة" className="[&_h2]:text-xl sm:[&_h2]:text-2xl" />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {related.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function ProductBody({ product }: { product: NonNullable<ReturnType<typeof useProduct>['product']> }) {
  const company = useCompany()
  const { addToCart, isInCart, items } = useCart()
  const [qty, setQty] = useState(1)
  const stock = stockState(product.stock_quantity)
  const inCartQty = items.find(i => i.product.id === product.id)?.quantity ?? 0
  const maxQty = Math.max(0, product.stock_quantity - inCartQty)

  const specs: Array<{ label: string; value: string }> = [
    { label: 'الفئة', value: getCategoryLabel(product.category) },
    product.power_watts ? { label: 'القدرة', value: formatUnit(product.power_watts, 'W', 0) } : null,
    product.capacity_kwh ? { label: 'السعة', value: formatUnit(product.capacity_kwh, 'kWh', 2) } : null,
    product.voltage ? { label: 'الجهد', value: formatUnit(product.voltage, 'V', 0) } : null,
    product.model ? { label: 'الموديل', value: product.model } : null,
    product.warranty_months ? { label: 'الضمان', value: warrantyText(product.warranty_months) } : null,
    // المواصفات الإضافية التي يدخلها المدير (مفتاح: قيمة)
    ...Object.entries(product.specs ?? {})
      .filter(([k, v]) => k.trim() && v !== null && v !== '')
      .map(([k, v]) => ({ label: k, value: String(v) })),
  ].filter((s): s is { label: string; value: string } => Boolean(s))

  const inquiry = whatsappUrl(
    company.whatsapp,
    `مرحباً ${company.name}، أستفسر عن المنتج: ${product.name}\n${window.location.origin}/shop/${product.id}`,
  )

  const handleAdd = () => {
    if (qty < 1 || qty > maxQty) return
    addToCart(product, qty)
    toast.success(`أُضيف "${product.name}" إلى السلة`)
    setQty(1)
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <div className="aspect-square sm:aspect-[4/3] lg:aspect-square rounded-2xl overflow-hidden border border-line bg-neutral-100">
        <ProductImage product={product} className="w-full h-full" />
      </div>

      <div>
        <div className="flex flex-wrap gap-2 mb-3">
          <Badge tone="primary">{getCategoryLabel(product.category)}</Badge>
          {product.is_featured && <Badge tone="accent">مميز</Badge>}
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-fg leading-snug">{product.name}</h1>

        <p className="mt-4 text-3xl font-extrabold text-fg nums">{formatCurrency(product.price)}</p>
        <p className="mt-2 text-sm">
          {stock === 'out' && <Badge tone="danger" dot>غير متوفر حالياً</Badge>}
          {stock === 'low' && <Badge tone="warning" dot>متوفر — متبقٍ {formatNumber(product.stock_quantity, 0)} فقط</Badge>}
          {stock === 'in' && <Badge tone="success" dot>متوفر</Badge>}
        </p>

        {product.description && <p className="mt-6 text-fg-muted leading-relaxed whitespace-pre-line">{product.description}</p>}

        {/* الكمية والإضافة */}
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          {stock !== 'out' && maxQty > 0 && (
            <div className="inline-flex items-center justify-between border border-neutral-300 rounded-lg h-12 sm:w-36" role="group" aria-label="الكمية">
              <button type="button" className="icon-btn h-full px-3 rounded-none" onClick={() => setQty(q => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="إنقاص الكمية">
                <Minus className="w-4 h-4" aria-hidden />
              </button>
              <span className="font-bold text-fg nums" aria-live="polite">{formatNumber(qty, 0)}</span>
              <button type="button" className="icon-btn h-full px-3 rounded-none" onClick={() => setQty(q => Math.min(maxQty, q + 1))} disabled={qty >= maxQty} aria-label="زيادة الكمية">
                <Plus className="w-4 h-4" aria-hidden />
              </button>
            </div>
          )}
          <Button
            size="lg"
            className="flex-1"
            onClick={handleAdd}
            disabled={stock === 'out' || maxQty === 0}
            icon={maxQty === 0 && isInCart(product.id) ? <Check className="w-5 h-5" aria-hidden /> : <ShoppingCart className="w-5 h-5" aria-hidden />}
          >
            {stock === 'out' ? 'غير متوفر' : maxQty === 0 ? 'كل الكمية المتوفرة في سلتك' : 'أضف إلى السلة'}
          </Button>
        </div>
        {inCartQty > 0 && (
          <p className="mt-3 text-sm text-fg-muted">
            في سلتك <span className="nums font-bold text-fg">{formatNumber(inCartQty, 0)}</span> من هذا المنتج · <Link to="/cart" className="font-bold text-primary-600 hover:underline">عرض السلة</Link>
          </p>
        )}

        {inquiry && (
          <a href={inquiry} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'lg', 'w-full mt-3')}>
            <WhatsAppIcon className="w-5 h-5 text-success-600" />
            استفسر عن هذا المنتج عبر واتساب
          </a>
        )}

        {/* المواصفات */}
        <section className="mt-10" aria-labelledby="specs-title">
          <h2 id="specs-title" className="text-lg font-bold text-fg mb-3">المواصفات التقنية</h2>
          <table className="w-full text-sm border border-line rounded-xl overflow-hidden">
            <tbody className="divide-y divide-line">
              {specs.map(s => (
                <tr key={s.label} className="bg-surface">
                  <th scope="row" className="text-start font-medium text-fg-muted px-4 py-3 w-1/3 bg-neutral-50">{s.label}</th>
                  <td className="px-4 py-3 text-fg font-medium nums">{s.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="جاري تحميل المنتج" className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <Skeleton className="aspect-square rounded-2xl" />
      <div className="space-y-4">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </div>
  )
}

/** 24 ⇒ «سنتان»، 18 ⇒ «18 شهراً»، 120 ⇒ «10 سنوات» */
function warrantyText(months: number): string {
  if (months % 12 !== 0) return `${months} شهراً`
  const y = months / 12
  if (y === 1) return 'سنة واحدة'
  if (y === 2) return 'سنتان'
  if (y <= 10) return `${y} سنوات`
  return `${y} سنة`
}
