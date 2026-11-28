import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { InventoryMovement, Product, ProductBrand, ProductCategoryRow, Supplier } from '../../types'

// ======================================================
// صفحتا الكتالوج والمخزون معزولتان عن Supabase
// ======================================================

const CATEGORIES: ProductCategoryRow[] = [
  { id: 'c1', organization_id: 'org', name: 'ألواح شمسية', slug: 'panels', description: '', legacy_key: 'panel', sort_order: 1, is_active: true, created_at: '', updated_at: '' },
  { id: 'c2', organization_id: 'org', name: 'بطاريات', slug: 'batteries', description: '', legacy_key: 'battery', sort_order: 2, is_active: false, created_at: '', updated_at: '' },
]
const BRANDS: ProductBrand[] = [
  { id: 'b1', organization_id: 'org', name: 'Jinko', country: 'الصين', website: '', is_active: true, created_at: '', updated_at: '' },
]
const SUPPLIERS: Supplier[] = [
  { id: 's1', organization_id: 'org', name: 'مورّد دمشق', contact_name: 'أبو أحمد', phone: '0944000000', email: '', address: '', notes: '', is_active: true, created_at: '', updated_at: '' },
]
const PRODUCTS: Product[] = [
  { id: 'p1', name: 'لوح 550 واط', description: '', price: 1_800_000, category: 'panel', category_id: 'c1', image_url: '', stock_quantity: 2, min_stock: 5, status: 'active', is_featured: false, created_at: '' },
  { id: 'p2', name: 'بطارية 5kWh', description: '', price: 9_000_000, category: 'battery', category_id: 'c2', image_url: '', stock_quantity: 0, min_stock: 1, status: 'active', is_featured: false, created_at: '' },
  { id: 'p3', name: 'إنفرتر 5kW', description: '', price: 6_000_000, category: 'inverter', image_url: '', stock_quantity: 20, min_stock: 2, status: 'active', is_featured: false, created_at: '' },
]
const MOVEMENTS: InventoryMovement[] = [
  { id: 'm1', organization_id: 'org', product_id: 'p1', movement_type: 'purchase', quantity_change: 10, resulting_stock: 12, unit_cost: null, reference_type: null, reference_id: null, note: 'فاتورة ١٢٣', created_by: null, created_at: '2026-11-20T10:00:00Z' },
  { id: 'm2', organization_id: 'org', product_id: 'p1', movement_type: 'damage', quantity_change: -10, resulting_stock: 2, unit_cost: null, reference_type: null, reference_id: null, note: 'كسر أثناء النقل', created_by: null, created_at: '2026-11-21T10:00:00Z' },
]

const createCategory = vi.fn(async () => ({ error: null }))
const updateCategory = vi.fn(async () => ({ error: null }))
const deleteCategory = vi.fn(async () => ({ error: null }))
const createSupplier = vi.fn(async () => ({ error: null }))
const seedDefaultCategories = vi.fn(async () => ({ error: null }))

const state = { categories: CATEGORIES, missingTable: false }

vi.mock('../../hooks/useCatalog', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useCatalog')>()),
  useCategories: () => ({ categories: state.categories, isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn() }),
  useBrands: () => ({ brands: BRANDS, isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn() }),
  useSuppliers: () => ({ suppliers: SUPPLIERS, isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn() }),
  useCatalogAdmin: () => ({
    isSubmitting: false,
    createCategory, updateCategory, deleteCategory, seedDefaultCategories,
    createBrand: vi.fn(async () => ({ error: null })), updateBrand: vi.fn(async () => ({ error: null })), deleteBrand: vi.fn(async () => ({ error: null })),
    createSupplier, updateSupplier: vi.fn(async () => ({ error: null })), deleteSupplier: vi.fn(async () => ({ error: null })),
  }),
}))

vi.mock('../../hooks/useProducts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useProducts')>()),
  useProducts: () => ({ products: PRODUCTS, isLoading: false, error: null, refetch: vi.fn() }),
}))

