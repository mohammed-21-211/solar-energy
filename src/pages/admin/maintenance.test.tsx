import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { addDays, todayISO } from '../../lib/quotes'
import type { Customer, MaintenanceTicket, Project, TeamMember, TicketEvent, Warranty } from '../../types'

// ======================================================
// صفحات الصيانة معزولة عن Supabase: البيانات والإجراءات عبر mock للـ hooks.
// نراقب ما يُرسل إلى دوال القاعدة ونتحقق أن الواجهة تعكس القواعد (وصف الحل وسبب الإلغاء إلزاميان،
// الفني قبل البدء، تجميد المغلقة، إبطال الضمان بسبب).
// ======================================================

const today = todayISO()

const ticket = (over: Partial<MaintenanceTicket> = {}): MaintenanceTicket => ({
  id: 't1', organization_id: 'org', ticket_number: 'T-2026-0001', title: 'المحوّل يصدر إنذاراً', description: 'يتكرر ليلاً',
  category: 'inverter', ticket_type: 'corrective', priority: 'high', status: 'open', customer_id: 'c1', project_id: null,
  warranty_id: null, warranty_covered: null, assignee_id: null, scheduled_date: null, governorate: '', site_address: '',
  resolution: '', resolved_at: null, closed_at: null, cancel_reason: '', created_at: '2026-11-01T10:00:00Z', updated_at: '', ...over,
})
const warranty = (over: Partial<Warranty> = {}): Warranty => ({
  id: 'w1', organization_id: 'org', customer_id: 'c1', project_id: null, item_name: 'محوّل هجين 10kW', serial_number: 'SN-100',
  coverage_type: 'full', start_date: addDays(today, -300), months: 12, end_date: addDays(today, 65), status: 'active', void_reason: '',
  voided_at: null, notes: '', created_at: '', updated_at: '', ...over,
})
const tech = (over: Partial<TeamMember> = {}): TeamMember => ({
  id: 'm1', organization_id: 'org', full_name: 'أنس الفني', phone: '', specialty: 'technician', notes: '', is_active: true,
  created_at: '', updated_at: '', ...over,
})
const event = (over: Partial<TicketEvent> = {}): TicketEvent => ({
  id: 'e1', organization_id: 'org', ticket_id: 't1', kind: 'created', body: '', from_status: null, to_status: 'open',
  created_at: '2026-11-01T10:00:00Z', ...over,
})

const state = {
  tickets: [] as MaintenanceTicket[],
  detail: null as MaintenanceTicket | null,
  events: [] as TicketEvent[],
  warranties: [] as Warranty[],
  linkedWarranty: null as Warranty | null,
  members: [] as TeamMember[],
  customers: [] as Customer[],
  projects: [] as Project[],
  missingTable: false,
}

const ok = { error: null as string | null }
const actions = {
  isSubmitting: false,
  createTicket: vi.fn(async (_f: unknown) => ({ ...ok, id: 't-new' as string | null })),
  updateTicket: vi.fn(async (_id: string, _f: unknown) => ({ ...ok })),
  assignTicket: vi.fn(async (_id: string, _a: string | null) => ({ ...ok })),
  setStatus: vi.fn(async (_id: string, _s: string, _n?: string) => ({ ...ok })),
  deleteTicket: vi.fn(async (_id: string) => ({ ...ok })),
  addNote: vi.fn(async (_id: string, _b: string) => ({ ...ok })),
  saveWarranty: vi.fn(async (_id: string | null, _f: unknown) => ({ ...ok })),
  voidWarranty: vi.fn(async (_id: string, _r: string) => ({ ...ok })),
  deleteWarranty: vi.fn(async (_id: string) => ({ ...ok })),
}
const refetch = vi.fn()

