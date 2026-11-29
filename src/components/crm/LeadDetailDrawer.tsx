import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeftRight, Calendar, CalendarPlus, FileText, Mail, MessageCircle, Phone, Send, StickyNote, UserCheck, UserPlus, Users,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useCrmActions, useFollowUps, useLeadActivities } from '../../hooks/useCrm'
import {
  ACTIVITY_TYPES, CONTACT_SOURCES, LEAD_STAGES, MANUAL_ACTIVITY_TYPES, STAGE_META, governorateLabel,
  isClosedStage, nextStage, whatsappLink,
} from '../../lib/crm'
import { formatCurrency, formatDate, formatDateTime } from '../../lib/format'
import type { Lead, LeadActivity, LeadActivityType, LeadStage } from '../../types'
import Button from '../ui/Button'
import { ConfirmDialog, Drawer } from '../ui/Dialog'
import { Field, Select, Textarea } from '../ui/Field'
import { SkeletonRows } from '../ui/Skeleton'
import { FollowUpDialog, FollowUpList, LostReasonDialog, StageBadge } from './CrmBits'

// ======================================================
// تفاصيل العميل المحتمل: بياناته، نقل المرحلة، التحويل إلى عميل،
// المتابعات، وسجل النشاط (يُسجَّل تغيير المرحلة تلقائياً في القاعدة).
// ======================================================

type ManualType = Exclude<LeadActivityType, 'stage_change' | 'converted'>

const ACTIVITY_ICON: Record<LeadActivityType, typeof Phone> = {
  note: StickyNote, call: Phone, whatsapp: MessageCircle, visit: Users, email: Mail,
  stage_change: ArrowLeftRight, converted: UserCheck,
}

function activityText(a: LeadActivity): string {
  if (a.activity_type === 'stage_change') {
    const from = a.from_stage ? STAGE_META[a.from_stage].label : '—'
    const to = a.to_stage ? STAGE_META[a.to_stage].label : '—'
    return `نُقل من «${from}» إلى «${to}»${a.body ? ` — السبب: ${a.body}` : ''}`
  }
  if (a.activity_type === 'converted') return 'حُوّل إلى عميل'
  return a.body
}

