import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FolderKanban, Plus } from 'lucide-react'
import { useCustomers } from '../../hooks/useCrm'
import { useProjects } from '../../hooks/useProjects'
import { formatDate, formatNumber } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import {
  ACTIVE_STATUSES, PROJECT_STATUS_LIST, PROJECT_STATUS_META, SYSTEM_TYPE_LABELS, daysLate, isProjectOverdue, projectSearchText,
} from '../../lib/projects'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import StatCard from '../../components/ui/StatCard'
import Button from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { ProgressBar, ProjectFormDrawer, ProjectStatusBadge, ProjectsMigrationNotice } from '../../components/projects/ProjectsBits'
import { useProjectProgress } from '../../hooks/useProjectProgress'
import type { Project, ProjectStatus } from '../../types'

// ======================================================
// قائمة مشاريع التركيب: بحث وفلتر حالة، مؤشرات (فعّالة، متأخرة، مكتملة)، وإنشاء مشروع.
// ======================================================

export default function AdminProjects() {
  const navigate = useNavigate()
  const { projects, isLoading, error, missingTable, refetch } = useProjects()
  const { customers } = useCustomers()
  const progress = useProjectProgress(projects.map(p => p.id))
  const [status, setStatus] = useState<ProjectStatus | 'all' | 'active'>('active')
  const [creating, setCreating] = useState(false)
  const today = todayISO()

  const customerName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers])

  const rows = useMemo(
    () => projects.filter(p => status === 'all' ? true : status === 'active' ? ACTIVE_STATUSES.includes(p.status) : p.status === status),
    [projects, status],
  )

  const stats = useMemo(() => ({
    active: projects.filter(p => ACTIVE_STATUSES.includes(p.status)).length,
    inProgress: projects.filter(p => p.status === 'in_progress').length,
    overdue: projects.filter(p => isProjectOverdue(p, today)).length,
    completed: projects.filter(p => p.status === 'completed').length,
  }), [projects, today])

  const columns = useMemo<Column<Project>[]>(() => [
    {
      key: 'name', header: 'المشروع',
      cell: p => (
        <div className="min-w-0">
          <p className="font-medium text-fg truncate">{p.name}</p>
          <p className="text-xs text-neutral-600 mt-0.5">
            <span dir="ltr" className="font-mono">{p.project_number}</span>
            {p.customer_id && customerName.get(p.customer_id) ? ` · ${customerName.get(p.customer_id)}` : ''}
          </p>
        </div>
      ),
      sortValue: p => p.name,
    },
    {
      key: 'system', header: 'المنظومة', hideOnMobile: true,
      cell: p => (
        <span className="text-sm">
          {SYSTEM_TYPE_LABELS[p.system_type]}{p.capacity_kw ? ` · ${formatNumber(p.capacity_kw)} kW` : ''}
        </span>
      ),
      sortValue: p => p.capacity_kw ?? 0,
    },
    { key: 'status', header: 'الحالة', cell: p => <ProjectStatusBadge status={p.status} />, sortValue: p => PROJECT_STATUS_META[p.status].label },
    {
      key: 'progress', header: 'التقدّم', hideOnMobile: true, className: 'min-w-40',
      cell: p => {
        const pr = progress.get(p.id)
        return pr ? <ProgressBar done={pr.done} total={pr.total} /> : <span className="text-xs text-neutral-500">…</span>
      },
      sortValue: p => { const pr = progress.get(p.id); return pr && pr.total ? pr.done / pr.total : 0 },
    },
    {
      key: 'due', header: 'التسليم', hideOnMobile: true,
      cell: p => {
        if (!p.due_date) return <span className="text-neutral-500">—</span>
        const late = isProjectOverdue(p, today) ? daysLate(p.due_date, today) : null
        return (
          <span className={late ? 'text-danger-700 font-medium' : ''}>
            {formatDate(p.due_date)}{late ? ` (متأخر ${formatNumber(late, 0)} يوم)` : ''}
          </span>
        )
      },
      sortValue: p => p.due_date ?? '9999-12-31',
    },
  ], [customerName, progress, today])

  return (
    <div>
      {missingTable && <ProjectsMigrationNotice />}
      <PageHeader
        title="مشاريع التركيب"
        description="تتبّع كل مشروع من المعاينة حتى التسليم: المراحل، الفريق، المهام، والتكاليف."
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={() => setCreating(true)} disabled={missingTable}>مشروع جديد</Button>}
      />

      {!missingTable && !error && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
          <StatCard label="مشاريع فعّالة" value={formatNumber(stats.active, 0)} icon={FolderKanban} />
          <StatCard label="قيد التنفيذ" value={formatNumber(stats.inProgress, 0)} icon={FolderKanban} />
          <StatCard label="متأخرة عن موعدها" value={formatNumber(stats.overdue, 0)} icon={FolderKanban} />
          <StatCard label="مكتملة" value={formatNumber(stats.completed, 0)} icon={FolderKanban} />
        </div>
      )}

      <DataTable<Project>
        rows={rows}
        columns={columns}
        getRowId={p => p.id}
        caption="مشاريع التركيب"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={p => projectSearchText(p, p.customer_id ? customerName.get(p.customer_id) : '')}
        searchPlaceholder="بحث بالاسم أو الرقم أو العميل..."
        onRowClick={p => navigate(`/admin/projects/${p.id}`)}
        initialSort={{ key: 'due', dir: 'asc' }}
        empty={{
          title: projects.length === 0 ? 'لا مشاريع بعد' : 'لا مشاريع بهذه الحالة',
          description: projects.length === 0 ? 'أنشئ مشروعاً لكل منظومة تُركَّب، أو من صفحة أمر البيع.' : undefined,
          icon: FolderKanban,
          action: projects.length === 0 && !missingTable ? <Button size="sm" onClick={() => setCreating(true)}>مشروع جديد</Button> : undefined,
        }}
        toolbar={
          <div className="w-44">
            <Select aria-label="حالة المشروع" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
              <option value="active">الفعّالة</option>
              <option value="all">كل الحالات</option>
              {PROJECT_STATUS_LIST.map(s => <option key={s} value={s}>{PROJECT_STATUS_META[s].label}</option>)}
            </Select>
          </div>
        }
      />

      <ProjectFormDrawer open={creating} onClose={() => setCreating(false)}
        onSaved={id => { if (id) navigate(`/admin/projects/${id}`); else refetch() }} />
    </div>
  )
}
