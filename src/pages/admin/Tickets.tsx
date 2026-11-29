import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Wrench } from 'lucide-react'
import { useCustomers } from '../../hooks/useCrm'
import { useTickets } from '../../hooks/useMaintenance'
import { useTeamMembers } from '../../hooks/useProjects'
import { formatDate, formatNumber } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import {
  ACTIVE_TICKET_STATUSES, TICKET_CATEGORY_LABELS, TICKET_STATUS_LIST, TICKET_STATUS_META,
  isTicketOverdue, summarizeTickets, ticketDaysLate, ticketPriorityRank, ticketSearchText,
} from '../../lib/maintenance'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import StatCard from '../../components/ui/StatCard'
import Button from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import {
  CoverageBadge, MaintenanceMigrationNotice, TicketFormDrawer, TicketPriorityBadge, TicketStatusBadge,
} from '../../components/maintenance/MaintenanceBits'
import type { MaintenanceTicket, TicketStatus } from '../../types'

// ======================================================
// تذاكر الصيانة: بحث وفلتر حالة، مؤشرات (فعّالة، عاجلة، متأخرة، بلا فني)، وإنشاء تذكرة.
// يدعم الفتح من الضمان: ‎/admin/maintenance?warranty=ID يفتح نموذج إنشاء مُعبَّأ بالضمان.
// ======================================================

export default function AdminTickets() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { tickets, isLoading, error, missingTable, refetch } = useTickets()
  const { customers } = useCustomers()
  const { members } = useTeamMembers()
  const [status, setStatus] = useState<TicketStatus | 'all' | 'active'>('active')
  const [creating, setCreating] = useState(false)
  const [initialWarranty, setInitialWarranty] = useState('')
  const today = todayISO()

  const warrantyParam = params.get('warranty')
  useEffect(() => {
    if (!warrantyParam) return
    setInitialWarranty(warrantyParam)
    setCreating(true)
    setParams({}, { replace: true })
  }, [warrantyParam, setParams])

  const customerName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers])
  const techName = useMemo(() => new Map(members.map(m => [m.id, m.full_name])), [members])

  const rows = useMemo(
    () => tickets.filter(t => status === 'all' ? true : status === 'active' ? ACTIVE_TICKET_STATUSES.includes(t.status) : t.status === status),
    [tickets, status],
  )
  const stats = useMemo(() => summarizeTickets(tickets, today), [tickets, today])

  const columns = useMemo<Column<MaintenanceTicket>[]>(() => [
    {
      key: 'title', header: 'التذكرة', sortValue: t => t.title,
      cell: t => (
        <div className="min-w-0">
          <p className="font-medium text-fg truncate">{t.title}</p>
          <p className="text-xs text-neutral-600 mt-0.5">
            <span dir="ltr" className="font-mono">{t.ticket_number}</span>
            {t.customer_id && customerName.get(t.customer_id) ? ` · ${customerName.get(t.customer_id)}` : ''}
          </p>
        </div>
      ),
    },
    { key: 'category', header: 'الفئة', hideOnMobile: true, cell: t => TICKET_CATEGORY_LABELS[t.category], sortValue: t => TICKET_CATEGORY_LABELS[t.category] },
    {
      key: 'priority', header: 'الأولوية', cell: t => <TicketPriorityBadge priority={t.priority} />,
      sortValue: t => ticketPriorityRank(t.priority),
    },
    { key: 'status', header: 'الحالة', cell: t => <TicketStatusBadge status={t.status} />, sortValue: t => TICKET_STATUS_META[t.status].label },
    {
      key: 'coverage', header: 'الضمان', hideOnMobile: true, cell: t => <CoverageBadge covered={t.warranty_covered} />,
    },
    {
      key: 'tech', header: 'الفني', hideOnMobile: true,
      cell: t => t.assignee_id ? (techName.get(t.assignee_id) ?? 'غير معروف') : <span className="text-neutral-500">غير مسنَدة</span>,
      sortValue: t => (t.assignee_id ? techName.get(t.assignee_id) ?? '' : '؀'),
    },
    {
      key: 'scheduled', header: 'الموعد', hideOnMobile: true,
      cell: t => {
        if (!t.scheduled_date) return <span className="text-neutral-500">—</span>
        const late = isTicketOverdue(t, today) ? ticketDaysLate(t, today) : null
        return (
          <span className={late ? 'text-danger-700 font-medium' : ''}>
            {formatDate(t.scheduled_date)}{late ? ` (متأخر ${formatNumber(late, 0)} يوم)` : ''}
          </span>
        )
      },
      sortValue: t => t.scheduled_date ?? '9999-12-31',
    },
  ], [customerName, techName, today])

  return (
    <div>
      {missingTable && <MaintenanceMigrationNotice />}
      <PageHeader
        title="تذاكر الصيانة"
        description="بلاغات الأعطال والزيارات الدورية: من الفتح والإسناد حتى الحل والإغلاق."
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={() => { setInitialWarranty(''); setCreating(true) }} disabled={missingTable}>تذكرة جديدة</Button>}
      />

      {!missingTable && !error && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
          <StatCard label="تذاكر فعّالة" value={formatNumber(stats.active, 0)} icon={Wrench} />
          <StatCard label="عالية أو عاجلة" value={formatNumber(stats.urgent, 0)} icon={Wrench} />
          <StatCard label="زيارات متأخرة" value={formatNumber(stats.overdue, 0)} icon={Wrench} />
          <StatCard label="بلا فني" value={formatNumber(stats.unassigned, 0)} icon={Wrench} />
        </div>
      )}

      <DataTable<MaintenanceTicket>
        rows={rows}
        columns={columns}
        getRowId={t => t.id}
        caption="تذاكر الصيانة"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={t => ticketSearchText(t, t.customer_id ? customerName.get(t.customer_id) : '')}
        searchPlaceholder="بحث بالرقم أو العنوان أو العميل..."
        onRowClick={t => navigate(`/admin/maintenance/${t.id}`)}
        initialSort={{ key: 'priority', dir: 'asc' }}
        empty={{
          title: tickets.length === 0 ? 'لا تذاكر صيانة بعد' : 'لا تذاكر بهذه الحالة',
          description: tickets.length === 0 ? 'افتح تذكرة عند بلاغ عطل من عميل، أو لجدولة زيارة دورية.' : undefined,
          icon: Wrench,
          action: tickets.length === 0 && !missingTable ? <Button size="sm" onClick={() => setCreating(true)}>تذكرة جديدة</Button> : undefined,
        }}
        toolbar={
          <div className="w-44">
            <Select aria-label="حالة التذكرة" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
              <option value="active">الفعّالة</option>
              <option value="all">كل الحالات</option>
              {TICKET_STATUS_LIST.map(s => <option key={s} value={s}>{TICKET_STATUS_META[s].label}</option>)}
            </Select>
          </div>
        }
      />

      <TicketFormDrawer
        open={creating}
        onClose={() => setCreating(false)}
        initial={initialWarranty ? { warranty_id: initialWarranty } : undefined}
        onSaved={id => { if (id) navigate(`/admin/maintenance/${id}`); else refetch() }}
      />
    </div>
  )
}
