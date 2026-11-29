import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Customer, Lead, Product, Quote, QuoteItem, QuoteSettings } from '../../types'

// ======================================================
// صفحات عروض الأسعار معزولة عن Supabase: نمرّر البيانات عبر mock للـ hooks
// ونراقب استدعاءات الكتابة (حفظ، تغيير حالة، حذف) وتوليد الـ PDF.
// ======================================================

const quote = (over: Partial<Quote> = {}): Quote => ({
  id: 'q1', organization_id: 'org', quote_number: 'Q-2026-0001', title: 'منظومة 5kW', status: 'draft',
  customer_id: null, lead_id: null, recipient_name: 'مصنع الأمل', recipient_phone: '0911000111', recipient_email: '',
  recipient_address: '', currency: 'SYP', exchange_rate: null, issue_date: '2026-11-29', valid_until: '2099-12-14',
  issued_at: null, responded_at: null, discount_type: 'none', discount_value: 0, tax_rate: 0,
  subtotal: 2000000, discount_amount: 0, tax_amount: 0, total: 2000000, cost_total: 1500000, uncosted_items: 0,
  notes: '', terms: '', source_quote_id: null, created_by: null, created_at: '2026-11-29T10:00:00Z', updated_at: '', ...over,
})
const qItem = (over: Partial<QuoteItem> = {}): QuoteItem => ({
  id: 'i1', organization_id: 'org', quote_id: 'q1', position: 1, product_id: null, name: 'لوح شمسي 550W', description: '',
  unit: 'قطعة', quantity: 2, unit_price: 1000000, unit_cost: 750000, cost_currency: 'SYP', line_total: 2000000, ...over,
})
const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', name: 'بطارية ليثيوم 5kWh', description: '', price: 9000000, category: 'battery', image_url: '',
  stock_quantity: 4, is_featured: false, created_at: '', ...over,
})

const state = {
  quotes: [] as Quote[],
  quote: null as Quote | null,
  items: [] as QuoteItem[],
  settings: null as QuoteSettings | null,
  missingTable: false,
  customers: [] as Customer[],
  leads: [] as Lead[],
  products: [] as Product[],
}

const actions = {
  isSubmitting: false,
  saveQuote: vi.fn(async (_id: string | null, _payload: Record<string, unknown>) => ({ error: null as string | null, id: 'q-new' as string | null })),
  setStatus: vi.fn(async (_id: string, _status: string) => ({ error: null as string | null })),
  deleteQuote: vi.fn(async (_id: string) => ({ error: null as string | null })),
  saveSettings: vi.fn(async (_v: unknown) => ({ error: null as string | null })),
}