vi.mock('../../hooks/useInventory', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useInventory')>()),
  useInventoryMovements: () => ({ movements: MOVEMENTS, isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn() }),
  useStockActions: () => ({ adjustStock: vi.fn(async () => ({ error: null, stock: 5 })), setStock: vi.fn(async () => ({ error: null, stock: 5 })), isSubmitting: false }),
  useProductCosts: () => ({ costs: {}, isLoading: false, missingTable: false, saveCost: vi.fn(), refetch: vi.fn() }),
}))

import AdminCatalog from './Catalog'
import AdminInventory from './Inventory'

function wrap(ui: ReactNode) {
  return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>)
}

const table = () => within(screen.getAllByRole('table')[0])

beforeEach(() => {
  state.categories = CATEGORIES
  state.missingTable = false
  vi.clearAllMocks()
})

describe('الكتالوج — الفئات', () => {
  it('يعرض الفئات مع عدد منتجات كل فئة وحالتها', () => {
    wrap(<AdminCatalog />)
    // الاسم يظهر في خلية الفئة وفي شارة الفئة الأساسية ⇒ نأخذ الصف من أول ظهور
    const row = table().getAllByText('ألواح شمسية')[0].closest('tr')!
    expect(within(row).getByText('مفعّلة')).toBeInTheDocument()
    const hidden = table().getAllByText('بطاريات')[0].closest('tr')!
    expect(within(hidden).getByText('مخفية')).toBeInTheDocument()
  })

  it('المعرّف يُولَّد تلقائياً من الاسم العربي', async () => {
    wrap(<AdminCatalog />)
    fireEvent.click(screen.getByRole('button', { name: /فئة جديدة/ }))
    const drawer = screen.getByRole('dialog', { name: 'فئة جديدة' })
    fireEvent.change(within(drawer).getByLabelText(/اسم الفئة/), { target: { value: 'كابلات' } })
    const slug = within(drawer).getByLabelText(/المعرّف/) as HTMLInputElement
    expect(slug.value).toMatch(/^[a-z0-9-]+$/)
    expect(slug.value.length).toBeGreaterThan(0)
  })

  it('لا يحفظ فئة بمعرّف مكرر', () => {
    wrap(<AdminCatalog />)
    fireEvent.click(screen.getByRole('button', { name: /فئة جديدة/ }))
    const drawer = screen.getByRole('dialog', { name: 'فئة جديدة' })
    fireEvent.change(within(drawer).getByLabelText(/اسم الفئة/), { target: { value: 'ألواح أخرى' } })
    fireEvent.change(within(drawer).getByLabelText(/المعرّف/), { target: { value: 'panels' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة الفئة' }))
    expect(createCategory).not.toHaveBeenCalled()
    expect(within(drawer).getByText(/مستخدم في فئة أخرى/)).toBeInTheDocument()
  })

  it('يحفظ فئة صالحة بالفئة الأساسية المختارة', async () => {
    wrap(<AdminCatalog />)
    fireEvent.click(screen.getByRole('button', { name: /فئة جديدة/ }))
    const drawer = screen.getByRole('dialog', { name: 'فئة جديدة' })
    fireEvent.change(within(drawer).getByLabelText(/اسم الفئة/), { target: { value: 'كابلات' } })
    fireEvent.change(within(drawer).getByLabelText(/الفئة الأساسية/), { target: { value: 'accessory' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة الفئة' }))
    await waitFor(() => expect(createCategory).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'كابلات', legacy_key: 'accessory' }),
    ))
  })

  it('الحذف يمرّ بنافذة تأكيد تذكر عدد المنتجات', async () => {
    wrap(<AdminCatalog />)
    const row = table().getAllByText('ألواح شمسية')[0].closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: 'حذف' }))
    expect(deleteCategory).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'حذف الفئة؟' })
    expect(dialog).toHaveTextContent('منتج')
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف نهائياً' }))
    await waitFor(() => expect(deleteCategory).toHaveBeenCalledWith('c1'))
  })

  it('كتالوج فارغ يعرض زر الفئات الافتراضية', async () => {
    state.categories = []
    wrap(<AdminCatalog />)
    fireEvent.click(screen.getByRole('button', { name: /أنشئ الفئات الافتراضية/ }))
    await waitFor(() => expect(seedDefaultCategories).toHaveBeenCalled())
  })

  it('ينبّه عندما لا يكون الترحيل مطبّقاً', () => {
    state.missingTable = true
    wrap(<AdminCatalog />)
    expect(screen.getByText(/غير مطبَّق على قاعدة البيانات/)).toBeInTheDocument()
  })
})

