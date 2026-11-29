// ======================================================
// مشاريع التركيب (المرحلة 7) — منطق خالص بلا React
//
// ⚠️ المرجع الملزِم هو القاعدة (الترحيل 10): الانتقالات المسموحة، شرط الإكمال، تجميد المشروع المنتهي،
// الإسناد لأعضاء الفريق فقط. ما هنا للعرض والتحقق قبل الإرسال وحساب التقدّم والتكلفة.
// التكاليف هي مصاريف المشروع (expenses.project_id) لكل عملة على حدة؛ لا سعر صرف في الكود:
// الربح الإجمالي يُحسب فقط بسعر الصرف المثبَّت في أمر البيع نفسه.
// ======================================================

import { convertAmount, parseDecimal, roundHalfAway, currencyScale } from './quotes'
import type { BadgeTone } from './status'
import type {
  Expense, Order, Project, ProjectMember, ProjectStage, ProjectStatus, ProjectSystemType, ProjectTask, QuoteCurrency,
  StageStatus, TaskPriority, TaskStatus, TeamMember, TeamSpecialty,
} from '../types'

// ------------------------------------------------------
// التسميات والألوان (مصدر واحد)
// ------------------------------------------------------
export const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; tone: BadgeTone }> = {
  planning:    { label: 'تخطيط',        tone: 'neutral' },
  scheduled:   { label: 'مجدول',        tone: 'info' },
  in_progress: { label: 'قيد التنفيذ',  tone: 'primary' },
  on_hold:     { label: 'معلّق',        tone: 'warning' },
  completed:   { label: 'مكتمل',        tone: 'success' },
  cancelled:   { label: 'ملغى',         tone: 'danger' },
}
export const PROJECT_STATUS_LIST = Object.keys(PROJECT_STATUS_META) as ProjectStatus[]

export const SYSTEM_TYPE_LABELS: Record<ProjectSystemType, string> = {
  off_grid: 'مستقلة (Off-Grid)',
  hybrid: 'هجينة (Hybrid)',
  on_grid: 'مربوطة بالشبكة (On-Grid)',
  other: 'أخرى',
}
export const SYSTEM_TYPE_LIST = Object.keys(SYSTEM_TYPE_LABELS) as ProjectSystemType[]

export const STAGE_STATUS_META: Record<StageStatus, { label: string; tone: BadgeTone }> = {
  pending:     { label: 'لم تبدأ',     tone: 'neutral' },
  in_progress: { label: 'جارية',       tone: 'primary' },
  done:        { label: 'مكتملة',      tone: 'success' },
}
export const STAGE_STATUS_LIST = Object.keys(STAGE_STATUS_META) as StageStatus[]

export const TASK_STATUS_META: Record<TaskStatus, { label: string; tone: BadgeTone }> = {
  todo:    { label: 'للتنفيذ',  tone: 'neutral' },
  doing:   { label: 'قيد العمل', tone: 'primary' },
  blocked: { label: 'متوقفة',   tone: 'danger' },
  done:    { label: 'منجزة',    tone: 'success' },
}
export const TASK_STATUS_LIST = Object.keys(TASK_STATUS_META) as TaskStatus[]

export const TASK_PRIORITY_META: Record<TaskPriority, { label: string; tone: BadgeTone }> = {
  low:    { label: 'منخفضة', tone: 'neutral' },
  normal: { label: 'عادية',  tone: 'info' },
  high:   { label: 'عالية',  tone: 'warning' },
  urgent: { label: 'عاجلة',  tone: 'danger' },
}
export const TASK_PRIORITY_LIST = Object.keys(TASK_PRIORITY_META) as TaskPriority[]

export const SPECIALTY_LABELS: Record<TeamSpecialty, string> = {
  engineer: 'مهندس',
  electrician: 'كهربائي',
  technician: 'فني',
  installer: 'عامل تركيب',
  supervisor: 'مشرف موقع',
  driver: 'سائق',
  other: 'أخرى',
}
export const SPECIALTY_LIST = Object.keys(SPECIALTY_LABELS) as TeamSpecialty[]

/** مراحل افتراضية مقترحة لتركيب منظومة شمسية (قابلة للتعديل عند الإنشاء؛ ليست قيداً في القاعدة) */
export const DEFAULT_STAGE_NAMES = [
  'معاينة الموقع',
  'التوريد وتجهيز المواد',
  'تركيب الهياكل والألواح',
  'التمديدات الكهربائية',
  'تركيب المحوّل والبطاريات',
  'الفحص والتشغيل التجريبي',
  'التسليم وتدريب العميل',
]

