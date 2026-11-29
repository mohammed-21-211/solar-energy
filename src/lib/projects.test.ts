import { describe, expect, it } from 'vitest'
import {
  EMPTY_PROJECT_FORM, EMPTY_TASK_FORM, DEFAULT_STAGE_NAMES, addableMembers, allowedProjectTransitions, assignableMembers,
  canDeleteProject, completionBlockers, createProjectPayload, daysLate, isProjectClosed, isProjectOverdue, isTaskOverdue,
  openTasksByMember, projectErrorMessage, projectToForm, sortTasks, stageProgress, summarizeProjectCosts, taskPayload,
  updateProjectPayload, validateProject, validateStage, validateTask,
} from './projects'
import type { Project, TeamMember } from '../types'

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', organization_id: 'o', project_number: 'P-2026-0001', name: 'تركيب', customer_id: null, order_id: null,
  manager_id: null, system_type: 'hybrid', capacity_kw: 10, governorate: 'aleppo', address: '', status: 'in_progress',
  start_date: null, due_date: null, completed_at: null, budget: null, currency: 'SYP', cancel_reason: '', notes: '',
  created_at: '', updated_at: '', ...over,
})
const member = (id: string, active = true): TeamMember => ({
  id, organization_id: 'o', full_name: `عضو ${id}`, phone: '', specialty: 'technician', notes: '', is_active: active,
  created_at: '', updated_at: '',
})

describe('انتقالات الحالة (مطابقة لدالة القاعدة)', () => {
  it('كل حالة وما تسمح به', () => {
    expect(allowedProjectTransitions('planning')).toEqual(['scheduled', 'in_progress', 'cancelled'])
    expect(allowedProjectTransitions('scheduled')).toEqual(['planning', 'in_progress', 'on_hold', 'cancelled'])
    expect(allowedProjectTransitions('in_progress')).toEqual(['on_hold', 'completed', 'cancelled'])
    expect(allowedProjectTransitions('on_hold')).toEqual(['in_progress', 'cancelled'])
    expect(allowedProjectTransitions('completed')).toEqual(['in_progress'])
    expect(allowedProjectTransitions('cancelled')).toEqual([])
  })
  it('لا إكمال إلا من «قيد التنفيذ»', () => {
    for (const s of ['planning', 'scheduled', 'on_hold', 'completed', 'cancelled'] as const) {
      expect(allowedProjectTransitions(s)).not.toContain('completed')
    }
  })
  it('التجميد والحذف', () => {
    expect(isProjectClosed('completed')).toBe(true)
    expect(isProjectClosed('cancelled')).toBe(true)
    expect(isProjectClosed('on_hold')).toBe(false)
    expect(canDeleteProject('planning')).toBe(true)
    expect(canDeleteProject('cancelled')).toBe(true)
    expect(canDeleteProject('in_progress')).toBe(false)
    expect(canDeleteProject('completed')).toBe(false)
  })
})

describe('التقدّم', () => {
  it('نسبة المراحل المكتملة؛ بلا مراحل = صفر بلا قسمة على صفر', () => {
    expect(stageProgress([])).toEqual({ total: 0, done: 0, ratio: 0 })
    expect(stageProgress([{ status: 'done' }, { status: 'in_progress' }, { status: 'pending' }, { status: 'done' }]))
      .toEqual({ total: 4, done: 2, ratio: 0.5 })
  })
  it('معوّقات الإكمال', () => {
    expect(completionBlockers([{ status: 'done' }, { status: 'pending' }], [{ status: 'blocked' }, { status: 'done' }]))
      .toEqual({ openStages: 1, openTasks: 1 })
    expect(completionBlockers([], [])).toEqual({ openStages: 0, openTasks: 0 })
  })
})

