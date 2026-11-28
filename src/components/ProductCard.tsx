import { Link } from 'react-router-dom'
import { Check, ImageOff, ShoppingCart } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency, formatNumber } from '../lib/format'
import { productSpecs, stockState } from '../lib/product'
import { useCart } from '../context/CartContext'
import type { Product } from '../types'
import { getCategoryLabel } from '../hooks/useProducts'
import { Badge } from './ui/Badge'
import { Skeleton } from './ui/Skeleton'
import Button from './ui/Button'

// ======================================================
// بطاقة منتج — الصورة والاسم رابط لصفحة التفاصيل
// ======================================================

export function ProductImage({ product, className, compact }: { product: Pick<Product, 'image_url' | 'name'>; className?: string; compact?: boolean }) {
  if (!product.image_url) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 bg-neutral-100 text-neutral-400 ${className ?? ''}`}>
        <ImageOff className="w-8 h-8" strokeWidth={1.5} aria-hidden />
        {!compact && <span className="text-xs">لا توجد صورة</span>}
      </div>
    )
  }
  return <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className={`object-cover ${className ?? ''}`} />
}

export default function ProductCard({ product }: { product: Product }) {
  const { addToCart, isInCart } = useCart()
  const inCart = isInCart(product.id)
  const stock = stockState(product.stock_quantity)
  const outOfStock = stock === 'out'
  const lowStock = stock === 'low'
  const specs = productSpecs(product)
  const href = `/shop/${product.id}`

  const handleAdd = () => {
    if (outOfStock) return
    addToCart(product, 1)
    toast.success(`أُضيف "${product.name}" إلى السلة`)
  }

  return (
    <article className="group bg-surface border border-line rounded-xl overflow-hidden flex flex-col h-full transition-colors hover:border-neutral-300">
      <Link to={href} tabIndex={-1} aria-hidden className="relative block aspect-[4/3] overflow-hidden bg-neutral-100">
        <ProductImage product={product} className="w-full h-full transition-transform duration-300 group-hover:scale-[1.02]" />
        <div className="absolute top-3 start-3 flex flex-wrap gap-1.5">
          {product.is_featured && <Badge tone="accent">مميز</Badge>}
          {outOfStock && <Badge tone="danger">نفد من المخزون</Badge>}
        </div>
      </Link>

      <div className="p-4 sm:p-5 flex-1 flex flex-col">
        <p className="text-xs font-medium text-primary-600 mb-1.5">{getCategoryLabel(product.category)}</p>
        <h3 className="text-base font-bold text-fg leading-snug line-clamp-2">
          <Link to={href} className="hover:text-primary-600 focus-visible:outline-none focus-visible:underline">{product.name}</Link>
        </h3>

        {specs.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="المواصفات">
            {specs.map(s => (
              <li key={s} className="text-xs font-medium text-neutral-700 bg-neutral-100 rounded-md px-2 py-1 nums" dir="ltr">{s}</li>
            ))}
          </ul>
        )}

        <div className="mt-auto pt-4 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-extrabold text-fg nums leading-tight">{formatCurrency(product.price)}</p>
            {lowStock && <p className="text-xs text-warning-700 mt-1">متبقٍ <span className="nums">{formatNumber(product.stock_quantity, 0)}</span> فقط</p>}
          </div>
          <Button
            size="sm"
            variant={inCart ? 'secondary' : 'primary'}
            onClick={handleAdd}
            disabled={outOfStock || inCart}
            icon={inCart ? <Check className="w-4 h-4" aria-hidden /> : <ShoppingCart className="w-4 h-4" aria-hidden />}
            aria-label={inCart ? `${product.name} في السلة` : `أضف ${product.name} إلى السلة`}
          >
            {inCart ? 'في السلة' : 'أضف'}
          </Button>
        </div>
      </div>
    </article>
  )
}

export function ProductCardSkeleton() {
  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden" aria-hidden>
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="p-5 space-y-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <div className="flex justify-between pt-3">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-9 w-16" />
        </div>
      </div>
    </div>
  )
}

export function ProductGridSkeleton({ count = 6, className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5' }: { count?: number; className?: string }) {
  return (
    <div role="status" aria-label="جاري تحميل المنتجات" className={className}>
      {Array.from({ length: count }).map((_, i) => <ProductCardSkeleton key={i} />)}
    </div>
  )
}
