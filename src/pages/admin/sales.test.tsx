import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { formatCurrency } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import type { Customer, Expense, Lead, Order, OrderFinancial, Payment, Product, Project, Supplier } from '../../types'

// ======================================================
// صفحات المبيعات والمالية معزولة عن Supabase: البيانات والإجراءات عبر mock للـ hooks.
// نراقب ما يُرسل إلى دوال القاعدة (لا مجاميع مُرسلة)، والتأكيدات، والتحقق قبل الإرسال.
// ======================================================

// formatCurrency يُنتج مسافات غير قابلة للكسر وعلامات اتجاه؛ مطابقات getByText/toHaveTextContent تُطبّع مسافات العنصر فقط
const m = (n: number, c: 'SYP' | 'USD' = 'SYP') => formatCurrency(n, c).replace(/\s+/g, ' ')
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const order = (over: Partial<Order> = {}): Order & { user?: null } => ({
  id: 'o1', order_number: 'S-2026-0007', user_id: null, status: 'confirmed', channel: 'manual',
  customer_name: 'شركة النور', customer_id: 'c1', phone: '0933000111', shipping_address: 'حلب — الفرقان',
  currency: 'SYP', exchange_rate: null, subtotal: 2_333_333, discount_type: 'percent', discount_value: 10,
  discount_amount: 233_333, tax_rate: 5, tax_amount: 105_000, total_amount: 2_205_000, total_syp: 2_205_000,
  paid_amount: 1_000_000, payment_status: 'partial', stock_deducted: true, notes: 'التسليم صباحاً',
  confirmed_at: '2026-11-29T10:00:00Z', created_at: new Date().toISOString(), updated_at: '',
  items: [
    { id: 'i1', order_id: 'o1', product_id: 'p1', position: 1, name: 'لوح 550W', unit: 'قطعة', quantity: 2, unit_price: 1_000_000, line_total: 2_000_000 },
    { id: 'i2', order_id: 'o1', product_id: null, position: 2, name: 'تركيب', unit: 'خدمة', quantity: 1, unit_price: 333_333, line_total: 333_333 },
  ],
  ...over,
})
const payment = (over: Partial<Payment> = {}): Payment => ({
  id: 'pay1', organization_id: 'org', order_id: 'o1', amount: 1_000_000, currency: 'SYP', exchange_rate: null,
  applied_amount: 1_000_000, method: 'cash', paid_on: todayISO(), reference: '', note: '', voided_at: null, voided_by: null,
  void_reason: '', created_by: null, created_at: new Date().toISOString(), ...over,
})
const expense = (over: Partial<Expense> = {}): Expense => ({
  id: 'e1', organization_id: 'org', category: 'fuel', description: 'وقود سيارة التوصيل', amount: 250_000, currency: 'SYP',
  expense_date: todayISO(), payment_method: 'cash', supplier_id: null, order_id: null, reference: '', created_by: null,
  created_at: '', updated_at: '', ...over,
})
const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', name: 'لوح 550W', description: '', price: 1_000_000, category: 'panel', image_url: '', stock_quantity: 5,
  is_featured: false, created_at: '', ...over,
})

const state = {
  orders: [] as Array<Order & { user?: null }>,
  detail: null as (Order & { user?: null }) | null,
  payments: [] as Payment[],
  financial: null as OrderFinancial | null,
  missingTable: false,
  detailError: null as string | null,
  allPayments: [] as Payment[],
  expenses: [] as Expense[],
  customers: [] as Customer[],
  leads: [] as Lead[],
  products: [] as Product[],
  suppliers: [] as Supplier[],
  projects: [] as Project[],
  orderProject: null as { id: string; project_number: string; status: string } | null,
}