// ------------------------------------------------------
// انتقالات الحالة (مطابقة لـ set_project_status)
// ------------------------------------------------------
export function allowedProjectTransitions(status: ProjectStatus): ProjectStatus[] {
  switch (status) {
    case 'planning': return ['scheduled', 'in_progress', 'cancelled']
    case 'scheduled': return ['planning', 'in_progress', 'on_hold', 'cancelled']
    case 'in_progress': return ['on_hold', 'completed', 'cancelled']
    case 'on_hold': return ['in_progress', 'cancelled']
    case 'completed': return ['in_progress']
    default: return []
  }
}

/** مشروع مكتمل أو ملغى: المراحل والمهام والفريق مجمَّدة (تفرضه القاعدة) */
export const isProjectClosed = (status: ProjectStatus): boolean => status === 'completed' || status === 'cancelled'

/** الحذف مسموح للتخطيط والملغى فقط (سياسة RLS) */
export const canDeleteProject = (status: ProjectStatus): boolean => status === 'planning' || status === 'cancelled'

export const ACTIVE_STATUSES: ProjectStatus[] = ['planning', 'scheduled', 'in_progress', 'on_hold']

// ------------------------------------------------------
// التقدّم: نسبة المراحل المكتملة (لا أوزان مخترَعة)
// ------------------------------------------------------
export interface ProjectProgress {
  total: number
  done: number
  /** كسر 0..1؛ 0 إن لم توجد مراحل */
  ratio: number
}

export function stageProgress(stages: Pick<ProjectStage, 'status'>[]): ProjectProgress {
  const total = stages.length
  const done = stages.filter(s => s.status === 'done').length
  return { total, done, ratio: total === 0 ? 0 : done / total }
}

/** ما يمنع الإكمال الآن (للعرض قبل أن يرفضه الخادم) */
export function completionBlockers(
  stages: Pick<ProjectStage, 'status'>[], tasks: Pick<ProjectTask, 'status'>[],
): { openStages: number; openTasks: number } {
  return {
    openStages: stages.filter(s => s.status !== 'done').length,
    openTasks: tasks.filter(t => t.status !== 'done').length,
  }
}

// ------------------------------------------------------
// المواعيد
// ------------------------------------------------------
/** عدد الأيام (موجب = متأخر) بين تاريخ ISO واليوم؛ null بلا تاريخ */
export function daysLate(due: string | null, today: string): number | null {
  if (!due) return null
  const a = Date.parse(`${due}T00:00:00Z`)
  const b = Date.parse(`${today}T00:00:00Z`)
  return Math.round((b - a) / 86_400_000)
}

export function isProjectOverdue(p: Pick<Project, 'status' | 'due_date'>, today: string): boolean {
  if (!p.due_date || !ACTIVE_STATUSES.includes(p.status)) return false
  return p.due_date < today
}

export function isTaskOverdue(t: Pick<ProjectTask, 'status' | 'due_date'>, today: string): boolean {
  return t.status !== 'done' && Boolean(t.due_date) && (t.due_date as string) < today
}

// ------------------------------------------------------
// الفريق
// ------------------------------------------------------
export function memberName(members: Pick<TeamMember, 'id' | 'full_name'>[], id: string | null): string {
  if (!id) return 'غير مسند'
  return members.find(m => m.id === id)?.full_name ?? 'غير معروف'
}

/** أعضاء يمكن إسناد المهام إليهم = أعضاء فريق المشروع نفسه */
export function assignableMembers(
  members: TeamMember[], projectMembers: Pick<ProjectMember, 'member_id'>[],
): TeamMember[] {
  const ids = new Set(projectMembers.map(m => m.member_id))
  return members.filter(m => ids.has(m.id))
}

/** نشطون ليسوا بعد في فريق المشروع (لقائمة الإضافة) */
export function addableMembers(
  members: TeamMember[], projectMembers: Pick<ProjectMember, 'member_id'>[],
): TeamMember[] {
  const ids = new Set(projectMembers.map(m => m.member_id))
  return members.filter(m => m.is_active && !ids.has(m.id))
}

/** مهام كل عضو غير المنجزة (لعرض الحِمل) */
export function openTasksByMember(tasks: Pick<ProjectTask, 'assignee_id' | 'status'>[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of tasks) {
    if (t.assignee_id && t.status !== 'done') map.set(t.assignee_id, (map.get(t.assignee_id) ?? 0) + 1)
  }
  return map
}

