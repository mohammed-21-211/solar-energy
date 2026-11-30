import { useMemo, useState } from 'react'
import { Boxes, ImageOff, Package, Plus, Star, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useProducts, useAdminProducts, getCategoryLabel } from '../../hooks/useProducts'
import { useBrands, useCategories, useSuppliers } from '../../hooks/useCatalog'
import { useProductCosts, useStockActions } from '../../hooks/useInventory'
import { formatCurrency, formatNumber, formatUnit } from '../../lib/format'
import {
  EMPTY_PRODUCT_FORM, PRODUCT_CATEGORY_OPTIONS, PRODUCT_STATUS_OPTIONS,
  costPayload, productPayload, productToForm, validateProduct,
  type ProductErrors, type ProductForm,
} from '../../lib/productValidation'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/Field'
import StockDrawer from '../../components/admin/StockDrawer'
import type { Product, ProductCategory, ProductStatus } from '../../types'

// ======================================================
// إدارة المنتجات — جدول بصور مصغّرة وفلتر الفئة وتنبيه المخزون،
// والإضافة والتعديل في درج جانبي مع تحقق، والحذف بنافذة تأكيد.
//
// المخزون لا يُعدَّل من هذا النموذج: كل تغيير يمر بدرج «حركة مخزون»
// الذي يستدعي دالة القاعدة adjust_stock فيُسجَّل في سجل الحركات.
// ======================================================

type ImageSource = 'url' | 'upload'

const MAX_IMAGE_BYTES = 2 * 1024 * 1024

