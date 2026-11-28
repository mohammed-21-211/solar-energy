import { useEffect, useId, useState } from 'react'
import { PackageSearch, RotateCcw, Search, SlidersHorizontal } from 'lucide-react'
import { useProducts, getCategoryLabel, isFilterActive, DEFAULT_FILTER } from '../hooks/useProducts'
import { useCategories } from '../hooks/useCatalog'
import ProductCard, { ProductGridSkeleton } from '../components/ProductCard'
import { SitePageHeader } from '../components/site/SectionHeading'
import { Input, Select } from '../components/ui/Field'
import { Drawer } from '../components/ui/Dialog'
import { EmptyState, ErrorState } from '../components/ui/States'
import Button from '../components/ui/Button'
import { formatNumber } from '../lib/format'
import { cn } from '../lib/cn'
import type { ProductCategory, ProductFilter } from '../types'

const CATEGORIES: Array<ProductCategory | 'all'> = ['all', 'panel', 'battery', 'inverter', 'accessory']
const SORT_OPTIONS: Array<{ value: ProductFilter['sortBy']; label: string }> = [
  { value: 'newest', label: 'الأحدث' },
  { value: 'price_asc', label: 'السعر: من الأقل' },
  { value: 'price_desc', label: 'السعر: من الأعلى' },
  { value: 'popular', label: 'المميزة أولاً' },
]

