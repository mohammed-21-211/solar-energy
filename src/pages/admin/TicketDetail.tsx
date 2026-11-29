import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, Ban, CheckCircle2, Lock, PackageSearch, Pencil, PlayCircle, RotateCcw, Trash2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useMaintenanceActions, useTicket, useTickets } from '../../hooks/useMaintenance'
import { useTeamMembers } from '../../hooks/useProjects'
import { governorateLabel } from '../../lib/crm'
import { formatDate, formatDateTime, formatNumber } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import {
  TICKET_CATEGORY_LABELS, TICKET_TYPE_LABELS, activeTicketsByTechnician, allowedTicketTransitions, assignableTechnicians,
  canDeleteTicket, eventSummary, isTicketClosed, isTicketOverdue, ticketDaysLate, transitionBlocker, transitionNoteKind,
  warrantyState,
} from '../../lib/maintenance'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field, Select, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import {
  CoverageBadge, MaintenanceMigrationNotice, TicketFormDrawer, TicketPriorityBadge, TicketStatusBadge, WarrantyStateBadge,
} from '../../components/maintenance/MaintenanceBits'
import type { TicketStatus } from '../../types'

// ======================================================
// صفحة التذكرة: التفاصيل، الإسناد لفني، تغيير الحالة (وصف الحل وسبب الإلغاء إلزاميان)، السجل والملاحظات.
// التذكرة المغلقة/الملغاة مجمَّدة؛ المغلقة تُعاد فتحها، والملغاة نهائية.
// ======================================================

const ACTIONS: Record<TicketStatus, { label: string; icon: typeof PlayCircle; variant: 'primary' | 'secondary' | 'danger' }> = {
  open:          { label: 'إعادة للمفتوحة', icon: RotateCcw, variant: 'secondary' },
  in_progress:   { label: 'بدء المعالجة', icon: PlayCircle, variant: 'primary' },
  waiting_parts: { label: 'بانتظار قطع', icon: PackageSearch, variant: 'secondary' },
  resolved:      { label: 'تسجيل الحل', icon: CheckCircle2, variant: 'primary' },
  closed:        { label: 'إغلاق التذكرة', icon: Lock, variant: 'secondary' },
  cancelled:     { label: 'إلغاء التذكرة', icon: Ban, variant: 'danger' },
}

const Info = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-neutral-600 mb-0.5">{label}</dt>
    <dd className="text-fg">{children}</dd>
  </div>
)