export default function AdminProducts() {
  const { products, isLoading, error, refetch } = useProducts()
  const { createProduct, updateProduct, deleteProduct, isSubmitting } = useAdminProducts()
  const { categories, missingTable: catalogMissing, refetch: refetchCategories } = useCategories()
  const { brands } = useBrands()
  const { suppliers } = useSuppliers()
  const { costs, saveCost, refetch: refetchCosts } = useProductCosts()
  const { adjustStock } = useStockActions()

  const extended = !catalogMissing

  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductForm>(EMPTY_PRODUCT_FORM)
  const [errors, setErrors] = useState<ProductErrors>({})
  const [imageSource, setImageSource] = useState<ImageSource>('url')
  const [toDelete, setToDelete] = useState<Product | null>(null)
  const [stockFor, setStockFor] = useState<Product | null>(null)

  const activeCategories = useMemo(() => categories.filter(c => c.is_active), [categories])
  const categoryName = (p: Product) =>
    categories.find(c => c.id === p.category_id)?.name ?? getCategoryLabel(p.category)

  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }))
    setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const openNew = () => {
    setForm({ ...EMPTY_PRODUCT_FORM, category_id: activeCategories[0]?.id ?? '' })
    setErrors({})
    setEditing(null)
    setImageSource('url')
    setDrawerOpen(true)
  }

  const openEdit = (p: Product) => {
    setForm(productToForm(p, costs[p.id]))
    setErrors({})
    setEditing(p)
    setImageSource(p.image_url.startsWith('data:') ? 'upload' : 'url')
    setDrawerOpen(true)
  }

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) { toast.error('يرجى اختيار ملف صورة'); return }
    if (file.size > MAX_IMAGE_BYTES) { toast.error('حجم الصورة يجب ألا يتجاوز 2 ميغابايت'); return }
    const reader = new FileReader()
    reader.onload = () => set('image_url', String(reader.result))
    reader.onerror = () => toast.error('تعذّر قراءة الصورة')
    reader.readAsDataURL(file)
  }

  const handleSave = async () => {
    const found = validateProduct(form)
    setErrors(found)
    if (Object.values(found).some(Boolean)) {
      toast.error('راجع الحقول المعلّمة بالأحمر')
      return
    }

    const legacyKey = extended
      ? (categories.find(c => c.id === form.category_id)?.legacy_key ?? 'accessory')
      : undefined
    const payload = productPayload(form, { legacyKey, extended })

    if (editing) {
      // المخزون يُعدَّل عبر درج الحركات فقط — القاعدة ترفض تعديله مباشرة
      const { stock_quantity: _stock, ...updates } = payload
      const { error: saveError } = await updateProduct(editing.id, updates)
      if (saveError) { toast.error(saveError); return }
      if (extended) await saveCost(editing.id, costPayload(form))
      toast.success('تم تحديث المنتج')
    } else {
      const initialStock = payload.stock_quantity
      const { error: saveError, id } = await createProduct({ ...payload, stock_quantity: 0 })
      if (saveError) { toast.error(saveError); return }
      if (id && extended) {
        if (initialStock > 0) {
          const { error: stockError } = await adjustStock({
            productId: id, quantityChange: initialStock, movementType: 'initial', note: 'رصيد افتتاحي عند إضافة المنتج',
          })
          if (stockError) toast.error(`أُضيف المنتج لكن تعذّر تسجيل الرصيد الافتتاحي: ${stockError}`)
        }
        await saveCost(id, costPayload(form))
      }
      toast.success('تم إضافة المنتج')
    }

    setDrawerOpen(false)
    refetch()
    refetchCosts()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: deleteError } = await deleteProduct(toDelete.id)
    if (deleteError) { toast.error(deleteError); return }
    toast.success('تم حذف المنتج')
    setToDelete(null)
    refetch()
  }

  const rows = useMemo(() => products.filter(p => {
    if (categoryFilter === 'all') return true
    return extended ? p.category_id === categoryFilter : p.category === categoryFilter
  }), [products, categoryFilter, extended])

  const columns = useMemo<Column<Product>[]>(() => [
    {
      key: 'name',
      header: 'المنتج',
      cell: p => (
        <div className="flex items-center gap-3 min-w-0">
          {p.image_url ? (
            <img src={p.image_url} alt="" loading="lazy" className="w-10 h-10 rounded-lg object-cover border border-line flex-shrink-0" />
          ) : (
            <span className="w-10 h-10 rounded-lg bg-neutral-100 border border-line flex items-center justify-center flex-shrink-0">
              <ImageOff className="w-4 h-4 text-neutral-400" aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <p className="font-medium text-fg truncate">{p.name}</p>
            <p className="text-xs text-neutral-500 nums">
              {p.sku
                ? <span className="font-mono" dir="ltr">{p.sku}</span>
                : p.power_watts ? formatUnit(p.power_watts, 'W', 0)
                : p.capacity_kwh ? formatUnit(p.capacity_kwh, 'kWh') : '—'}
            </p>
          </div>
        </div>
      ),
      sortValue: p => p.name,
    },
    {
      key: 'category',
      header: 'الفئة',
      align: 'center',
      cell: p => <Badge>{categoryName(p)}</Badge>,
      sortValue: p => categoryName(p),
      hideOnMobile: true,
    },
    {
      key: 'price',
      header: 'السعر',
      align: 'end',
      cell: p => <span className="font-bold nums">{formatCurrency(p.price)}</span>,
      sortValue: p => p.price,
    },
    {
      key: 'stock',
      header: 'المخزون',
      align: 'center',
      cell: p => {
        const min = p.min_stock ?? 0
        return (
          <button
            type="button"
            onClick={() => setStockFor(p)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            aria-label={`حركة مخزون لـ ${p.name}`}
          >
            {p.stock_quantity === 0
              ? <Badge tone="danger">نفد</Badge>
              : p.stock_quantity <= min
                ? <Badge tone="warning">{formatNumber(p.stock_quantity, 0)}</Badge>
                : <span className="nums">{formatNumber(p.stock_quantity, 0)}</span>}
            <Boxes className="w-3.5 h-3.5 text-neutral-400" aria-hidden />
          </button>
        )
      },
      sortValue: p => p.stock_quantity,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      hideOnMobile: true,
      cell: p => {
        const status = p.status ?? 'active'
        if (status === 'active') return p.is_featured
          ? <><Star className="w-4 h-4 inline text-accent-500 fill-current" aria-hidden /><span className="sr-only">منتج مميّز</span></>
          : <Badge tone="success">معروض</Badge>
        return <Badge>{PRODUCT_STATUS_OPTIONS.find(o => o.value === status)?.label ?? status}</Badge>
      },
      sortValue: p => p.status ?? 'active',
    },
    {
      key: 'actions',
      header: 'إجراء',
      align: 'center',
      cell: p => (
        <div className="inline-flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>تعديل</Button>
          <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50" onClick={() => setToDelete(p)}>حذف</Button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [categories, costs])

  return (
    <div>
      <PageHeader
        title="المنتجات"
        description={isLoading || error ? undefined : `${formatNumber(rows.length, 0)} منتج`}
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>إضافة منتج</Button>}
      />

      <DataTable<Product>
        rows={rows}
        columns={columns}
        getRowId={p => p.id}
        caption="منتجات المتجر"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={p => `${p.name} ${p.description} ${p.sku ?? ''} ${p.model ?? ''}`}
        searchPlaceholder="بحث بالاسم أو الرمز..."
        pageSize={15}
        empty={{
          title: categoryFilter === 'all' ? 'لا توجد منتجات' : 'لا منتجات في هذه الفئة',
          description: 'أضف منتجاً ليظهر في المتجر وفي تقارير المخزون.',
          icon: Package,
          action: <Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>إضافة منتج</Button>,
        }}
        toolbar={
          <div className="w-44">
            <Select aria-label="فئة المنتج" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
              <option value="all">كل الفئات</option>
              {extended
                ? activeCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)
                : PRODUCT_CATEGORY_OPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </div>
        }
      />

      {/* درج الإضافة/التعديل */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? 'تعديل المنتج' : 'منتج جديد'}
        description={editing ? editing.name : 'يظهر المنتج في المتجر فور حفظه.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>إلغاء</Button>
            <Button onClick={handleSave} loading={isSubmitting}>
              {editing ? 'حفظ التعديلات' : 'إضافة المنتج'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="اسم المنتج" required error={errors.name} className="sm:col-span-2">
            <Input value={form.name} onChange={e => set('name', e.target.value)} />
          </Field>

          {extended ? (
            <Field
              label="الفئة"
              required
              error={errors.category_id}
              hint={activeCategories.length === 0 ? 'لا توجد فئات — أنشئها من صفحة الكتالوج.' : undefined}
            >
              <Select value={form.category_id} onChange={e => set('category_id', e.target.value)}>
                <option value="">— بلا فئة —</option>
                {activeCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          ) : (
            <Field label="الفئة" required error={errors.category}>
              <Select value={form.category} onChange={e => set('category', e.target.value as ProductCategory)}>
                {PRODUCT_CATEGORY_OPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </Field>
          )}

          <Field label="السعر (ل.س)" required error={errors.price}>
            <Input type="number" min={0} inputMode="numeric" value={form.price} onChange={e => set('price', e.target.value)} />
          </Field>

          <Field label="الوصف" required error={errors.description} hint="10 أحرف على الأقل — يظهر في صفحة المنتج." className="sm:col-span-2">
            <Textarea value={form.description} onChange={e => set('description', e.target.value)} />
          </Field>

          {extended && (
            <>
              <Field label="العلامة التجارية" error={errors.brand_id}>
                <Select value={form.brand_id} onChange={e => set('brand_id', e.target.value)}>
                  <option value="">— بلا علامة —</option>
                  {brands.filter(b => b.is_active).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>

              <Field label="الموديل" error={errors.model}>
                <Input value={form.model} onChange={e => set('model', e.target.value)} />
              </Field>

              <Field label="رمز المنتج (SKU)" error={errors.sku} hint="فريد داخل الشركة — يُترك فارغاً إن لم تستخدمه.">
                <Input dir="ltr" className="font-mono" value={form.sku} onChange={e => set('sku', e.target.value)} />
              </Field>

              <Field label="الباركود" error={errors.barcode}>
                <Input dir="ltr" className="font-mono" value={form.barcode} onChange={e => set('barcode', e.target.value)} />
              </Field>

              <Field label="حالة المنتج" error={errors.status} hint="المخفي لا يظهر في المتجر.">
                <Select value={form.status} onChange={e => set('status', e.target.value as ProductStatus)}>
                  {PRODUCT_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </Field>

              <Field label="الضمان (أشهر)" error={errors.warranty_months}>
                <Input type="number" min={0} inputMode="numeric" value={form.warranty_months} onChange={e => set('warranty_months', e.target.value)} />
              </Field>
            </>
          )}

          {/* المخزون */}
          {editing ? (
            <div className="sm:col-span-2 rounded-xl border border-line bg-bg p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-fg-muted">المخزون الحالي</p>
                <p className="text-xl font-extrabold text-fg nums">{formatNumber(editing.stock_quantity, 0)}</p>
                <p className="text-xs text-fg-muted mt-1">يُعدَّل عبر حركة مخزون مسجّلة، لا من هذا النموذج.</p>
              </div>
              <Button variant="secondary" onClick={() => { setDrawerOpen(false); setStockFor(editing) }}>
                حركة مخزون
              </Button>
            </div>
          ) : (
            <Field label="الرصيد الافتتاحي" required error={errors.stock_quantity} hint="يُسجَّل كحركة «رصيد افتتاحي» في سجل المخزون.">
              <Input type="number" min={0} inputMode="numeric" value={form.stock_quantity} onChange={e => set('stock_quantity', e.target.value)} />
            </Field>
          )}

          {extended && (
            <Field label="حد التنبيه (الحد الأدنى)" error={errors.min_stock} hint="يظهر تنبيه نقص عند بلوغ هذا الرصيد.">
              <Input type="number" min={0} inputMode="numeric" value={form.min_stock} onChange={e => set('min_stock', e.target.value)} />
            </Field>
          )}

          <Field label="القدرة (W)" error={errors.power_watts} hint="للألواح والإنفرترات.">
            <Input type="number" min={0} inputMode="numeric" value={form.power_watts} onChange={e => set('power_watts', e.target.value)} />
          </Field>

          <Field label="السعة (kWh)" error={errors.capacity_kwh} hint="للبطاريات.">
            <Input type="number" min={0} step={0.1} inputMode="decimal" value={form.capacity_kwh} onChange={e => set('capacity_kwh', e.target.value)} />
          </Field>

          <Field label="الجهد (V)" error={errors.voltage}>
            <Input type="number" min={0} inputMode="numeric" value={form.voltage} onChange={e => set('voltage', e.target.value)} />
          </Field>

          {extended && (
            <>
              <Field label="رابط ملف المواصفات" error={errors.datasheet_url} className="sm:col-span-2">
                <Input type="url" dir="ltr" placeholder="https://..." value={form.datasheet_url} onChange={e => set('datasheet_url', e.target.value)} />
              </Field>

              {/* مواصفات إضافية */}
              <div className="sm:col-span-2">
                <p className="block text-sm font-medium text-neutral-700 mb-1.5">مواصفات إضافية</p>
                <p className="text-xs text-neutral-600 mb-2">تظهر في جدول المواصفات بصفحة المنتج.</p>
                <ul className="space-y-2">
                  {form.specs.map((row, i) => (
                    <li key={i} className="flex gap-2">
                      <Input
                        aria-label={`اسم الخاصية ${i + 1}`}
                        placeholder="الخاصية (مثل: عدد الخلايا)"
                        value={row.key}
                        onChange={e => set('specs', form.specs.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))}
                      />
                      <Input
                        aria-label={`قيمة الخاصية ${i + 1}`}
                        placeholder="القيمة"
                        value={row.value}
                        onChange={e => set('specs', form.specs.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))}
                      />
                      <button
                        type="button"
                        className="icon-btn text-danger-600"
                        aria-label={`حذف الخاصية ${i + 1}`}
                        onClick={() => set('specs', form.specs.filter((_, j) => j !== i))}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
                {errors.specs && <p role="alert" className="mt-1.5 text-sm text-danger-600">{errors.specs}</p>}
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2"
                  icon={<Plus className="w-4 h-4" aria-hidden />}
                  onClick={() => set('specs', [...form.specs, { key: '', value: '' }])}
                >
                  إضافة خاصية
                </Button>
              </div>

              {/* بيانات الشراء — لا تظهر للزوار */}
              <div className="sm:col-span-2 rounded-xl border border-line bg-bg p-4">
                <p className="text-sm font-bold text-fg mb-1">بيانات الشراء</p>
                <p className="text-xs text-fg-muted mb-4">داخلية تماماً: محفوظة في جدول منفصل لا يقرؤه إلا مدير الشركة.</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="سعر الشراء (ل.س)" error={errors.purchase_price}>
                    <Input type="number" min={0} inputMode="numeric" value={form.purchase_price} onChange={e => set('purchase_price', e.target.value)} />
                  </Field>
                  <Field label="المورّد" error={errors.supplier_id}>
                    <Select value={form.supplier_id} onChange={e => set('supplier_id', e.target.value)}>
                      <option value="">— بلا مورّد —</option>
                      {suppliers.filter(s => s.is_active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </Field>
                </div>
              </div>
            </>
          )}

          {/* الصورة */}
          <div className="sm:col-span-2">
            <p className="block text-sm font-medium text-neutral-700 mb-1.5">صورة المنتج</p>
            <div className="inline-flex rounded-lg border border-line bg-bg p-0.5 mb-3" role="group" aria-label="مصدر الصورة">
              {([['url', 'رابط من الإنترنت'], ['upload', 'تحميل من الجهاز']] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={imageSource === value}
                  onClick={() => setImageSource(value)}
                  className={
                    imageSource === value
                      ? 'px-4 py-2 text-xs font-bold rounded-md bg-surface text-fg shadow-whisper'
                      : 'px-4 py-2 text-xs font-medium rounded-md text-neutral-600 hover:text-fg'
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            {imageSource === 'url' ? (
              <Field label="رابط الصورة" error={errors.image_url}>
                <Input
                  type="url"
                  dir="ltr"
                  placeholder="https://..."
                  value={form.image_url.startsWith('data:') ? '' : form.image_url}
                  onChange={e => set('image_url', e.target.value)}
                />
              </Field>
            ) : (
              <Field label="ملف الصورة" hint="حتى 2 ميغابايت." error={errors.image_url}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }}
                  className="block w-full text-sm text-neutral-700 file:ms-0 file:me-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-primary-500 file:text-surface file:font-bold file:cursor-pointer"
                />
              </Field>
            )}

            {form.image_url && (
              <div className="mt-3 flex items-center gap-3">
                <img src={form.image_url} alt="معاينة صورة المنتج" className="w-20 h-20 object-cover rounded-lg border border-line" />
                <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50" onClick={() => set('image_url', '')}>
                  إزالة الصورة
                </Button>
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <Checkbox
              label="منتج مميّز"
              description="يظهر في قسم المنتجات المميزة بالصفحة الرئيسية."
              checked={form.is_featured}
              onChange={e => set('is_featured', e.target.checked)}
            />
          </div>
        </div>
      </Drawer>

      <StockDrawer
        product={stockFor}
        open={stockFor !== null}
        onClose={() => setStockFor(null)}
        onDone={() => { refetch(); refetchCategories() }}
      />

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={isSubmitting}
        title="حذف المنتج؟"
        description={toDelete ? `سيُحذف «${toDelete.name}» نهائياً ولا يمكن التراجع. الطلبات السابقة تبقى كما هي.` : undefined}
        confirmLabel="حذف نهائياً"
      />
    </div>
  )
}
