import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ListChecks, Plus, Trash2, UserPlus, Wallet } from 'lucide-react'
import toast from 'react-hot-toast'
import { useProjectActions } from '../../hooks/useProjects'
import { useSalesActions } from '../../hooks/useSales'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import { CURRENCY_LIST, QUOTE_CURRENCIES, todayISO } from '../../lib/quotes'
import {
  EMPTY_STAGE_FORM, EMPTY_TASK_FORM, SPECIALTY_LABELS, STAGE_STATUS_LIST, STAGE_STATUS_META, TASK_PRIORITY_LIST,
  TASK_PRIORITY_META, TASK_STATUS_LIST, TASK_STATUS_META, addableMembers, assignableMembers, hasErrors, isTaskOverdue,
  memberName, openTasksByMember, sortTasks, summarizeProjectCosts, taskToForm, validateStage, validateTask,
  type StageErrors, type StageForm, type TaskErrors, type TaskForm,
} from '../../lib/projects'
import {
  EXPENSE_CATEGORIES, PAYMENT_METHODS, PAYMENT_METHOD_LIST, emptyExpenseForm, expenseToForm, validateExpense,
  type ExpenseErrors, type ExpenseForm,
} from '../../lib/sales'
import type {
  Expense, ExpenseCategory, PaymentMethod, Project, ProjectMember, ProjectStage, ProjectTask, QuoteCurrency, TeamMember,
} from '../../types'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { ConfirmDialog, Dialog } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { EmptyState } from '../ui/States'

// ======================================================
// لوحات المشروع الأربع: المراحل، المهام، الفريق، التكاليف.
// المشروع المكتمل/الملغى مجمَّد (تفرضه القاعدة): اللوحات تعرض فقط بلا أزرار تعديل.
// ======================================================

interface PanelProps {
  project: Project
  onChanged: () => void
  /** مشروع مجمَّد: قراءة فقط */
  readOnly: boolean
}

const Row = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <li className={`rounded-xl border border-line bg-surface p-4 ${className}`}>{children}</li>
)

