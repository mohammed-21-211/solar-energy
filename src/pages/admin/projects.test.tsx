import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { formatCurrency } from '../../lib/format'
import { todayISO, addDays } from '../../lib/quotes'
import type {
  Customer, Expense, Project, ProjectMember, ProjectStage, ProjectTask, TeamMember,
} from '../../types'

// ======================================================
// صفحات مشاريع التركيب معزولة عن Supabase: البيانات والإجراءات عبر mock للـ hooks.
// نراقب ما يُرسل إلى دوال القاعدة، ونتحقق أن الواجهة تعكس القواعد (تجميد المكتمل، سبب الإلغاء، الإسناد للفريق).
// ======================================================

const m = (n: number, c: 'SYP' | 'USD' = 'SYP') => formatCurrency(n, c).replace(/\s+/g, ' ')

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', organization_id: 'org', project_number: 'P-2026-0001', name: 'منظومة مزرعة الفرات', customer_id: 'c1', order_id: 'o1',
  manager_id: 'm1', system_type: 'hybrid', capacity_kw: 10, governorate: 'raqqa', address: 'الرقة — ريف', status: 'in_progress',
  start_date: '2026-11-01', due_date: addDays(todayISO(), 30), completed_at: null, budget: 50_000_000, currency: 'SYP',
  cancel_reason: '', notes: 'التسليم قبل الشتاء', created_at: '', updated_at: '', ...over,
})
const stage = (over: Partial<ProjectStage> = {}): ProjectStage => ({
  id: 's1', organization_id: 'org', project_id: 'p1', position: 1, name: 'معاينة الموقع', status: 'pending',
  planned_start: null, planned_end: null, completed_at: null, notes: '', created_at: '', ...over,
})
const task = (over: Partial<ProjectTask> = {}): ProjectTask => ({
  id: 't1', organization_id: 'org', project_id: 'p1', stage_id: null, title: 'مد الكابلات', notes: '', assignee_id: null,
  priority: 'normal', status: 'todo', due_date: null, completed_at: null, created_at: '', ...over,
})
const member = (over: Partial<TeamMember> = {}): TeamMember => ({
  id: 'm1', organization_id: 'org', full_name: 'م. سامر', phone: '0933111222', specialty: 'engineer', notes: '', is_active: true,
  created_at: '', updated_at: '', ...over,
})
const teamRow = (member_id: string, role_title = ''): ProjectMember => ({ organization_id: 'org', project_id: 'p1', member_id, role_title, created_at: '' })
const expense = (over: Partial<Expense> = {}): Expense => ({
  id: 'e1', organization_id: 'org', category: 'materials', description: 'ألواح وكابلات', amount: 30_000_000, currency: 'SYP',
  expense_date: todayISO(), payment_method: 'cash', supplier_id: null, order_id: null, project_id: 'p1', reference: '',
  created_by: null, created_at: '', updated_at: '', ...over,
})

const state = {
  projects: [] as Project[],
  detail: null as Project | null,
  stages: [] as ProjectStage[],
  tasks: [] as ProjectTask[],
  team: [] as ProjectMember[],
  expenses: [] as Expense[],
  members: [] as TeamMember[],
  customers: [] as Customer[],
  order: null as null | { id: string; order_number: string; subtotal: number; discount_amount: number; currency: 'SYP' | 'USD'; exchange_rate: number | null; status: 'confirmed'; total_amount: number },
  missingTable: false,
  progress: new Map<string, { total: number; done: number; ratio: number }>(),
}

