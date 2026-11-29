import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Customer, CustomerContact, FollowUp, Lead, LeadActivity } from '../../types'

// ======================================================
// صفحات CRM معزولة عن Supabase: نمرّر البيانات عبر mock للـ hooks
// ونراقب استدعاءات الكتابة.
// ======================================================

const customer = (over: Partial<Customer> = {}): Customer => ({
  id: 'c1', organization_id: 'org', customer_type: 'individual', name: 'أبو خالد', company_name: '',
  phone: '0944111222', phone_secondary: '', email: '', governorate: 'damascus', address: '', source: 'referral',
  notes: '', is_active: true, created_by: null, created_at: '2026-11-01T10:00:00Z', updated_at: '', ...over,
})
const lead = (over: Partial<Lead> = {}): Lead => ({
  id: 'l1', organization_id: 'org', name: 'أم سامر', phone: '0933555666', email: '', governorate: 'aleppo',
  source: 'whatsapp', interest: 'منظومة 5kW', expected_value: 45_000_000, currency: 'SYP', stage: 'new',
  lost_reason: '', expected_close_date: null, customer_id: null, notes: '', closed_at: null, created_by: null,
  created_at: '2026-11-02T10:00:00Z', updated_at: '', ...over,
})
const followUp = (over: Partial<FollowUp> = {}): FollowUp => ({
  id: 'f1', organization_id: 'org', lead_id: 'l1', customer_id: null, title: 'اتصال لتأكيد الزيارة', note: '',
  due_at: new Date(Date.now() + 3 * 86_400_000).toISOString(), status: 'pending', completed_at: null,
  created_by: null, created_at: '', updated_at: '', ...over,
})

const state = {
  customers: [] as Customer[],
  leads: [] as Lead[],
  followUps: [] as FollowUp[],
  contacts: [] as CustomerContact[],
  activities: [] as LeadActivity[],
  missingTable: false,
}

const ok = async () => ({ error: null })
const actions = {
  isSubmitting: false,
  createCustomer: vi.fn(ok), updateCustomer: vi.fn(ok), deleteCustomer: vi.fn(ok),
  createContact: vi.fn(ok), deleteContact: vi.fn(ok),
  createLead: vi.fn(ok), updateLead: vi.fn(ok), deleteLead: vi.fn(ok), moveLead: vi.fn(ok),
  convertLead: vi.fn(async () => ({ error: null, customerId: 'c-new' })),
  addActivity: vi.fn(ok),
  createFollowUp: vi.fn(ok), setFollowUpStatus: vi.fn(ok), deleteFollowUp: vi.fn(ok),
}

const list = (key: 'customers' | 'leads' | 'followUps' | 'contacts' | 'activities') => () => ({
  [key]: state[key], isLoading: false, error: null, missingTable: state.missingTable, refetch: vi.fn(),
})

// عروض الأسعار (بطاقة في ملف العميل): بلا عروض هنا، ولا اتصال بـ Supabase
vi.mock('../../hooks/useQuotes', () => ({
  useQuotes: () => ({ quotes: [], isLoading: false, error: null, missingTable: false, refetch: vi.fn() }),
}))

vi.mock('../../hooks/useCrm', () => ({
  useCustomers: () => list('customers')(),
  useLeads: () => list('leads')(),
  useFollowUps: () => list('followUps')(),
  useCustomerContacts: () => list('contacts')(),
  useLeadActivities: () => list('activities')(),
  useCrmActions: () => actions,
}))

import AdminCustomers from './Customers'
import AdminCustomerDetail from './CustomerDetail'
import AdminLeads from './Leads'
import AdminFollowUps from './FollowUps'

const future = { v7_startTransition: true, v7_relativeSplatPath: true }
// DataTable يرسم قائمة للجوال وجدولاً للحاسوب معاً ⇒ نحصر البحث في الجدول
const table = () => within(screen.getAllByRole('table')[0])

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={future}>
      <Routes>
        <Route path="/admin/customers" element={<AdminCustomers />} />
        <Route path="/admin/customers/:id" element={<AdminCustomerDetail />} />
        <Route path="/admin/leads" element={<AdminLeads />} />
        <Route path="/admin/follow-ups" element={<AdminFollowUps />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  state.customers = []; state.leads = []; state.followUps = []; state.contacts = []; state.activities = []
  state.missingTable = false
})