export default function AdminTicketDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { ticket, events, customer, project, warranty, isLoading, error, missingTable, refetch } = useTicket(id)
  const { tickets: allTickets, refetch: refetchTickets } = useTickets()
  const { members } = useTeamMembers()
  const { setStatus, assignTicket, addNote, deleteTicket, isSubmitting } = useMaintenanceActions()
  const [pending, setPending] = useState<TicketStatus | null>(null)
  const [note, setNote] = useState('')
  const [newNote, setNewNote] = useState('')
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const today = todayISO()
  const load = useMemo(() => activeTicketsByTechnician(allTickets), [allTickets])

  if (isLoading) return <SkeletonRows columns={3} />
  if (missingTable) return <MaintenanceMigrationNotice />
  if (error) return <ErrorState message={error} onRetry={refetch} />
  if (!ticket) {
    return <EmptyState title="التذكرة غير موجودة" action={<Link to="/admin/maintenance" className="btn-secondary text-sm">العودة إلى التذاكر</Link>} />
  }

  const closed = isTicketClosed(ticket.status)
  const transitions = allowedTicketTransitions(ticket.status)
  const technicians = assignableTechnicians(members, ticket.assignee_id)
  const techName = ticket.assignee_id ? members.find(m => m.id === ticket.assignee_id)?.full_name ?? 'غير معروف' : null
  const late = isTicketOverdue(ticket, today) ? ticketDaysLate(ticket, today) : null
  const noteKind = pending ? transitionNoteKind(pending) : 'optional'
  const blocker = pending ? transitionBlocker(ticket, pending) : null

  const closeDialog = () => { setPending(null); setNote('') }

  const run = async () => {
    if (!pending) return
    const { error: err } = await setStatus(ticket.id, pending, note.trim())
    if (err) { toast.error(err); return }
    toast.success('تم تحديث حالة التذكرة')
    closeDialog()
    refetch()
    refetchTickets()
  }

  const assign = async (value: string) => {
    const { error: err } = await assignTicket(ticket.id, value || null)
    if (err) { toast.error(err); return }
    toast.success(value ? 'أُسنِدت التذكرة' : 'أُلغي الإسناد')
    refetch()
    refetchTickets()
  }

  const submitNote = async () => {
    if (!newNote.trim()) return
    const { error: err } = await addNote(ticket.id, newNote)
    if (err) { toast.error(err); return }
    setNewNote('')
    refetch()
  }

  const remove = async () => {
    const { error: err } = await deleteTicket(ticket.id)
    if (err) { toast.error(err); return }
    toast.success('حُذفت التذكرة')
    navigate('/admin/maintenance')
  }

  const describe = (s: TicketStatus): string => {
    if (s === 'resolved') return 'اكتب ما تم فعله لحل المشكلة. يُحفظ في التذكرة ويظهر في سجلها.'
    if (s === 'cancelled') return 'تُجمَّد التذكرة نهائياً ولا يمكن إعادة فتحها.'
    if (s === 'closed') return 'تُجمَّد التذكرة. يمكن إعادة فتحها لاحقاً عند عودة العطل.'
    if (s === 'in_progress' && ticket.status === 'closed') return 'يُفكّ التجميد وتعود التذكرة قيد المعالجة.'
    return 'يمكنك إضافة ملاحظة تُحفظ في سجل التذكرة.'
  }

  return (
    <div>
      <Link to="/admin/maintenance" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> كل التذاكر
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl text-fg flex flex-wrap items-center gap-3">
            <span>{ticket.title}</span>
            <TicketStatusBadge status={ticket.status} />
          </h1>
          <p className="text-sm text-neutral-600 mt-1.5 flex flex-wrap items-center gap-2">
            <span dir="ltr" className="font-mono">{ticket.ticket_number}</span>
            <span>· {TICKET_TYPE_LABELS[ticket.ticket_type]}</span>
            <TicketPriorityBadge priority={ticket.priority} />
            <CoverageBadge covered={ticket.warranty_covered} />
          </p>
          {ticket.status === 'cancelled' && ticket.cancel_reason && (
            <p className="text-xs text-danger-700 mt-1">سبب الإلغاء: {ticket.cancel_reason}</p>
          )}
          {late !== null && late > 0 && (
            <p className="text-xs text-danger-700 mt-1 font-medium">متأخرة {formatNumber(late, 0)} يوم عن موعد الزيارة</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!closed && <Button variant="secondary" icon={<Pencil className="w-4 h-4" aria-hidden />} onClick={() => setEditing(true)}>تعديل</Button>}
          {transitions.map(s => {
            const meta = ACTIONS[s]
            const reopen = (ticket.status === 'closed' || ticket.status === 'resolved') && s === 'in_progress'
            const resume = ticket.status === 'waiting_parts' && s === 'in_progress'
            const Icon = reopen ? RotateCcw : meta.icon
            const label = reopen ? 'إعادة فتح التذكرة' : resume ? 'استئناف المعالجة' : meta.label
            return <Button key={s} variant={meta.variant} icon={<Icon className="w-4 h-4" aria-hidden />} onClick={() => setPending(s)}>{label}</Button>
          })}
          {canDeleteTicket(ticket.status) && (
            <Button variant="ghost" icon={<Trash2 className="w-4 h-4" aria-hidden />} onClick={() => setDeleting(true)}>حذف</Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        <div className="space-y-6 min-w-0">
          <Card title="وصف المشكلة">
            <p className="text-sm text-fg whitespace-pre-line leading-relaxed">{ticket.description || 'لم يُكتب وصف.'}</p>
          </Card>

          {ticket.resolution && (
            <Card title="الحل">
              <p className="text-sm text-fg whitespace-pre-line leading-relaxed">{ticket.resolution}</p>
              {ticket.resolved_at && <p className="text-xs text-neutral-600 mt-2">سُجّل في {formatDateTime(ticket.resolved_at)}</p>}
            </Card>
          )}

          <Card title="سجل التذكرة" description="الأحدث أولاً">
            <div className="mb-4 space-y-2">
              <Field label="ملاحظة جديدة" hint="تُضاف للسجل ولا تُعدَّل بعد ذلك">
                <Textarea rows={2} value={newNote} onChange={e => setNewNote(e.target.value)} />
              </Field>
              <Button size="sm" variant="secondary" onClick={submitNote} disabled={!newNote.trim()} loading={isSubmitting}>إضافة ملاحظة</Button>
            </div>
            <ol className="space-y-3" aria-label="سجل التذكرة">
              {events.map(e => (
                <li key={e.id} className="border-s-2 border-line ps-3">
                  <p className="text-sm text-fg">
                    {eventSummary(e)}
                    {e.kind === 'status' && e.body && <span className="block text-neutral-600 mt-0.5 whitespace-pre-line">{e.body}</span>}
                  </p>
                  <p className="text-xs text-neutral-600 mt-0.5">{formatDateTime(e.created_at)}</p>
                </li>
              ))}
              {events.length === 0 && <li className="text-sm text-neutral-600">لا أحداث بعد.</li>}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="الفني المسؤول">
            {closed ? (
              <p className="text-sm text-fg">{techName ?? 'غير مسنَدة'}</p>
            ) : (
              <Field label="إسناد لفني" hint="يلزم فني قبل بدء المعالجة">
                <Select value={ticket.assignee_id ?? ''} onChange={e => assign(e.target.value)} disabled={isSubmitting}>
                  <option value="">غير مسنَدة</option>
                  {technicians.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}{m.is_active ? '' : ' (مؤرشف)'} — {formatNumber(load.get(m.id) ?? 0, 0)} فعّالة
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </Card>

          <Card title="التفاصيل">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              <Info label="العميل">
                {customer ? <Link to={`/admin/customers/${customer.id}`} className="text-primary-700 hover:underline">{customer.name}</Link> : '—'}
              </Info>
              <Info label="المشروع">
                {project ? <Link to={`/admin/projects/${project.id}`} className="text-primary-700 hover:underline">{project.name}</Link> : '—'}
              </Info>
              <Info label="الفئة">{TICKET_CATEGORY_LABELS[ticket.category]}</Info>
              <Info label="موعد الزيارة">{ticket.scheduled_date ? formatDate(ticket.scheduled_date) : '—'}</Info>
              <Info label="المحافظة">{ticket.governorate ? governorateLabel(ticket.governorate) : '—'}</Info>
              <Info label="فُتحت في">{formatDate(ticket.created_at)}</Info>
              {ticket.closed_at && <Info label="أُغلقت في">{formatDate(ticket.closed_at)}</Info>}
              <div className="col-span-2"><Info label="عنوان الموقع">{ticket.site_address || '—'}</Info></div>
            </dl>
          </Card>

          {warranty && (
            <Card title="الضمان المرتبط">
              <p className="text-sm font-medium text-fg">{warranty.item_name}</p>
              <p className="text-xs text-neutral-600 mt-1">
                من {formatDate(warranty.start_date)} إلى {formatDate(warranty.end_date)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 items-center">
                <WarrantyStateBadge state={warrantyState(warranty, today)} />
                <span className="text-xs text-neutral-600">التغطية لحظة الفتح: {ticket.warranty_covered ? 'مغطاة' : 'خارج الضمان'}</span>
              </div>
            </Card>
          )}
        </div>
      </div>

      <Dialog
        open={pending !== null}
        onClose={closeDialog}
        title={pending ? `${pending === 'in_progress' && ticket.status !== 'open' && ticket.status !== 'waiting_parts' ? 'إعادة فتح التذكرة' : ACTIONS[pending].label}؟` : ''}
        description={pending ? describe(pending) : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog}>تراجع</Button>
            <Button variant={pending === 'cancelled' ? 'danger' : 'primary'} onClick={run} loading={isSubmitting}
              disabled={Boolean(blocker) || (noteKind !== 'optional' && !note.trim())}>تأكيد</Button>
          </>
        }
      >
        {blocker && <p className="text-sm text-warning-800 bg-warning-50 border border-warning-200 rounded-lg p-3 mb-3">{blocker}</p>}
        <Field
          label={noteKind === 'resolution' ? 'وصف الحل' : noteKind === 'reason' ? 'سبب الإلغاء' : 'ملاحظة'}
          required={noteKind !== 'optional'}
        >
          <Textarea rows={3} value={note} onChange={e => setNote(e.target.value)} />
        </Field>
      </Dialog>

      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={remove} loading={isSubmitting}
        title="حذف التذكرة؟" confirmLabel="حذف" description="تُحذف التذكرة وسجلها نهائياً." />

      <TicketFormDrawer open={editing} onClose={() => setEditing(false)} ticket={ticket} onSaved={() => refetch()} />
    </div>
  )
}
