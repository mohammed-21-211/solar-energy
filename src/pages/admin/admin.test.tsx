import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { Order, Product } from '../../types'

// ======================================================
// صفحات لوحة التحكم معزولة عن Supabase: الـ hooks مستبدلة ببيانات ثابتة.
// ======================================================

const day = (offsetDays: number) => {
  const d = new Date()
  d.setDate(d.getDate() - offsetDays)
  return d.toISOString()
}

const PRODUCTS: Product[] = [
  { id: 'p1', name: 'لوح شمسي 550 واط', description: 'لوح أحادي البلورة', price: 1_800_000, category: 'panel', category_id: 'c1', image_url: '', power_watts: 550, stock_quantity: 40, min_stock: 5, is_featured: true, created_at: day(30) },
  { id: 'p2', name: 'بطارية ليثيوم', description: 'بطارية منزلية', price: 900_000, category: 'battery', category_id: 'c2', image_url: '', capacity_kwh: 5, stock_quantity: 0, min_stock: 2, is_featured: false, created_at: day(20) },
  { id: 'p3', name: 'إنفرتر هجين', description: 'إنفرتر 5 كيلوواط', price: 1_200_000, category: 'inverter', category_id: 'c3', image_url: '', stock_quantity: 3, min_stock: 5, is_featured: false, created_at: day(10) },
]

const ORDERS: Array<Order & { user?: { full_name: string | null; email: string | null; phone: string | null } | null }> = [
  {
    id: 'aaaaaaaa-1111-2222-3333-444444444444', user_id: 'u1', status: 'pending', total_amount: 2_700_000,
    shipping_address: 'دمشق - المزة', phone: '0944000001', notes: 'الاتصال قبل التسليم',
    created_at: day(2), updated_at: day(2),
    user: { full_name: 'سامر الأحمد', email: 's@example.com', phone: '0944000001' },
    items: [
      { id: 'i1', order_id: 'o1', product_id: 'p1', product: PRODUCTS[0], quantity: 1, unit_price: 1_800_000 },
      { id: 'i2', order_id: 'o1', product_id: 'p2', product: PRODUCTS[1], quantity: 1, unit_price: 900_000 },
    ],
  },
  {
    id: 'bbbbbbbb-1111-2222-3333-444444444444', user_id: 'u2', status: 'delivered', total_amount: 1_200_000,
    shipping_address: 'حلب - الفرقان', phone: '0944000002',
    created_at: day(5), updated_at: day(5),
    user: { full_name: 'ليلى حسن', email: 'l@example.com', phone: '0944000002' },
    items: [{ id: 'i3', order_id: 'o2', product_id: 'p3', product: PRODUCTS[2], quantity: 1, unit_price: 1_200_000 }],
  },
]

const updateStatus = vi.fn(async () => ({ error: null }))
const createProduct = vi.fn(async () => ({ error: null, id: 'new-product' }))
const adjustStock = vi.fn(async () => ({ error: null, stock: 25 }))
const setStock = vi.fn(async () => ({ error: null, stock: 10 }))
const saveCost = vi.fn(async () => ({ error: null }))
const updateProduct = vi.fn(async () => ({ error: null }))
const deleteProduct = vi.fn(async () => ({ error: null }))
const refetchOrders = vi.fn()
const refetchProducts = vi.fn()

vi.mock('../../hooks/useOrders', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useOrders')>()),
  useAllOrders: () => ({ orders: ORDERS, isLoading: false, error: null, refetch: refetchOrders }),
  useUpdateOrderStatus: () => ({ updateStatus, isUpdating: false }),
}))

vi.mock('../../hooks/useProducts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useProducts')>()),
  useProducts: () => ({ products: PRODUCTS, isLoading: false, error: null, refetch: refetchProducts }),
  useAdminProducts: () => ({ createProduct, updateProduct, deleteProduct, uploadProductImage: vi.fn(), isSubmitting: false }),
}))

const CATEGORIES = [
  { id: 'c1', organization_id: 'org', name: 'ألواح شمسية', slug: 'panels', description: '', legacy_key: 'panel' as const, sort_order: 1, is_active: true, created_at: '', updated_at: '' },
  { id: 'c2', organization_id: 'org', name: 'بطاريات', slug: 'batteries', description: '', legacy_key: 'battery' as const, sort_order: 2, is_active: true, created_at: '', updated_at: '' },
  { id: 'c3', organization_id: 'org', name: 'إنفرترات', slug: 'inverters', description: '', legacy_key: 'inverter' as const, sort_order: 3, is_active: true, created_at: '', updated_at: '' },
]