describe('المواعيد', () => {
  it('daysLate: موجب متأخر، سالب باقٍ، صفر اليوم، null بلا تاريخ', () => {
    expect(daysLate('2026-11-20', '2026-11-29')).toBe(9)
    expect(daysLate('2026-12-05', '2026-11-29')).toBe(-6)
    expect(daysLate('2026-11-29', '2026-11-29')).toBe(0)
    expect(daysLate(null, '2026-11-29')).toBeNull()
  })
  it('تأخر المشروع: فقط للفعّال وبعد الموعد (لا مكتمل ولا ملغى)', () => {
    const today = '2026-11-29'
    expect(isProjectOverdue(project({ due_date: '2026-11-28' }), today)).toBe(true)
    expect(isProjectOverdue(project({ due_date: '2026-11-29' }), today)).toBe(false)
    expect(isProjectOverdue(project({ due_date: '2026-11-01', status: 'completed' }), today)).toBe(false)
    expect(isProjectOverdue(project({ due_date: '2026-11-01', status: 'cancelled' }), today)).toBe(false)
    expect(isProjectOverdue(project({ due_date: '2026-11-01', status: 'on_hold' }), today)).toBe(true)
    expect(isProjectOverdue(project({ due_date: null }), today)).toBe(false)
  })
  it('تأخر المهمة: غير المنجزة بعد موعدها', () => {
    expect(isTaskOverdue({ status: 'todo', due_date: '2026-11-01' }, '2026-11-29')).toBe(true)
    expect(isTaskOverdue({ status: 'done', due_date: '2026-11-01' }, '2026-11-29')).toBe(false)
    expect(isTaskOverdue({ status: 'doing', due_date: null }, '2026-11-29')).toBe(false)
  })
})

describe('الفريق والمهام', () => {
  const all = [member('a'), member('b'), member('c', false)]
  it('المسند إليهم = فريق المشروع؛ القابلون للإضافة = النشطون خارجه', () => {
    expect(assignableMembers(all, [{ member_id: 'a' }, { member_id: 'c' }]).map(m => m.id)).toEqual(['a', 'c'])
    expect(addableMembers(all, [{ member_id: 'a' }]).map(m => m.id)).toEqual(['b'])
  })
  it('حِمل العضو: غير المنجزة فقط', () => {
    const load = openTasksByMember([
      { assignee_id: 'a', status: 'todo' }, { assignee_id: 'a', status: 'done' }, { assignee_id: 'a', status: 'blocked' },
      { assignee_id: null, status: 'todo' }, { assignee_id: 'b', status: 'doing' },
    ])
    expect(load.get('a')).toBe(2)
    expect(load.get('b')).toBe(1)
    expect(load.size).toBe(2)
  })
  it('الترتيب: المنجزة أخيراً، ثم الأولوية، ثم الموعد الأقرب (بلا موعد أخيراً)', () => {
    const t = (id: string, status: 'todo' | 'done', priority: 'low' | 'normal' | 'high' | 'urgent', due: string | null) =>
      ({ id, status, priority, due_date: due })
    const sorted = sortTasks([
      t('done-urgent', 'done', 'urgent', '2026-01-01'), t('low', 'todo', 'low', '2026-01-01'),
      t('normal-late', 'todo', 'normal', '2026-12-01'), t('normal-early', 'todo', 'normal', '2026-11-30'),
      t('normal-none', 'todo', 'normal', null), t('urgent', 'todo', 'urgent', null),
    ])
    expect(sorted.map(x => x.id)).toEqual(['urgent', 'normal-early', 'normal-late', 'normal-none', 'low', 'done-urgent'])
  })
})