vi.mock('../../hooks/useQuotes', () => ({
  useQuotes: () => ({ quotes: state.quotes, isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn() }),
  useQuote: () => ({ quote: state.quote, items: state.items, isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn() }),
  useQuoteSettings: () => ({ settings: state.settings, isLoading: false, refetch: vi.fn() }),
  useQuoteActions: () => actions,
}))
vi.mock('../../hooks/useCrm', () => ({
  useCustomers: () => ({ customers: state.customers, isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
  useLeads: () => ({ leads: state.leads, isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
}))
vi.mock('../../hooks/useProducts', () => ({
  useProducts: () => ({ products: state.products, isLoading: false, error: null, refetch: vi.fn() }),
}))
vi.mock('../../hooks/useInventory', () => ({
  useProductCosts: () => ({ costs: { p1: { product_id: 'p1', purchase_price: 40, cost_currency: 'USD' } }, isLoading: false, missingTable: false, refetch: vi.fn() }),
}))
const salesState = { linkedOrder: null as { id: string; order_number: string } | null }
const createSaleFromQuote = vi.fn(async (_id: string) => ({ error: null as string | null, id: 'order-new' as string | null }))
vi.mock('../../hooks/useSales', () => ({
  useOrderForQuote: () => ({ order: salesState.linkedOrder, refetch: vi.fn() }),
  useSalesActions: () => ({ isSubmitting: false, createSaleFromQuote }),
}))
vi.mock('../../hooks/useExchangeRates', () => ({ useRecentRates: () => [] }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const generateQuotePdf = vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46]))
vi.mock('../../lib/pdf/quotePdf', () => ({
  generateQuotePdf: (...args: unknown[]) => (generateQuotePdf as (...a: unknown[]) => Promise<Uint8Array>)(...args),
  quotePdfFileName: () => 'Q-2026-0001-مصنع-الأمل.pdf',
}))

import toast from 'react-hot-toast'
import AdminQuotes from './Quotes'
import AdminQuoteEditor from './QuoteEditor'
import AdminQuoteDetail from './QuoteDetail'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/admin/quotes" element={<AdminQuotes />} />
        <Route path="/admin/quotes/new" element={<AdminQuoteEditor />} />
        <Route path="/admin/quotes/:id" element={<AdminQuoteDetail />} />
        <Route path="/admin/quotes/:id/edit" element={<AdminQuoteEditor />} />
        <Route path="/admin/orders/:id" element={<p>صفحة الطلب</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  state.quotes = []; state.quote = null; state.items = []; state.settings = null; state.missingTable = false
  state.customers = []; state.leads = []; state.products = []
  salesState.linkedOrder = null
  vi.clearAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
})

describe('قائمة العروض', () => {
  it('حالة فارغة مع زر إنشاء أول عرض', () => {
    renderAt('/admin/quotes')
    expect(screen.getByRole('heading', { name: 'عروض الأسعار' })).toBeInTheDocument()
    expect(screen.getByText('لا توجد عروض أسعار بعد')).toBeInTheDocument()
  })

  it('ينبّه إن لم يُطبَّق الترحيل 8', () => {
    state.missingTable = true
    renderAt('/admin/quotes')
    expect(screen.getByText(/20260711000008_quotes\.sql/)).toBeInTheDocument()
  })

  it('يعرض العروض بأرقامها وحالاتها، ويصنّف المنتهي منتهياً، ويلخّص حسب العملة', () => {
    state.quotes = [
      quote({ id: 'a', quote_number: 'Q-2026-0001', status: 'draft' }),
      quote({ id: 'b', quote_number: 'Q-2026-0002', status: 'sent', recipient_name: 'زبون ساري', total: 5000000, valid_until: '2099-01-01' }),
      quote({ id: 'c', quote_number: 'Q-2026-0003', status: 'sent', recipient_name: 'زبون منتهٍ', valid_until: '2020-01-01' }),
      quote({ id: 'd', quote_number: 'Q-2026-0004', status: 'accepted', recipient_name: 'زبون مقبول', currency: 'USD', exchange_rate: 14000, total: 300 }),
    ]
    renderAt('/admin/quotes')
    expect(screen.getAllByText('Q-2026-0002').length).toBeGreaterThan(0)
    const rowOf = (text: string) => screen.getAllByText(text).map(e => e.closest('tr')).find(Boolean)!
    const expiredRow = rowOf('زبون منتهٍ')
    expect(within(expiredRow).getByText('منتهي')).toBeInTheDocument()
    const acceptedRow = rowOf('زبون مقبول')
    expect(within(acceptedRow).getByText('مقبول')).toBeInTheDocument()
    // نسبة القبول: مقبول واحد وبلا مرفوض ⇒ 100%
    expect(screen.getAllByText(/١٠٠٪|١٠٠%/).length).toBeGreaterThan(0)
  })

  it('فلترة بالحالة', () => {
    state.quotes = [
      quote({ id: 'a', quote_number: 'Q-2026-0001', status: 'draft', recipient_name: 'مسودة فلان' }),
      quote({ id: 'b', quote_number: 'Q-2026-0002', status: 'accepted', recipient_name: 'مقبول فلان' }),
    ]
    renderAt('/admin/quotes')
    fireEvent.change(screen.getByLabelText('فلترة بالحالة'), { target: { value: 'accepted' } })
    expect(screen.queryAllByText('مسودة فلان')).toHaveLength(0)
    expect(screen.getAllByText('مقبول فلان').length).toBeGreaterThan(0)
  })

  it('يفتح نافذة الإعدادات ويحفظها بتحقق من المدخلات', async () => {
    renderAt('/admin/quotes')
    fireEvent.click(screen.getByRole('button', { name: /الإعدادات/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/بادئة الترقيم/), { target: { value: 'ب ب' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    expect(await within(dialog).findByText(/أحرف أو أرقام لاتينية/)).toBeInTheDocument()
    expect(actions.saveSettings).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText(/بادئة الترقيم/), { target: { value: 'SP' } })
    fireEvent.change(within(dialog).getByLabelText(/مدة الصلاحية/), { target: { value: '30' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveSettings).toHaveBeenCalledTimes(1))
    expect(actions.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ number_prefix: 'SP', validity_days: 30 }))
  })
})

describe('محرّر العرض', () => {
  it('الحفظ بلا بيانات يظهر الأخطاء ولا يستدعي الخادم', async () => {
    renderAt('/admin/quotes/new')
    fireEvent.click(await screen.findByRole('button', { name: 'حفظ كمسودة' }))
    expect(await screen.findByText('أدخل اسم المستلم')).toBeInTheDocument()
    expect(screen.getByText('أضف بنداً واحداً على الأقل')).toBeInTheDocument()
    expect(actions.saveQuote).not.toHaveBeenCalled()
  })

  it('يحسب الإجمالي مباشرة (بند + خصم نسبة + ضريبة) ويحفظ حمولة بلا مجاميع', async () => {
    renderAt('/admin/quotes/new')
    fireEvent.change(await screen.findByLabelText(/اسم المستلم/), { target: { value: 'مصنع الأمل' } })
    fireEvent.change(screen.getByLabelText('اسم البند 1'), { target: { value: 'لوح 550W' } })
    const [qty] = screen.getAllByLabelText('الكمية')
    fireEvent.change(qty, { target: { value: '2' } })
    fireEvent.change(screen.getAllByLabelText(/سعر الوحدة/)[0], { target: { value: '1000000' } })
    fireEvent.change(screen.getByLabelText('نوع الخصم'), { target: { value: 'percent' } })
    fireEvent.change(screen.getByLabelText(/نسبة الخصم/), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText(/الضريبة \(%\)/), { target: { value: '5' } })

    // 2,000,000 − 10% + 5% = 1,890,000
    const totals = screen.getByRole('complementary', { name: 'ملخص العرض' })
    expect(totals.textContent).toMatch(/١٬٨٩٠٬٠٠٠/)
    expect(totals.textContent).toMatch(/الخصم \(١٠%\)/)

    fireEvent.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
    await waitFor(() => expect(actions.saveQuote).toHaveBeenCalledTimes(1))
    const [id, payload] = actions.saveQuote.mock.calls[0]
    expect(id).toBeNull()
    expect(payload).toMatchObject({ recipient_name: 'مصنع الأمل', currency: 'SYP', discount_type: 'percent', discount_value: 10, tax_rate: 5 })
    expect((payload.items as unknown[]).length).toBe(1)
    for (const k of ['subtotal', 'total', 'tax_amount', 'status', 'quote_number']) expect(payload).not.toHaveProperty(k)
    expect(toast.success).toHaveBeenCalled()
  })

  it('عرض بالدولار بلا سعر صرف يُرفض في الواجهة قبل الخادم', async () => {
    renderAt('/admin/quotes/new')
    fireEvent.change(await screen.findByLabelText(/اسم المستلم/), { target: { value: 'زبون' } })
    fireEvent.change(screen.getByLabelText('اسم البند 1'), { target: { value: 'عاكس' } })
    fireEvent.change(screen.getAllByLabelText(/سعر الوحدة/)[0], { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('العملة'), { target: { value: 'USD' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
    expect(await screen.findByText('أدخل سعر صرف الدولار لعرض بالدولار')).toBeInTheDocument()
    expect(actions.saveQuote).not.toHaveBeenCalled()
  })

  it('إضافة منتج من الكتالوج تملأ الاسم والسعر والتكلفة (بعملتها) وتظهر لوحة الربح', async () => {
    state.products = [product()]
    renderAt('/admin/quotes/new')
    fireEvent.change(await screen.findByLabelText('إضافة منتج من الكتالوج'), { target: { value: 'بطارية' } })
    fireEvent.click(within(await screen.findByRole('option', { name: /بطارية ليثيوم/ })).getByRole('button'))
    expect(screen.getByLabelText('اسم البند 1')).toHaveValue('بطارية ليثيوم 5kWh')
    expect(screen.getAllByLabelText(/سعر الوحدة/)[0]).toHaveValue('9000000')
    expect(screen.getByLabelText('التكلفة (داخلي)')).toHaveValue('40')
    // تكلفة بالدولار بلا سعر صرف ⇒ تُحسب بعد إدخاله
    expect(screen.getByRole('region', { name: /الربح/ })).toBeInTheDocument()
  })

  it('يملأ المستلم من العميل المختار', async () => {
    state.customers = [{
      id: 'c1', organization_id: 'org', customer_type: 'individual', name: 'أبو خالد', company_name: '', phone: '0944111222',
      phone_secondary: '', email: 'k@x.co', governorate: '', address: 'دمشق', source: 'other', notes: '', is_active: true,
      created_by: null, created_at: '', updated_at: '',
    }]
    renderAt('/admin/quotes/new?customer=c1')
    await waitFor(() => expect(screen.getByLabelText(/اسم المستلم/)).toHaveValue('أبو خالد'))
    expect(screen.getByLabelText('الهاتف')).toHaveValue('0944111222')
    expect(screen.getByLabelText(/العنوان/)).toHaveValue('دمشق')
  })

  it('تعديل المسودة يحمّل بياناتها ويحفظ بمعرّفها', async () => {
    state.quote = quote({ id: 'q9' })
    state.items = [qItem({ quote_id: 'q9' })]
    renderAt('/admin/quotes/q9/edit')
    await waitFor(() => expect(screen.getByLabelText('اسم البند 1')).toHaveValue('لوح شمسي 550W'))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
    await waitFor(() => expect(actions.saveQuote).toHaveBeenCalled())
    expect(actions.saveQuote.mock.calls[0][0]).toBe('q9')
  })

  it('العرض الصادر لا يُفتح للتعديل', async () => {
    state.quote = quote({ status: 'sent' })
    state.items = [qItem()]
    renderAt('/admin/quotes/q1/edit')
    expect(await screen.findByText('العرض صادر ولا يمكن تعديله')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'حفظ كمسودة' })).not.toBeInTheDocument()
  })

  it('نسخ عرض: مسودة جديدة بسعر صرف فارغ للمراجعة', async () => {
    state.quote = quote({ id: 'q1', status: 'sent', currency: 'USD', exchange_rate: 14000 })
    state.items = [qItem()]
    renderAt('/admin/quotes/new?from=q1')
    await waitFor(() => expect(screen.getByLabelText('اسم البند 1')).toHaveValue('لوح شمسي 550W'))
    expect(screen.getByLabelText(/سعر صرف الدولار/)).toHaveValue('')
    expect(screen.getByRole('heading', { name: 'نسخة جديدة من عرض' })).toBeInTheDocument()
  })
})

describe('تفاصيل العرض', () => {
  const setup = (q: Partial<Quote>) => {
    state.quote = quote(q)
    state.items = [qItem()]
    renderAt('/admin/quotes/q1')
  }

  it('المسودة: إصدار وتعديل وحذف، ولا قبول ولا رفض', () => {
    setup({ status: 'draft' })
    expect(screen.getByRole('button', { name: /إصدار العرض/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /تعديل/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /حذف/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /قبله العميل/ })).not.toBeInTheDocument()
  })

  it('الإصدار يطلب تأكيداً ثم يستدعي set_quote_status بـ sent', async () => {
    setup({ status: 'draft' })
    fireEvent.click(screen.getByRole('button', { name: /إصدار العرض/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/لا يمكن تعديله/)).toBeInTheDocument()
    expect(actions.setStatus).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'إصدار' }))
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('q1', 'sent'))
  })

  it('المُرسل: قبول ورفض فقط (لا تعديل ولا حذف)', async () => {
    setup({ status: 'sent' })
    expect(screen.queryByRole('button', { name: /^تعديل/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /حذف/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /قبله العميل/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تسجيل القبول' }))
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('q1', 'accepted'))
  })

  it('المقبول: لا إجراءات حالة، والنسخ والـ PDF متاحان', () => {
    setup({ status: 'accepted' })
    for (const name of [/إصدار العرض/, /قبله العميل/, /رفضه العميل/, /^حذف/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: /نسخ كمسودة/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /تنزيل PDF/ })).toBeInTheDocument()
  })

  it('المقبول: «تحويل إلى أمر بيع» بتأكيد ثم يستدعي create_sale_from_quote', async () => {
    setup({ status: 'accepted' })
    fireEvent.click(screen.getByRole('button', { name: /تحويل إلى أمر بيع/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/يُخصم مخزون المنتجات/)).toBeInTheDocument()
    expect(createSaleFromQuote).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'تحويل إلى أمر بيع' }))
    await waitFor(() => expect(createSaleFromQuote).toHaveBeenCalledWith('q1'))
  })

  it('المقبول المحوَّل: رابط أمر البيع بدل زر التحويل (لا تحويل مكرر)', () => {
    salesState.linkedOrder = { id: 'o1', order_number: 'S-2026-0001' }
    setup({ status: 'accepted' })
    expect(screen.queryByRole('button', { name: /تحويل إلى أمر بيع/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /S-2026-0001/ })).toHaveAttribute('href', '/admin/orders/o1')
  })

  it('غير المقبول لا يعرض زر التحويل', () => {
    setup({ status: 'sent' })
    expect(screen.queryByRole('button', { name: /تحويل إلى أمر بيع/ })).not.toBeInTheDocument()
  })

  it('«مُرسل» منتهي الصلاحية يظهر منتهياً مع تنبيه', () => {
    setup({ status: 'sent', valid_until: '2020-01-01' })
    expect(screen.getAllByText('منتهي').length).toBeGreaterThan(0)
    expect(screen.getByText(/انتهت صلاحية العرض/)).toBeInTheDocument()
  })

  it('حذف المسودة يطلب تأكيداً ثم يحذف', async () => {
    setup({ status: 'draft' })
    fireEvent.click(screen.getByRole('button', { name: /حذف/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(actions.deleteQuote).toHaveBeenCalledWith('q1'))
  })

  it('خطأ الخادم يظهر ولا يُغلق السياق بصمت', async () => {
    actions.setStatus.mockResolvedValueOnce({ error: 'العرض صادر ولا يمكن تعديله' })
    setup({ status: 'draft' })
    fireEvent.click(screen.getByRole('button', { name: /إصدار العرض/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'إصدار' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('العرض صادر ولا يمكن تعديله'))
  })

  it('تنزيل PDF: يولّد الملف باسمه ويفعّل التنزيل', async () => {
    setup({ status: 'sent' })
    fireEvent.click(screen.getByRole('button', { name: /تنزيل PDF/ }))
    await waitFor(() => expect(generateQuotePdf).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled())
    const input = (generateQuotePdf.mock.calls[0] as unknown[])[0] as { quote: Quote; items: QuoteItem[] }
    expect(input.quote.quote_number).toBe('Q-2026-0001')
    expect(input.items).toHaveLength(1)
  })

  it('الربح الداخلي ظاهر للمدير في الشاشة (لا في الـ PDF)', () => {
    setup({ status: 'sent', cost_total: 1500000 })
    const panel = screen.getByRole('region', { name: /الربح/ })
    expect(panel.textContent).toMatch(/لا يظهر في ملف PDF/)
    expect(panel.textContent).toMatch(/٥٠٠/) // الربح 500,000
  })

  it('عرض غير موجود', () => {
    state.quote = null
    renderAt('/admin/quotes/zzz')
    expect(screen.getByText('العرض غير موجود')).toBeInTheDocument()
  })
})
