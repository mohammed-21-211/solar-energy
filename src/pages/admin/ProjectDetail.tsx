import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, Ban, CheckCircle2, PauseCircle, Pencil, PlayCircle, RotateCcw, Trash2, CalendarClock } from 'lucide-react'
import toast from 'react-hot-toast'
import { useProject, useProjectActions, useTeamMembers } from '../../hooks/useProjects'
import { governorateLabel } from '../../lib/crm'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import {
  SYSTEM_TYPE_LABELS, allowedProjectTransitions, canDeleteProject, completionBlockers, daysLate, isProjectClosed,
  isProjectOverdue, memberName, stageProgress,
} from '../../lib/projects'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Tabs } from '../../components/ui/Tabs'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { ProgressBar, ProjectFormDrawer, ProjectStatusBadge, ProjectsMigrationNotice } from '../../components/projects/ProjectsBits'
import { CostsPanel, StagesPanel, TasksPanel, TeamPanel } from '../../components/projects/ProjectPanels'
import type { ProjectStatus } from '../../types'

// ======================================================
// صفحة المشروع: نظرة عامة، المراحل، المهام، الفريق، التكاليف.
// تغيير الحالة عبر دالة القاعدة (تفرض الانتقالات وشرط الإكمال)؛ المشروع المكتمل/الملغى مجمَّد.
// ======================================================

type TabKey = 'overview' | 'stages' | 'tasks' | 'team' | 'costs'

const ACTIONS: Record<ProjectStatus, { label: string; icon: typeof PlayCircle; variant: 'primary' | 'secondary' | 'danger' }> = {
  planning:    { label: 'العودة للتخطيط', icon: RotateCcw, variant: 'secondary' },
  scheduled:   { label: 'جدولة المشروع', icon: CalendarClock, variant: 'secondary' },
  in_progress: { label: 'بدء التنفيذ', icon: PlayCircle, variant: 'primary' },
  on_hold:     { label: 'تعليق المشروع', icon: PauseCircle, variant: 'secondary' },
  completed:   { label: 'إكمال المشروع', icon: CheckCircle2, variant: 'primary' },
  cancelled:   { label: 'إلغاء المشروع', icon: Ban, variant: 'danger' },
}

const Info = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-neutral-600 mb-0.5">{label}</dt>
    <dd className="text-fg">{children}</dd>
  </div>
)