// ------------------------------------------------------
// المراحل
// ------------------------------------------------------
export function StagesPanel({ project, stages, tasks, onChanged, readOnly }: PanelProps & { stages: ProjectStage[]; tasks: ProjectTask[] }) {
  const { saveStage, deleteStage, moveStage, setStageStatus, isSubmitting } = useProjectActions()
  const [editing, setEditing] = useState<{ id: string | null; form: StageForm } | null>(null)
  const [errors, setErrors] = useState<StageErrors>({})
  const [toDelete, setToDelete] = useState<ProjectStage | null>(null)

  const run = async (p: Promise<{ error: string | null }>, ok?: string) => {
    const { error } = await p
    if (error) { toast.error(error); return false }
    if (ok) toast.success(ok)
    onChanged()
    return true
  }

  const submit = async () => {
    if (!editing) return
    const e = validateStage(editing.form)
    setErrors(e)
    if (hasErrors(e)) return
    if (await run(saveStage(project.id, editing.id, editing.form), editing.id ? 'حُدّثت المرحلة' : 'أُضيفت المرحلة')) setEditing(null)
  }

  const taskCount = (id: string) => tasks.filter(t => t.stage_id === id)

  return (
    <div>
      {!readOnly && (
        <div className="flex justify-end mb-3">
          <Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />}
            onClick={() => { setErrors({}); setEditing({ id: null, form: EMPTY_STAGE_FORM }) }}>إضافة مرحلة</Button>
        </div>
      )}
      {stages.length === 0 ? (
        <EmptyState title="لا مراحل بعد" description="قسّم المشروع إلى مراحل (معاينة، توريد، تركيب، تشغيل...) لتتبّع تقدّمه." icon={ListChecks} />
      ) : (
        <ol className="space-y-2.5">
          {stages.map((s, i) => {
            const linked = taskCount(s.id)
            const meta = STAGE_STATUS_META[s.status]
            return (
              <Row key={s.id}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-neutral-100 text-neutral-700 text-sm font-bold flex items-center justify-center nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-fg">{s.name}</p>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      {s.planned_start || s.planned_end
                        ? `${s.planned_start ? formatDate(s.planned_start) : '…'} ← ${s.planned_end ? formatDate(s.planned_end) : '…'}`
                        : 'بلا مواعيد'}
                      {linked.length > 0 && ` · ${formatNumber(linked.filter(t => t.status === 'done').length, 0)}/${formatNumber(linked.length, 0)} مهام`}
                      {s.completed_at && ` · اكتملت ${formatDate(s.completed_at)}`}
                    </p>
                  </div>
                  {readOnly ? (
                    <Badge tone={meta.tone} dot>{meta.label}</Badge>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Select aria-label={`حالة مرحلة ${s.name}`} value={s.status} className="!py-1.5 !text-sm w-32"
                        onChange={e => run(setStageStatus(s.id, e.target.value as ProjectStage['status']))}>
                        {STAGE_STATUS_LIST.map(k => <option key={k} value={k}>{STAGE_STATUS_META[k].label}</option>)}
                      </Select>
                      <Button variant="ghost" size="sm" aria-label={`تحريك ${s.name} للأعلى`} disabled={i === 0 || isSubmitting}
                        onClick={() => run(moveStage(s.id, -1))}><ArrowUp className="w-4 h-4" aria-hidden /></Button>
                      <Button variant="ghost" size="sm" aria-label={`تحريك ${s.name} للأسفل`} disabled={i === stages.length - 1 || isSubmitting}
                        onClick={() => run(moveStage(s.id, 1))}><ArrowDown className="w-4 h-4" aria-hidden /></Button>
                      <Button variant="ghost" size="sm" onClick={() => {
                        setErrors({})
                        setEditing({ id: s.id, form: { name: s.name, status: s.status, planned_start: s.planned_start ?? '', planned_end: s.planned_end ?? '' } })
                      }} aria-label={`تعديل مرحلة ${s.name}`}>تعديل</Button>
                      <Button variant="ghost" size="sm" onClick={() => setToDelete(s)} aria-label={`حذف مرحلة ${s.name}`}>
                        <Trash2 className="w-4 h-4" aria-hidden />
                      </Button>
                    </div>
                  )}
                </div>
              </Row>
            )
          })}
        </ol>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل المرحلة' : 'مرحلة جديدة'}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={submit} loading={isSubmitting}>حفظ</Button></>}>
        {editing && (
          <div className="space-y-4">
            <Field label="اسم المرحلة" required error={errors.name}>
              <Input value={editing.form.name} onChange={e => { setEditing({ ...editing, form: { ...editing.form, name: e.target.value } }); setErrors(x => ({ ...x, name: undefined })) }} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="بداية مخططة">
                <Input type="date" value={editing.form.planned_start} onChange={e => setEditing({ ...editing, form: { ...editing.form, planned_start: e.target.value } })} />
              </Field>
              <Field label="نهاية مخططة" error={errors.planned_end}>
                <Input type="date" value={editing.form.planned_end} onChange={e => setEditing({ ...editing, form: { ...editing.form, planned_end: e.target.value } })} />
              </Field>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} loading={isSubmitting}
        title="حذف المرحلة؟" confirmLabel="حذف"
        description={toDelete ? `ستُحذف «${toDelete.name}». مهامها تبقى في المشروع بلا مرحلة.` : undefined}
        onConfirm={async () => { if (toDelete && await run(deleteStage(toDelete.id), 'حُذفت المرحلة')) setToDelete(null) }} />
    </div>
  )
}

// ------------------------------------------------------
// المهام
// ------------------------------------------------------
export function TasksPanel({ project, stages, tasks, members, team, onChanged, readOnly }: PanelProps & {
  stages: ProjectStage[]; tasks: ProjectTask[]; members: TeamMember[]; team: ProjectMember[]
}) {
  const { saveTask, setTaskStatus, deleteTask, isSubmitting } = useProjectActions()
  const [editing, setEditing] = useState<{ id: string | null; form: TaskForm } | null>(null)
  const [errors, setErrors] = useState<TaskErrors>({})
  const [toDelete, setToDelete] = useState<ProjectTask | null>(null)
  const [filter, setFilter] = useState<'open' | 'all' | 'done'>('open')
  const today = todayISO()

  const assignable = useMemo(() => assignableMembers(members, team), [members, team])
  const rows = useMemo(() => sortTasks(tasks.filter(t =>
    filter === 'all' ? true : filter === 'done' ? t.status === 'done' : t.status !== 'done')), [tasks, filter])

  const run = async (p: Promise<{ error: string | null }>, ok?: string) => {
    const { error } = await p
    if (error) { toast.error(error); return false }
    if (ok) toast.success(ok)
    onChanged()
    return true
  }

  const submit = async () => {
    if (!editing) return
    const e = validateTask(editing.form)
    setErrors(e)
    if (hasErrors(e)) return
    if (await run(saveTask(project.id, editing.id, editing.form), editing.id ? 'حُدّثت المهمة' : 'أُضيفت المهمة')) setEditing(null)
  }

  const setForm = <K extends keyof TaskForm>(key: K, value: TaskForm[K]) => {
    setEditing(s => (s ? { ...s, form: { ...s.form, [key]: value } } : s))
    if (key in errors) setErrors(e => ({ ...e, [key]: undefined }))
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="w-40">
          <Select aria-label="تصفية المهام" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
            <option value="open">غير المنجزة</option>
            <option value="all">كل المهام</option>
            <option value="done">المنجزة</option>
          </Select>
        </div>
        {!readOnly && (
          <Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />}
            onClick={() => { setErrors({}); setEditing({ id: null, form: EMPTY_TASK_FORM }) }}>مهمة جديدة</Button>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState title={tasks.length === 0 ? 'لا مهام بعد' : 'لا مهام مطابقة'} icon={ListChecks}
          description={tasks.length === 0 ? 'أضف المهام الميدانية وأسندها لأعضاء فريق المشروع.' : undefined} />
      ) : (
        <ul className="space-y-2.5">
          {rows.map(t => {
            const stage = stages.find(s => s.id === t.stage_id)
            const overdue = isTaskOverdue(t, today)
            return (
              <Row key={t.id}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${t.status === 'done' ? 'text-neutral-500 line-through' : 'text-fg'}`}>{t.title}</p>
                    <p className="text-xs text-neutral-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{memberName(members, t.assignee_id)}</span>
                      {stage && <span>· {stage.name}</span>}
                      {t.due_date && <span className={overdue ? 'text-danger-700 font-medium' : ''}>· {overdue ? 'متأخرة منذ' : 'الموعد'} {formatDate(t.due_date)}</span>}
                    </p>
                    {t.notes && <p className="text-xs text-neutral-600 mt-1">{t.notes}</p>}
                  </div>
                  <Badge tone={TASK_PRIORITY_META[t.priority].tone}>{TASK_PRIORITY_META[t.priority].label}</Badge>
                  {readOnly ? (
                    <Badge tone={TASK_STATUS_META[t.status].tone} dot>{TASK_STATUS_META[t.status].label}</Badge>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <Select aria-label={`حالة مهمة ${t.title}`} value={t.status} className="!py-1.5 !text-sm w-32"
                        onChange={e => run(setTaskStatus(t.id, e.target.value as ProjectTask['status']))}>
                        {TASK_STATUS_LIST.map(k => <option key={k} value={k}>{TASK_STATUS_META[k].label}</option>)}
                      </Select>
                      <Button variant="ghost" size="sm" aria-label={`تعديل مهمة ${t.title}`}
                        onClick={() => { setErrors({}); setEditing({ id: t.id, form: taskToForm(t) }) }}>تعديل</Button>
                      <Button variant="ghost" size="sm" aria-label={`حذف مهمة ${t.title}`} onClick={() => setToDelete(t)}>
                        <Trash2 className="w-4 h-4" aria-hidden />
                      </Button>
                    </div>
                  )}
                </div>
              </Row>
            )
          })}
        </ul>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل المهمة' : 'مهمة جديدة'}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={submit} loading={isSubmitting}>حفظ</Button></>}>
        {editing && (
          <div className="space-y-4">
            <Field label="عنوان المهمة" required error={errors.title}>
              <Input value={editing.form.title} onChange={e => setForm('title', e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="المسنَد إليه" hint={assignable.length === 0 ? 'أضف أعضاء إلى فريق المشروع أولاً' : undefined}>
                <Select value={editing.form.assignee_id} onChange={e => setForm('assignee_id', e.target.value)}>
                  <option value="">غير مسند</option>
                  {assignable.map(m => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                </Select>
              </Field>
              <Field label="المرحلة">
                <Select value={editing.form.stage_id} onChange={e => setForm('stage_id', e.target.value)}>
                  <option value="">بدون</option>
                  {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <Field label="الأولوية">
                <Select value={editing.form.priority} onChange={e => setForm('priority', e.target.value as TaskForm['priority'])}>
                  {TASK_PRIORITY_LIST.map(k => <option key={k} value={k}>{TASK_PRIORITY_META[k].label}</option>)}
                </Select>
              </Field>
              <Field label="الموعد">
                <Input type="date" value={editing.form.due_date} onChange={e => setForm('due_date', e.target.value)} />
              </Field>
            </div>
            <Field label="ملاحظات">
              <Textarea rows={2} value={editing.form.notes} onChange={e => setForm('notes', e.target.value)} />
            </Field>
          </div>
        )}
      </Dialog>

      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} loading={isSubmitting}
        title="حذف المهمة؟" confirmLabel="حذف" description={toDelete ? `ستُحذف «${toDelete.title}» نهائياً.` : undefined}
        onConfirm={async () => { if (toDelete && await run(deleteTask(toDelete.id), 'حُذفت المهمة')) setToDelete(null) }} />
    </div>
  )
}

// ------------------------------------------------------
// الفريق
// ------------------------------------------------------
export function TeamPanel({ project, members, team, tasks, onChanged, readOnly }: PanelProps & {
  members: TeamMember[]; team: ProjectMember[]; tasks: ProjectTask[]
}) {
  const { addProjectMember, removeProjectMember, isSubmitting } = useProjectActions()
  const [adding, setAdding] = useState(false)
  const [pick, setPick] = useState('')
  const [role, setRole] = useState('')
  const [toRemove, setToRemove] = useState<ProjectMember | null>(null)

  const addable = useMemo(() => addableMembers(members, team), [members, team])
  const load = useMemo(() => openTasksByMember(tasks), [tasks])

  const add = async () => {
    if (!pick) return
    const { error } = await addProjectMember(project.id, pick, role)
    if (error) { toast.error(error); return }
    toast.success('أُضيف العضو للفريق')
    setAdding(false); setPick(''); setRole('')
    onChanged()
  }

  const remove = async () => {
    if (!toRemove) return
    const { error } = await removeProjectMember(project.id, toRemove.member_id)
    if (error) { toast.error(error); return }
    toast.success('أُزيل العضو من الفريق')
    setToRemove(null)
    onChanged()
  }

  return (
    <div>
      {!readOnly && (
        <div className="flex justify-end mb-3">
          <Button size="sm" icon={<UserPlus className="w-4 h-4" aria-hidden />} onClick={() => setAdding(true)}>إضافة عضو</Button>
        </div>
      )}
      {team.length === 0 ? (
        <EmptyState title="لا أعضاء في فريق المشروع" description="أضف من فريق الشركة من يعمل على هذا المشروع ليُسنَد إليهم المهام." icon={UserPlus} />
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {team.map(pm => {
            const m = members.find(x => x.id === pm.member_id)
            const open = load.get(pm.member_id) ?? 0
            return (
              <Row key={pm.member_id}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-fg">{m?.full_name ?? 'عضو محذوف'}</p>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      {pm.role_title || (m ? SPECIALTY_LABELS[m.specialty] : '')}
                      {m && !m.is_active && ' · مؤرشف'}
                    </p>
                    <p className="text-xs text-neutral-600 mt-1">
                      {open > 0 ? `${formatNumber(open, 0)} مهمة غير منجزة` : 'لا مهام مفتوحة'}
                      {m?.phone && <> · <a href={`tel:${m.phone}`} dir="ltr" className="nums text-primary-700 hover:underline">{m.phone}</a></>}
                    </p>
                  </div>
                  {!readOnly && (
                    <Button variant="ghost" size="sm" aria-label={`إزالة ${m?.full_name ?? 'العضو'} من الفريق`} onClick={() => setToRemove(pm)}>
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </Button>
                  )}
                </div>
              </Row>
            )
          })}
        </ul>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title="إضافة عضو للفريق" size="sm"
        footer={<><Button variant="secondary" onClick={() => setAdding(false)}>إلغاء</Button><Button onClick={add} loading={isSubmitting} disabled={!pick}>إضافة</Button></>}>
        <div className="space-y-4">
          <Field label="العضو" hint={addable.length === 0 ? 'لا أعضاء متاحون. أضف أعضاء من صفحة «فريق العمل».' : undefined}>
            <Select value={pick} onChange={e => setPick(e.target.value)}>
              <option value="">اختر عضواً</option>
              {addable.map(m => <option key={m.id} value={m.id}>{m.full_name} — {SPECIALTY_LABELS[m.specialty]}</option>)}
            </Select>
          </Field>
          <Field label="الدور في المشروع" hint="اختياري، مثلاً: مشرف التركيب">
            <Input value={role} onChange={e => setRole(e.target.value)} />
          </Field>
        </div>
      </Dialog>

      <ConfirmDialog open={toRemove !== null} onClose={() => setToRemove(null)} loading={isSubmitting}
        title="إزالة العضو من الفريق؟" confirmLabel="إزالة"
        description="تُفرَّغ مهامه المسندة في هذا المشروع (تبقى المهام بلا مسنَد إليه)."
        onConfirm={remove} />
    </div>
  )
}

// ------------------------------------------------------
// التكاليف (= مصاريف المشروع)
// ------------------------------------------------------
const PROJECT_COST_CATEGORIES: ExpenseCategory[] = ['materials', 'labor', 'transport', 'fuel', 'subcontract', 'supplies', 'maintenance', 'other']

export function CostsPanel({ project, expenses, order, onChanged }: Pick<PanelProps, 'project' | 'onChanged'> & {
  expenses: Expense[]
  order: Parameters<typeof summarizeProjectCosts>[2]
}) {
  // التكاليف تُسجَّل حتى بعد إكمال المشروع (فاتورة تصل متأخرة): لا تجميد هنا
  const { saveExpense, deleteExpense, isSubmitting } = useSalesActions()
  const [editing, setEditing] = useState<{ id: string | null; form: ExpenseForm } | null>(null)
  const [errors, setErrors] = useState<ExpenseErrors>({})
  const [toDelete, setToDelete] = useState<Expense | null>(null)

  const summary = useMemo(() => summarizeProjectCosts(project, expenses, order), [project, expenses, order])
  const costLines = CURRENCY_LIST.filter(c => summary.costs[c] !== undefined)

  const set = <K extends keyof ExpenseForm>(key: K, value: ExpenseForm[K]) =>
    setEditing(s => (s ? { ...s, form: { ...s.form, [key]: value } } : s))

  const submit = async () => {
    if (!editing) return
    const e = validateExpense(editing.form)
    setErrors(e)
    if (hasErrors(e)) return
    const { error } = await saveExpense(editing.id, editing.form)
    if (error) { toast.error(error); return }
    toast.success(editing.id ? 'حُدّثت التكلفة' : 'سُجّلت التكلفة')
    setEditing(null)
    onChanged()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error } = await deleteExpense(toDelete.id)
    if (error) { toast.error(error); return }
    toast.success('حُذفت التكلفة')
    setToDelete(null)
    onChanged()
  }

  const openNew = () => {
    setErrors({})
    setEditing({ id: null, form: { ...emptyExpenseForm(todayISO()), category: 'materials', currency: project.currency, project_id: project.id } })
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3 mb-5">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm text-neutral-600">إجمالي التكاليف</p>
          {costLines.length === 0
            ? <p className="mt-1 text-lg font-bold text-fg">—</p>
            : costLines.map(c => <p key={c} className="mt-1 text-lg font-bold text-fg nums">{formatCurrency(summary.costs[c], c)}</p>)}
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm text-neutral-600">الميزانية</p>
          {summary.budget ? (
            <>
              <p className="mt-1 text-lg font-bold text-fg nums">{formatCurrency(summary.budget.amount, summary.budget.currency)}</p>
              <p className={`text-xs mt-1 ${summary.budget.overBudget ? 'text-danger-700 font-bold' : 'text-neutral-600'}`}>
                {summary.budget.overBudget
                  ? `تجاوز بمقدار ${formatCurrency(Math.abs(summary.budget.remaining), summary.budget.currency)}`
                  : `المتبقي ${formatCurrency(summary.budget.remaining, summary.budget.currency)}`}
              </p>
            </>
          ) : <p className="mt-1 text-sm text-neutral-600">غير محددة</p>}
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm text-neutral-600">الربح الإجمالي</p>
          {summary.margin ? (
            <>
              <p className={`mt-1 text-lg font-bold nums ${summary.margin.amount < 0 ? 'text-danger-700' : 'text-success-700'}`}>
                {formatCurrency(summary.margin.amount, summary.margin.currency)}
              </p>
              <p className="text-xs text-neutral-600 mt-1">قيمة الأمر قبل الضريبة − التكاليف</p>
            </>
          ) : (
            <p className="mt-1 text-sm text-neutral-600">
              {order ? 'لا يُحسب: تكاليف بعملة مختلفة عن الأمر وبلا سعر صرف مثبَّت فيه' : 'يظهر عند ربط المشروع بأمر بيع'}
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end mb-3">
        <Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>تسجيل تكلفة</Button>
      </div>

      {expenses.length === 0 ? (
        <EmptyState title="لا تكاليف مسجّلة" description="كل مصروف يُربط بهذا المشروع يظهر هنا وفي الملخص المالي." icon={Wallet} />
      ) : (
        <ul className="space-y-2.5">
          {expenses.map(e => (
            <Row key={e.id}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-fg">{e.description}</p>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    {formatDate(e.expense_date)} · {EXPENSE_CATEGORIES[e.category]} · {PAYMENT_METHODS[e.payment_method]}
                    {e.reference && <> · <span dir="ltr">{e.reference}</span></>}
                  </p>
                </div>
                <span className="font-bold nums">{formatCurrency(e.amount, e.currency)}</span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" aria-label={`تعديل تكلفة ${e.description}`}
                    onClick={() => { setErrors({}); setEditing({ id: e.id, form: expenseToForm(e) }) }}>تعديل</Button>
                  <Button variant="ghost" size="sm" aria-label={`حذف تكلفة ${e.description}`} onClick={() => setToDelete(e)}>
                    <Trash2 className="w-4 h-4" aria-hidden />
                  </Button>
                </div>
              </div>
            </Row>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل التكلفة' : 'تسجيل تكلفة'}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={submit} loading={isSubmitting}>حفظ</Button></>}>
        {editing && (
          <div className="space-y-4">
            <Field label="الوصف" required error={errors.description}>
              <Input value={editing.form.description} onChange={e => set('description', e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="المبلغ" required error={errors.amount}>
                <Input inputMode="decimal" dir="ltr" value={editing.form.amount} onChange={e => set('amount', e.target.value)} />
              </Field>
              <Field label="العملة">
                <Select value={editing.form.currency} onChange={e => set('currency', e.target.value as QuoteCurrency)}>
                  {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].label}</option>)}
                </Select>
              </Field>
              <Field label="الفئة">
                <Select value={editing.form.category} onChange={e => set('category', e.target.value as ExpenseCategory)}>
                  {PROJECT_COST_CATEGORIES.map(c => <option key={c} value={c}>{EXPENSE_CATEGORIES[c]}</option>)}
                </Select>
              </Field>
              <Field label="التاريخ" required error={errors.expense_date}>
                <Input type="date" value={editing.form.expense_date} onChange={e => set('expense_date', e.target.value)} />
              </Field>
              <Field label="طريقة الدفع">
                <Select value={editing.form.payment_method} onChange={e => set('payment_method', e.target.value as PaymentMethod)}>
                  {PAYMENT_METHOD_LIST.map(m => <option key={m} value={m}>{PAYMENT_METHODS[m]}</option>)}
                </Select>
              </Field>
              <Field label="رقم المرجع" hint="اختياري">
                <Input dir="ltr" value={editing.form.reference} onChange={e => set('reference', e.target.value)} />
              </Field>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} onConfirm={confirmDelete} loading={isSubmitting}
        title="حذف التكلفة؟" confirmLabel="حذف"
        description={toDelete ? `سيُحذف «${toDelete.description}» (${formatCurrency(toDelete.amount, toDelete.currency)}) نهائياً ويخرج من الملخص المالي.` : undefined} />
    </div>
  )
}