const ok = { error: null as string | null }
const actions = {
  isSubmitting: false,
  createProject: vi.fn(async (_f: unknown, _s: string[]) => ({ ...ok, id: 'p-new' as string | null })),
  updateProject: vi.fn(async (_id: string, _f: unknown) => ({ ...ok })),
  setStatus: vi.fn(async (_id: string, _s: string, _r?: string) => ({ ...ok })),
  deleteProject: vi.fn(async (_id: string) => ({ ...ok })),
  saveStage: vi.fn(async (_p: string, _id: string | null, _f: unknown) => ({ ...ok })),
  deleteStage: vi.fn(async (_id: string) => ({ ...ok })),
  moveStage: vi.fn(async (_id: string, _d: number) => ({ ...ok })),
  setStageStatus: vi.fn(async (_id: string, _s: string) => ({ ...ok })),
  saveTask: vi.fn(async (_p: string, _id: string | null, _f: unknown) => ({ ...ok })),
  setTaskStatus: vi.fn(async (_id: string, _s: string) => ({ ...ok })),
  deleteTask: vi.fn(async (_id: string) => ({ ...ok })),
  addProjectMember: vi.fn(async (_p: string, _m: string, _r: string) => ({ ...ok })),
  removeProjectMember: vi.fn(async (_p: string, _m: string) => ({ ...ok })),
  saveTeamMember: vi.fn(async (_id: string | null, _f: unknown) => ({ ...ok })),
  deleteTeamMember: vi.fn(async (_id: string) => ({ ...ok })),
}
const salesActions = {
  isSubmitting: false,
  saveExpense: vi.fn(async (_id: string | null, _f: unknown) => ({ ...ok })),
  deleteExpense: vi.fn(async (_id: string) => ({ ...ok })),
}
const refetch = vi.fn()

vi.mock('../../hooks/useProjects', () => ({
  useProjects: () => ({ projects: state.projects, isLoading: false, error: null, missingTable: state.missingTable, refetch }),
  useTeamMembers: () => ({ members: state.members, isLoading: false, error: null, missingTable: state.missingTable, refetch }),
  useProject: () => ({
    project: state.detail, stages: state.stages, tasks: state.tasks, team: state.team, expenses: state.expenses,
    customer: state.detail?.customer_id ? { id: 'c1', name: 'مزرعة الفرات', phone: '' } : null, order: state.order,
    isLoading: false, error: null, missingTable: state.missingTable, refetch,
  }),
  useProjectForOrder: () => ({ project: null, refetch }),
  useProjectActions: () => actions,
}))
vi.mock('../../hooks/useProjectProgress', () => ({ useProjectProgress: () => state.progress }))
vi.mock('../../hooks/useSales', () => ({ useSalesActions: () => salesActions }))
vi.mock('../../hooks/useCrm', () => ({
  useCustomers: () => ({ customers: state.customers, isLoading: false, error: null, missingTable: false, refetch }),
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import toast from 'react-hot-toast'
import AdminProjects from './Projects'
import AdminProjectDetail from './ProjectDetail'
import AdminTeam from './Team'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/admin/projects" element={<AdminProjects />} />
        <Route path="/admin/projects/:id" element={<AdminProjectDetail />} />
        <Route path="/admin/team" element={<AdminTeam />} />
      </Routes>
    </MemoryRouter>,
  )
}

const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(name) }))

beforeEach(() => {
  Object.assign(state, {
    projects: [], detail: null, stages: [], tasks: [], team: [], expenses: [], members: [], customers: [], order: null,
    missingTable: false, progress: new Map(),
  })
  vi.clearAllMocks()
})