export function sortTasks<T extends Pick<ProjectTask, 'status' | 'priority' | 'due_date'>>(tasks: T[]): T[] {
  const prio: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 }
  return [...tasks].sort((a, b) => {
    const done = Number(a.status === 'done') - Number(b.status === 'done')
    if (done) return done
    const p = prio[a.priority] - prio[b.priority]
    if (p) return p
    return (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31')
  })
}

// ------------------------------------------------------
// التكاليف والربحية — لكل عملة على حدة
// ------------------------------------------------------
export type ByCurrency = Partial<Record<QuoteCurrency, number>>

const addTo = (map: ByCurrency, currency: QuoteCurrency, value: number) => {
  map[currency] = roundHalfAway((map[currency] ?? 0) + value, 2)
}

export interface ProjectCostSummary {
  /** مجموع مصاريف المشروع لكل عملة */
  costs: ByCurrency
  /** مصاريف المشروع حسب الفئة والعملة، الأكبر أولاً */
  byCategory: Array<{ category: Expense['category']; currency: QuoteCurrency; total: number }>
  count: number
  /** الميزانية والمصروف بنفس عملتها (null إن لم تُحدَّد ميزانية) */
  budget: { amount: number; currency: QuoteCurrency; spent: number; remaining: number; overBudget: boolean } | null
  /**
   * الربح الإجمالي بعملة أمر البيع: قيمة الأمر (قبل الضريبة) − تكاليف المشروع.
   * يُحوَّل ما كان بعملة أخرى بسعر الصرف المثبَّت في الأمر فقط؛ بلا سعر مثبَّت ⇒ null (لا اختلاق).
   */
  margin: { amount: number; currency: QuoteCurrency; revenue: number; cost: number } | null
}

export function summarizeProjectCosts(
  project: Pick<Project, 'budget' | 'currency'>,
  expenses: Pick<Expense, 'amount' | 'currency' | 'category'>[],
  order?: Pick<Order, 'subtotal' | 'discount_amount' | 'currency' | 'exchange_rate' | 'status'> | null,
): ProjectCostSummary {
  const costs: ByCurrency = {}
  const byCat = new Map<string, { category: Expense['category']; currency: QuoteCurrency; total: number }>()
  for (const e of expenses) {
    addTo(costs, e.currency, e.amount)
    const key = `${e.category}|${e.currency}`
    const row = byCat.get(key) ?? { category: e.category, currency: e.currency, total: 0 }
    row.total = roundHalfAway(row.total + e.amount, 2)
    byCat.set(key, row)
  }

  let budget: ProjectCostSummary['budget'] = null
  if (project.budget !== null && project.budget !== undefined) {
    const spent = costs[project.currency] ?? 0
    budget = {
      amount: project.budget, currency: project.currency, spent,
      remaining: roundHalfAway(project.budget - spent, 2), overBudget: spent > project.budget,
    }
  }

  let margin: ProjectCostSummary['margin'] = null
  if (order && order.status !== 'cancelled') {
    const target = order.currency ?? 'SYP'
    const revenue = (order.subtotal ?? 0) - (order.discount_amount ?? 0)
    let cost = 0
    let convertible = true
    for (const c of ['SYP', 'USD'] as const) {
      const v = costs[c]
      if (!v) continue
      if (c === target) cost += v
      else if (order.exchange_rate) cost += convertAmount(v, c, target, order.exchange_rate)
      else convertible = false
    }
    if (convertible && revenue > 0) {
      const scale = currencyScale(target)
      margin = {
        revenue: roundHalfAway(revenue, scale), cost: roundHalfAway(cost, scale),
        amount: roundHalfAway(revenue - cost, scale), currency: target,
      }
    }
  }

  return { costs, byCategory: [...byCat.values()].sort((a, b) => b.total - a.total), count: expenses.length, budget, margin }
}

// ------------------------------------------------------
// النماذج والتحقق
// ------------------------------------------------------
export interface ProjectForm {
  name: string
  customer_id: string
  order_id: string
  manager_id: string
  system_type: ProjectSystemType
  capacity_kw: string
  governorate: string
  address: string
  start_date: string
  due_date: string
  budget: string
  currency: QuoteCurrency
  notes: string
}

export const EMPTY_PROJECT_FORM: ProjectForm = {
  name: '', customer_id: '', order_id: '', manager_id: '', system_type: 'hybrid', capacity_kw: '', governorate: '',
  address: '', start_date: '', due_date: '', budget: '', currency: 'SYP', notes: '',
}

