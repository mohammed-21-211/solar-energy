import { useMemo, useState } from 'react'
import { ImageOff, Package, Plus, Star } from 'lucide-react'
import toast from 'react-hot-toast'
import { useProducts, useAdminProducts, getCategoryLabel } from '../../hooks/useProducts'
import { LOW_STOCK_THRESHOLD } from '../../lib/analytics'
import { formatCurrency, formatNumber, formatUnit } from '../../lib/format'
import {
  EMPTY_PRODUCT_FORM, PRODUCT_CATEGORY_OPTIONS, productPayload, productToForm, validateProduct,
  type ProductErrors, type ProductForm,
} from '../../lib/productValidation'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/Field'
import type { Product, ProductCategory } from '../../types'

// ======================================================
// إدارة المنتجات — جدول بصور مصغّرة وفلتر الفئة وتنبيه المخزون،
// والإضافة والتعديل في درج جانبي مع تحقق، والحذف بنافذة تأكيد.
//
// ملاحظة: رفع الصور حالياً إمّا رابط خارجي أو تحويل إلى data: URL.
// الانتقال إلى Supabase Storage يحتاج إنشاء bucket (ترحيل) — مؤجّل إلى R4.
// ======================================================

type ImageSource = 'url' | 'upload'

const MAX_IMAGE_BYTES = 2 * 1024 * 1024