export default function LeadDetailDrawer({ lead, open, onClose, onChanged, onEdit }: {
  lead: Lead | null
  open: boolean
  onClose: () => void
  /** يُستدعى بعد أي تغيير ليعيد الأب تحميل القائمة */
  onChanged: () => void
  onEdit: (lead: Lead) => void
}) {
  const { moveLead, convertLead, addActivity, deleteLead, isSubmitting } = useCrmActions()
  const activities = useLeadActivities(open ? lead?.id : undefined)
  const followUps = useFollowUps({ leadId: lead?.id }, open && Boolean(lead))

  const [lostOpen, setLostOpen] = useState(false)
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [actType, setActType] = useState<ManualType>('note')
  const [actBody, setActBody] = useState('')
  const [actError, setActError] = useState<string | null>(null)

  useEffect(() => {
    if (open) { setActType('note'); setActBody(''); setActError(null) }
  }, [open, lead?.id])

  if (!lead) return null

  const refreshAll = () => { onChanged(); activities.refetch(); followUps.refetch() }

  const move = async (stage: LeadStage, reason = '') => {
    const { error } = await moveLead(lead.id, stage, reason)
    if (error) { toast.error(error); return false }
    toast.success(`نُقل إلى «${STAGE_META[stage].label}»`)
    setLostOpen(false)
    refreshAll()
    return true
  }

  const onSelectStage = (value: string) => {
    if (!value) return
    if (value === 'lost') { setLostOpen(true); return }
    move(value as LeadStage)
  }

  const convert = async () => {
    const { error } = await convertLead(lead.id)
    if (error) { toast.error(error); return }
    toast.success('تم التحويل إلى عميل')
    refreshAll()
  }

  const submitActivity = async () => {
    if (actBody.trim().length < 2) { setActError('اكتب تفاصيل النشاط'); return }
    const { error } = await addActivity(lead.id, actType, actBody)
    if (error) { setActError(error); return }
    setActBody(''); setActError(null)
    toast.success('سُجّل النشاط')
    activities.refetch()
  }

  const remove = async () => {
    const { error } = await deleteLead(lead.id)
    if (error) { toast.error(error); return }
    toast.success('حُذف العميل المحتمل')
    setDeleteOpen(false)
    onChanged()
    onClose()
  }

  const next = nextStage(lead.stage)
  const wa = whatsappLink(lead.phone)

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={lead.name}
        description={lead.interest || undefined}
        footer={
          <>
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>حذف</Button>
            <Link to={`/admin/quotes/new?lead=${lead.id}`} className="btn-secondary text-sm inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4" aria-hidden /> عرض سعر
            </Link>
            <Button variant="secondary" onClick={() => onEdit(lead)}>تعديل البيانات</Button>
          </>
        }
      >
        <div className="space-y-7">
          {/* الحالة والمرحلة */}
          <section aria-label="المرحلة" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StageBadge stage={lead.stage} />
              {lead.stage === 'lost' && lead.lost_reason && (
                <span className="text-sm text-fg-muted">السبب: {lead.lost_reason}</span>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {next && (
                <Button size="sm" onClick={() => move(next)} loading={isSubmitting}>
                  التالي: {STAGE_META[next].label}
                </Button>
              )}
              <div className="w-44">
                <Select aria-label="نقل إلى مرحلة" value="" onChange={e => onSelectStage(e.target.value)} disabled={isSubmitting}>
                  <option value="">نقل إلى…</option>
                  {LEAD_STAGES.filter(s => s !== lead.stage).map(s => (
                    <option key={s} value={s}>{STAGE_META[s].label}</option>
                  ))}
                </Select>
              </div>
            </div>
          </section>

          {/* التحويل إلى عميل */}
          <section aria-label="التحويل إلى عميل">
            {lead.customer_id ? (
              <p className="flex items-center gap-2 rounded-lg bg-success-50 p-3 text-sm text-success-700">
                <UserCheck className="w-4 h-4" aria-hidden />
                محوَّل إلى عميل —{' '}
                <Link to={`/admin/customers/${lead.customer_id}`} className="font-bold underline">عرض ملف العميل</Link>
              </p>
            ) : (
              <div className={lead.stage === 'won' ? 'rounded-lg bg-success-50 border border-success-200 p-3' : ''}>
                {lead.stage === 'won' && (
                  <p className="text-sm text-success-700 mb-2">تم البيع. حوّله إلى عميل ليُحفظ في سجل العملاء.</p>
                )}
                <Button size="sm" variant={lead.stage === 'won' ? 'primary' : 'secondary'}
                  icon={<UserPlus className="w-4 h-4" aria-hidden />} onClick={convert} loading={isSubmitting}>
                  تحويل إلى عميل
                </Button>
              </div>
            )}
          </section>

          {/* البيانات */}
          <section aria-label="البيانات">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Info label="الهاتف">
                {lead.phone ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <a href={`tel:${lead.phone}`} dir="ltr" className="nums text-primary-700 hover:underline">{lead.phone}</a>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-success-700 hover:underline">واتساب</a>}
                  </span>
                ) : '—'}
              </Info>
              <Info label="البريد">{lead.email ? <a href={`mailto:${lead.email}`} dir="ltr" className="text-primary-700 hover:underline">{lead.email}</a> : '—'}</Info>
              <Info label="المحافظة">{governorateLabel(lead.governorate)}</Info>
              <Info label="المصدر">{CONTACT_SOURCES[lead.source]}</Info>
              <Info label="القيمة المتوقعة">
                {lead.expected_value != null ? <span className="nums">{formatCurrency(lead.expected_value, lead.currency)}</span> : '—'}
              </Info>
              <Info label="الإغلاق المتوقع">{lead.expected_close_date ? formatDate(lead.expected_close_date) : '—'}</Info>
              <Info label="تاريخ الإضافة">{formatDate(lead.created_at)}</Info>
              {isClosedStage(lead.stage) && <Info label="تاريخ الإغلاق">{formatDate(lead.closed_at)}</Info>}
            </dl>
            {lead.notes && <p className="mt-3 text-sm text-fg-muted whitespace-pre-line">{lead.notes}</p>}
          </section>

          {/* المتابعات */}
          <section aria-labelledby="lead-followups-title">
            <div className="flex items-center justify-between gap-3 mb-2">
              <h3 id="lead-followups-title" className="font-bold text-fg">المتابعات</h3>
              <Button size="sm" variant="secondary" icon={<CalendarPlus className="w-4 h-4" aria-hidden />}
                onClick={() => setFollowUpOpen(true)}>متابعة جديدة</Button>
            </div>
            <FollowUpList followUps={followUps.followUps} onChanged={refreshAll} emptyText="لا توجد متابعات لهذا العميل المحتمل." />
          </section>

          {/* سجل النشاط */}
          <section aria-labelledby="lead-activity-title">
            <h3 id="lead-activity-title" className="font-bold text-fg mb-3">سجل النشاط</h3>

            <div className="rounded-xl border border-line bg-bg p-3 space-y-3 mb-4">
              <Field label="نوع النشاط">
                <Select value={actType} onChange={e => setActType(e.target.value as ManualType)}>
                  {MANUAL_ACTIVITY_TYPES.map(t => <option key={t} value={t}>{ACTIVITY_TYPES[t]}</option>)}
                </Select>
              </Field>
              <Field label="التفاصيل" error={actError}>
                <Textarea rows={2} value={actBody} placeholder="ماذا حدث؟ وما الاتفاق؟"
                  onChange={e => { setActBody(e.target.value); setActError(null) }} />
              </Field>
              <Button size="sm" icon={<Send className="w-4 h-4" aria-hidden />} onClick={submitActivity} loading={isSubmitting}>
                تسجيل النشاط
              </Button>
            </div>

            {activities.isLoading ? (
              <SkeletonRows columns={2} rows={3} />
            ) : activities.activities.length === 0 ? (
              <p className="text-sm text-neutral-600">لا يوجد نشاط مسجَّل بعد.</p>
            ) : (
              <ol className="space-y-3">
                {activities.activities.map(a => {
                  const Icon = ACTIVITY_ICON[a.activity_type]
                  return (
                    <li key={a.id} className="flex gap-3">
                      <span className="mt-0.5 w-7 h-7 flex-shrink-0 rounded-full bg-neutral-100 text-neutral-700 flex items-center justify-center">
                        <Icon className="w-3.5 h-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm text-fg">
                          <span className="font-medium">{ACTIVITY_TYPES[a.activity_type]}</span>
                          {activityText(a) && <span className="text-fg-muted"> — {activityText(a)}</span>}
                        </p>
                        <p className="text-xs text-neutral-600 mt-0.5 nums flex items-center gap-1">
                          <Calendar className="w-3 h-3" aria-hidden />{formatDateTime(a.created_at)}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        </div>
      </Drawer>

      <LostReasonDialog open={lostOpen} onClose={() => setLostOpen(false)} leadName={lead.name}
        loading={isSubmitting} onConfirm={reason => move('lost', reason)} />
      <FollowUpDialog open={followUpOpen} onClose={() => setFollowUpOpen(false)}
        target={{ leadId: lead.id }} onSaved={() => { followUps.refetch() }} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={remove}
        loading={isSubmitting}
        title="حذف العميل المحتمل؟"
        description="سيُحذف مع سجل نشاطه ومتابعاته نهائياً. إن كان محوَّلاً إلى عميل فيبقى العميل كما هو."
        confirmLabel="حذف نهائياً"
      />
    </>
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-neutral-600">{label}</dt>
      <dd className="text-fg font-medium mt-0.5">{children}</dd>
    </div>
  )
}