export function projectToForm(p: Project): ProjectForm {
  return {
    name: p.name, customer_id: p.customer_id ?? '', order_id: p.order_id ?? '', manager_id: p.manager_id ?? '',
    system_type: p.system_type, capacity_kw: p.capacity_kw === null ? '' : String(p.capacity_kw),
    governorate: p.governorate, address: p.address, start_date: p.start_date ?? '', due_date: p.due_date ?? '',
    budget: p.budget === null ? '' : String(p.budget), currency: p.currency, notes: p.notes,
  }
}

export type ProjectErrors = Partial<Record<'name' | 'capacity_kw' | 'budget' | 'due_date', string>>

export function validateProject(form: ProjectForm): ProjectErrors {
  const errors: ProjectErrors = {}
  if (!form.name.trim()) errors.name = 'أدخل اسم المشروع'
  if (form.capacity_kw.trim()) {
    const kw = parseDecimal(form.capacity_kw)
    if (!Number.isFinite(kw) || kw <= 0) errors.capacity_kw = 'أدخل سعة أكبر من صفر'
  }
  if (form.budget.trim()) {
    const b = parseDecimal(form.budget)
    if (!Number.isFinite(b) || b < 0) errors.budget = 'أدخل ميزانية صالحة'
  }
  if (form.start_date && form.due_date && form.due_date < form.start_date) {
    errors.due_date = 'موعد التسليم قبل موعد البدء'
  }
  return errors
}

const numOrNull = (raw: string): number | null => (raw.trim() ? parseDecimal(raw) : null)

/** حمولة create_project (الاسم والمراحل فقط ضرورية؛ الباقي اختياري) */
export function createProjectPayload(form: ProjectForm, stages: string[]) {
  return {
    name: form.name.trim(),
    customer_id: form.customer_id || null,
    order_id: form.order_id || null,
    manager_id: form.manager_id || null,
    system_type: form.system_type,
    capacity_kw: numOrNull(form.capacity_kw),
    governorate: form.governorate,
    address: form.address.trim(),
    start_date: form.start_date || null,
    due_date: form.due_date || null,
    budget: numOrNull(form.budget),
    currency: form.currency,
    notes: form.notes.trim(),
    stages: stages.map(s => s.trim()).filter(Boolean),
  }
}

/** الحقول القابلة للتعديل مباشرة (الحالة والرقم وأمر البيع لا تُعدَّل من هنا: الخادم يرفضها) */
export function updateProjectPayload(form: ProjectForm) {
  const { name, customer_id, manager_id, system_type, capacity_kw, governorate, address, start_date, due_date, budget, currency, notes } =
    createProjectPayload(form, [])
  return { name, customer_id, manager_id, system_type, capacity_kw, governorate, address, start_date, due_date, budget, currency, notes }
}

export interface TaskForm {
  title: string
  notes: string
  stage_id: string
  assignee_id: string
  priority: TaskPriority
  status: TaskStatus
  due_date: string
}

export const EMPTY_TASK_FORM: TaskForm = {
  title: '', notes: '', stage_id: '', assignee_id: '', priority: 'normal', status: 'todo', due_date: '',
}

export function taskToForm(t: ProjectTask): TaskForm {
  return {
    title: t.title, notes: t.notes, stage_id: t.stage_id ?? '', assignee_id: t.assignee_id ?? '',
    priority: t.priority, status: t.status, due_date: t.due_date ?? '',
  }
}

export type TaskErrors = Partial<Record<'title', string>>
export const validateTask = (f: TaskForm): TaskErrors => (f.title.trim() ? {} : { title: 'أدخل عنوان المهمة' })

export function taskPayload(f: TaskForm) {
  return {
    title: f.title.trim(), notes: f.notes.trim(), stage_id: f.stage_id || null, assignee_id: f.assignee_id || null,
    priority: f.priority, status: f.status, due_date: f.due_date || null,
  }
}

export interface MemberForm { full_name: string; phone: string; specialty: TeamSpecialty; notes: string; is_active: boolean }
export const EMPTY_MEMBER_FORM: MemberForm = { full_name: '', phone: '', specialty: 'technician', notes: '', is_active: true }
export const memberToForm = (m: TeamMember): MemberForm => ({
  full_name: m.full_name, phone: m.phone, specialty: m.specialty, notes: m.notes, is_active: m.is_active,
})
export type MemberErrors = Partial<Record<'full_name', string>>
export const validateMember = (f: MemberForm): MemberErrors => (f.full_name.trim() ? {} : { full_name: 'أدخل اسم العضو' })
export const memberPayload = (f: MemberForm) => ({
  full_name: f.full_name.trim(), phone: f.phone.trim(), specialty: f.specialty, notes: f.notes.trim(), is_active: f.is_active,
})