// ------------------------------------------------------
describe('صفحة العملاء', () => {
  it('حالة فراغ مع زر الإضافة عند عدم وجود عملاء', () => {
    renderAt('/admin/customers')
    expect(screen.getByText('لا يوجد عملاء بعد')).toBeInTheDocument()
  })

  it('تعرض العملاء والمؤشرات، وتفلتر بالمحافظة والأرشفة', () => {
    state.customers = [
      customer(),
      customer({ id: 'c2', name: 'شركة النور', customer_type: 'company', company_name: 'النور للطاقة', governorate: 'aleppo' }),
      customer({ id: 'c3', name: 'عميل قديم', is_active: false }),
    ]
    renderAt('/admin/customers')
    expect(table().getByText('أبو خالد')).toBeInTheDocument()
    expect(table().getByText('شركة النور')).toBeInTheDocument()
    // المؤرشف مخفي افتراضياً
    expect(table().queryByText('عميل قديم')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('فلترة بالمحافظة'), { target: { value: 'aleppo' } })
    expect(table().queryByText('أبو خالد')).not.toBeInTheDocument()
    expect(table().getByText('شركة النور')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('فلترة بالمحافظة'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('فلترة بالحالة'), { target: { value: 'archived' } })
    expect(table().getByText('عميل قديم')).toBeInTheDocument()
    expect(table().queryByText('أبو خالد')).not.toBeInTheDocument()
  })

  it('البحث يطابق الاسم ورقم الهاتف', () => {
    state.customers = [customer(), customer({ id: 'c2', name: 'شركة النور', phone: '0955000111' })]
    renderAt('/admin/customers')
    fireEvent.change(screen.getByLabelText('بحث بالاسم أو الهاتف...'), { target: { value: '0955' } })
    expect(table().getByText('شركة النور')).toBeInTheDocument()
    expect(table().queryByText('أبو خالد')).not.toBeInTheDocument()
  })

  it('لا يحفظ عميلاً بلا اسم ولا وسيلة تواصل', () => {
    renderAt('/admin/customers')
    fireEvent.click(screen.getAllByRole('button', { name: /عميل جديد/ })[0])
    const drawer = screen.getByRole('dialog', { name: 'عميل جديد' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة العميل' }))
    expect(actions.createCustomer).not.toHaveBeenCalled()
    expect(within(drawer).getByText('أدخل اسم العميل')).toBeInTheDocument()
    expect(within(drawer).getByText('أدخل رقم هاتف أو بريداً إلكترونياً')).toBeInTheDocument()
  })

  it('يحفظ عميلاً صالحاً ويرسل القيم المنظَّفة', async () => {
    renderAt('/admin/customers')
    fireEvent.click(screen.getAllByRole('button', { name: /عميل جديد/ })[0])
    const drawer = screen.getByRole('dialog', { name: 'عميل جديد' })
    fireEvent.change(within(drawer).getByLabelText(/^الاسم/), { target: { value: '  أبو سامر  ' } })
    fireEvent.change(within(drawer).getByLabelText('الهاتف'), { target: { value: '0933111222' } })
    fireEvent.change(within(drawer).getByLabelText('المحافظة'), { target: { value: 'homs' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة العميل' }))
    await waitFor(() => expect(actions.createCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'أبو سامر', phone: '0933111222', governorate: 'homs', customer_type: 'individual' }),
    ))
  })

  it('ينبّه من تكرار الرقم ولا يمنع الحفظ', async () => {
    state.customers = [customer()]
    renderAt('/admin/customers')
    fireEvent.click(screen.getAllByRole('button', { name: /عميل جديد/ })[0])
    const drawer = screen.getByRole('dialog', { name: 'عميل جديد' })
    fireEvent.change(within(drawer).getByLabelText(/^الاسم/), { target: { value: 'ابنه' } })
    fireEvent.change(within(drawer).getByLabelText('الهاتف'), { target: { value: '+963 944 111 222' } })
    expect(within(drawer).getByRole('status')).toHaveTextContent('أبو خالد')
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة العميل' }))
    await waitFor(() => expect(actions.createCustomer).toHaveBeenCalled())
  })

  it('الشركة تتطلب اسم الشركة', () => {
    renderAt('/admin/customers')
    fireEvent.click(screen.getAllByRole('button', { name: /عميل جديد/ })[0])
    const drawer = screen.getByRole('dialog', { name: 'عميل جديد' })
    fireEvent.change(within(drawer).getByLabelText('نوع العميل'), { target: { value: 'company' } })
    fireEvent.change(within(drawer).getByLabelText(/^الاسم/), { target: { value: 'م. سامر' } })
    fireEvent.change(within(drawer).getByLabelText('الهاتف'), { target: { value: '0933111222' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة العميل' }))
    expect(actions.createCustomer).not.toHaveBeenCalled()
    expect(within(drawer).getByText('أدخل اسم الشركة')).toBeInTheDocument()
  })

  it('ينبّه عندما لا يكون الترحيل مطبّقاً', () => {
    state.missingTable = true
    renderAt('/admin/customers')
    expect(screen.getByText(/20260711000007_crm\.sql/)).toBeInTheDocument()
  })
})

// ------------------------------------------------------
describe('ملف العميل', () => {
  it('يعرض البيانات وفرص البيع المرتبطة', () => {
    state.customers = [customer()]
    state.leads = [lead({ id: 'l9', customer_id: 'c1', stage: 'won', interest: 'منظومة منزلية' }), lead({ id: 'l8', customer_id: 'other' })]
    renderAt('/admin/customers/c1')
    expect(screen.getByRole('heading', { level: 1, name: /أبو خالد/ })).toBeInTheDocument()
    expect(screen.getByText('منظومة منزلية')).toBeInTheDocument()
    expect(screen.getByText('تم البيع')).toBeInTheDocument()
    expect(screen.queryByText('منظومة 5kW')).not.toBeInTheDocument()
  })

  it('عميل غير موجود', () => {
    state.customers = [customer()]
    renderAt('/admin/customers/zzz')
    expect(screen.getByText('العميل غير موجود')).toBeInTheDocument()
  })

  it('الأرشفة تحدّث is_active', async () => {
    state.customers = [customer()]
    renderAt('/admin/customers/c1')
    fireEvent.click(screen.getByRole('button', { name: 'أرشفة' }))
    await waitFor(() => expect(actions.updateCustomer).toHaveBeenCalledWith('c1', { is_active: false }))
  })

  it('الحذف يمرّ بنافذة تأكيد تذكر الأرشفة كبديل', async () => {
    state.customers = [customer()]
    renderAt('/admin/customers/c1')
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }))
    expect(actions.deleteCustomer).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'حذف العميل؟' })
    expect(dialog).toHaveTextContent('أرشفة')
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف نهائياً' }))
    await waitFor(() => expect(actions.deleteCustomer).toHaveBeenCalledWith('c1'))
  })

  it('يضيف جهة اتصال بعد التحقق', async () => {
    state.customers = [customer()]
    renderAt('/admin/customers/c1')
    fireEvent.click(screen.getByRole('button', { name: /إضافة/ }))
    const dialog = screen.getByRole('dialog', { name: 'جهة اتصال جديدة' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إضافة' }))
    expect(actions.createContact).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText(/^الاسم/), { target: { value: 'خالد' } })
    fireEvent.change(within(dialog).getByLabelText('الهاتف'), { target: { value: '0944333444' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إضافة' }))
    await waitFor(() => expect(actions.createContact).toHaveBeenCalledWith(
      'c1', expect.objectContaining({ name: 'خالد', phone: '0944333444' }),
    ))
  })
})

// ------------------------------------------------------
describe('صفحة العملاء المحتملين', () => {
  it('حالة فراغ بدون عملاء محتملين', () => {
    renderAt('/admin/leads')
    expect(screen.getByText('لا يوجد عملاء محتملون بعد')).toBeInTheDocument()
  })

  it('لوحة المراحل: عمود لكل مرحلة وكل بطاقة في عمودها', () => {
    state.leads = [lead(), lead({ id: 'l2', name: 'أبو حسن', stage: 'quoted', expected_value: 10, currency: 'USD' })]
    renderAt('/admin/leads')
    const newCol = screen.getByRole('listitem', { name: 'مرحلة جديد' })
    const quotedCol = screen.getByRole('listitem', { name: 'مرحلة عرض سعر' })
    expect(within(newCol).getByText('أم سامر')).toBeInTheDocument()
    expect(within(quotedCol).getByText('أبو حسن')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').filter(el => el.getAttribute('aria-label')?.startsWith('مرحلة '))).toHaveLength(7)
  })

  it('«التالي» ينقل البطاقة إلى المرحلة التالية', async () => {
    state.leads = [lead()]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'نقل أم سامر إلى تم التواصل' }))
    await waitFor(() => expect(actions.moveLead).toHaveBeenCalledWith('l1', 'contacted'))
  })

  it('«مفقود» يطلب السبب أولاً ولا ينقل بدونه', async () => {
    state.leads = [lead()]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل أم سامر كمفقود' }))
    const dialog = screen.getByRole('dialog', { name: 'سبب خسارة الصفقة' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الخسارة' }))
    expect(actions.moveLead).not.toHaveBeenCalled()
    expect(within(dialog).getByText('اكتب سبب خسارة الصفقة')).toBeInTheDocument()

    fireEvent.change(within(dialog).getByLabelText(/السبب/), { target: { value: 'اختار منافساً' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الخسارة' }))
    await waitFor(() => expect(actions.moveLead).toHaveBeenCalledWith('l1', 'lost', 'اختار منافساً'))
  })

  it('الصفقات المغلقة لا تعرض أزرار النقل', () => {
    state.leads = [lead({ stage: 'won' })]
    renderAt('/admin/leads')
    expect(screen.queryByRole('button', { name: /نقل أم سامر/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /كمفقود/ })).not.toBeInTheDocument()
  })

  it('المؤشرات: نسبة الفوز من الصفقات المغلقة فقط', () => {
    state.leads = [lead({ id: 'a', stage: 'won' }), lead({ id: 'b', stage: 'lost', lost_reason: 'سعر' }), lead({ id: 'c', stage: 'new' })]
    renderAt('/admin/leads')
    expect(screen.getByText(/من .*٢.* صفقة مغلقة|من 2 صفقة مغلقة/)).toBeInTheDocument()
  })

  it('لا نسبة فوز قبل إغلاق أي صفقة', () => {
    state.leads = [lead()]
    renderAt('/admin/leads')
    expect(screen.getByText('تظهر بعد إغلاق أول صفقة')).toBeInTheDocument()
  })

  it('القائمة تفلتر بالمرحلة', () => {
    state.leads = [lead(), lead({ id: 'l2', name: 'أبو حسن', stage: 'quoted' })]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('tab', { name: /القائمة/ }))
    fireEvent.change(screen.getByLabelText('فلترة بالمرحلة'), { target: { value: 'quoted' } })
    expect(table().getByText('أبو حسن')).toBeInTheDocument()
    expect(table().queryByText('أم سامر')).not.toBeInTheDocument()
  })

  it('لا يحفظ عميلاً محتملاً بقيمة سالبة', () => {
    renderAt('/admin/leads')
    fireEvent.click(screen.getAllByRole('button', { name: /عميل محتمل جديد/ })[0])
    const drawer = screen.getByRole('dialog', { name: 'عميل محتمل جديد' })
    fireEvent.change(within(drawer).getByLabelText(/^الاسم/), { target: { value: 'أم سامر' } })
    fireEvent.change(within(drawer).getByLabelText('الهاتف'), { target: { value: '0933555666' } })
    fireEvent.change(within(drawer).getByLabelText('القيمة المتوقعة'), { target: { value: '-5' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة' }))
    expect(actions.createLead).not.toHaveBeenCalled()
    expect(within(drawer).getByText('القيمة رقم موجب')).toBeInTheDocument()
  })

  it('يحفظ عميلاً محتملاً بقيمة رقمية وعملة', async () => {
    renderAt('/admin/leads')
    fireEvent.click(screen.getAllByRole('button', { name: /عميل محتمل جديد/ })[0])
    const drawer = screen.getByRole('dialog', { name: 'عميل محتمل جديد' })
    fireEvent.change(within(drawer).getByLabelText(/^الاسم/), { target: { value: 'أم سامر' } })
    fireEvent.change(within(drawer).getByLabelText('الهاتف'), { target: { value: '0933555666' } })
    fireEvent.change(within(drawer).getByLabelText('القيمة المتوقعة'), { target: { value: '1200' } })
    fireEvent.change(within(drawer).getByLabelText('العملة'), { target: { value: 'USD' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة' }))
    await waitFor(() => expect(actions.createLead).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'أم سامر', expected_value: 1200, currency: 'USD', expected_close_date: null }),
    ))
  })

  it('تفاصيل العميل المحتمل: التحويل إلى عميل', async () => {
    state.leads = [lead({ stage: 'won' })]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'فتح تفاصيل أم سامر' }))
    const drawer = screen.getByRole('dialog', { name: 'أم سامر' })
    expect(drawer).toHaveTextContent('تم البيع. حوّله إلى عميل')
    fireEvent.click(within(drawer).getByRole('button', { name: /تحويل إلى عميل/ }))
    await waitFor(() => expect(actions.convertLead).toHaveBeenCalledWith('l1'))
  })

  it('المحوَّل مسبقاً يعرض رابط ملف العميل بدل زر التحويل', () => {
    state.leads = [lead({ customer_id: 'c1' })]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'فتح تفاصيل أم سامر' }))
    const drawer = screen.getByRole('dialog', { name: 'أم سامر' })
    expect(within(drawer).queryByRole('button', { name: /تحويل إلى عميل/ })).not.toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: 'عرض ملف العميل' })).toHaveAttribute('href', '/admin/customers/c1')
  })

  it('نقل المرحلة من القائمة المنسدلة إلى «مفقود» يطلب السبب', () => {
    state.leads = [lead()]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'فتح تفاصيل أم سامر' }))
    const drawer = screen.getByRole('dialog', { name: 'أم سامر' })
    fireEvent.change(within(drawer).getByLabelText('نقل إلى مرحلة'), { target: { value: 'lost' } })
    expect(actions.moveLead).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'سبب خسارة الصفقة' })).toBeInTheDocument()
  })

  it('يسجّل نشاطاً يدوياً ويرفض الفارغ', async () => {
    state.leads = [lead()]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'فتح تفاصيل أم سامر' }))
    const drawer = screen.getByRole('dialog', { name: 'أم سامر' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'تسجيل النشاط' }))
    expect(actions.addActivity).not.toHaveBeenCalled()
    fireEvent.change(within(drawer).getByLabelText('نوع النشاط'), { target: { value: 'call' } })
    fireEvent.change(within(drawer).getByLabelText('التفاصيل'), { target: { value: 'اتصلت وطلبت زيارة' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'تسجيل النشاط' }))
    await waitFor(() => expect(actions.addActivity).toHaveBeenCalledWith('l1', 'call', 'اتصلت وطلبت زيارة'))
  })

  it('سجل النشاط يعرض تغيير المرحلة والتحويل بالعربية', () => {
    state.leads = [lead()]
    state.activities = [
      { id: 'a1', organization_id: 'org', lead_id: 'l1', activity_type: 'stage_change', body: '', from_stage: 'new', to_stage: 'contacted', created_by: null, created_at: '2026-11-03T10:00:00Z' },
      { id: 'a2', organization_id: 'org', lead_id: 'l1', activity_type: 'converted', body: '', from_stage: null, to_stage: null, created_by: null, created_at: '2026-11-04T10:00:00Z' },
    ]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'فتح تفاصيل أم سامر' }))
    const drawer = screen.getByRole('dialog', { name: 'أم سامر' })
    expect(drawer).toHaveTextContent('نُقل من «جديد» إلى «تم التواصل»')
    expect(drawer).toHaveTextContent('حُوّل إلى عميل')
  })

  it('الحذف يمرّ بنافذة تأكيد', async () => {
    state.leads = [lead()]
    renderAt('/admin/leads')
    fireEvent.click(screen.getByRole('button', { name: 'فتح تفاصيل أم سامر' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'أم سامر' })).getByRole('button', { name: 'حذف' }))
    expect(actions.deleteLead).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'حذف العميل المحتمل؟' })).getByRole('button', { name: 'حذف نهائياً' }))
    await waitFor(() => expect(actions.deleteLead).toHaveBeenCalledWith('l1'))
  })

  it('ينبّه عندما لا يكون الترحيل مطبّقاً', () => {
    state.missingTable = true
    renderAt('/admin/leads')
    expect(screen.getByText(/20260711000007_crm\.sql/)).toBeInTheDocument()
  })
})