const ok = { error: null as string | null }
const actions = {
  isSubmitting: false,
  createSale: vi.fn(async (_p: Record<string, unknown>) => ({ ...ok, id: 'o-new' as string | null })),
  createSaleFromQuote: vi.fn(async () => ({ ...ok, id: 'o-q' as string | null })),
  setStatus: vi.fn(async (_id: string, _s: string, _r?: string) => ({ ...ok })),
  recordPayment: vi.fn(async (_id: string, _f: unknown) => ({ ...ok })),
  voidPayment: vi.fn(async (_id: string, _r: string) => ({ ...ok })),
  saveExpense: vi.fn(async (_id: string | null, _f: unknown) => ({ ...ok })),
  deleteExpense: vi.fn(async (_id: string) => ({ ...ok })),
}
const refetch = vi.fn()

vi.mock('../../hooks/useSales', () => ({
  useOrder: () => ({
    order: state.detail, payments: state.payments, financial: state.financial, isLoading: false,
    error: state.detailError, missingTable: state.missingTable, refetch,
  }),
  usePayments: () => ({ payments: state.allPayments, isLoading: false, error: null, missingTable: false, refetch }),
  useExpenses: () => ({ expenses: state.expenses, isLoading: false, error: null, missingTable: state.missingTable, refetch }),
  useOrderForQuote: () => ({ order: null, refetch }),
  useSalesActions: () => actions,
}))
vi.mock('../../hooks/useOrders', () => ({
  useAllOrders: () => ({ orders: state.orders, isLoading: false, error: null, refetch }),
}))
vi.mock('../../hooks/useQuotes', () => ({
  useQuotes: () => ({ quotes: [{ exchange_rate: 14000, created_at: '2026-11-01T00:00:00Z' }], isLoading: false, error: null, missingTable: false, refetch }),
  useQuoteSettings: () => ({ settings: null, isLoading: false, refetch }),
}))
vi.mock('../../hooks/useCrm', () => ({
  useCustomers: () => ({ customers: state.customers, isLoading: false, error: null, missingTable: false, refetch }),
  useLeads: () => ({ leads: state.leads, isLoading: false, error: null, missingTable: false, refetch }),
}))
vi.mock('../../hooks/useProducts', () => ({
  useProducts: () => ({ products: state.products, isLoading: false, error: null, refetch }),
}))
vi.mock('../../hooks/useInventory', () => ({
  useProductCosts: () => ({ costs: {}, isLoading: false, missingTable: false, refetch }),
}))
vi.mock('../../hooks/useCatalog', () => ({
  useSuppliers: () => ({ suppliers: state.suppliers, isLoading: false, error: null, missingTable: false, refetch }),
}))
vi.mock('../../hooks/useProjects', () => ({
  useProjects: () => ({ projects: state.projects, isLoading: false, error: null, missingTable: false, refetch }),
  useTeamMembers: () => ({ members: [], isLoading: false, error: null, missingTable: false, refetch }),
  useProjectForOrder: () => ({ project: state.orderProject, refetch }),
  useProjectActions: () => ({ isSubmitting: false, createProject: vi.fn(async () => ({ error: null, id: 'pr-new' })), updateProject: vi.fn() }),
}))
vi.mock('../../hooks/useExchangeRates', () => ({ useRecentRates: () => [] }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import toast from 'react-hot-toast'
import AdminOrders from './Orders'
import AdminOrderDetail from './OrderDetail'
import AdminSaleEditor from './SaleEditor'
import AdminExpenses from './Expenses'
import AdminFinance from './Finance'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/admin/orders" element={<AdminOrders />} />
        <Route path="/admin/orders/new" element={<AdminSaleEditor />} />
        <Route path="/admin/orders/:id" element={<AdminOrderDetail />} />
        <Route path="/admin/expenses" element={<AdminExpenses />} />
        <Route path="/admin/finance" element={<AdminFinance />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Object.assign(state, {
    orders: [], detail: null, payments: [], financial: null, missingTable: false, detailError: null,
    allPayments: [], expenses: [], customers: [], leads: [], products: [], suppliers: [], projects: [], orderProject: null,
  })
  vi.clearAllMocks()
})

describe('قائمة الطلبات', () => {
  it('أمر بيع جديد: رابط إلى المحرّر', () => {
    renderAt('/admin/orders')
    expect(screen.getByRole('link', { name: /أمر بيع جديد/ })).toHaveAttribute('href', '/admin/orders/new')
  })

  it('يعرض الرقم والقناة والعملة وحالة الدفع والمتبقي، ويفلتر بحالة الدفع', () => {
    state.orders = [
      order(),
      order({ id: 'o2', order_number: 'S-2026-0008', customer_name: 'ليلى حسن', channel: 'online', currency: 'USD', exchange_rate: 14000, total_amount: 451.5, paid_amount: 451.5, payment_status: 'paid', status: 'delivered' }),
    ]
    renderAt('/admin/orders')
    const table = within(screen.getByRole('table'))
    expect(table.getByText('S-2026-0007')).toBeInTheDocument()
    expect(table.getByText('بيع مباشر')).toBeInTheDocument()
    expect(table.getByText(m(451.5, 'USD'))).toBeInTheDocument()
    expect(table.getByText(/مدفوع جزئياً/)).toBeInTheDocument()
    expect(table.getByText(new RegExp(esc(m(1_205_000))))).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('حالة الدفع'), { target: { value: 'paid' } })
    expect(table.queryByText('S-2026-0007')).toBeNull()
    expect(table.getByText('S-2026-0008')).toBeInTheDocument()
  })

  it('الطلب القديم (قبل الترحيل 9) يُعرض بمعرّف مختصر وبلا خطأ', () => {
    state.orders = [order({ id: 'abcdef12-0', order_number: undefined, payment_status: undefined, paid_amount: undefined, channel: undefined, currency: undefined, customer_name: undefined })]
    renderAt('/admin/orders')
    expect(within(screen.getByRole('table')).getByText('#ABCDEF12')).toBeInTheDocument()
  })
})