vi.mock('../../hooks/useCatalog', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useCatalog')>()),
  useCategories: () => ({ categories: CATEGORIES, isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
  useBrands: () => ({ brands: [], isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
  useSuppliers: () => ({ suppliers: [], isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
}))

vi.mock('../../hooks/useInventory', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useInventory')>()),
  useProductCosts: () => ({ costs: {}, isLoading: false, missingTable: false, saveCost, refetch: vi.fn() }),
  useStockActions: () => ({ adjustStock, setStock, isSubmitting: false }),
  useInventoryMovements: () => ({ movements: [], isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
  useLowStock: () => ({ lowStock: [], isLoading: false, missingTable: false, refetch: vi.fn() }),
}))

vi.mock('../../hooks/useAdminAnalytics', async importOriginal => {
  const actual = await importOriginal<typeof import('../../hooks/useAdminAnalytics')>()
  const { computeDashboardAnalytics } = await import('../../lib/analytics')
  return {
    ...actual,
    useAdminAnalytics: (range: import('../../lib/dateRange').DateRange) => ({
      analytics: computeDashboardAnalytics(ORDERS, PRODUCTS, range),
      recentOrders: ORDERS,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    }),
  }
})

import AdminOverview from './Overview'
import AdminOrders from './Orders'
import AdminProducts from './Products'

const wrap = (ui: ReactNode) =>
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>)

beforeEach(() => vi.clearAllMocks())

// DataTable يعرض نسخة بطاقات للجوال ونسخة جدول معاً في DOM — نحصر الاستعلامات بالجدول
const table = () => within(screen.getByRole('table'))

describe('نظرة عامة', () => {
  it('يعرض مؤشرات من بيانات حقيقية ورسوماً بجدول بديل', () => {
    wrap(<AdminOverview />)
    // الإيرادات = مجموع الطلبين غير الملغيين
    expect(screen.getByText('الإيرادات')).toBeInTheDocument()
    expect(screen.getByText('طلبات معلّقة')).toBeInTheDocument()
    // المخزون المنخفض: البطارية (نفد) والإنفرتر (٣)
    expect(screen.getByText('مخزون منخفض')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /المبيعات اليومية/ })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: /المبيعات حسب الفئة/ })).toBeInTheDocument()
  })

  it('لا يعرض بطاقات لوحدات غير مبنية', () => {
    wrap(<AdminOverview />)
    expect(screen.queryByText(/المشاريع/)).toBeNull()
    expect(screen.queryByText(/عروض الأسعار/)).toBeNull()
  })

  it('نظرة المخزون تُبرز المنتجات تحت الحدّ', () => {
    wrap(<AdminOverview />)
    const stock = screen.getByRole('heading', { name: 'نظرة على المخزون' }).closest('section')!
    expect(within(stock).getByText('بطارية ليثيوم')).toBeInTheDocument()
    expect(within(stock).getByText('نفد')).toBeInTheDocument()
    expect(within(stock).queryByText('لوح شمسي 550 واط')).toBeNull()
  })
})

describe('الطلبات', () => {
  it('جدول بالبحث وفلتر الحالة', () => {
    wrap(<AdminOrders />)
    expect(table().getByText('سامر الأحمد')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('حالة الطلب'), { target: { value: 'delivered' } })
    expect(table().queryByText('سامر الأحمد')).toBeNull()
    expect(table().getByText('ليلى حسن')).toBeInTheDocument()
  })

  it('النقر على صف يفتح درج التفاصيل مع البنود', () => {
    wrap(<AdminOrders />)
    fireEvent.click(table().getByText('سامر الأحمد'))
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText('دمشق - المزة')).toBeInTheDocument()
    expect(within(drawer).getByText('الاتصال قبل التسليم')).toBeInTheDocument()
    expect(within(drawer).getByText('لوح شمسي 550 واط')).toBeInTheDocument()
  })

  it('تغيير الحالة يتطلب تأكيداً قبل الحفظ', async () => {
    wrap(<AdminOrders />)
    fireEvent.click(table().getByText('سامر الأحمد'))
    fireEvent.change(screen.getByLabelText('تغيير حالة الطلب'), { target: { value: 'cancelled' } })
    expect(updateStatus).not.toHaveBeenCalled()

    const confirm = screen.getByRole('dialog', { name: 'تأكيد تغيير الحالة' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'تحديث الحالة' }))
    expect(updateStatus).toHaveBeenCalledWith('aaaaaaaa-1111-2222-3333-444444444444', 'cancelled')
  })
})

