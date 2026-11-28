import { useMemo, useState } from 'react'
import { AlertTriangle, Layers, Plus, Sparkles, Tags, Truck } from 'lucide-react'
import toast from 'react-hot-toast'
import { useBrands, useCatalogAdmin, useCategories, useSuppliers } from '../../hooks/useCatalog'
import { useProducts } from '../../hooks/useProducts'
import {
  EMPTY_BRAND_FORM, EMPTY_CATEGORY_FORM, EMPTY_SUPPLIER_FORM, LEGACY_KEY_LABELS,
  hasAnyError, uniqueSlug, validateBrand, validateCategory, validateSupplier,
  type BrandErrors, type BrandForm, type CategoryErrors, type CategoryForm,
  type SupplierErrors, type SupplierForm,
} from '../../lib/catalog'
import { formatNumber } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/Field'
import type { ProductBrand, ProductCategory, ProductCategoryRow, Supplier } from '../../types'

// ======================================================
// الكتالوج: الفئات والعلامات التجارية والموردون (المرحلة 3)
// الموردون بيانات داخلية — لا يراها إلا مدير المؤسسة (مفروض بـ RLS).
// ======================================================

type TabKey = 'categories' | 'brands' | 'suppliers'

export function MigrationNotice({ what }: { what: string }) {
  return (
    <div className="flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        {what} غير مطبَّق على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000005_catalog_inventory.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}

export default function AdminCatalog() {
  const [tab, setTab] = useState<TabKey>('categories')
  const categories = useCategories()
  const brands = useBrands()
  const suppliers = useSuppliers()
  const { products } = useProducts()
  const admin = useCatalogAdmin()

  const migrationMissing = categories.missingTable || brands.missingTable || suppliers.missingTable

  return (
    <div>
      <PageHeader
        title="الكتالوج"
        description="الفئات والعلامات التجارية والموردون — تُستخدم في بطاقة المنتج وتقارير المخزون."
      />

      {migrationMissing && <div className="mb-6"><MigrationNotice what="جداول الكتالوج" /></div>}

      <Tabs<TabKey>
        label="أقسام الكتالوج"
        value={tab}
        onChange={setTab}
        items={[
          { key: 'categories', label: 'الفئات', count: categories.isLoading ? undefined : categories.categories.length },
          { key: 'brands', label: 'العلامات التجارية', count: brands.isLoading ? undefined : brands.brands.length },
          { key: 'suppliers', label: 'الموردون', count: suppliers.isLoading ? undefined : suppliers.suppliers.length },
        ]}
      />
      <TabPanel>
        {tab === 'categories' && (
          <CategoriesTab
            categories={categories.categories}
            isLoading={categories.isLoading}
            error={categories.error}
            refetch={categories.refetch}
            admin={admin}
            productCount={id => products.filter(p => p.category_id === id).length}
            disabled={migrationMissing}
          />
        )}
        {tab === 'brands' && (
          <BrandsTab
            brands={brands.brands}
            isLoading={brands.isLoading}
            error={brands.error}
            refetch={brands.refetch}
            admin={admin}
            productCount={id => products.filter(p => p.brand_id === id).length}
            disabled={migrationMissing}
          />
        )}
        {tab === 'suppliers' && (
          <SuppliersTab
            suppliers={suppliers.suppliers}
            isLoading={suppliers.isLoading}
            error={suppliers.error}
            refetch={suppliers.refetch}
            admin={admin}
            disabled={migrationMissing}
          />
        )}
      </TabPanel>
    </div>
  )
}

type Admin = ReturnType<typeof useCatalogAdmin>

// ------------------------------------------------------
// الفئات
// ------------------------------------------------------
function CategoriesTab({ categories, isLoading, error, refetch, admin, productCount, disabled }: {
  categories: ProductCategoryRow[]; isLoading: boolean; error: string | null; refetch: () => void
  admin: Admin; productCount: (id: string) => number; disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ProductCategoryRow | null>(null)
  const [form, setForm] = useState<CategoryForm>(EMPTY_CATEGORY_FORM)
  const [errors, setErrors] = useState<CategoryErrors>({})
  const [toDelete, setToDelete] = useState<ProductCategoryRow | null>(null)

  const takenSlugs = useMemo(
    () => categories.filter(c => c.id !== editing?.id).map(c => c.slug),
    [categories, editing],
  )

  const openNew = () => {
    setForm({ ...EMPTY_CATEGORY_FORM, sort_order: String(categories.length + 1) })
    setErrors({}); setEditing(null); setOpen(true)
  }
  const openEdit = (c: ProductCategoryRow) => {
    setForm({
      name: c.name, slug: c.slug, description: c.description,
      legacy_key: c.legacy_key ?? '', sort_order: String(c.sort_order), is_active: c.is_active,
    })
    setErrors({}); setEditing(c); setOpen(true)
  }

  const set = <K extends keyof CategoryForm>(key: K, value: CategoryForm[K]) => {
    setForm(prev => {
      const next = { ...prev, [key]: value }
      // المعرّف يُولَّد من الاسم تلقائياً ما دام المستخدم لم يحرّره
      if (key === 'name' && !editing && (prev.slug === '' || prev.slug === uniqueSlug(prev.name, takenSlugs))) {
        next.slug = uniqueSlug(String(value), takenSlugs)
      }
      return next
    })
    setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const save = async () => {
    const found = validateCategory(form, takenSlugs)
    setErrors(found)
    if (hasAnyError(found)) { toast.error('راجع الحقول المعلّمة بالأحمر'); return }

    const values = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      description: form.description.trim(),
      legacy_key: (form.legacy_key || null) as ProductCategory | null,
      sort_order: Number(form.sort_order) || 0,
      is_active: form.is_active,
    }
    const { error: err } = editing ? await admin.updateCategory(editing.id, values) : await admin.createCategory(values)
    if (err) { toast.error(err); return }
    toast.success(editing ? 'حُدّثت الفئة' : 'أُضيفت الفئة')
    setOpen(false); refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await admin.deleteCategory(toDelete.id)
    if (err) { toast.error(err); return }
    toast.success('حُذفت الفئة')
    setToDelete(null); refetch()
  }

  const seed = async () => {
    const { error: err } = await admin.seedDefaultCategories()
    if (err) { toast.error(err); return }
    toast.success('أُنشئت الفئات الافتراضية')
    refetch()
  }

  const columns: Column<ProductCategoryRow>[] = [
    { key: 'name', header: 'الفئة', cell: c => (
      <div className="min-w-0">
        <p className="font-medium text-fg truncate">{c.name}</p>
        <p className="text-xs text-neutral-500 font-mono" dir="ltr">{c.slug}</p>
      </div>
    ), sortValue: c => c.name },
    { key: 'legacy', header: 'الفئة الأساسية', align: 'center', hideOnMobile: true,
      cell: c => c.legacy_key ? <Badge>{LEGACY_KEY_LABELS[c.legacy_key]}</Badge> : <span className="text-neutral-400">—</span>,
      sortValue: c => c.legacy_key ?? '' },
    { key: 'products', header: 'المنتجات', align: 'center',
      cell: c => <span className="nums">{formatNumber(productCount(c.id), 0)}</span>,
      sortValue: c => productCount(c.id) },
    { key: 'order', header: 'الترتيب', align: 'center', hideOnMobile: true,
      cell: c => <span className="nums">{formatNumber(c.sort_order, 0)}</span>, sortValue: c => c.sort_order },
    { key: 'active', header: 'الحالة', align: 'center',
      cell: c => c.is_active ? <Badge tone="success">مفعّلة</Badge> : <Badge>مخفية</Badge>,
      sortValue: c => (c.is_active ? 1 : 0) },
    { key: 'actions', header: 'إجراء', align: 'center', cell: c => (
      <div className="inline-flex items-center gap-1">
        <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>تعديل</Button>
        <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50" onClick={() => setToDelete(c)}>حذف</Button>
      </div>
    ) },
  ]

  return (
    <>
      <DataTable<ProductCategoryRow>
        rows={categories}
        columns={columns}
        getRowId={c => c.id}
        caption="فئات المنتجات"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={c => `${c.name} ${c.slug}`}
        searchPlaceholder="بحث في الفئات..."
        empty={{
          title: 'لا توجد فئات بعد',
          description: 'أنشئ الفئات الأربع الشائعة بضغطة، أو أضف فئاتك الخاصة.',
          icon: Layers,
          action: disabled ? undefined : (
            <div className="flex flex-wrap justify-center gap-2">
              <Button icon={<Sparkles className="w-4 h-4" aria-hidden />} onClick={seed} loading={admin.isSubmitting}>
                أنشئ الفئات الافتراضية
              </Button>
              <Button variant="secondary" icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>فئة جديدة</Button>
            </div>
          ),
        }}
        toolbar={
          <Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew} disabled={disabled}>
            فئة جديدة
          </Button>
        }
      />

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل الفئة' : 'فئة جديدة'}
        description={editing?.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button onClick={save} loading={admin.isSubmitting}>{editing ? 'حفظ التعديلات' : 'إضافة الفئة'}</Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="اسم الفئة" required error={errors.name}>
            <Input value={form.name} onChange={e => set('name', e.target.value)} />
          </Field>
          <Field label="المعرّف (slug)" required error={errors.slug} hint="يظهر في روابط المتجر — أحرف لاتينية صغيرة وأرقام وشرطات.">
            <Input dir="ltr" className="font-mono" value={form.slug} onChange={e => set('slug', e.target.value)} />
          </Field>
          <Field label="الفئة الأساسية" error={errors.legacy_key} hint="تربط الفئة بتصنيف المتجر الأساسي (ألواح / بطاريات / إنفرترات / ملحقات).">
            <Select value={form.legacy_key} onChange={e => set('legacy_key', e.target.value as ProductCategory | '')}>
              <option value="">— بلا ربط (تُعامل كملحقات) —</option>
              {(Object.keys(LEGACY_KEY_LABELS) as ProductCategory[]).map(k => (
                <option key={k} value={k}>{LEGACY_KEY_LABELS[k]}</option>
              ))}
            </Select>
          </Field>
          <Field label="وصف مختصر" error={errors.description}>
            <Textarea rows={2} value={form.description} onChange={e => set('description', e.target.value)} />
          </Field>
          <Field label="ترتيب العرض" error={errors.sort_order}>
            <Input type="number" min={0} dir="ltr" className="nums" value={form.sort_order} onChange={e => set('sort_order', e.target.value)} />
          </Field>
          <Checkbox
            label="فئة مفعّلة"
            description="الفئات المخفية لا تظهر في فلاتر المتجر."
            checked={form.is_active}
            onChange={e => set('is_active', e.target.checked)}
          />
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={admin.isSubmitting}
        title="حذف الفئة؟"
        description={toDelete
          ? `سيُحذف «${toDelete.name}» نهائياً. المنتجات المرتبطة بها تبقى كما هي بلا فئة (${formatNumber(productCount(toDelete.id), 0)} منتج).`
          : undefined}
        confirmLabel="حذف نهائياً"
      />
    </>
  )
}

// ------------------------------------------------------
// العلامات التجارية
// ------------------------------------------------------
function BrandsTab({ brands, isLoading, error, refetch, admin, productCount, disabled }: {
  brands: ProductBrand[]; isLoading: boolean; error: string | null; refetch: () => void
  admin: Admin; productCount: (id: string) => number; disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ProductBrand | null>(null)
  const [form, setForm] = useState<BrandForm>(EMPTY_BRAND_FORM)
  const [errors, setErrors] = useState<BrandErrors>({})
  const [toDelete, setToDelete] = useState<ProductBrand | null>(null)

  const takenNames = brands.filter(b => b.id !== editing?.id).map(b => b.name)

  const set = <K extends keyof BrandForm>(key: K, value: BrandForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }))
    setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const save = async () => {
    const found = validateBrand(form, takenNames)
    setErrors(found)
    if (hasAnyError(found)) { toast.error('راجع الحقول المعلّمة بالأحمر'); return }
    const values = {
      name: form.name.trim(), country: form.country.trim(),
      website: form.website.trim(), is_active: form.is_active,
    }
    const { error: err } = editing ? await admin.updateBrand(editing.id, values) : await admin.createBrand(values)
    if (err) { toast.error(err); return }
    toast.success(editing ? 'حُدّثت العلامة' : 'أُضيفت العلامة')
    setOpen(false); refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await admin.deleteBrand(toDelete.id)
    if (err) { toast.error(err); return }
    toast.success('حُذفت العلامة')
    setToDelete(null); refetch()
  }

  const columns: Column<ProductBrand>[] = [
    { key: 'name', header: 'العلامة', cell: b => <span className="font-medium text-fg">{b.name}</span>, sortValue: b => b.name },
    { key: 'country', header: 'بلد المنشأ', align: 'center', hideOnMobile: true,
      cell: b => b.country || <span className="text-neutral-400">—</span>, sortValue: b => b.country },
    { key: 'products', header: 'المنتجات', align: 'center',
      cell: b => <span className="nums">{formatNumber(productCount(b.id), 0)}</span>, sortValue: b => productCount(b.id) },
    { key: 'active', header: 'الحالة', align: 'center',
      cell: b => b.is_active ? <Badge tone="success">مفعّلة</Badge> : <Badge>مخفية</Badge>, sortValue: b => (b.is_active ? 1 : 0) },
    { key: 'actions', header: 'إجراء', align: 'center', cell: b => (
      <div className="inline-flex items-center gap-1">
        <Button variant="ghost" size="sm" onClick={() => { setForm({ name: b.name, country: b.country, website: b.website, is_active: b.is_active }); setErrors({}); setEditing(b); setOpen(true) }}>تعديل</Button>
        <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50" onClick={() => setToDelete(b)}>حذف</Button>
      </div>
    ) },
  ]

  return (
    <>
      <DataTable<ProductBrand>
        rows={brands}
        columns={columns}
        getRowId={b => b.id}
        caption="العلامات التجارية"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={b => `${b.name} ${b.country}`}
        searchPlaceholder="بحث في العلامات..."
        empty={{
          title: 'لا توجد علامات تجارية',
          description: 'أضف العلامات التي تتعامل معها لتظهر على بطاقة المنتج.',
          icon: Tags,
          action: disabled ? undefined : <Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={() => { setForm(EMPTY_BRAND_FORM); setEditing(null); setOpen(true) }}>علامة جديدة</Button>,
        }}
        toolbar={
          <Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />} disabled={disabled}
            onClick={() => { setForm(EMPTY_BRAND_FORM); setErrors({}); setEditing(null); setOpen(true) }}>
            علامة جديدة
          </Button>
        }
      />

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل العلامة' : 'علامة جديدة'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button onClick={save} loading={admin.isSubmitting}>{editing ? 'حفظ التعديلات' : 'إضافة العلامة'}</Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="اسم العلامة" required error={errors.name}>
            <Input value={form.name} onChange={e => set('name', e.target.value)} />
          </Field>
          <Field label="بلد المنشأ" error={errors.country}>
            <Input value={form.country} onChange={e => set('country', e.target.value)} />
          </Field>
          <Field label="الموقع الإلكتروني" error={errors.website}>
            <Input type="url" dir="ltr" placeholder="https://..." value={form.website} onChange={e => set('website', e.target.value)} />
          </Field>
          <Checkbox label="علامة مفعّلة" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} />
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={admin.isSubmitting}
        title="حذف العلامة؟"
        description={toDelete ? `سيُحذف «${toDelete.name}» نهائياً، وتبقى منتجاته بلا علامة تجارية.` : undefined}
        confirmLabel="حذف نهائياً"
      />
    </>
  )
}