describe('صفحة الطلب', () => {
  const setup = (o: Partial<Order> = {}, pays: Payment[] = [payment()], fin: OrderFinancial | null = null) => {
    state.detail = order(o)
    state.payments = pays
    state.financial = fin
    renderAt('/admin/orders/o1')
  }

  it('الرقم والحالتان والبنود والمجاميع والمدفوع والمتبقي', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('S-2026-0007')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('مؤكد')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('مدفوع جزئياً')
    expect(screen.getByText('لوح 550W')).toBeInTheDocument()
    expect(screen.getByText('تركيب')).toBeInTheDocument()
    const summary = within(screen.getByLabelText('ملخص الطلب'))
    expect(summary.getByText(m(2_205_000))).toBeInTheDocument()
    expect(summary.getByText(m(1_000_000))).toBeInTheDocument()   // المدفوع
    expect(summary.getByText(m(1_205_000))).toBeInTheDocument()   // المتبقي
  })

  it('الربح الداخلي من View المدير يظهر مع تنبيه البند بلا تكلفة', () => {
    setup({}, [payment()], { order_id: 'o1', organization_id: 'org', cost_total: 1_200_000, uncosted_items: 1, profit: 900_000 })
    expect(screen.getByLabelText('الربح (داخلي)')).toHaveTextContent(m(900_000))
    expect(screen.getByLabelText('الربح (داخلي)')).toHaveTextContent('بند واحد بلا تكلفة')
  })

  it('زر «إنشاء مشروع تركيب» يفتح النموذج بعميل الطلب وعنوانه', async () => {
    state.detail = order()
    renderAt('/admin/orders/o1')
    fireEvent.click(screen.getByRole('button', { name: /إنشاء مشروع تركيب/ }))
    const drawer = await screen.findByRole('dialog', { name: 'مشروع تركيب جديد' })
    expect(within(drawer).getByLabelText(/اسم المشروع/)).toHaveValue('تركيب منظومة — شركة النور')
    expect(within(drawer).getByLabelText('عنوان الموقع')).toHaveValue('حلب — الفرقان')
  })

  it('طلب له مشروع فعّال: رابط المشروع بدل زر الإنشاء', () => {
    state.detail = order()
    state.orderProject = { id: 'pr1', project_number: 'P-2026-0001', status: 'planning' }
    renderAt('/admin/orders/o1')
    expect(screen.queryByRole('button', { name: /إنشاء مشروع تركيب/ })).toBeNull()
    expect(screen.getByRole('link', { name: /P-2026-0001/ })).toHaveAttribute('href', '/admin/projects/pr1')
  })

  it('طلب ملغى: لا إنشاء مشروع', () => {
    state.detail = order({ status: 'cancelled' })
    renderAt('/admin/orders/o1')
    expect(screen.queryByRole('button', { name: /إنشاء مشروع تركيب/ })).toBeNull()
  })

  it('المؤكَّد: شحن وإلغاء فقط، مع تسجيل دفعة', () => {
    setup()
    expect(screen.getByRole('button', { name: /تم الشحن/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /إلغاء الطلب/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /تسجيل دفعة/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /تأكيد الطلب/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /تم التسليم/ })).toBeNull()
  })

  it('تأكيد طلب معلّق يوضح خصم المخزون ثم يستدعي set_order_status', async () => {
    setup({ status: 'pending', stock_deducted: false, paid_amount: 0, payment_status: 'unpaid', channel: 'online' }, [])
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/يُخصم مخزون المنتجات/)).toBeInTheDocument()
    expect(actions.setStatus).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('o1', 'confirmed', ''))
  })

  it('الإلغاء يحفظ السبب ويوضح إعادة المخزون', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /إلغاء الطلب/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/يُعاد مخزون المنتجات/)).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText(/سبب الإلغاء/), { target: { value: 'العميل تراجع' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء الطلب' }))
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('o1', 'cancelled', 'العميل تراجع'))
  })

  it('خطأ الخادم (مخزون غير كافٍ) يظهر ولا يُغلق بصمت', async () => {
    actions.setStatus.mockResolvedValueOnce({ error: 'المخزون غير كافٍ لأحد المنتجات' })
    setup({ status: 'pending', stock_deducted: false, paid_amount: 0, payment_status: 'unpaid' }, [])
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('المخزون غير كافٍ لأحد المنتجات'))
  })

  it('الملغى: لا إجراءات ولا دفع، ويظهر سبب الإلغاء', () => {
    setup({ status: 'cancelled', cancel_reason: 'العميل تراجع', cancelled_at: '2026-11-29T10:00:00Z', paid_amount: 0, payment_status: 'unpaid' }, [])
    expect(screen.queryByRole('button', { name: /تسجيل دفعة/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /تم الشحن/ })).toBeNull()
    expect(screen.getByText(/العميل تراجع/)).toBeInTheDocument()
  })

  it('المسلَّم: لا انتقالات', () => {
    setup({ status: 'delivered' })
    expect(screen.queryByRole('button', { name: /إلغاء الطلب/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /تم الشحن/ })).toBeNull()
  })

  it('تسجيل دفعة: التحقق من المتبقي ثم الإرسال بالنموذج', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /تسجيل دفعة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'تسجيل دفعة' })
    expect(within(dialog).getByText(new RegExp(`المتبقي على الطلب: ${esc(m(1_205_000))}`))).toBeInTheDocument()

    const amount = within(dialog).getByLabelText(/^المبلغ/)
    fireEvent.change(amount, { target: { value: '9999999' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تسجيل الدفعة' }))
    expect(await within(dialog).findByText('المبلغ أكبر من المتبقي على الطلب')).toBeInTheDocument()
    expect(actions.recordPayment).not.toHaveBeenCalled()

    fireEvent.change(amount, { target: { value: '500000' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تسجيل الدفعة' }))
    await waitFor(() => expect(actions.recordPayment).toHaveBeenCalledWith('o1', expect.objectContaining({ amount: '500000', currency: 'SYP', method: 'cash' })))
    await waitFor(() => expect(refetch).toHaveBeenCalled())
  })

  it('دفعة بالدولار على طلب بالليرة: سعر صرف إلزامي ومعاينة التحويل', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /تسجيل دفعة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'تسجيل دفعة' })
    fireEvent.change(within(dialog).getByLabelText(/عملة الدفع/), { target: { value: 'USD' } })
    fireEvent.change(within(dialog).getByLabelText(/^المبلغ/), { target: { value: '50' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تسجيل الدفعة' }))
    expect(await within(dialog).findByText(/أدخل سعر الصرف لتحويل الدفعة/)).toBeInTheDocument()
    expect(actions.recordPayment).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText(/سعر صرف الدولار/), { target: { value: '14000' } })
    expect(within(dialog).getByText(/تُحتسب على الطلب/)).toHaveTextContent(m(700_000))
    fireEvent.click(within(dialog).getByRole('button', { name: 'تسجيل الدفعة' }))
    await waitFor(() => expect(actions.recordPayment).toHaveBeenCalledWith('o1', expect.objectContaining({ amount: '50', currency: 'USD', exchange_rate: '14000' })))
  })

  it('خطأ سعر الصرف يختفي فور تصحيح الحقل (لا خطأ قديم ظاهر)', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /تسجيل دفعة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'تسجيل دفعة' })
    fireEvent.change(within(dialog).getByLabelText(/عملة الدفع/), { target: { value: 'USD' } })
    fireEvent.change(within(dialog).getByLabelText(/^المبلغ/), { target: { value: '50' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تسجيل الدفعة' }))
    expect(await within(dialog).findByText(/أدخل سعر الصرف لتحويل الدفعة/)).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText(/سعر صرف الدولار/), { target: { value: '14000' } })
    expect(within(dialog).queryByText(/أدخل سعر الصرف لتحويل الدفعة/)).toBeNull()
  })

  it('إلغاء طلب بلا بنود مخزنية لا يذكر إعادة المخزون', async () => {
    state.detail = order({ items: [{ id: 'i2', order_id: 'o1', product_id: null, name: 'تركيب', quantity: 1, unit_price: 1, line_total: 1 }] })
    state.payments = []
    renderAt('/admin/orders/o1')
    fireEvent.click(screen.getByRole('button', { name: /إلغاء الطلب/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(/يُعاد مخزون/)).toBeNull()
  })

  it('إلغاء الدفعة يتطلب سبباً ويُبقيها في السجل', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /إلغاء دفعة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'إلغاء الدفعة؟' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء الدفعة' }))
    expect(await within(dialog).findByText('اذكر سبب الإلغاء')).toBeInTheDocument()
    expect(actions.voidPayment).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText(/سبب الإلغاء/), { target: { value: 'حوالة لم تصل' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء الدفعة' }))
    await waitFor(() => expect(actions.voidPayment).toHaveBeenCalledWith('pay1', 'حوالة لم تصل'))
  })

  it('الدفعة الملغاة تظهر مشطوبة بسببها وبلا زر إلغاء', () => {
    setup({}, [payment({ voided_at: '2026-11-29T10:00:00Z', void_reason: 'خطأ إدخال' })])
    expect(screen.getByText(/خطأ إدخال/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /إلغاء دفعة/ })).toBeNull()
  })

  it('الطلب المسدَّد بالكامل: لا زر دفعة', () => {
    setup({ paid_amount: 2_205_000, payment_status: 'paid' })
    expect(screen.queryByRole('button', { name: /تسجيل دفعة/ })).toBeNull()
  })

  it('الترحيل غير مطبَّق: تنبيه بدل الدفعات', () => {
    state.missingTable = true
    setup()
    expect(screen.getByText(/20260711000009_sales_payments_expenses/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /تسجيل دفعة/ })).toBeNull()
  })

  it('طلب غير موجود', () => {
    renderAt('/admin/orders/zzz')
    expect(screen.getByText('الطلب غير موجود')).toBeInTheDocument()
  })
})

describe('أمر بيع جديد', () => {
  it('الإرسال الفارغ يظهر أخطاء ولا يستدعي الخادم', async () => {
    renderAt('/admin/orders/new')
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل البيع' }))
    expect(await screen.findByText('أدخل اسم المستلم')).toBeInTheDocument()
    expect(actions.createSale).not.toHaveBeenCalled()
  })

  it('بند يدوي: يُرسل البنود والخصم فقط — بلا أي مجموع من المتصفح', async () => {
    renderAt('/admin/orders/new')
    fireEvent.change(screen.getByLabelText(/اسم المشتري/), { target: { value: 'شركة النور' } })
    fireEvent.change(screen.getByLabelText('اسم البند 1'), { target: { value: 'تركيب' } })
    fireEvent.change(screen.getByLabelText('سعر البند 1'), { target: { value: '250000' } })
    fireEvent.change(screen.getByLabelText('نوع الخصم'), { target: { value: 'percent' } })
    fireEvent.change(screen.getByLabelText(/نسبة الخصم/), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل البيع' }))

    await waitFor(() => expect(actions.createSale).toHaveBeenCalledTimes(1))
    const payload = actions.createSale.mock.calls[0][0] as Record<string, unknown>
    expect(payload).toMatchObject({ recipient_name: 'شركة النور', currency: 'SYP', discount_type: 'percent', discount_value: 10 })
    expect(payload.items).toEqual([expect.objectContaining({ name: 'تركيب', quantity: 1, unit_price: 250000, product_id: null })])
    for (const forbidden of ['total', 'subtotal', 'total_amount', 'discount_amount', 'tax_amount']) {
      expect(payload).not.toHaveProperty(forbidden)
    }
    expect(toast.success).toHaveBeenCalled()
  })

  it('خطأ الخادم يظهر ولا ينتقل إلى صفحة الطلب', async () => {
    actions.createSale.mockResolvedValueOnce({ error: 'المخزون غير كافٍ لـ «لوح 550W»', id: null })
    renderAt('/admin/orders/new')
    fireEvent.change(screen.getByLabelText(/اسم المشتري/), { target: { value: 'س' } })
    fireEvent.change(screen.getByLabelText(/اسم المشتري/), { target: { value: 'سامر' } })
    fireEvent.change(screen.getByLabelText('اسم البند 1'), { target: { value: 'بند' } })
    fireEvent.change(screen.getByLabelText('سعر البند 1'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل البيع' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('المخزون غير كافٍ لـ «لوح 550W»'))
    expect(screen.getByRole('heading', { name: 'أمر بيع جديد' })).toBeInTheDocument()
  })

  it('منتج من الكتالوج: كمية أكبر من المخزون تُرفض قبل الإرسال', async () => {
    state.products = [product({ stock_quantity: 5 })]
    renderAt('/admin/orders/new')
    fireEvent.change(screen.getByLabelText(/اسم المشتري/), { target: { value: 'سامر' } })
    fireEvent.change(screen.getByLabelText('إضافة منتج من الكتالوج'), { target: { value: 'لوح' } })
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('button', { name: /لوح 550W/ }))
    fireEvent.change(screen.getByLabelText('كمية البند 1'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل البيع' }))
    expect(await screen.findByText(/المتوفر في المخزون/)).toBeInTheDocument()
    expect(actions.createSale).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('كمية البند 1'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل البيع' }))
    await waitFor(() => expect(actions.createSale).toHaveBeenCalled())
    expect((actions.createSale.mock.calls[0][0] as { items: Array<{ product_id: string }> }).items[0].product_id).toBe('p1')
  })

  it('كمية كسرية لمنتج مخزني تُرفض', async () => {
    state.products = [product()]
    renderAt('/admin/orders/new')
    fireEvent.change(screen.getByLabelText(/اسم المشتري/), { target: { value: 'سامر' } })
    fireEvent.change(screen.getByLabelText('إضافة منتج من الكتالوج'), { target: { value: 'لوح' } })
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('button', { name: /لوح 550W/ }))
    fireEvent.change(screen.getByLabelText('كمية البند 1'), { target: { value: '1.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل البيع' }))
    expect(await screen.findByText('كمية المنتج المخزني عدد صحيح')).toBeInTheDocument()
    expect(actions.createSale).not.toHaveBeenCalled()
  })
})

describe('المصاريف', () => {
  it('الإجمالي لكل عملة على حدة في وصف الصفحة', () => {
    state.expenses = [expense(), expense({ id: 'e2', amount: 40, currency: 'USD', description: 'شحن', category: 'transport' })]
    renderAt('/admin/expenses')
    const text = screen.getByRole('heading', { level: 1 }).parentElement!.textContent ?? ''
    expect(text).toContain(formatCurrency(250_000, 'SYP'))
    expect(text).toContain(formatCurrency(40, 'USD'))
  })

  it('فلتر الفئة', () => {
    state.expenses = [expense(), expense({ id: 'e2', description: 'إيجار المستودع', category: 'rent' })]
    renderAt('/admin/expenses')
    fireEvent.change(screen.getByLabelText('فئة المصروف'), { target: { value: 'rent' } })
    const table = within(screen.getByRole('table'))
    expect(table.getByText('إيجار المستودع')).toBeInTheDocument()
    expect(table.queryByText('وقود سيارة التوصيل')).toBeNull()
  })

  it('تسجيل مصروف: التحقق ثم الحفظ بالنموذج', async () => {
    renderAt('/admin/expenses')
    fireEvent.click(screen.getAllByRole('button', { name: /تسجيل مصروف/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تسجيل مصروف' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حفظ' }))
    expect(await within(drawer).findByText('أدخل وصف المصروف')).toBeInTheDocument()
    expect(actions.saveExpense).not.toHaveBeenCalled()

    fireEvent.change(within(drawer).getByLabelText(/الوصف/), { target: { value: 'وقود' } })
    fireEvent.change(within(drawer).getByLabelText(/^المبلغ/), { target: { value: '250000' } })
    fireEvent.change(within(drawer).getByLabelText('الفئة'), { target: { value: 'fuel' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveExpense).toHaveBeenCalledWith(null, expect.objectContaining({
      description: 'وقود', amount: '250000', category: 'fuel', currency: 'SYP',
    })))
  })

  it('ربط المصروف بمشروع: القائمة تتضمن المشاريع غير الملغاة وتُرسل project_id', async () => {
    state.projects = [
      { id: 'pr1', project_number: 'P-2026-0001', name: 'منظومة الفرات', status: 'in_progress' } as Project,
      { id: 'pr2', project_number: 'P-2026-0002', name: 'مشروع ملغى', status: 'cancelled' } as Project,
    ]
    renderAt('/admin/expenses')
    fireEvent.click(screen.getAllByRole('button', { name: /تسجيل مصروف/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تسجيل مصروف' })
    const select = within(drawer).getByLabelText('مشروع التركيب')
    expect(within(select).queryByText(/مشروع ملغى/)).toBeNull()
    fireEvent.change(within(drawer).getByLabelText(/الوصف/), { target: { value: 'ألواح' } })
    fireEvent.change(within(drawer).getByLabelText(/^المبلغ/), { target: { value: '1000' } })
    fireEvent.change(select, { target: { value: 'pr1' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveExpense).toHaveBeenCalledWith(null, expect.objectContaining({ project_id: 'pr1' })))
  })

  it('المصروف المرتبط بمشروع يُظهر اسم المشروع في الجدول', () => {
    state.projects = [{ id: 'pr1', project_number: 'P-2026-0001', name: 'منظومة الفرات', status: 'in_progress' } as Project]
    state.expenses = [expense({ project_id: 'pr1' })]
    renderAt('/admin/expenses')
    expect(screen.getAllByText('مشروع: منظومة الفرات').length).toBeGreaterThan(0)
  })

  it('التعديل يحمّل بيانات المصروف ويحفظ بمعرّفه', async () => {
    state.expenses = [expense()]
    renderAt('/admin/expenses')
    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل مصروف وقود سيارة التوصيل' })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تعديل المصروف' })
    expect(within(drawer).getByLabelText(/الوصف/)).toHaveValue('وقود سيارة التوصيل')
    fireEvent.change(within(drawer).getByLabelText(/^المبلغ/), { target: { value: '275000' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveExpense).toHaveBeenCalledWith('e1', expect.objectContaining({ amount: '275000' })))
  })

  it('الحذف يطلب تأكيداً قبل التنفيذ', async () => {
    state.expenses = [expense()]
    renderAt('/admin/expenses')
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف مصروف وقود سيارة التوصيل' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'حذف المصروف؟' })
    expect(actions.deleteExpense).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(actions.deleteExpense).toHaveBeenCalledWith('e1'))
  })

  it('الترحيل غير مطبَّق: تنبيه واضح', () => {
    state.missingTable = true
    renderAt('/admin/expenses')
    expect(screen.getByText(/20260711000009_sales_payments_expenses/)).toBeInTheDocument()
  })
})

describe('الملخص المالي', () => {
  it('مؤشرات لكل عملة: المقبوض والمصاريف والصافي والمتبقي', () => {
    state.allPayments = [
      payment({ amount: 1_000_000, currency: 'SYP' }),
      payment({ id: 'pay2', amount: 50, currency: 'USD', applied_amount: 700_000 }),
      payment({ id: 'pay3', amount: 999, currency: 'USD', voided_at: '2026-11-29T00:00:00Z', void_reason: 'x' }),
    ]
    state.expenses = [expense({ amount: 250_000 }), expense({ id: 'e2', amount: 40, currency: 'USD', category: 'transport' })]
    state.orders = [order({ paid_amount: 1_000_000 })]
    renderAt('/admin/finance')

    const cards = screen.getByLabelText('مؤشرات الفترة')
    const text = cards.textContent ?? ''
    expect(text).toContain(formatCurrency(1_000_000, 'SYP'))
    expect(text).toContain(formatCurrency(50, 'USD'))
    expect(text).not.toContain(formatCurrency(999, 'USD'))                       // الملغاة لا تُحتسب
    expect(text).toContain(formatCurrency(750_000, 'SYP'))                       // الصافي بالليرة
    expect(text).toContain(formatCurrency(10, 'USD'))                            // الصافي بالدولار
    expect(text).toContain(formatCurrency(1_205_000, 'SYP'))                     // المتبقي
  })

  it('طلبات بمتبقٍ مستحق بروابط، وحالة فارغة إن لم توجد', () => {
    state.orders = [order({ paid_amount: 1_000_000 })]
    const { unmount } = renderAt('/admin/finance')
    expect(screen.getByRole('link', { name: /S-2026-0007/ })).toHaveAttribute('href', '/admin/orders/o1')
    unmount()

    state.orders = [order({ paid_amount: 2_205_000, payment_status: 'paid' })]
    renderAt('/admin/finance')
    expect(screen.getByText('لا طلبات غير مسدّدة')).toBeInTheDocument()
  })

  it('المصاريف حسب الفئة', () => {
    state.expenses = [expense({ amount: 250_000 }), expense({ id: 'e2', amount: 100_000 })]
    renderAt('/admin/finance')
    const row = screen.getByRole('table', { name: 'المصاريف حسب الفئة' })
    expect(within(row).getByText('وقود')).toBeInTheDocument()
    expect(within(row).getByText(m(350_000))).toBeInTheDocument()
  })
})