export interface StageForm { name: string; status: StageStatus; planned_start: string; planned_end: string }
export const EMPTY_STAGE_FORM: StageForm = { name: '', status: 'pending', planned_start: '', planned_end: '' }
export type StageErrors = Partial<Record<'name' | 'planned_end', string>>
export function validateStage(f: StageForm): StageErrors {
  const e: StageErrors = {}
  if (!f.name.trim()) e.name = 'أدخل اسم المرحلة'
  if (f.planned_start && f.planned_end && f.planned_end < f.planned_start) e.planned_end = 'نهاية المرحلة قبل بدايتها'
  return e
}
export const stagePayload = (f: StageForm) => ({
  name: f.name.trim(), status: f.status, planned_start: f.planned_start || null, planned_end: f.planned_end || null,
})

export const hasErrors = (e: object) => Object.keys(e).length > 0

// ------------------------------------------------------
// البحث
// ------------------------------------------------------
export function projectSearchText(p: Project, customerName = ''): string {
  return [p.project_number, p.name, customerName, p.address, SYSTEM_TYPE_LABELS[p.system_type]].join(' ')
}

// ------------------------------------------------------
// أخطاء القاعدة بالعربية
// ------------------------------------------------------
export function projectErrorMessage(raw: string | null | undefined): string {
  const m = raw ?? ''
  if (/INVALID_TRANSITION/.test(m)) return 'هذا الانتقال غير مسموح لحالة المشروع الحالية'
  if (/STAGES_INCOMPLETE/.test(m)) return 'لا يُكمَل المشروع قبل اكتمال كل مراحله'
  if (/OPEN_TASKS/.test(m)) return 'لا يُكمَل المشروع وفيه مهام غير منجزة'
  if (/CANCEL_REASON_REQUIRED/.test(m)) return 'اذكر سبب إلغاء المشروع'
  if (/PROJECT_CLOSED/.test(m)) return 'المشروع مكتمل أو ملغى. أعد فتحه أولاً لتعديل مراحله ومهامه وفريقه'
  if (/ASSIGNEE_NOT_IN_TEAM/.test(m)) return 'أضف العضو إلى فريق المشروع قبل إسناد مهمة إليه'
  if (/ORDER_ALREADY_HAS_PROJECT/.test(m)) return 'لهذا الطلب مشروع فعّال بالفعل'
  if (/ORDER_CANCELLED/.test(m)) return 'الطلب ملغى ولا يُنشأ له مشروع'
  if (/ORDER_NOT_FOUND/.test(m)) return 'الطلب غير موجود'
  if (/CUSTOMER_NOT_FOUND/.test(m)) return 'العميل غير موجود'
  if (/MEMBER_NOT_FOUND/.test(m)) return 'عضو الفريق غير موجود'
  if (/PROJECT_NOT_FOUND/.test(m)) return 'المشروع غير موجود'
  if (/STAGE_NOT_FOUND/.test(m)) return 'المرحلة غير موجودة'
  if (/NAME_REQUIRED/.test(m)) return 'أدخل اسم المشروع'
  if (/TOO_MANY_STAGES/.test(m)) return 'الحد الأقصى ٣٠ مرحلة للمشروع'
  if (/FIELD_TOO_LONG/.test(m)) return 'أحد الحقول أطول من المسموح'
  if (/project_members_pkey/.test(m)) return 'العضو في فريق المشروع بالفعل'
  if (/project_members_member_fk|tickets_assignee_fk|RESTRICT setting/.test(m)) return 'هذا العضو مرتبط بمشاريع أو تذاكر صيانة ولا يُحذف. أرشِفه بدلاً من ذلك'
  if (/projects_dates_order/.test(m)) return 'موعد التسليم قبل موعد البدء'
  if (/project_stages_dates_order/.test(m)) return 'نهاية المرحلة قبل بدايتها'
  if (/projects_budget_valid/.test(m)) return 'الميزانية غير صالحة'
  if (/projects_capacity_positive/.test(m)) return 'السعة يجب أن تكون أكبر من صفر'
  if (/NOT_AUTHENTICATED/.test(m)) return 'يجب تسجيل الدخول أولاً'
  if (/NOT_AUTHORIZED|row-level security|permission denied/i.test(m)) return 'لا تملك صلاحية تنفيذ هذا الإجراء'
  if (!m) return 'تعذّر تنفيذ العملية'
  return m
}