// ------------------------------------------------------
// الموردون
// ------------------------------------------------------
function SuppliersTab({ suppliers, isLoading, error, refetch, admin, disabled }: {
  suppliers: Supplier[]; isLoading: boolean; error: string | null; refetch: () => void
  admin: Admin; disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState<SupplierForm>(EMPTY_SUPPLIER_FORM)
  const [errors, setErrors] = useState<SupplierErrors>({})
  const [toDelete, setToDelete] = useState<Supplier | null>(null)

  const takenNames = suppliers.filter(s => s.id !== editing?.id).map(s => s.name)

  const set = <K extends keyof SupplierForm>(key: K, value: SupplierForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }))
    setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const save = async () => {
    const found = validateSupplier(form, takenNames)
    setErrors(found)
    if (hasAnyError(found)) { toast.error('راجع الحقول المعلّمة بالأحمر'); return }
    const values = {
      name: form.name.trim(), contact_name: form.contact_name.trim(), phone: form.phone.trim(),
      email: form.email.trim(), address: form.address.trim(), notes: form.notes.trim(), is_active: form.is_active,
    }
    const { error: err } = editing ? await admin.updateSupplier(editing.id, values) : await admin.createSupplier(values)
    if (err) { toast.error(err); return }
    toast.success(editing ? 'حُدّث المورّد' : 'أُضيف المورّد')
    setOpen(false); refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await admin.deleteSupplier(toDelete.id)
    if (err) { toast.error(err); return }
    toast.success('حُذف المورّد')
    setToDelete(null); refetch()
  }

  const columns: Column<Supplier>[] = [
    { key: 'name', header: 'المورّد', cell: s => (
      <div className="min-w-0">
        <p className="font-medium text-fg truncate">{s.name}</p>
        {s.contact_name && <p className="text-xs text-neutral-500 truncate">{s.contact_name}</p>}
      </div>
    ), sortValue: s => s.name },
    { key: 'phone', header: 'الهاتف', align: 'center', hideOnMobile: true,
      cell: s => s.phone ? <span className="nums" dir="ltr">{s.phone}</span> : <span className="text-neutral-400">—</span>,
      sortValue: s => s.phone },
    { key: 'email', header: 'البريد', align: 'center', hideOnMobile: true,
      cell: s => s.email ? <span dir="ltr" className="text-sm">{s.email}</span> : <span className="text-neutral-400">—</span>,
      sortValue: s => s.email },
    { key: 'active', header: 'الحالة', align: 'center',
      cell: s => s.is_active ? <Badge tone="success">نتعامل معه</Badge> : <Badge>متوقف</Badge>, sortValue: s => (s.is_active ? 1 : 0) },
    { key: 'actions', header: 'إجراء', align: 'center', cell: s => (
      <div className="inline-flex items-center gap-1">
        <Button variant="ghost" size="sm" onClick={() => {
          setForm({ name: s.name, contact_name: s.contact_name, phone: s.phone, email: s.email, address: s.address, notes: s.notes, is_active: s.is_active })
          setErrors({}); setEditing(s); setOpen(true)
        }}>تعديل</Button>
        <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50" onClick={() => setToDelete(s)}>حذف</Button>
      </div>
    ) },
  ]

  return (
    <>
      <p className="mb-4 text-sm text-fg-muted">بيانات الموردين داخلية — لا تظهر في الموقع العام ولا يقرؤها إلا مدير الشركة.</p>

      <DataTable<Supplier>
        rows={suppliers}
        columns={columns}
        getRowId={s => s.id}
        caption="الموردون"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={s => `${s.name} ${s.contact_name} ${s.phone}`}
        searchPlaceholder="بحث في الموردين..."
        empty={{
          title: 'لا يوجد موردون',
          description: 'أضف مورّديك لربطهم بأسعار شراء المنتجات.',
          icon: Truck,
          action: disabled ? undefined : <Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={() => { setForm(EMPTY_SUPPLIER_FORM); setEditing(null); setOpen(true) }}>مورّد جديد</Button>,
        }}
        toolbar={
          <Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />} disabled={disabled}
            onClick={() => { setForm(EMPTY_SUPPLIER_FORM); setErrors({}); setEditing(null); setOpen(true) }}>
            مورّد جديد
          </Button>
        }
      />

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل المورّد' : 'مورّد جديد'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button onClick={save} loading={admin.isSubmitting}>{editing ? 'حفظ التعديلات' : 'إضافة المورّد'}</Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="اسم المورّد" required error={errors.name}>
            <Input value={form.name} onChange={e => set('name', e.target.value)} />
          </Field>
          <Field label="مسؤول التواصل" error={errors.contact_name}>
            <Input value={form.contact_name} onChange={e => set('contact_name', e.target.value)} />
          </Field>
          <Field label="الهاتف" error={errors.phone}>
            <Input dir="ltr" className="nums" value={form.phone} onChange={e => set('phone', e.target.value)} />
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <Input type="email" dir="ltr" value={form.email} onChange={e => set('email', e.target.value)} />
          </Field>
          <Field label="العنوان" error={errors.address}>
            <Input value={form.address} onChange={e => set('address', e.target.value)} />
          </Field>
          <Field label="ملاحظات" error={errors.notes}>
            <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
          </Field>
          <Checkbox label="ما زلنا نتعامل معه" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} />
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={admin.isSubmitting}
        title="حذف المورّد؟"
        description={toDelete ? `سيُحذف «${toDelete.name}» نهائياً، وتبقى أسعار الشراء المسجّلة بلا مورّد.` : undefined}
        confirmLabel="حذف نهائياً"
      />
    </>
  )
}