vi.mock('../../hooks/useMaintenance', () => ({
  useTickets: () => ({ tickets: state.tickets, isLoading: false, error: null, missingTable: state.missingTable, refetch }),
  useWarranties: () => ({ warranties: state.warranties, isLoading: false, error: null, missingTable: state.missingTable, refetch }),
  useTicket: () => ({
    ticket: state.detail, events: state.events, customer: state.detail?.customer_id ? { id: 'c1', name: 'مزرعة الفرات', phone: '' } : null,
    project: null, warranty: state.linkedWarranty, isLoading: false, error: null, missingTable: state.missingTable, refetch,
  }),
  useMaintenanceActions: () => actions,
}))
vi.mock('../../hooks/useProjects', () => ({
  useTeamMembers: () => ({ members: state.members, isLoading: false, error: null, missingTable: false, refetch }),
  useProjects: () => ({ projects: state.projects, isLoading: false, error: null, missingTable: false, refetch }),
}))
vi.mock('../../hooks/useCrm', () => ({
  useCustomers: () => ({ customers: state.customers, isLoading: false, error: null, missingTable: false, refetch }),
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import toast from 'react-hot-toast'
import AdminTickets from './Tickets'
import AdminTicketDetail from './TicketDetail'
import AdminWarranties from './Warranties'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/admin/maintenance" element={<AdminTickets />} />
        <Route path="/admin/maintenance/:id" element={<AdminTicketDetail />} />
        <Route path="/admin/warranties" element={<AdminWarranties />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Object.assign(state, {
    tickets: [], detail: null, events: [], warranties: [], linkedWarranty: null, members: [], customers: [], projects: [],
    missingTable: false,
  })
  vi.clearAllMocks()
})

describe('قائمة التذاكر', () => {
  it('حالة فارغة', () => {
    renderAt('/admin/maintenance')
    expect(screen.getByText('لا تذاكر صيانة بعد')).toBeInTheDocument()
  })

  it('تعرض الفعّالة افتراضياً مع الفني والتغطية والتأخر، وتفلتر بالحالة', () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    state.members = [tech()]
    state.tickets = [
      ticket({ assignee_id: 'm1', warranty_id: 'w1', warranty_covered: true, scheduled_date: addDays(today, -2), status: 'in_progress' }),
      ticket({ id: 't2', ticket_number: 'T-2026-0002', title: 'تذكرة محلولة', status: 'resolved', resolution: 'تم' }),
      ticket({ id: 't3', ticket_number: 'T-2026-0003', title: 'تذكرة بلا مسؤول', priority: 'urgent' }),
    ]
    renderAt('/admin/maintenance')
    expect(screen.getAllByText('المحوّل يصدر إنذاراً').length).toBeGreaterThan(0)
    expect(screen.getAllByText('أنس الفني').length).toBeGreaterThan(0)
    expect(screen.getAllByText('مغطاة بالضمان').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/متأخر 2 يوم|متأخر ٢ يوم/).length).toBeGreaterThan(0)
    expect(screen.queryByText('تذكرة محلولة')).toBeNull()

    fireEvent.change(screen.getByLabelText('حالة التذكرة'), { target: { value: 'resolved' } })
    expect(screen.getAllByText('تذكرة محلولة').length).toBeGreaterThan(0)
    expect(screen.queryByText('تذكرة بلا مسؤول')).toBeNull()
  })

  it('مؤشرات: فعّالة، عالية/عاجلة، متأخرة، بلا فني', () => {
    state.tickets = [
      ticket({ priority: 'urgent' }),
      ticket({ id: 't2', priority: 'low', assignee_id: 'm1', scheduled_date: addDays(today, -5), status: 'in_progress' }),
      ticket({ id: 't3', status: 'closed', resolution: 'x' }),
    ]
    renderAt('/admin/maintenance')
    const card = (label: string) => screen.getByText(label).closest('div')!.parentElement!
    expect(within(card('تذاكر فعّالة')).getByText(/^[2٢]$/)).toBeInTheDocument()
    expect(within(card('زيارات متأخرة')).getByText(/^[1١]$/)).toBeInTheDocument()
    expect(within(card('بلا فني')).getByText(/^[1١]$/)).toBeInTheDocument()
  })

  it('الترحيل غير مطبَّق: تنبيه واضح وزر الإنشاء معطّل', () => {
    state.missingTable = true
    renderAt('/admin/maintenance')
    expect(screen.getByText(/20260711000011_maintenance\.sql/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /تذكرة جديدة/ })).toBeDisabled()
  })

  it('إنشاء تذكرة: التحقق ثم الإرسال', async () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    renderAt('/admin/maintenance')
    fireEvent.click(screen.getAllByRole('button', { name: /تذكرة جديدة/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تذكرة صيانة جديدة' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء التذكرة' }))
    expect(await within(drawer).findByText('أدخل عنوان التذكرة')).toBeInTheDocument()
    expect(within(drawer).getByText('اختر العميل', { selector: 'p' })).toBeInTheDocument()
    expect(actions.createTicket).not.toHaveBeenCalled()

    fireEvent.change(within(drawer).getByLabelText(/عنوان التذكرة/), { target: { value: 'لوح مكسور' } })
    fireEvent.change(within(drawer).getByLabelText(/العميل/), { target: { value: 'c1' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء التذكرة' }))
    await waitFor(() => expect(actions.createTicket).toHaveBeenCalled())
    const [form] = actions.createTicket.mock.calls[0] as unknown as [{ title: string; customer_id: string }]
    expect(form).toMatchObject({ title: 'لوح مكسور', customer_id: 'c1' })
  })

  it('اختيار ضمان في النموذج يملأ العميل منه', async () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    state.warranties = [warranty()]
    renderAt('/admin/maintenance')
    fireEvent.click(screen.getAllByRole('button', { name: /تذكرة جديدة/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تذكرة صيانة جديدة' })
    fireEvent.change(within(drawer).getByLabelText(/الضمان/), { target: { value: 'w1' } })
    expect((within(drawer).getByLabelText(/العميل/) as HTMLSelectElement).value).toBe('c1')
  })

  it('زيارة وقائية بلا موعد مرفوضة قبل الإرسال', async () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    renderAt('/admin/maintenance')
    fireEvent.click(screen.getAllByRole('button', { name: /تذكرة جديدة/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تذكرة صيانة جديدة' })
    fireEvent.change(within(drawer).getByLabelText(/عنوان التذكرة/), { target: { value: 'فحص دوري' } })
    fireEvent.change(within(drawer).getByLabelText(/العميل/), { target: { value: 'c1' } })
    fireEvent.change(within(drawer).getByLabelText('النوع'), { target: { value: 'preventive' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء التذكرة' }))
    expect(await within(drawer).findByText('الزيارة الوقائية تحتاج موعداً')).toBeInTheDocument()
    expect(actions.createTicket).not.toHaveBeenCalled()
  })

  it('عند رفض الخادم تظهر الرسالة ولا يُغلق النموذج', async () => {
    actions.createTicket.mockResolvedValueOnce({ error: 'عميل الضمان غير عميل التذكرة', id: null })
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    renderAt('/admin/maintenance')
    fireEvent.click(screen.getAllByRole('button', { name: /تذكرة جديدة/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'تذكرة صيانة جديدة' })
    fireEvent.change(within(drawer).getByLabelText(/عنوان التذكرة/), { target: { value: 'س' } })
    fireEvent.change(within(drawer).getByLabelText(/العميل/), { target: { value: 'c1' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء التذكرة' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('عميل الضمان غير عميل التذكرة'))
    expect(screen.getByRole('dialog', { name: 'تذكرة صيانة جديدة' })).toBeInTheDocument()
  })

  it('الفتح من الضمان ‎?warranty=‎ يفتح نموذجاً مُعبَّأ بالضمان والعميل', async () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    state.warranties = [warranty()]
    renderAt('/admin/maintenance?warranty=w1')
    const drawer = await screen.findByRole('dialog', { name: 'تذكرة صيانة جديدة' })
    await waitFor(() => expect((within(drawer).getByLabelText(/الضمان/) as HTMLSelectElement).value).toBe('w1'))
    await waitFor(() => expect((within(drawer).getByLabelText(/العميل/) as HTMLSelectElement).value).toBe('c1'))
  })
})

describe('صفحة التذكرة', () => {
  beforeEach(() => {
    state.members = [tech(), tech({ id: 'm2', full_name: 'فني مؤرشف', is_active: false })]
  })

  it('مفتوحة: تعرض الأفعال المسموحة فقط (بدء، قطع، إلغاء) ولا حل ولا إغلاق', () => {
    state.detail = ticket()
    state.events = [event()]
    renderAt('/admin/maintenance/t1')
    expect(screen.getByRole('button', { name: 'بدء المعالجة' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'بانتظار قطع' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إلغاء التذكرة' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تسجيل الحل' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'إغلاق التذكرة' })).toBeNull()
    expect(screen.getByText('أُنشئت التذكرة')).toBeInTheDocument()
  })

  it('بدء المعالجة بلا فني: الزر معطّل مع سبب واضح، وبفني يُرسل الطلب', async () => {
    state.detail = ticket()
    renderAt('/admin/maintenance/t1')
    fireEvent.click(screen.getByRole('button', { name: 'بدء المعالجة' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('أسنِد التذكرة لفني قبل بدء العمل')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'تأكيد' })).toBeDisabled()
  })

  it('بدء المعالجة بفني مسنَد يستدعي set_ticket_status', async () => {
    state.detail = ticket({ assignee_id: 'm1' })
    renderAt('/admin/maintenance/t1')
    fireEvent.click(screen.getByRole('button', { name: 'بدء المعالجة' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('t1', 'in_progress', ''))
  })

  it('الإسناد لفني: الفني المؤرشف يظهر فقط إن كان هو المسنَد حالياً', async () => {
    state.detail = ticket()
    renderAt('/admin/maintenance/t1')
    const select = screen.getByLabelText(/إسناد لفني/) as HTMLSelectElement
    expect(within(select).queryByText(/فني مؤرشف/)).toBeNull()
    fireEvent.change(select, { target: { value: 'm1' } })
    await waitFor(() => expect(actions.assignTicket).toHaveBeenCalledWith('t1', 'm1'))
    // عدّاد حِمل الفنيين يُعاد جلبه بعد الإسناد (لا يبقى قديماً)
    await waitFor(() => expect(refetch.mock.calls.length).toBeGreaterThanOrEqual(2))
  })

  it('تسجيل الحل يشترط وصف الحل', async () => {
    state.detail = ticket({ status: 'in_progress', assignee_id: 'm1' })
    renderAt('/admin/maintenance/t1')
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الحل' }))
    const dialog = await screen.findByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText(/وصف الحل/), { target: { value: 'استُبدلت لوحة التحكم' } })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('t1', 'resolved', 'استُبدلت لوحة التحكم'))
  })

  it('الإلغاء يشترط سبباً', async () => {
    state.detail = ticket()
    renderAt('/admin/maintenance/t1')
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء التذكرة' }))
    const dialog = await screen.findByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText(/سبب الإلغاء/), { target: { value: 'مكررة' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('t1', 'cancelled', 'مكررة'))
  })

  it('رفض الخادم يُعرض كرسالة ولا يُغلق الحوار', async () => {
    actions.setStatus.mockResolvedValueOnce({ error: 'هذا الانتقال غير مسموح لحالة التذكرة الحالية' })
    state.detail = ticket({ assignee_id: 'm1' })
    renderAt('/admin/maintenance/t1')
    fireEvent.click(screen.getByRole('button', { name: 'بدء المعالجة' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('هذا الانتقال غير مسموح لحالة التذكرة الحالية'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('المغلقة مجمَّدة: لا تعديل ولا إسناد، وتُعاد فتحها فقط', () => {
    state.detail = ticket({ status: 'closed', resolution: 'تم', assignee_id: 'm1', closed_at: '2026-11-10T00:00:00Z' })
    renderAt('/admin/maintenance/t1')
    expect(screen.queryByRole('button', { name: 'تعديل' })).toBeNull()
    expect(screen.queryByLabelText(/إسناد لفني/)).toBeNull()
    expect(screen.getByRole('button', { name: 'إعادة فتح التذكرة' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'حذف' })).toBeNull()
    expect(screen.getByText('تم')).toBeInTheDocument()
  })

  it('الملغاة نهائية: سبب الإلغاء ظاهر ولا أفعال', () => {
    state.detail = ticket({ status: 'cancelled', cancel_reason: 'طلب مكرر' })
    renderAt('/admin/maintenance/t1')
    expect(screen.getByText(/سبب الإلغاء: طلب مكرر/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /فتح|بدء|تسجيل الحل|إغلاق/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument()
  })

  it('لا حذف لتذكرة قيد المعالجة', () => {
    state.detail = ticket({ status: 'in_progress', assignee_id: 'm1' })
    renderAt('/admin/maintenance/t1')
    expect(screen.queryByRole('button', { name: 'حذف' })).toBeNull()
  })

  it('السجل يعرض الأحداث ويضيف ملاحظة', async () => {
    state.detail = ticket({ assignee_id: 'm1' })
    state.events = [
      event({ id: 'e2', kind: 'status', from_status: 'open', to_status: 'in_progress', body: 'بدأ العمل' }),
      event({ id: 'e3', kind: 'assigned', body: 'أُسنِدت إلى أنس الفني' }),
      event({ id: 'e1' }),
    ]
    renderAt('/admin/maintenance/t1')
    expect(screen.getByText(/من «مفتوحة» إلى «قيد المعالجة»/)).toBeInTheDocument()
    expect(screen.getByText('بدأ العمل')).toBeInTheDocument()
    expect(screen.getByText('أُسنِدت إلى أنس الفني')).toBeInTheDocument()
    const add = screen.getByRole('button', { name: 'إضافة ملاحظة' })
    expect(add).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/ملاحظة جديدة/), { target: { value: 'اتصلت بالعميل' } })
    fireEvent.click(add)
    await waitFor(() => expect(actions.addNote).toHaveBeenCalledWith('t1', 'اتصلت بالعميل'))
  })

  it('يعرض الضمان المرتبط ولقطة التغطية', () => {
    state.detail = ticket({ warranty_id: 'w1', warranty_covered: true })
    state.linkedWarranty = warranty()
    renderAt('/admin/maintenance/t1')
    expect(screen.getAllByText('محوّل هجين 10kW').length).toBeGreaterThan(0)
    expect(screen.getAllByText('مغطاة بالضمان').length).toBeGreaterThan(0)
    expect(screen.getByText(/التغطية لحظة الفتح: مغطاة/)).toBeInTheDocument()
  })

  it('تذكرة غير موجودة', () => {
    renderAt('/admin/maintenance/zzz')
    expect(screen.getByText('التذكرة غير موجودة')).toBeInTheDocument()
  })
})

describe('الضمانات', () => {
  it('حالة فارغة', () => {
    renderAt('/admin/warranties')
    expect(screen.getByText('لا ضمانات بعد')).toBeInTheDocument()
  })

  it('الحالة مشتقة من التاريخ: ساري وينتهي قريباً ومنتهٍ، والفلتر الافتراضي يخفي المنتهي والمُبطَل', () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    state.warranties = [
      warranty(),
      warranty({ id: 'w2', item_name: 'ألواح 550W', end_date: addDays(today, 10) }),
      warranty({ id: 'w3', item_name: 'بطاريات قديمة', start_date: addDays(today, -800), end_date: addDays(today, -5) }),
      warranty({ id: 'w4', item_name: 'ضمان مُبطَل', status: 'void', void_reason: 'تلاعب' }),
    ]
    renderAt('/admin/warranties')
    expect(screen.getAllByText('محوّل هجين 10kW').length).toBeGreaterThan(0)
    expect(screen.getAllByText('ساري').length).toBeGreaterThan(0)
    expect(screen.getAllByText('ينتهي قريباً').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/بعد 10 يوم|بعد ١٠ يوم/).length).toBeGreaterThan(0)
    expect(screen.queryByText('بطاريات قديمة')).toBeNull()
    expect(screen.queryByText('ضمان مُبطَل')).toBeNull()

    fireEvent.change(screen.getByLabelText('حالة الضمان'), { target: { value: 'expired' } })
    expect(screen.getAllByText('بطاريات قديمة').length).toBeGreaterThan(0)
    expect(screen.getAllByText('منتهٍ').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('حالة الضمان'), { target: { value: 'void' } })
    expect(screen.getAllByText('ضمان مُبطَل').length).toBeGreaterThan(0)
    // المُبطَل مجمَّد: لا تعديل ولا إبطال ولا فتح تذكرة
    expect(screen.queryByRole('button', { name: /تعديل ضمان مُبطَل/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /إبطال ضمان مُبطَل/ })).toBeNull()
  })

  it('تسجيل ضمان: التحقق، معاينة النهاية، ثم الإرسال', async () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    renderAt('/admin/warranties')
    fireEvent.click(screen.getAllByRole('button', { name: /ضمان جديد/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'ضمان جديد' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'تسجيل الضمان' }))
    expect(await within(drawer).findByText('أدخل اسم المعدّة أو الخدمة المضمونة')).toBeInTheDocument()
    expect(actions.saveWarranty).not.toHaveBeenCalled()

    fireEvent.change(within(drawer).getByLabelText(/العميل/), { target: { value: 'c1' } })
    fireEvent.change(within(drawer).getByLabelText(/المعدّة أو الخدمة/), { target: { value: 'ألواح 550W' } })
    fireEvent.change(within(drawer).getByLabelText(/بداية الضمان/), { target: { value: '2026-01-31' } })
    fireEvent.change(within(drawer).getByLabelText(/المدة بالأشهر/), { target: { value: '1' } })
    expect(within(drawer).getByText(/ينتهي الضمان في/)).toHaveTextContent(/2026|٢٠٢٦/)
    fireEvent.click(within(drawer).getByRole('button', { name: 'تسجيل الضمان' }))
    await waitFor(() => expect(actions.saveWarranty).toHaveBeenCalled())
    const [id, form] = actions.saveWarranty.mock.calls[0] as unknown as [string | null, { item_name: string; months: string }]
    expect(id).toBeNull()
    expect(form).toMatchObject({ item_name: 'ألواح 550W', months: '1' })
  })

  it('الإبطال يشترط سبباً', async () => {
    state.warranties = [warranty()]
    renderAt('/admin/warranties')
    fireEvent.click(screen.getAllByRole('button', { name: /إبطال محوّل هجين 10kW/ })[0])
    const dialog = await screen.findByRole('dialog', { name: 'إبطال الضمان؟' })
    const confirm = within(dialog).getByRole('button', { name: 'إبطال' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText(/سبب الإبطال/), { target: { value: 'تلاعب بالختم' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(actions.voidWarranty).toHaveBeenCalledWith('w1', 'تلاعب بالختم'))
  })

  it('حذف ضمان له تذاكر: تظهر رسالة الخادم', async () => {
    actions.deleteWarranty.mockResolvedValueOnce({ error: 'للضمان تذاكر ولا يُحذف. أبطِله بدلاً من ذلك' })
    state.warranties = [warranty()]
    renderAt('/admin/warranties')
    fireEvent.click(screen.getAllByRole('button', { name: /حذف محوّل هجين 10kW/ })[0])
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('للضمان تذاكر ولا يُحذف. أبطِله بدلاً من ذلك'))
  })

  it('الترحيل غير مطبَّق: تنبيه وزر معطّل', () => {
    state.missingTable = true
    renderAt('/admin/warranties')
    expect(screen.getByText(/20260711000011_maintenance\.sql/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ضمان جديد/ })).toBeDisabled()
  })
})