// ------------------------------------------------------
describe('صفحة المتابعات', () => {
  const day = 86_400_000

  it('تصنّف المتابعات وتعرض الأعداد في التبويبات', () => {
    state.leads = [lead()]
    state.followUps = [
      followUp({ id: 'a', title: 'اتصال فات موعده', due_at: new Date(Date.now() - 3 * day).toISOString() }),
      followUp({ id: 'b', title: 'زيارة الأسبوع القادم', due_at: new Date(Date.now() + 5 * day).toISOString() }),
      followUp({ id: 'c', title: 'مكالمة أُنجزت', status: 'done', completed_at: new Date().toISOString() }),
    ]
    renderAt('/admin/follow-ups')
    // التبويب الافتراضي: المتأخرة لأنها موجودة
    expect(screen.getByRole('tab', { name: /متأخرة/, selected: true })).toBeInTheDocument()
    expect(screen.getByText('اتصال فات موعده')).toBeInTheDocument()
    expect(screen.queryByText('زيارة الأسبوع القادم')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /قادمة/ }))
    expect(screen.getByText('زيارة الأسبوع القادم')).toBeInTheDocument()
    expect(screen.queryByText('اتصال فات موعده')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /منجزة/ }))
    expect(screen.getByText('مكالمة أُنجزت')).toBeInTheDocument()
  })

  it('يظهر اسم صاحب المتابعة (عميل محتمل أو عميل)', () => {
    state.leads = [lead()]
    state.customers = [customer()]
    state.followUps = [
      followUp({ id: 'a', title: 'مكالمة 1', due_at: new Date(Date.now() - day).toISOString() }),
      followUp({ id: 'b', title: 'مكالمة 2', lead_id: null, customer_id: 'c1', due_at: new Date(Date.now() - day).toISOString() }),
    ]
    renderAt('/admin/follow-ups')
    expect(screen.getByText('عميل محتمل: أم سامر')).toBeInTheDocument()
    expect(screen.getByText('عميل: أبو خالد')).toBeInTheDocument()
  })

  it('«تم» يسجّل الإنجاز', async () => {
    state.followUps = [followUp({ title: 'اتصال', due_at: new Date(Date.now() - day).toISOString() })]
    renderAt('/admin/follow-ups')
    fireEvent.click(screen.getByRole('button', { name: 'تم' }))
    await waitFor(() => expect(actions.setFollowUpStatus).toHaveBeenCalledWith('f1', 'done'))
  })

  it('الحذف يمرّ بنافذة تأكيد', async () => {
    state.followUps = [followUp({ title: 'اتصال', due_at: new Date(Date.now() - day).toISOString() })]
    renderAt('/admin/follow-ups')
    fireEvent.click(screen.getByRole('button', { name: 'حذف المتابعة: اتصال' }))
    expect(actions.deleteFollowUp).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'حذف المتابعة؟' })).getByRole('button', { name: 'حذف نهائياً' }))
    await waitFor(() => expect(actions.deleteFollowUp).toHaveBeenCalledWith('f1'))
  })

  it('رسالة تشجيعية عند عدم وجود متأخرات', () => {
    renderAt('/admin/follow-ups')
    expect(screen.getByText('لا توجد متابعات مجدولة لليوم.')).toBeInTheDocument()
  })
})