describe('الكتالوج — الموردون', () => {
  it('يوضّح أن بيانات الموردين داخلية', () => {
    wrap(<AdminCatalog />)
    fireEvent.click(screen.getByRole('tab', { name: /الموردون/ }))
    expect(screen.getByText(/لا يراها إلا مدير الشركة|لا تظهر في الموقع العام/)).toBeInTheDocument()
    expect(screen.getAllByText('مورّد دمشق').length).toBeGreaterThan(0)
  })

  it('يرفض مورّداً ببريد غير صالح', () => {
    wrap(<AdminCatalog />)
    fireEvent.click(screen.getByRole('tab', { name: /الموردون/ }))
    fireEvent.click(screen.getByRole('button', { name: /مورّد جديد/ }))
    const drawer = screen.getByRole('dialog', { name: 'مورّد جديد' })
    fireEvent.change(within(drawer).getByLabelText(/اسم المورّد/), { target: { value: 'مورّد حلب' } })
    fireEvent.change(within(drawer).getByLabelText(/البريد/), { target: { value: 'نص' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة المورّد' }))
    expect(createSupplier).not.toHaveBeenCalled()
    expect(within(drawer).getByText(/بريد إلكتروني غير صالح/)).toBeInTheDocument()
  })
})

describe('المخزون', () => {
  it('يعرض مؤشرات المخزون وتنبيهات النقص', () => {
    wrap(<AdminInventory />)
    expect(screen.getByText('تحت الحد الأدنى')).toBeInTheDocument()
    const alerts = within(screen.getAllByRole('table')[0])
    expect(alerts.getByText('لوح 550 واط')).toBeInTheDocument()  // 2 ≤ 5
    expect(alerts.getByText('بطارية 5kWh')).toBeInTheDocument()  // 0
    expect(alerts.queryByText('إنفرتر 5kW')).toBeNull()          // 20 > 2
    expect(alerts.getByText('نفد')).toBeInTheDocument()
  })

  it('يعرض سجل الحركات بالتغيير والرصيد الناتج', () => {
    wrap(<AdminInventory />)
    const log = within(screen.getAllByRole('table')[1])
    expect(log.getByText('فاتورة ١٢٣')).toBeInTheDocument()
    expect(log.getByText('توريد (شراء)')).toBeInTheDocument()
    expect(log.getByText('تالف')).toBeInTheDocument()
  })

  it('فلتر نوع الحركة', () => {
    wrap(<AdminInventory />)
    fireEvent.change(screen.getByLabelText('نوع الحركة'), { target: { value: 'damage' } })
    const log = within(screen.getAllByRole('table')[1])
    expect(log.getByText('كسر أثناء النقل')).toBeInTheDocument()
    expect(log.queryByText('فاتورة ١٢٣')).toBeNull()
  })

  it('زر التوريد يفتح درج حركة المخزون', () => {
    wrap(<AdminInventory />)
    const alerts = within(screen.getAllByRole('table')[0])
    const row = alerts.getByText('لوح 550 واط').closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: 'توريد' }))
    const drawer = screen.getByRole('dialog', { name: 'حركة مخزون' })
    expect(drawer).toHaveTextContent('لوح 550 واط')
    expect(within(drawer).getByLabelText(/الكمية/)).toBeInTheDocument()
  })
})