export default function Shop() {
  const { products, isLoading, error, filter, updateFilter, resetFilter, refetch } = useProducts()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filtered = isFilterActive(filter)

  const reset = () => { resetFilter(); setFiltersOpen(false) }

  return (
    <>
      <SitePageHeader title="المنتجات" description="ألواح شمسية وبطاريات وإنفرترات وملحقات — بأسعار ومواصفات واضحة." />

      <div className="site-container py-8 sm:py-10">
        <div className="flex gap-8">
          {/* الفلاتر — شريط جانبي على الحاسوب */}
          <aside className="hidden lg:block w-64 flex-shrink-0" aria-label="فلاتر المنتجات">
            <div className="sticky top-24 bg-surface border border-line rounded-xl p-5">
              <Filters filter={filter} updateFilter={updateFilter} onReset={reset} filtered={filtered} />
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            {/* شريط الأدوات */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <p className="text-sm text-fg-muted" aria-live="polite">
                {isLoading ? 'جاري التحميل…' : <><span className="nums font-bold text-fg">{formatNumber(products.length, 0)}</span> منتج</>}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  className="lg:hidden"
                  onClick={() => setFiltersOpen(true)}
                  icon={<SlidersHorizontal className="w-4 h-4" aria-hidden />}
                >
                  الفلاتر{filtered && <span className="w-2 h-2 rounded-full bg-accent-400" aria-label="(مفعّلة)" />}
                </Button>
                <label className="sr-only" htmlFor="shop-sort">ترتيب حسب</label>
                <Select id="shop-sort" value={filter.sortBy} onChange={e => updateFilter({ sortBy: e.target.value as ProductFilter['sortBy'] })} className="w-44">
                  {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
            </div>

            {isLoading ? (
              <ProductGridSkeleton className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5" />
            ) : error ? (
              <ErrorState title="تعذّر تحميل المنتجات" message="تحقق من اتصالك بالإنترنت ثم أعد المحاولة." onRetry={refetch} />
            ) : products.length === 0 ? (
              filtered ? (
                <EmptyState
                  icon={PackageSearch}
                  title="لا توجد منتجات تطابق الفلاتر"
                  description="جرّب كلمة بحث أخرى أو وسّع نطاق السعر أو اختر فئة مختلفة."
                  action={<Button variant="secondary" onClick={reset} icon={<RotateCcw className="w-4 h-4" aria-hidden />}>إعادة تعيين الفلاتر</Button>}
                />
              ) : (
                <EmptyState
                  icon={PackageSearch}
                  title="لا توجد منتجات معروضة بعد"
                  description="يجري تجهيز الكتالوج. يمكنك استخدام الحاسبة الشمسية لمعرفة احتياجك، أو التواصل معنا مباشرة."
                />
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {products.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* الفلاتر — درج على الجوال واللوحي */}
      <Drawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="فلاتر المنتجات"
        footer={
          <>
            <Button variant="ghost" onClick={reset}>إعادة تعيين</Button>
            <Button onClick={() => setFiltersOpen(false)}>عرض النتائج{!isLoading && ` (${formatNumber(products.length, 0)})`}</Button>
          </>
        }
      >
        <Filters filter={filter} updateFilter={updateFilter} filtered={filtered} />
      </Drawer>
    </>
  )
}

interface FiltersProps {
  filter: ProductFilter
  updateFilter: (u: Partial<ProductFilter>) => void
  onReset?: () => void
  filtered: boolean
}

function Filters({ filter, updateFilter, onReset, filtered }: FiltersProps) {
  const uid = useId()
  const { categories } = useCategories()

  // فئات الكتالوج إن وُجدت، وإلا الفئات الأربع الأساسية
  const dynamic = categories.filter(c => c.is_active)
  const options: Array<{ id: string; label: string; dynamic: boolean }> = [
    { id: 'all', label: getCategoryLabel('all'), dynamic: false },
    ...(dynamic.length > 0
      ? dynamic.map(c => ({ id: c.id, label: c.name, dynamic: true }))
      : CATEGORIES.filter(c => c !== 'all').map(c => ({ id: c, label: getCategoryLabel(c), dynamic: false }))),
  ]
  // البحث والسعر: حالة محلية مع تأخير قصير لتقليل الطلبات أثناء الكتابة
  const [search, setSearch] = useState(filter.searchQuery)
  const [minPrice, setMinPrice] = useState(filter.minPrice ? String(filter.minPrice) : '')
  const [maxPrice, setMaxPrice] = useState(filter.maxPrice !== DEFAULT_FILTER.maxPrice ? String(filter.maxPrice) : '')

  // مزامنة الحقول عند إعادة التعيين من الخارج
  useEffect(() => { setSearch(filter.searchQuery) }, [filter.searchQuery])
  useEffect(() => { setMinPrice(filter.minPrice ? String(filter.minPrice) : '') }, [filter.minPrice])
  useEffect(() => { setMaxPrice(filter.maxPrice !== DEFAULT_FILTER.maxPrice ? String(filter.maxPrice) : '') }, [filter.maxPrice])

  useEffect(() => {
    const t = window.setTimeout(() => {
      const min = Math.max(0, Number(minPrice) || 0)
      const max = Number(maxPrice) > 0 ? Number(maxPrice) : DEFAULT_FILTER.maxPrice
      if (search !== filter.searchQuery || min !== filter.minPrice || max !== filter.maxPrice) {
        updateFilter({ searchQuery: search, minPrice: min, maxPrice: max })
      }
    }, 350)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, minPrice, maxPrice])

  const priceInvalid = Number(minPrice) > 0 && Number(maxPrice) > 0 && Number(minPrice) > Number(maxPrice)

  return (
    <div className="space-y-6">
      <div className="relative">
        <label htmlFor={`${uid}-shop-search`} className="block text-sm font-medium text-neutral-700 mb-1.5">بحث</label>
        <Search className="pointer-events-none absolute start-3 bottom-3 w-4 h-4 text-neutral-500" aria-hidden />
        <Input id={`${uid}-shop-search`} type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="اسم المنتج…" className="ps-9" />
      </div>

      <fieldset>
        <div className="flex items-center justify-between mb-2">
          <legend className="text-sm font-medium text-neutral-700">الفئة</legend>
          {onReset && filtered && (
            <button type="button" onClick={onReset} className="text-xs font-bold text-primary-600 hover:text-primary-700">إعادة تعيين</button>
          )}
        </div>
        <div className="space-y-1">
          {options.map(option => {
            const active = option.id === 'all'
              ? (filter.categoryId ?? 'all') === 'all' && filter.category === 'all'
              : option.dynamic
                ? filter.categoryId === option.id
                : filter.category === option.id
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateFilter(
                  option.id === 'all'
                    ? { category: 'all', categoryId: 'all' }
                    : option.dynamic
                      ? { categoryId: option.id, category: 'all' }
                      : { category: option.id as ProductCategory, categoryId: 'all' },
                )}
                className={cn(
                  'w-full text-start flex items-center min-h-[40px] px-3 rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                  active ? 'bg-primary-50 text-primary-700 font-bold' : 'text-fg hover:bg-neutral-100',
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium text-neutral-700 mb-2">السعر (ل.س)</legend>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${uid}-price-min`} className="block text-xs text-fg-muted mb-1">من</label>
            <Input id={`${uid}-price-min`} type="number" inputMode="numeric" min={0} value={minPrice} onChange={e => setMinPrice(e.target.value)} placeholder="0" dir="ltr" />
          </div>
          <div>
            <label htmlFor={`${uid}-price-max`} className="block text-xs text-fg-muted mb-1">إلى</label>
            <Input id={`${uid}-price-max`} type="number" inputMode="numeric" min={0} value={maxPrice} onChange={e => setMaxPrice(e.target.value)} placeholder="بلا حد" dir="ltr" invalid={priceInvalid} aria-invalid={priceInvalid || undefined} />
          </div>
        </div>
        {priceInvalid && <p role="alert" className="mt-1.5 text-xs text-danger-600">الحد الأدنى أكبر من الحد الأعلى.</p>}
      </fieldset>
    </div>
  )
}