describe('تكاليف المشروع وربحيته (لكل عملة، بلا سعر صرف مخترَع)', () => {
  const exp = (amount: number, currency: 'SYP' | 'USD', category: 'materials' | 'labor' | 'transport' = 'materials') =>
    ({ amount, currency, category })

  it('مجاميع لكل عملة وحسب الفئة؛ بلا مصاريف = فارغ', () => {
    expect(summarizeProjectCosts(project(), []).costs).toEqual({})
    const s = summarizeProjectCosts(project(), [exp(1_000_000, 'SYP'), exp(500_000, 'SYP', 'labor'), exp(40, 'USD', 'transport'), exp(200_000, 'SYP')])
    expect(s.costs).toEqual({ SYP: 1_700_000, USD: 40 })
    expect(s.count).toBe(4)
    expect(s.byCategory[0]).toEqual({ category: 'materials', currency: 'SYP', total: 1_200_000 })
  })

  it('الميزانية: المصروف بعملتها فقط والتجاوز', () => {
    const p = project({ budget: 1_500_000, currency: 'SYP' })
    const ok = summarizeProjectCosts(p, [exp(1_000_000, 'SYP'), exp(999, 'USD')])
    expect(ok.budget).toEqual({ amount: 1_500_000, currency: 'SYP', spent: 1_000_000, remaining: 500_000, overBudget: false })
    const over = summarizeProjectCosts(p, [exp(1_600_000, 'SYP')])
    expect(over.budget).toMatchObject({ remaining: -100_000, overBudget: true })
    expect(summarizeProjectCosts(project({ budget: null }), [exp(1, 'SYP')]).budget).toBeNull()
    expect(summarizeProjectCosts(project({ budget: 0 }), [exp(1, 'SYP')]).budget).toMatchObject({ overBudget: true })
  })

  it('الهامش: قيمة الأمر قبل الضريبة − التكاليف بنفس العملة', () => {
    const order = { subtotal: 10_000_000, discount_amount: 1_000_000, currency: 'SYP' as const, exchange_rate: null, status: 'confirmed' as const }
    const s = summarizeProjectCosts(project(), [exp(6_000_000, 'SYP')], order)
    expect(s.margin).toEqual({ revenue: 9_000_000, cost: 6_000_000, amount: 3_000_000, currency: 'SYP' })
  })

  it('هامش بعملة مختلفة: يُحوَّل بسعر صرف الأمر المثبَّت فقط، وبدونه null', () => {
    const usdOrder = { subtotal: 6000, discount_amount: 0, currency: 'USD' as const, exchange_rate: 15000, status: 'confirmed' as const }
    const s = summarizeProjectCosts(project(), [exp(30_000_000, 'SYP'), exp(1000, 'USD')], usdOrder)
    expect(s.margin).toEqual({ revenue: 6000, cost: 3000, amount: 3000, currency: 'USD' })
    const noRate = { ...usdOrder, exchange_rate: null }
    expect(summarizeProjectCosts(project(), [exp(30_000_000, 'SYP')], noRate).margin).toBeNull()
    // بلا تكاليف بعملة أخرى لا حاجة لسعر صرف
    expect(summarizeProjectCosts(project(), [exp(1000, 'USD')], noRate).margin).toMatchObject({ amount: 5000 })
  })

  it('لا هامش لأمر ملغى أو بلا أمر أو بقيمة صفر', () => {
    const cancelled = { subtotal: 100, discount_amount: 0, currency: 'SYP' as const, exchange_rate: null, status: 'cancelled' as const }
    expect(summarizeProjectCosts(project(), [], cancelled).margin).toBeNull()
    expect(summarizeProjectCosts(project(), [], null).margin).toBeNull()
    expect(summarizeProjectCosts(project(), [], { ...cancelled, status: 'confirmed', subtotal: 0 }).margin).toBeNull()
  })

  it('الهامش السالب يُعرض كما هو (خسارة)', () => {
    const order = { subtotal: 1_000_000, discount_amount: 0, currency: 'SYP' as const, exchange_rate: null, status: 'confirmed' as const }
    expect(summarizeProjectCosts(project(), [exp(1_250_000, 'SYP')], order).margin?.amount).toBe(-250_000)
  })
})