describe('المنتجات', () => {
  it('تنبيه المخزون في الجدول حسب الحد الأدنى لكل منتج', () => {
    wrap(<AdminProducts />)
    expect(table().getByText('نفد')).toBeInTheDocument()            // بطارية: 0
    expect(table().getByRole('button', { name: 'حركة مخزون لـ إنفرتر هجين' })).toHaveTextContent('٣') // 3 ≤ 5
  })

  it('فلتر الفئة من فئات الكتالوج', () => {
    wrap(<AdminProducts />)
    fireEvent.change(screen.getByLabelText('فئة المنتج'), { target: { value: 'c2' } })
    expect(table().getByText('بطارية ليثيوم')).toBeInTheDocument()
    expect(table().queryByText('لوح شمسي 550 واط')).toBeNull()
  })

  it('المخزون لا يُعدَّل من نموذج التعديل بل عبر درج الحركات', () => {
    wrap(<AdminProducts />)
    const row = table().getByText('إنفرتر هجين').closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: 'تعديل' }))
    const drawer = screen.getByRole('dialog', { name: 'تعديل المنتج' })
    expect(within(drawer).queryByLabelText(/الرصيد الافتتاحي/)).toBeNull()
    expect(within(drawer).getByRole('button', { name: 'حركة مخزون' })).toBeInTheDocument()
  })

  it('درج حركة المخزون ينفّذ توريداً عبر دالة القاعدة', async () => {
    wrap(<AdminProducts />)
    fireEvent.click(table().getByRole('button', { name: 'حركة مخزون لـ إنفرتر هجين' }))
    const drawer = screen.getByRole('dialog', { name: 'حركة مخزون' })
    fireEvent.change(within(drawer).getByLabelText(/الكمية/), { target: { value: '7' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'تسجيل الحركة' }))
    await waitFor(() => expect(adjustStock).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'p3', quantityChange: 7, movementType: 'purchase' }),
    ))
  })

  it('التالف يُسجَّل كخصم من الرصيد', async () => {
    wrap(<AdminProducts />)
    fireEvent.click(table().getByRole('button', { name: 'حركة مخزون لـ إنفرتر هجين' }))
    const drawer = screen.getByRole('dialog', { name: 'حركة مخزون' })
    fireEvent.change(within(drawer).getByLabelText(/نوع الحركة/), { target: { value: 'damage' } })
    fireEvent.change(within(drawer).getByLabelText(/الكمية/), { target: { value: '2' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'تسجيل الحركة' }))
    await waitFor(() => expect(adjustStock).toHaveBeenCalledWith(
      expect.objectContaining({ quantityChange: -2, movementType: 'damage' }),
    ))
  })

  it('الجرد يستدعي set_stock بالرصيد الفعلي', async () => {
    wrap(<AdminProducts />)
    fireEvent.click(table().getByRole('button', { name: 'حركة مخزون لـ إنفرتر هجين' }))
    const drawer = screen.getByRole('dialog', { name: 'حركة مخزون' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'جرد' }))
    fireEvent.change(within(drawer).getByLabelText(/الرصيد الفعلي/), { target: { value: '12' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'ضبط الرصيد' }))
    await waitFor(() => expect(setStock).toHaveBeenCalledWith('p3', 12, ''))
  })

  it('نموذج فارغ لا يُحفظ ويُظهر أخطاء الحقول', () => {
    wrap(<AdminProducts />)
    fireEvent.click(screen.getByRole('button', { name: /إضافة منتج/ }))
    const drawer = screen.getByRole('dialog', { name: 'منتج جديد' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة المنتج' }))
    expect(createProduct).not.toHaveBeenCalled()
    expect(within(drawer).getByText('أدخل اسم المنتج')).toBeInTheDocument()
    expect(within(drawer).getByLabelText(/اسم المنتج/)).toHaveAttribute('aria-invalid', 'true')
  })

  it('نموذج صحيح يُنشئ منتجاً بحمولة رقمية', async () => {
    wrap(<AdminProducts />)
    fireEvent.click(screen.getByRole('button', { name: /إضافة منتج/ }))
    const drawer = screen.getByRole('dialog', { name: 'منتج جديد' })
    fireEvent.change(within(drawer).getByLabelText(/اسم المنتج/), { target: { value: 'كيبل شمسي' } })
    fireEvent.change(within(drawer).getByLabelText(/الوصف/), { target: { value: 'كيبل مقاوم للأشعة فوق البنفسجية.' } })
    fireEvent.change(within(drawer).getByLabelText(/السعر/), { target: { value: '45000' } })
    fireEvent.change(within(drawer).getByLabelText(/الرصيد الافتتاحي/), { target: { value: '25' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة المنتج' }))
    // المنتج يُنشأ برصيد صفر، ثم يُسجَّل الرصيد الافتتاحي كحركة مخزون
    expect(createProduct).toHaveBeenCalledWith(expect.objectContaining({ name: 'كيبل شمسي', price: 45000, stock_quantity: 0 }))
    await waitFor(() => expect(adjustStock).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'new-product', quantityChange: 25, movementType: 'initial' }),
    ))
  })

  it('الحذف يمرّ بنافذة تأكيد', () => {
    wrap(<AdminProducts />)
    const row = table().getByText('إنفرتر هجين').closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: 'حذف' }))
    expect(deleteProduct).not.toHaveBeenCalled()
    const confirm = screen.getByRole('dialog', { name: 'حذف المنتج؟' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'حذف نهائياً' }))
    expect(deleteProduct).toHaveBeenCalledWith('p3')
  })
})
