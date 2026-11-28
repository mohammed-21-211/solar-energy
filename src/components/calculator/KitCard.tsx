import { Link } from 'react-router-dom'
import { AlertTriangle, PackageSearch, ShoppingCart } from 'lucide-react'
import toast from 'react-hot-toast'
import { ROLE_LABELS, suggestKit } from '../../lib/solar'
import type { SolarSystemResult } from '../../lib/solar'
import type { Product } from '../../types'
import { formatCurrency, formatNumber } from '../../lib/format'
import { useCart } from '../../context/CartContext'
import Button from '../ui/Button'
import { SkeletonRows } from '../ui/Skeleton'

// ======================================================
// ربط نتيجة الحاسبة بمنتجات المتجر
// ======================================================

interface Props {
  result: SolarSystemResult
  products: Product[]
  isLoading: boolean
}

export default function KitCard({ result, products, isLoading }: Props) {
  const { addToCart } = useCart()
  const kit = suggestKit(result, products)

  const addAll = () => {
    for (const item of kit.items) addToCart(item.product, item.quantity)
    toast.success('أُضيفت المنظومة إلى السلة')
  }

  return (
    <section className="bg-surface border border-line rounded-xl p-4 sm:p-5" aria-labelledby="kit-title">
      <h2 id="kit-title" className="flex items-center gap-2 text-lg font-bold text-fg mb-1">
        <PackageSearch className="w-5 h-5 text-primary-600" aria-hidden />
        المنظومة من منتجات المتجر
      </h2>
      <p className="text-xs text-fg-muted mb-4">المنتجات المتوفرة التي تغطي هذه النتيجة، وأسعارها الحالية.</p>

      {isLoading ? (
        <SkeletonRows rows={3} />
      ) : kit.items.length === 0 ? (
        <p className="text-sm text-fg-muted">
          لا توجد منتجات في المتجر تغطي هذه المنظومة بعد.{' '}
          <Link to="/contact" className="font-bold text-primary-600 hover:underline">تواصل معنا</Link> لعرض سعر.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {kit.items.map(item => (
              <li key={item.role} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-fg-muted">{ROLE_LABELS[item.role]}</p>
                  <Link to={`/shop/${item.product.id}`} className="font-bold text-fg hover:text-primary-600 hover:underline">
                    {item.product.name}
                  </Link>
                  <p className="text-sm text-fg-muted nums mt-0.5">
                    {formatNumber(item.quantity, 0)} × {formatCurrency(item.product.price)}
                  </p>
                  {item.note && <p className="mt-1 text-xs text-fg-muted leading-relaxed">{item.note}</p>}
                  {item.shortStock && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-warning-800">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden />
                      المتوفر في المخزون {formatNumber(item.product.stock_quantity, 0)} فقط
                    </p>
                  )}
                </div>
                <p className="font-bold text-fg nums">{formatCurrency(item.lineTotal)}</p>
              </li>
            ))}
          </ul>

          {kit.missing.length > 0 && (
            <p className="mt-3 flex gap-2 rounded-lg bg-warning-50 border border-warning-200 p-3 text-sm text-warning-800">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden />
              <span>لا توجد منتجات في المتجر لـ: {kit.missing.map(m => ROLE_LABELS[m]).join('، ')}.</span>
            </p>
          )}

          {kit.total !== null && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div>
                <p className="text-xs text-fg-muted">تقدير تكلفة المعدات (بلا تركيب ولا ملحقات)</p>
                <p className="text-xl font-extrabold text-primary-700 nums">{formatCurrency(kit.total)}</p>
              </div>
              <Button onClick={addAll} icon={<ShoppingCart className="w-4 h-4" aria-hidden />}>
                أضف المنظومة إلى السلة
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
