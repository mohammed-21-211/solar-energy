import { useEffect, useState } from 'react'
import { AlertTriangle, Check, RotateCcw, Trash2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCrmActions } from '../../hooks/useCrm'
import {
  FOLLOW_UP_BUCKETS, STAGE_META, defaultFollowUpDue, followUpBucket, fromLocalInputValue,
  hasAnyError, validateFollowUp, type FollowUpErrors,
} from '../../lib/crm'
import { formatDateTime } from '../../lib/format'
import type { FollowUp, LeadStage } from '../../types'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { ConfirmDialog, Dialog } from '../ui/Dialog'
import { Field, Input, Textarea } from '../ui/Field'

// ======================================================
// عناصر CRM المشتركة: الشارات، تنبيه الترحيل، قائمة المتابعات،
// نافذة متابعة جديدة، ونافذة سبب خسارة الصفقة.
// ======================================================

export function StageBadge({ stage }: { stage: LeadStage }) {
  const meta = STAGE_META[stage]
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}

export function CrmMigrationNotice() {
  return (
    <div className="mb-6 flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        جداول إدارة العملاء غير مطبَّقة على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000007_crm.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}

// ------------------------------------------------------
// قائمة المتابعات (إنجاز / إلغاء / إعادة فتح / حذف)
// ------------------------------------------------------
export function FollowUpList({ followUps, onChanged, emptyText = 'لا توجد متابعات.', target }: {
  followUps: FollowUp[]
  onChanged: () => void
  emptyText?: string
  /** يعرض اسم صاحب المتابعة (في الصفحات التي تجمع متابعات كثيرين) */
  target?: (f: FollowUp) => string | null
}) {
  const { setFollowUpStatus, deleteFollowUp, isSubmitting } = useCrmActions()
  const [toDelete, setToDelete] = useState<FollowUp | null>(null)

  if (followUps.length === 0) return <p className="text-sm text-neutral-600">{emptyText}</p>

  const setStatus = async (f: FollowUp, status: FollowUp['status']) => {
    const { error } = await setFollowUpStatus(f.id, status)
    if (error) { toast.error(error); return }
    if (status === 'done') toast.success('سُجّلت المتابعة كمنجزة')
    onChanged()
  }

  const remove = async () => {
    if (!toDelete) return
    const { error } = await deleteFollowUp(toDelete.id)
    if (error) { toast.error(error); return }
    toast.success('حُذفت المتابعة')
    setToDelete(null)
    onChanged()
  }

  return (
    <>
      <ul className="divide-y divide-line">
        {followUps.map(f => {
          const bucket = followUpBucket(f)
          const meta = FOLLOW_UP_BUCKETS[bucket]
          const who = target?.(f)
          return (
            <li key={f.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={f.status === 'pending' ? 'font-medium text-fg' : 'font-medium text-neutral-600 line-through'}>{f.title}</p>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>
                {who && <p className="text-sm text-fg-muted mt-0.5">{who}</p>}
                <p className="text-xs text-neutral-600 mt-1 nums">{formatDateTime(f.due_at)}</p>
                {f.note && <p className="text-sm text-fg-muted mt-1">{f.note}</p>}
              </div>
              <div className="flex items-center gap-1">
                {f.status === 'pending' ? (
                  <>
                    <Button size="sm" variant="secondary" icon={<Check className="w-4 h-4" aria-hidden />}
                      disabled={isSubmitting} onClick={() => setStatus(f, 'done')}>تم</Button>
                    <button type="button" className="icon-btn" aria-label={`إلغاء المتابعة: ${f.title}`}
                      disabled={isSubmitting} onClick={() => setStatus(f, 'cancelled')}>
                      <X className="w-4 h-4" aria-hidden />
                    </button>
                  </>
                ) : (
                  <button type="button" className="icon-btn" aria-label={`إعادة فتح المتابعة: ${f.title}`}
                    disabled={isSubmitting} onClick={() => setStatus(f, 'pending')}>
                    <RotateCcw className="w-4 h-4" aria-hidden />
                  </button>
                )}
                <button type="button" className="icon-btn" aria-label={`حذف المتابعة: ${f.title}`}
                  disabled={isSubmitting} onClick={() => setToDelete(f)}>
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        loading={isSubmitting}
        title="حذف المتابعة؟"
        description={toDelete ? `ستُحذف المتابعة «${toDelete.title}» نهائياً.` : undefined}
        confirmLabel="حذف نهائياً"
      />
    </>
  )
}

// ------------------------------------------------------
// نافذة متابعة جديدة (لعميل محتمل أو لعميل)
// ------------------------------------------------------
export function FollowUpDialog({ open, onClose, target, onSaved }: {
  open: boolean
  onClose: () => void
  target: { leadId?: string; customerId?: string }
  onSaved: () => void
}) {
  const { createFollowUp, isSubmitting } = useCrmActions()
  const [form, setForm] = useState({ title: '', note: '', due_at: defaultFollowUpDue() })
  const [errors, setErrors] = useState<FollowUpErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setForm({ title: '', note: '', due_at: defaultFollowUpDue() })
      setErrors({}); setSubmitError(null)
    }
  }, [open])

  const submit = async () => {
    const found = validateFollowUp(form)
    setErrors(found)
    if (hasAnyError(found)) return
    const { error } = await createFollowUp({
      lead_id: target.leadId ?? null,
      customer_id: target.customerId ?? null,
      title: form.title.trim(),
      note: form.note.trim(),
      due_at: fromLocalInputValue(form.due_at)!,
    })
    if (error) { setSubmitError(error); return }
    toast.success('أُضيفت المتابعة')
    onSaved()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="متابعة جديدة"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>إضافة المتابعة</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="العنوان" required error={errors.title}>
          <Input value={form.title} placeholder="مثال: الاتصال لتأكيد موعد الزيارة"
            onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
        </Field>
        <Field label="الموعد" required error={errors.due_at}>
          <Input type="datetime-local" dir="ltr" value={form.due_at}
            onChange={e => setForm(f => ({ ...f, due_at: e.target.value }))} />
        </Field>
        <Field label="ملاحظة">
          <Textarea rows={3} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
        </Field>
        {submitError && <p role="alert" className="text-sm text-danger-600">{submitError}</p>}
      </div>
    </Dialog>
  )
}

// ------------------------------------------------------
// سبب خسارة الصفقة (إلزامي — تفرضه القاعدة أيضاً)
// ------------------------------------------------------
export function LostReasonDialog({ open, onClose, onConfirm, loading, leadName }: {
  open: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
  loading?: boolean
  leadName?: string
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (open) { setReason(''); setError(null) } }, [open])

  const submit = () => {
    if (reason.trim().length < 2) { setError('اكتب سبب خسارة الصفقة'); return }
    onConfirm(reason.trim())
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="سبب خسارة الصفقة"
      description={leadName}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button variant="danger" onClick={submit} loading={loading}>تأكيد الخسارة</Button>
        </>
      }
    >
      <Field label="السبب" required error={error} hint="مثل: اختار منافساً بسعر أقل، أو أجّل المشروع. يفيد في تحليل أسباب الخسارة لاحقاً.">
        <Textarea rows={3} value={reason} onChange={e => { setReason(e.target.value); setError(null) }} />
      </Field>
    </Dialog>
  )
}