export default function AdminProducts() {
  const { products, isLoading, error, refetch } = useProducts()
  const { createProduct, updateProduct, deleteProduct, isSubmitting } = useAdminProducts()

  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'all'>('all')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductForm>(EMPTY_PRODUCT_FORM)
  const [errors, setErrors] = useState<ProductErrors>({})
  const [imageSource, setImageSource] = useState<ImageSource>('url')
  const [toDelete, setToDelete] = useState<Product | null>(null)

  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }))
    setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const openNew = () => {
    setForm(EMPTY_PRODUCT_FORM)
    setErrors({})
    setEditing(null)
    setImageSource('url')
    setDrawerOpen(true)
  }

  const openEdit = (p: Product) => {
    setForm(productToForm(p))
    setErrors({})
    setEditing(p)
    setImageSource(p.image_url.startsWith('data:') ? 'upload' : 'url')
    setDrawerOpen(true)
  }

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) { toast.error('يرجى اختيار ملف صورة'); return }
    if (file.size > MAX_IMAGE_BYTES) { toast.error('حجم الصورة يجب ألا يتجاوز ٢ ميغابايت'); return }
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

    const payload = productPayload(form)
    const { error: saveError } = editing
      ? await updateProduct(editing.id, payload)
      : await createProduct(payload)

    if (saveError) { toast.error(saveError); return }
    toast.success(editing ? 'تم تحديث المنتج' : 'تم إضافة المنتج')
    setDrawerOpen(false)
    refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: deleteError } = await deleteProduct(toDelete.id)
    if (deleteError) { toast.error(deleteError); return }
    toast.success('تم حذف المنتج')
    setToDelete(null)
    refetch()
  }

  const rows = useMemo(
    () => products.filter(p => categoryFilter === 'all' || p.category === categoryFilter),
    [products, categoryFilter],
  )

  const columns = useMemo<Column<Product>[]>(() => [
    {
      key: 'name',
      header: 'المنتج',
      cell: p => (
        <div className="flex items-center gap-3 min-w-0">
          {p.image_url ? (
            <img
              src={p.image_url}
              alt=""
              loading="lazy"
              className="w-10 h-10 rounded-lg object-cover border border-line flex-shrink-0"
            />
          ) : (
            <span className="w-10 h-10 rounded-lg bg-neutral-100 border border-line flex items-center justify-center flex-shrink-0">
              <ImageOff className="w-4 h-4 text-neutral-400" aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <p className="font-medium text-fg truncate">{p.name}</p>
            <p className="text-xs text-neutral-500 nums">
              {p.power_watts ? formatUnit(p.power_watts, 'W', 0) : p.capacity_kwh ? formatUnit(p.capacity_kwh, 'kWh') : '—'}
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
      cell: p => <Badge>{getCategoryLabel(p.category)}</Badge>,
      sortValue: p => getCategoryLabel(p.category),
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
      cell: p =>
        p.stock_quantity === 0 ? (
          <Badge tone="danger">نفد</Badge>
        ) : p.stock_quantity <= LOW_STOCK_THRESHOLD ? (
          <Badge tone="warning">{formatNumber(p.stock_quantity, 0)} قطعة</Badge>
        ) : (
          <span className="nums">{formatNumber(p.stock_quantity, 0)}</span>
        ),
      sortValue: p => p.stock_quantity,
    },
    {
      key: 'featured',
      header: 'مميّز',
      align: 'center',
      cell: p =>
        p.is_featured ? (
          <>
            <Star className="w-4 h-4 inline text-accent-500 fill-current" aria-hidden />
            <span className="sr-only">منتج مميّز</span>
          </>
        ) : (
          <span className="text-neutral-400" aria-label="غير مميّز">—</span>
        ),
      sortValue: p => (p.is_featured ? 1 : 0),
      hideOnMobile: true,
    },
    {
      key: 'actions',
      header: 'إجراء',
      align: 'center',
      cell: p => (
        <div className="inline-flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>تعديل</Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger-600 hover:bg-danger-50"
            onClick={() => setToDelete(p)}
          >
            حذف
          </Button>
        </div>
      ),
    },
  ], [])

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
        searchText={p => `${p.name} ${p.description}`}
        searchPlaceholder="بحث باسم المنتج..."
        pageSize={15}
        empty={{
          title: categoryFilter === 'all' ? 'لا توجد منتجات' : 'لا منتجات في هذه الفئة',
          description: 'أضف منتجاً ليظهر في المتجر وفي تقارير المخزون.',
          icon: Package,
          action: <Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>إضافة منتج</Button>,
        }}
        toolbar={
          <div className="w-44">
            <Select
              aria-label="فئة المنتج"
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value as ProductCategory | 'all')}
            >
              <option value="all">كل الفئات</option>
              {PRODUCT_CATEGORY_OPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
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

          <Field label="الفئة" required error={errors.category}>
            <Select value={form.category} onChange={e => set('category', e.target.value as ProductCategory)}>
              {PRODUCT_CATEGORY_OPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>

          <Field label="السعر (ل.س)" required error={errors.price}>
            <Input type="number" min={0} inputMode="numeric" value={form.price} onChange={e => set('price', e.target.value)} />
          </Field>

          <Field label="الوصف" required error={errors.description} hint="١٠ أحرف على الأقل — يظهر في صفحة المنتج." className="sm:col-span-2">
            <Textarea value={form.description} onChange={e => set('description', e.target.value)} />
          </Field>

          <Field label="المخزون" required error={errors.stock_quantity} hint={`تنبيه المخزون المنخفض عند ${formatNumber(LOW_STOCK_THRESHOLD, 0)} قطع أو أقل.`}>
            <Input type="number" min={0} inputMode="numeric" value={form.stock_quantity} onChange={e => set('stock_quantity', e.target.value)} />
          </Field>

          <Field label="القدرة (W)" error={errors.power_watts} hint="للألواح والإنفرترات.">
            <Input type="number" min={0} inputMode="numeric" value={form.power_watts} onChange={e => set('power_watts', e.target.value)} />
          </Field>

          <Field label="السعة (kWh)" error={errors.capacity_kwh} hint="للبطاريات.">
            <Input type="number" min={0} step={0.1} inputMode="decimal" value={form.capacity_kwh} onChange={e => set('capacity_kwh', e.target.value)} />
          </Field>

          <Field label="الجهد (V)" error={errors.voltage}>
            <Input type="number" min={0} inputMode="numeric" value={form.voltage} onChange={e => set('voltage', e.target.value)} />
          </Field>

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
              <Field label="ملف الصورة" hint="حتى ٢ ميغابايت." error={errors.image_url}>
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