describe('النماذج والتحقق', () => {
  it('المشروع: الاسم إلزامي والأرقام والتواريخ', () => {
    expect(validateProject({ ...EMPTY_PROJECT_FORM, name: '  ' }).name).toBeDefined()
    expect(validateProject({ ...EMPTY_PROJECT_FORM, name: 'س', capacity_kw: '0' }).capacity_kw).toBeDefined()
    expect(validateProject({ ...EMPTY_PROJECT_FORM, name: 'س', capacity_kw: 'abc' }).capacity_kw).toBeDefined()
    expect(validateProject({ ...EMPTY_PROJECT_FORM, name: 'س', budget: '-5' }).budget).toBeDefined()
    expect(validateProject({ ...EMPTY_PROJECT_FORM, name: 'س', start_date: '2026-12-10', due_date: '2026-12-01' }).due_date).toBeDefined()
    expect(validateProject({ ...EMPTY_PROJECT_FORM, name: 'س', capacity_kw: '٥٫٥', budget: '٠', start_date: '2026-12-01', due_date: '2026-12-01' })).toEqual({})
  })

  it('حمولة الإنشاء: أرقام لاتينية، روابط فارغة null، مراحل مشذَّبة', () => {
    const payload = createProjectPayload(
      { ...EMPTY_PROJECT_FORM, name: ' مشروع ', capacity_kw: '٥٫٥', budget: '١٠٠٠', currency: 'USD' }, [' معاينة ', '', 'تركيب'])
    expect(payload).toMatchObject({
      name: 'مشروع', customer_id: null, order_id: null, manager_id: null, capacity_kw: 5.5, budget: 1000, currency: 'USD',
      start_date: null, due_date: null, stages: ['معاينة', 'تركيب'],
    })
  })

  it('حمولة التعديل لا تتضمن الحالة ولا الرقم ولا أمر البيع ولا المراحل (الخادم يرفضها)', () => {
    const payload = updateProjectPayload({ ...EMPTY_PROJECT_FORM, name: 'س', order_id: 'o1' })
    for (const k of ['status', 'project_number', 'order_id', 'stages', 'organization_id', 'completed_at', 'cancel_reason']) {
      expect(k in payload).toBe(false)
    }
    expect(payload.name).toBe('س')
  })

  it('projectToForm ثم الحمولة يحفظان القيم', () => {
    const f = projectToForm(project({ capacity_kw: 12.5, budget: 0, due_date: '2026-12-01', customer_id: 'c1' }))
    expect(f).toMatchObject({ capacity_kw: '12.5', budget: '0', due_date: '2026-12-01', customer_id: 'c1' })
    expect(updateProjectPayload(f)).toMatchObject({ capacity_kw: 12.5, budget: 0, customer_id: 'c1' })
  })

  it('المهمة والمرحلة', () => {
    expect(validateTask({ ...EMPTY_TASK_FORM, title: ' ' }).title).toBeDefined()
    expect(validateTask({ ...EMPTY_TASK_FORM, title: 'س' })).toEqual({})
    expect(taskPayload({ ...EMPTY_TASK_FORM, title: ' مهمة ' })).toMatchObject({ title: 'مهمة', stage_id: null, assignee_id: null, due_date: null })
    expect(validateStage({ name: '', status: 'pending', planned_start: '', planned_end: '' }).name).toBeDefined()
    expect(validateStage({ name: 'س', status: 'pending', planned_start: '2026-12-02', planned_end: '2026-12-01' }).planned_end).toBeDefined()
  })

  it('المراحل الافتراضية غير فارغة وبلا تكرار', () => {
    expect(DEFAULT_STAGE_NAMES.length).toBeGreaterThanOrEqual(5)
    expect(new Set(DEFAULT_STAGE_NAMES).size).toBe(DEFAULT_STAGE_NAMES.length)
  })
})

describe('رسائل أخطاء القاعدة بالعربية', () => {
  it('كل رمز مألوف له رسالة، والمجهول يمرّ كما هو', () => {
    for (const code of ['INVALID_TRANSITION', 'STAGES_INCOMPLETE', 'OPEN_TASKS', 'CANCEL_REASON_REQUIRED', 'PROJECT_CLOSED',
      'ASSIGNEE_NOT_IN_TEAM', 'ORDER_ALREADY_HAS_PROJECT', 'TOO_MANY_STAGES', 'NOT_AUTHORIZED']) {
      expect(projectErrorMessage(`ERROR: ${code}`)).toMatch(/[؀-ۿ]/)
      expect(projectErrorMessage(`ERROR: ${code}`)).not.toContain(code)
    }
    expect(projectErrorMessage('update or delete on table "team_members" violates RESTRICT setting of foreign key constraint')).toContain('أرشِفه')
    expect(projectErrorMessage('something else')).toBe('something else')
    expect(projectErrorMessage('')).toBe('تعذّر تنفيذ العملية')
  })
})