export default function AdminProjectDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { project, stages, tasks, team, expenses, customer, order, isLoading, error, missingTable, refetch } = useProject(id)
  const { members } = useTeamMembers()
  const { setStatus, deleteProject, isSubmitting } = useProjectActions()
  const [tab, setTab] = useState<TabKey>('overview')
  const [pending, setPending] = useState<ProjectStatus | null>(null)
  const [reason, setReason] = useState('')
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const today = todayISO()
  const progress = useMemo(() => stageProgress(stages), [stages])
  const blockers = useMemo(() => completionBlockers(stages, tasks), [stages, tasks])

  if (isLoading) return <SkeletonRows columns={3} />
  if (missingTable) return <ProjectsMigrationNotice />
  if (error) return <ErrorState message={error} onRetry={refetch} />
  if (!project) {
    return <EmptyState title="المشروع غير موجود" action={<Link to="/admin/projects" className="btn-secondary text-sm">العودة إلى المشاريع</Link>} />
  }

  const closed = isProjectClosed(project.status)
  const transitions = allowedProjectTransitions(project.status)
  const late = isProjectOverdue(project, today) ? daysLate(project.due_date, today) : null
  const canComplete = blockers.openStages === 0 && blockers.openTasks === 0

  const run = async () => {
    if (!pending) return
    const { error: err } = await setStatus(project.id, pending, pending === 'cancelled' ? reason.trim() : '')
    if (err) { toast.error(err); return }
    toast.success('تم تحديث حالة المشروع')
    setPending(null)
    setReason('')
    refetch()
  }

  const remove = async () => {
    const { error: err } = await deleteProject(project.id)
    if (err) { toast.error(err); return }
    toast.success('حُذف المشروع')
    navigate('/admin/projects')
  }

  const describe = (s: ProjectStatus): string => {
    if (s === 'completed') return 'يُجمَّد المشروع: لا تعديل على مراحله ومهامه وفريقه حتى تعيد فتحه. تبقى التكاليف قابلة للتسجيل.'
    if (s === 'cancelled') return 'يُجمَّد المشروع نهائياً ولا يمكن إعادة فتحه. تبقى تكاليفه المسجَّلة كمصاريف.'
    if (s === 'in_progress' && project.status === 'completed') return 'يُفكّ التجميد ويعود المشروع قيد التنفيذ.'
    return 'يمكنك تغيير الحالة لاحقاً حسب المسموح.'
  }

  return (
    <div>
      <Link to="/admin/projects" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> كل المشاريع
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl text-fg flex flex-wrap items-center gap-3">
            <span>{project.name}</span>
            <ProjectStatusBadge status={project.status} />
          </h1>
          <p className="text-sm text-neutral-600 mt-1.5">
            <span dir="ltr" className="font-mono">{project.project_number}</span> · {SYSTEM_TYPE_LABELS[project.system_type]}
            {project.capacity_kw ? ` · ${formatNumber(project.capacity_kw)} kW` : ''}
          </p>
          {project.status === 'cancelled' && project.cancel_reason && (
            <p className="text-xs text-danger-700 mt-1">سبب الإلغاء: {project.cancel_reason}</p>
          )}
          {late !== null && late > 0 && (
            <p className="text-xs text-danger-700 mt-1 font-medium">متأخر {formatNumber(late, 0)} يوم عن موعد التسليم</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!closed && (
            <Button variant="secondary" icon={<Pencil className="w-4 h-4" aria-hidden />} onClick={() => setEditing(true)}>تعديل</Button>
          )}
          {transitions.map(s => {
            const meta = ACTIONS[s]
            const Icon = project.status === 'completed' && s === 'in_progress' ? RotateCcw : meta.icon
            const label = project.status === 'completed' && s === 'in_progress' ? 'إعادة فتح المشروع'
              : project.status === 'on_hold' && s === 'in_progress' ? 'استئناف التنفيذ' : meta.label
            return (
              <Button key={s} variant={meta.variant} icon={<Icon className="w-4 h-4" aria-hidden />} onClick={() => setPending(s)}>{label}</Button>
            )
          })}
          {canDeleteProject(project.status) && (
            <Button variant="ghost" icon={<Trash2 className="w-4 h-4" aria-hidden />} onClick={() => setDeleting(true)}>حذف</Button>
          )}
        </div>
      </div>

      <Tabs
        label="أقسام المشروع"
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { key: 'overview', label: 'نظرة عامة' },
          { key: 'stages', label: 'المراحل', count: stages.length },
          { key: 'tasks', label: 'المهام', count: tasks.filter(t => t.status !== 'done').length },
          { key: 'team', label: 'الفريق', count: team.length },
          { key: 'costs', label: 'التكاليف', count: expenses.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
          <div className="space-y-6 min-w-0">
            <Card title="تقدّم المشروع" description="نسبة المراحل المكتملة">
              <ProgressBar done={progress.done} total={progress.total} />
              <p className="text-sm text-neutral-600 mt-3">
                {progress.total === 0 ? 'لم تُضف مراحل بعد.' : `${formatNumber(progress.done, 0)} من ${formatNumber(progress.total, 0)} مراحل مكتملة`}
              </p>
              {project.status === 'in_progress' && !canComplete && (
                <p className="text-xs text-warning-700 mt-2">
                  للإكمال: {blockers.openStages > 0 && `${formatNumber(blockers.openStages, 0)} مرحلة غير مكتملة`}
                  {blockers.openStages > 0 && blockers.openTasks > 0 && ' و'}
                  {blockers.openTasks > 0 && `${formatNumber(blockers.openTasks, 0)} مهمة غير منجزة`}.
                </p>
              )}
            </Card>
            {project.notes && <Card title="ملاحظات"><p className="text-sm text-fg whitespace-pre-line leading-relaxed">{project.notes}</p></Card>}
          </div>

          <Card title="التفاصيل">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              <Info label="العميل">
                {customer ? <Link to={`/admin/customers/${customer.id}`} className="text-primary-700 hover:underline">{customer.name}</Link> : '—'}
              </Info>
              <Info label="أمر البيع">
                {order ? <Link to={`/admin/orders/${order.id}`} dir="ltr" className="font-mono text-primary-700 hover:underline">{order.order_number || 'عرض الطلب'}</Link> : '—'}
              </Info>
              <Info label="مدير المشروع">{memberName(members, project.manager_id)}</Info>
              <Info label="المحافظة">{project.governorate ? governorateLabel(project.governorate) : '—'}</Info>
              <Info label="تاريخ البدء">{project.start_date ? formatDate(project.start_date) : '—'}</Info>
              <Info label="موعد التسليم">{project.due_date ? formatDate(project.due_date) : '—'}</Info>
              {project.completed_at && <Info label="اكتمل في">{formatDate(project.completed_at)}</Info>}
              <Info label="الميزانية">{project.budget !== null ? formatCurrency(project.budget, project.currency) : '—'}</Info>
              <div className="col-span-2"><Info label="عنوان الموقع">{project.address || '—'}</Info></div>
            </dl>
          </Card>
        </div>
      )}

      {tab === 'stages' && <StagesPanel project={project} stages={stages} tasks={tasks} onChanged={refetch} readOnly={closed} />}
      {tab === 'tasks' && <TasksPanel project={project} stages={stages} tasks={tasks} members={members} team={team} onChanged={refetch} readOnly={closed} />}
      {tab === 'team' && <TeamPanel project={project} members={members} team={team} tasks={tasks} onChanged={refetch} readOnly={closed} />}
      {tab === 'costs' && <CostsPanel project={project} expenses={expenses} order={order} onChanged={refetch} />}

      <Dialog
        open={pending !== null}
        onClose={() => { setPending(null); setReason('') }}
        title={pending === 'cancelled' ? 'إلغاء المشروع؟' : pending ? ACTIONS[pending].label + '؟' : ''}
        description={pending ? describe(pending) : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setPending(null); setReason('') }}>تراجع</Button>
            <Button variant={pending === 'cancelled' ? 'danger' : 'primary'} onClick={run} loading={isSubmitting}
              disabled={pending === 'cancelled' && !reason.trim()}>تأكيد</Button>
          </>
        }
      >
        {pending === 'cancelled' && (
          <Field label="سبب الإلغاء" required>
            <Textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} />
          </Field>
        )}
        {pending === 'completed' && !canComplete && (
          <p className="text-sm text-warning-800 bg-warning-50 border border-warning-200 rounded-lg p-3">
            لن يُقبل الإكمال الآن: {blockers.openStages > 0 && `${formatNumber(blockers.openStages, 0)} مرحلة غير مكتملة`}
            {blockers.openStages > 0 && blockers.openTasks > 0 && ' و'}
            {blockers.openTasks > 0 && `${formatNumber(blockers.openTasks, 0)} مهمة غير منجزة`}.
          </p>
        )}
      </Dialog>

      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={remove} loading={isSubmitting}
        title="حذف المشروع؟" confirmLabel="حذف"
        description="تُحذف مراحله ومهامه وفريقه نهائياً. تبقى تكاليفه المسجَّلة كمصاريف مفصولة عنه." />

      <ProjectFormDrawer open={editing} onClose={() => setEditing(false)} project={project} onSaved={() => refetch()} />
    </div>
  )
}