describe('قائمة المشاريع', () => {
  it('حالة فارغة مع زر إنشاء', () => {
    renderAt('/admin/projects')
    expect(screen.getByText('لا مشاريع بعد')).toBeInTheDocument()
  })

  it('تعرض الرقم والاسم والحالة والتقدّم والمتأخر عن موعده، وتفلتر الفعّالة افتراضياً', () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    state.projects = [
      project(),
      project({ id: 'p2', project_number: 'P-2026-0002', name: 'مشروع متأخر', due_date: addDays(todayISO(), -3), status: 'on_hold', customer_id: null }),
      project({ id: 'p3', project_number: 'P-2026-0003', name: 'مشروع منتهٍ', status: 'completed' }),
    ]
    state.progress = new Map([['p1', { total: 4, done: 1, ratio: 0.25 }]])
    renderAt('/admin/projects')
    expect(screen.getAllByText('منظومة مزرعة الفرات').length).toBeGreaterThan(0)
    expect(screen.getAllByText('مشروع متأخر').length).toBeGreaterThan(0)
    expect(screen.queryByText('مشروع منتهٍ')).toBeNull()                     // «الفعّالة» لا تتضمن المكتمل
    expect(screen.getAllByText(/متأخر 3 يوم|متأخر ٣ يوم/).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('progressbar', { name: 'تقدّم المشروع' })[0]).toHaveAttribute('aria-valuenow', '1')

    fireEvent.change(screen.getByLabelText('حالة المشروع'), { target: { value: 'completed' } })
    expect(screen.getAllByText('مشروع منتهٍ').length).toBeGreaterThan(0)
    expect(screen.queryByText('مشروع متأخر')).toBeNull()
  })

  it('البحث بالعميل', () => {
    state.customers = [{ id: 'c1', name: 'مزرعة الفرات', is_active: true } as Customer]
    state.projects = [project(), project({ id: 'p2', name: 'مشروع آخر', customer_id: null })]
    renderAt('/admin/projects')
    fireEvent.change(screen.getByPlaceholderText(/بحث/), { target: { value: 'الفرات' } })
    expect(screen.queryByText('مشروع آخر')).toBeNull()
  })

  it('الترحيل غير مطبَّق: تنبيه واضح وزر الإنشاء معطّل', () => {
    state.missingTable = true
    renderAt('/admin/projects')
    expect(screen.getByText(/20260711000010_projects\.sql/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /مشروع جديد/ })).toBeDisabled()
  })

  it('إنشاء مشروع: التحقق ثم الإرسال مع المراحل الافتراضية المعدَّلة', async () => {
    renderAt('/admin/projects')
    fireEvent.click(screen.getAllByRole('button', { name: /مشروع جديد/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'مشروع تركيب جديد' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء المشروع' }))
    expect(await within(drawer).findByText('أدخل اسم المشروع')).toBeInTheDocument()
    expect(actions.createProject).not.toHaveBeenCalled()

    fireEvent.change(within(drawer).getByLabelText(/اسم المشروع/), { target: { value: 'منظومة 5kW' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حذف مرحلة معاينة الموقع' }))
    fireEvent.change(within(drawer).getByLabelText('اسم مرحلة جديدة'), { target: { value: 'مرحلة خاصة' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إضافة' }))
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء المشروع' }))
    await waitFor(() => expect(actions.createProject).toHaveBeenCalled())
    const [form, stages] = actions.createProject.mock.calls[0] as unknown as [{ name: string }, string[]]
    expect(form.name).toBe('منظومة 5kW')
    expect(stages).not.toContain('معاينة الموقع')
    expect(stages[stages.length - 1]).toBe('مرحلة خاصة')
  })

  it('عند رفض الخادم تظهر الرسالة ولا يُغلق النموذج', async () => {
    actions.createProject.mockResolvedValueOnce({ error: 'لهذا الطلب مشروع فعّال بالفعل', id: null })
    renderAt('/admin/projects')
    fireEvent.click(screen.getAllByRole('button', { name: /مشروع جديد/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'مشروع تركيب جديد' })
    fireEvent.change(within(drawer).getByLabelText(/اسم المشروع/), { target: { value: 'س' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'إنشاء المشروع' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('لهذا الطلب مشروع فعّال بالفعل'))
    expect(screen.getByRole('dialog', { name: 'مشروع تركيب جديد' })).toBeInTheDocument()
  })
})

describe('صفحة المشروع', () => {
  it('النظرة العامة: التفاصيل والروابط والتقدّم', () => {
    state.detail = project()
    state.stages = [stage({ status: 'done' }), stage({ id: 's2', position: 2, name: 'التوريد' })]
    state.members = [member()]
    state.order = { id: 'o1', order_number: 'S-2026-0007', subtotal: 1, discount_amount: 0, currency: 'SYP', exchange_rate: null, status: 'confirmed', total_amount: 1 }
    renderAt('/admin/projects/p1')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('منظومة مزرعة الفرات')
    expect(screen.getByText('P-2026-0001', { selector: 'span.font-mono' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'مزرعة الفرات' })).toHaveAttribute('href', '/admin/customers/c1')
    expect(screen.getByRole('link', { name: 'S-2026-0007' })).toHaveAttribute('href', '/admin/orders/o1')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    expect(screen.getByText('م. سامر')).toBeInTheDocument()
    expect(screen.getByText('التسليم قبل الشتاء')).toBeInTheDocument()
  })

  it('الانتقالات المعروضة تطابق الحالة (قيد التنفيذ: تعليق، إكمال، إلغاء)', () => {
    state.detail = project({ status: 'in_progress' })
    renderAt('/admin/projects/p1')
    expect(screen.getByRole('button', { name: 'تعليق المشروع' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إكمال المشروع' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إلغاء المشروع' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'بدء التنفيذ' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'حذف' })).toBeNull()        // لا حذف لمشروع قيد التنفيذ
  })

  it('تخطيط: بدء/جدولة/إلغاء، ويظهر الحذف', () => {
    state.detail = project({ status: 'planning' })
    renderAt('/admin/projects/p1')
    expect(screen.getByRole('button', { name: 'بدء التنفيذ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'جدولة المشروع' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument()
  })

  it('بدء التنفيذ يرسل الحالة للخادم بعد التأكيد', async () => {
    state.detail = project({ status: 'planning' })
    renderAt('/admin/projects/p1')
    fireEvent.click(screen.getByRole('button', { name: 'بدء التنفيذ' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('p1', 'in_progress', ''))
  })

  it('الإلغاء يشترط سبباً قبل تفعيل التأكيد ويرسله', async () => {
    state.detail = project()
    renderAt('/admin/projects/p1')
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء المشروع' }))
    const dialog = await screen.findByRole('dialog', { name: 'إلغاء المشروع؟' })
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText(/سبب الإلغاء/), { target: { value: '  تراجع العميل ' } })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    await waitFor(() => expect(actions.setStatus).toHaveBeenCalledWith('p1', 'cancelled', 'تراجع العميل'))
  })

  it('الإكمال: النافذة تعرض معوّقات الإكمال (مراحل ومهام مفتوحة) والخادم هو المرجع', async () => {
    state.detail = project()
    state.stages = [stage({ status: 'done' }), stage({ id: 's2', position: 2, status: 'in_progress' })]
    state.tasks = [task({ status: 'blocked' }), task({ id: 't2', status: 'done' })]
    renderAt('/admin/projects/p1')
    expect(screen.getByText(/للإكمال: 1 مرحلة غير مكتملة و1 مهمة غير منجزة|للإكمال: ١ مرحلة غير مكتملة و١ مهمة غير منجزة/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'إكمال المشروع' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/لن يُقبل الإكمال الآن/)).toBeInTheDocument()
    actions.setStatus.mockResolvedValueOnce({ error: 'لا يُكمَل المشروع قبل اكتمال كل مراحله' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('لا يُكمَل المشروع قبل اكتمال كل مراحله'))
  })

  it('مشروع مكتمل: لا تعديل، وإعادة فتح فقط', () => {
    state.detail = project({ status: 'completed', completed_at: '2026-11-20T00:00:00Z' })
    state.stages = [stage({ status: 'done' })]
    state.tasks = [task({ status: 'done' })]
    renderAt('/admin/projects/p1')
    expect(screen.queryByRole('button', { name: 'تعديل' })).toBeNull()
    expect(screen.getByRole('button', { name: 'إعادة فتح المشروع' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'إكمال المشروع' })).toBeNull()
    openTab('المراحل')
    expect(screen.queryByRole('button', { name: /إضافة مرحلة/ })).toBeNull()
    expect(screen.queryByLabelText(/حالة مرحلة/)).toBeNull()
    openTab('المهام')
    expect(screen.queryByRole('button', { name: /مهمة جديدة/ })).toBeNull()
    openTab('الفريق')
    expect(screen.queryByRole('button', { name: /إضافة عضو/ })).toBeNull()
    openTab('التكاليف')
    expect(screen.getByRole('button', { name: /تسجيل تكلفة/ })).toBeInTheDocument()   // التكلفة المتأخرة مسموحة
  })

  it('مشروع ملغى: يعرض السبب ولا إجراءات حالة', () => {
    state.detail = project({ status: 'cancelled', cancel_reason: 'تراجع العميل' })
    renderAt('/admin/projects/p1')
    expect(screen.getByText('سبب الإلغاء: تراجع العميل')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'بدء التنفيذ' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'إعادة فتح المشروع' })).toBeNull()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument()
  })

  it('مشروع غير موجود', () => {
    renderAt('/admin/projects/zzz')
    expect(screen.getByText('المشروع غير موجود')).toBeInTheDocument()
  })

  it('الحذف يطلب تأكيداً', async () => {
    state.detail = project({ status: 'planning' })
    renderAt('/admin/projects/p1')
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }))
    const dialog = await screen.findByRole('dialog', { name: 'حذف المشروع؟' })
    expect(actions.deleteProject).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(actions.deleteProject).toHaveBeenCalledWith('p1'))
  })
})

describe('المراحل', () => {
  beforeEach(() => {
    state.detail = project()
    state.stages = [stage(), stage({ id: 's2', position: 2, name: 'التوريد' }), stage({ id: 's3', position: 3, name: 'التسليم' })]
  })

  it('أزرار التحريك: الأولى بلا «أعلى» والأخيرة بلا «أسفل»، والضغط يرسل الاتجاه', async () => {
    renderAt('/admin/projects/p1')
    openTab('المراحل')
    expect(screen.getByRole('button', { name: 'تحريك معاينة الموقع للأعلى' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'تحريك التسليم للأسفل' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'تحريك التوريد للأعلى' }))
    await waitFor(() => expect(actions.moveStage).toHaveBeenCalledWith('s2', -1))
    fireEvent.click(screen.getByRole('button', { name: 'تحريك التوريد للأسفل' }))
    await waitFor(() => expect(actions.moveStage).toHaveBeenCalledWith('s2', 1))
  })

  it('تغيير حالة المرحلة يُرسل', async () => {
    renderAt('/admin/projects/p1')
    openTab('المراحل')
    fireEvent.change(screen.getByLabelText('حالة مرحلة التوريد'), { target: { value: 'done' } })
    await waitFor(() => expect(actions.setStageStatus).toHaveBeenCalledWith('s2', 'done'))
    expect(refetch).toHaveBeenCalled()
  })

  it('إضافة مرحلة: الاسم إلزامي ثم يُحفظ بلا position (الخادم يعيّنه)', async () => {
    renderAt('/admin/projects/p1')
    openTab('المراحل')
    fireEvent.click(screen.getByRole('button', { name: /إضافة مرحلة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'مرحلة جديدة' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    expect(await within(dialog).findByText('أدخل اسم المرحلة')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText(/اسم المرحلة/), { target: { value: 'الصيانة الأولى' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveStage).toHaveBeenCalledWith('p1', null, expect.objectContaining({ name: 'الصيانة الأولى' })))
  })

  it('حذف المرحلة يطلب تأكيداً', async () => {
    renderAt('/admin/projects/p1')
    openTab('المراحل')
    fireEvent.click(screen.getByRole('button', { name: 'حذف مرحلة التوريد' }))
    const dialog = await screen.findByRole('dialog', { name: 'حذف المرحلة؟' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(actions.deleteStage).toHaveBeenCalledWith('s2'))
  })

  it('رفض الخادم لتحريك المرحلة يظهر كرسالة', async () => {
    actions.moveStage.mockResolvedValueOnce({ error: 'المشروع مكتمل أو ملغى' })
    renderAt('/admin/projects/p1')
    openTab('المراحل')
    fireEvent.click(screen.getByRole('button', { name: 'تحريك التوريد للأعلى' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('المشروع مكتمل أو ملغى'))
  })
})

describe('المهام والفريق', () => {
  beforeEach(() => {
    state.detail = project()
    state.members = [member(), member({ id: 'm2', full_name: 'خالد الكهربائي', specialty: 'electrician' }), member({ id: 'm3', full_name: 'عضو مؤرشف', is_active: false })]
    state.team = [teamRow('m1', 'مدير المشروع')]
  })

  it('قائمة الإسناد = أعضاء فريق المشروع فقط', async () => {
    renderAt('/admin/projects/p1')
    openTab('المهام')
    fireEvent.click(screen.getByRole('button', { name: /مهمة جديدة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'مهمة جديدة' })
    const assignee = within(dialog).getByLabelText('المسنَد إليه')
    expect(within(assignee).getByText('م. سامر')).toBeInTheDocument()
    expect(within(assignee).queryByText('خالد الكهربائي')).toBeNull()
  })

  it('مهمة جديدة: العنوان إلزامي ثم تُرسل مع المسنَد والمرحلة', async () => {
    state.stages = [stage()]
    renderAt('/admin/projects/p1')
    openTab('المهام')
    fireEvent.click(screen.getByRole('button', { name: /مهمة جديدة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'مهمة جديدة' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    expect(await within(dialog).findByText('أدخل عنوان المهمة')).toBeInTheDocument()
    expect(actions.saveTask).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText(/عنوان المهمة/), { target: { value: 'تركيب الألواح' } })
    fireEvent.change(within(dialog).getByLabelText('المسنَد إليه'), { target: { value: 'm1' } })
    fireEvent.change(within(dialog).getByLabelText('المرحلة'), { target: { value: 's1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveTask).toHaveBeenCalledWith('p1', null,
      expect.objectContaining({ title: 'تركيب الألواح', assignee_id: 'm1', stage_id: 's1' })))
  })

  it('المهام المتأخرة تُميَّز، والمنجزة تُخفى افتراضياً وتظهر بالفلتر', () => {
    state.tasks = [
      task({ title: 'مهمة متأخرة', due_date: addDays(todayISO(), -2) }),
      task({ id: 't2', title: 'مهمة منجزة', status: 'done' }),
    ]
    renderAt('/admin/projects/p1')
    openTab('المهام')
    expect(screen.getByText('مهمة متأخرة')).toBeInTheDocument()
    expect(screen.getByText(/متأخرة منذ/)).toBeInTheDocument()
    expect(screen.queryByText('مهمة منجزة')).toBeNull()
    fireEvent.change(screen.getByLabelText('تصفية المهام'), { target: { value: 'done' } })
    expect(screen.getByText('مهمة منجزة')).toBeInTheDocument()
  })

  it('تغيير حالة المهمة وحذفها بتأكيد', async () => {
    state.tasks = [task()]
    renderAt('/admin/projects/p1')
    openTab('المهام')
    fireEvent.change(screen.getByLabelText('حالة مهمة مد الكابلات'), { target: { value: 'done' } })
    await waitFor(() => expect(actions.setTaskStatus).toHaveBeenCalledWith('t1', 'done'))
    fireEvent.click(screen.getByRole('button', { name: 'حذف مهمة مد الكابلات' }))
    const dialog = await screen.findByRole('dialog', { name: 'حذف المهمة؟' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(actions.deleteTask).toHaveBeenCalledWith('t1'))
  })

  it('الفريق: يعرض الأعضاء وحِملهم، وقائمة الإضافة بلا الموجود ولا المؤرشف', async () => {
    state.tasks = [task({ assignee_id: 'm1' }), task({ id: 't2', assignee_id: 'm1', status: 'done' })]
    renderAt('/admin/projects/p1')
    openTab('الفريق')
    expect(screen.getByText('م. سامر')).toBeInTheDocument()
    expect(screen.getByText(/1 مهمة غير منجزة|١ مهمة غير منجزة/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /إضافة عضو/ }))
    const dialog = await screen.findByRole('dialog', { name: 'إضافة عضو للفريق' })
    const pick = within(dialog).getByLabelText('العضو')
    expect(within(pick).getByText(/خالد الكهربائي/)).toBeInTheDocument()
    expect(within(pick).queryByText(/م\. سامر/)).toBeNull()
    expect(within(pick).queryByText(/عضو مؤرشف/)).toBeNull()
    fireEvent.change(pick, { target: { value: 'm2' } })
    fireEvent.change(within(dialog).getByLabelText(/الدور في المشروع/), { target: { value: 'كهربائي' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إضافة' }))
    await waitFor(() => expect(actions.addProjectMember).toHaveBeenCalledWith('p1', 'm2', 'كهربائي'))
  })

  it('إزالة عضو تطلب تأكيداً وتنبّه أن مهامه تُفرَّغ', async () => {
    renderAt('/admin/projects/p1')
    openTab('الفريق')
    fireEvent.click(screen.getByRole('button', { name: 'إزالة م. سامر من الفريق' }))
    const dialog = await screen.findByRole('dialog', { name: 'إزالة العضو من الفريق؟' })
    expect(within(dialog).getByText(/تُفرَّغ مهامه/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'إزالة' }))
    await waitFor(() => expect(actions.removeProjectMember).toHaveBeenCalledWith('p1', 'm1'))
  })
})

describe('التكاليف', () => {
  const order = { id: 'o1', order_number: 'S-1', subtotal: 100_000_000, discount_amount: 0, currency: 'SYP' as const, exchange_rate: null, status: 'confirmed' as const, total_amount: 100_000_000 }

  it('الإجمالي والميزانية والربح من التكاليف المسجّلة', () => {
    state.detail = project({ budget: 50_000_000 })
    state.order = order
    state.expenses = [expense(), expense({ id: 'e2', description: 'أجور الفريق', category: 'labor', amount: 10_000_000 })]
    renderAt('/admin/projects/p1')
    openTab('التكاليف')
    expect(screen.getByText('إجمالي التكاليف').parentElement).toHaveTextContent(m(40_000_000))
    expect(screen.getByText('الميزانية').parentElement).toHaveTextContent(m(50_000_000))
    expect(screen.getByText('الميزانية').parentElement).toHaveTextContent(/المتبقي/)
    expect(screen.getByText('الربح الإجمالي').parentElement).toHaveTextContent(m(60_000_000))
    expect(screen.getByText('ألواح وكابلات')).toBeInTheDocument()
  })

  it('تجاوز الميزانية يظهر بوضوح', () => {
    state.detail = project({ budget: 20_000_000 })
    state.expenses = [expense()]
    renderAt('/admin/projects/p1')
    openTab('التكاليف')
    expect(screen.getByText(/تجاوز بمقدار/)).toBeInTheDocument()
  })

  it('بلا أمر بيع: لا ربح مختلَق، رسالة توضيح', () => {
    state.detail = project({ order_id: null })
    state.expenses = [expense()]
    renderAt('/admin/projects/p1')
    openTab('التكاليف')
    expect(screen.getByText('يظهر عند ربط المشروع بأمر بيع')).toBeInTheDocument()
  })

  it('تكلفة بعملة الأمر المختلفة وبلا سعر صرف: لا يُحسب الربح', () => {
    state.detail = project({ budget: null })
    state.order = { ...order, currency: 'USD', subtotal: 6000, total_amount: 6000, exchange_rate: null } as typeof order & { currency: 'USD' }
    state.expenses = [expense()]
    renderAt('/admin/projects/p1')
    openTab('التكاليف')
    expect(screen.getByText(/لا يُحسب: تكاليف بعملة مختلفة/)).toBeInTheDocument()
  })

  it('تسجيل تكلفة: التحقق ثم الإرسال مرتبطة بالمشروع وبعملة ميزانيته', async () => {
    state.detail = project({ currency: 'USD', budget: 5000 })
    renderAt('/admin/projects/p1')
    openTab('التكاليف')
    fireEvent.click(screen.getByRole('button', { name: /تسجيل تكلفة/ }))
    const dialog = await screen.findByRole('dialog', { name: 'تسجيل تكلفة' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    expect(await within(dialog).findByText('أدخل وصف المصروف')).toBeInTheDocument()
    expect(salesActions.saveExpense).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText(/الوصف/), { target: { value: 'كابلات' } })
    fireEvent.change(within(dialog).getByLabelText(/^المبلغ/), { target: { value: '300' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(salesActions.saveExpense).toHaveBeenCalledWith(null,
      expect.objectContaining({ project_id: 'p1', currency: 'USD', category: 'materials', description: 'كابلات' })))
  })

  it('حذف تكلفة يطلب تأكيداً', async () => {
    state.detail = project()
    state.expenses = [expense()]
    renderAt('/admin/projects/p1')
    openTab('التكاليف')
    fireEvent.click(screen.getByRole('button', { name: 'حذف تكلفة ألواح وكابلات' }))
    const dialog = await screen.findByRole('dialog', { name: 'حذف التكلفة؟' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(salesActions.deleteExpense).toHaveBeenCalledWith('e1'))
  })
})

describe('فريق العمل', () => {
  it('قائمة الأعضاء النشطين، والمؤرشفون بخيار', () => {
    state.members = [member(), member({ id: 'm3', full_name: 'عضو مؤرشف', is_active: false })]
    renderAt('/admin/team')
    expect(screen.getAllByText('م. سامر').length).toBeGreaterThan(0)
    expect(screen.queryByText('عضو مؤرشف')).toBeNull()
    fireEvent.click(screen.getByLabelText(/إظهار المؤرشفين/))
    expect(screen.getAllByText('عضو مؤرشف').length).toBeGreaterThan(0)
  })

  it('إضافة عضو: الاسم إلزامي ثم يُحفظ', async () => {
    renderAt('/admin/team')
    fireEvent.click(screen.getAllByRole('button', { name: /إضافة عضو/ })[0])
    const drawer = await screen.findByRole('dialog', { name: 'عضو جديد' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حفظ' }))
    expect(await within(drawer).findByText('أدخل اسم العضو')).toBeInTheDocument()
    fireEvent.change(within(drawer).getByLabelText(/الاسم الكامل/), { target: { value: ' خالد ' } })
    fireEvent.change(within(drawer).getByLabelText('الاختصاص'), { target: { value: 'electrician' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(actions.saveTeamMember).toHaveBeenCalledWith(null,
      expect.objectContaining({ full_name: ' خالد ', specialty: 'electrician', is_active: true })))
  })

  it('حذف عضو شارك في مشروع: رسالة الخادم تظهر (يُؤرشف بدلاً من ذلك)', async () => {
    state.members = [member()]
    actions.deleteTeamMember.mockResolvedValueOnce({ error: 'هذا العضو شارك في مشاريع ولا يُحذف. أرشِفه بدلاً من ذلك' })
    renderAt('/admin/team')
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف م. سامر' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'حذف العضو؟' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('هذا العضو شارك في مشاريع ولا يُحذف. أرشِفه بدلاً من ذلك'))
  })

  it('الترحيل غير مطبَّق: تنبيه وزر الإضافة معطّل', () => {
    state.missingTable = true
    renderAt('/admin/team')
    expect(screen.getByText(/20260711000010_projects\.sql/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /إضافة عضو/ })[0]).toBeDisabled()
  })
})
