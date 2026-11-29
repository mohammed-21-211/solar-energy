import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCustomers } from '../../hooks/useCrm'
import { useMaintenanceActions, useWarranties } from '../../hooks/useMaintenance'
import { useProjects, useTeamMembers } from '../../hooks/useProjects'
import { GOVERNORATES } from '../../lib/crm'
import { formatDate } from '../../lib/format'
import {
  COVERAGE_LABELS, COVERAGE_LIST, EMPTY_TICKET_FORM, EMPTY_WARRANTY_FORM, TICKET_CATEGORY_LABELS, TICKET_CATEGORY_LIST,
  TICKET_PRIORITY_LIST, TICKET_PRIORITY_META, TICKET_STATUS_META, TICKET_TYPE_LABELS, TICKET_TYPE_LIST, WARRANTY_STATE_META,
  assignableTechnicians, computeWarrantyEnd, hasErrors, ticketToForm, validateTicket, validateWarranty, warrantyToForm,
  type TicketErrors, type TicketForm, type WarrantyErrors, type WarrantyForm, type WarrantyState,
} from '../../lib/maintenance'
import type { MaintenanceTicket, TicketPriority, TicketStatus, Warranty } from '../../types'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Drawer } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'

// ======================================================
// عناصر الصيانة المشتركة: الشارات، تنبيه الترحيل، ونموذجا التذكرة والضمان (إنشاء/تعديل)
// ======================================================

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const meta = TICKET_STATUS_META[status]
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  const meta = TICKET_PRIORITY_META[priority]
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

export function WarrantyStateBadge({ state }: { state: WarrantyState }) {
  const meta = WARRANTY_STATE_META[state]
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}

/** لقطة التغطية لحظة إنشاء التذكرة: null = بلا ضمان مرتبط */
export function CoverageBadge({ covered }: { covered: boolean | null }) {
  if (covered === null) return <Badge tone="neutral">بلا ضمان</Badge>
  return covered ? <Badge tone="success" dot>مغطاة بالضمان</Badge> : <Badge tone="warning" dot>خارج الضمان</Badge>
}

export function MaintenanceMigrationNotice() {
  return (
    <div className="mb-6 flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        جداول الصيانة غير مطبَّقة على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000011_maintenance.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}

/** إنشاء تذكرة أو تعديل حقولها العادية. العميل والمشروع والضمان تُحدَّد عند الإنشاء فقط (تُثبَّت لقطة التغطية حينها) */
export function TicketFormDrawer({ open, onClose, ticket, initial, onSaved }: {
  open: boolean
  onClose: () => void
  /** تذكرة قيد التعديل؛ بدونها يكون إنشاءً */
  ticket?: MaintenanceTicket | null
  /** قيم أولية للإنشاء (مثلاً من ضمان) */
  initial?: Partial<TicketForm>
  onSaved: (id: string | null) => void
}) {
  const { customers } = useCustomers()
  const { projects } = useProjects()
  const { warranties } = useWarranties()
  const { members } = useTeamMembers()
  const { createTicket, updateTicket, isSubmitting } = useMaintenanceActions()
  const [form, setForm] = useState<TicketForm>({ ...EMPTY_TICKET_FORM, ...initial })
  const [errors, setErrors] = useState<TicketErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const editing = Boolean(ticket)

  useEffect(() => {
    if (!open) return
    setForm(ticket ? ticketToForm(ticket) : { ...EMPTY_TICKET_FORM, ...initial })
    setErrors({})
    setSubmitted(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // فتح النموذج من ضمان (قيمة أولية): نملأ العميل والمشروع منه حين تصل قائمة الضمانات
  useEffect(() => {
    if (!open || editing || !form.warranty_id || form.customer_id) return
    const w = warranties.find(x => x.id === form.warranty_id)
    if (w) setForm(f => ({ ...f, customer_id: w.customer_id ?? f.customer_id, project_id: w.project_id ?? f.project_id }))
  }, [open, editing, warranties, form.warranty_id, form.customer_id])

  const set = <K extends keyof TicketForm>(key: K, value: TicketForm[K]) => {
    const next = { ...form, [key]: value }
    setForm(next)
    if (submitted) setErrors(validateTicket(next, !editing))
  }

  /** اختيار ضمان يملأ العميل والمشروع منه (كما يفعل الخادم) */
  const pickWarranty = (id: string) => {
    const w = warranties.find(x => x.id === id)
    const next = { ...form, warranty_id: id }
    if (w?.customer_id) next.customer_id = w.customer_id
    if (w?.project_id) next.project_id = w.project_id
    setForm(next)
    if (submitted) setErrors(validateTicket(next, !editing))
  }

  /** تغيير العميل يُسقط الضمان والمشروع إن كانا لعميل آخر */
  const pickCustomer = (id: string) => {
    const next = { ...form, customer_id: id }
    const w = warranties.find(x => x.id === form.warranty_id)
    const p = projects.find(x => x.id === form.project_id)
    if (w?.customer_id && w.customer_id !== id) next.warranty_id = ''
    if (p?.customer_id && p.customer_id !== id) next.project_id = ''
    setForm(next)
    if (submitted) setErrors(validateTicket(next, !editing))
  }

  const customerWarranties = useMemo(
    () => warranties.filter(w => w.status === 'active' && (!form.customer_id || !w.customer_id || w.customer_id === form.customer_id)),
    [warranties, form.customer_id],
  )
  const customerProjects = useMemo(
    () => projects.filter(p => !form.customer_id || !p.customer_id || p.customer_id === form.customer_id),
    [projects, form.customer_id],
  )
  const technicians = useMemo(() => assignableTechnicians(members, form.assignee_id || null), [members, form.assignee_id])

  const submit = async () => {
    setSubmitted(true)
    const e = validateTicket(form, !editing)
    setErrors(e)
    if (hasErrors(e)) return
    if (ticket) {
      const { error } = await updateTicket(ticket.id, form)
      if (error) { toast.error(error); return }
      toast.success('حُدّثت التذكرة')
      onSaved(ticket.id)
    } else {
      const { error, id } = await createTicket(form)
      if (error) { toast.error(error); return }
      toast.success('أُنشئت التذكرة')
      onSaved(id)
    }
    onClose()
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? 'تعديل التذكرة' : 'تذكرة صيانة جديدة'}
      description={editing ? 'العميل والضمان لا يتغيّران بعد الإنشاء (تُثبَّت تغطية الضمان لحظة الفتح).' : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>{editing ? 'حفظ' : 'إنشاء التذكرة'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="عنوان التذكرة" required error={errors.title}>
          <Input value={form.title} onChange={e => set('title', e.target.value)} placeholder="مثلاً: المحوّل يصدر إنذاراً" />
        </Field>

        {!editing && (
          <>
            <Field label="الضمان" hint="اختياري — يملأ العميل والمشروع ويحدّد التغطية">
              <Select value={form.warranty_id} onChange={e => pickWarranty(e.target.value)}>
                <option value="">بدون ضمان</option>
                {customerWarranties.map(w => (
                  <option key={w.id} value={w.id}>{w.item_name} — ينتهي {formatDate(w.end_date)}</option>
                ))}
              </Select>
            </Field>
            <Field label="العميل" required error={errors.customer_id}>
              <Select value={form.customer_id} onChange={e => pickCustomer(e.target.value)}>
                <option value="">اختر العميل</option>
                {customers.filter(c => c.is_active || c.id === form.customer_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="المشروع" hint="اختياري — يملأ العنوان والمحافظة">
              <Select value={form.project_id} onChange={e => set('project_id', e.target.value)}>
                <option value="">بدون</option>
                {customerProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          </>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Field label="النوع">
            <Select value={form.ticket_type} onChange={e => set('ticket_type', e.target.value as TicketForm['ticket_type'])}>
              {TICKET_TYPE_LIST.map(t => <option key={t} value={t}>{TICKET_TYPE_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="الفئة">
            <Select value={form.category} onChange={e => set('category', e.target.value as TicketForm['category'])}>
              {TICKET_CATEGORY_LIST.map(c => <option key={c} value={c}>{TICKET_CATEGORY_LABELS[c]}</option>)}
            </Select>
          </Field>
          <Field label="الأولوية">
            <Select value={form.priority} onChange={e => set('priority', e.target.value as TicketPriority)}>
              {TICKET_PRIORITY_LIST.map(p => <option key={p} value={p}>{TICKET_PRIORITY_META[p].label}</option>)}
            </Select>
          </Field>
          <Field label={form.ticket_type === 'preventive' ? 'موعد الزيارة' : 'موعد الزيارة (اختياري)'} error={errors.scheduled_date}>
            <Input type="date" value={form.scheduled_date} onChange={e => set('scheduled_date', e.target.value)} />
          </Field>
        </div>

        <Field label="الفني المسؤول" hint="اختياري الآن — مطلوب قبل بدء العمل">
          <Select value={form.assignee_id} onChange={e => set('assignee_id', e.target.value)}>
            <option value="">غير مسنَدة</option>
            {technicians.map(m => <option key={m.id} value={m.id}>{m.full_name}{m.is_active ? '' : ' (مؤرشف)'}</option>)}
          </Select>
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="المحافظة">
            <Select value={form.governorate} onChange={e => set('governorate', e.target.value)}>
              <option value="">غير محددة</option>
              {GOVERNORATES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </Select>
          </Field>
          <Field label="عنوان الموقع">
            <Input value={form.site_address} onChange={e => set('site_address', e.target.value)} />
          </Field>
        </div>

        <Field label="وصف المشكلة">
          <Textarea rows={4} value={form.description} onChange={e => set('description', e.target.value)} />
        </Field>
      </div>
    </Drawer>
  )
}

/** إنشاء ضمان أو تعديله. تاريخ النهاية يُحسب في القاعدة؛ المعروض هنا معاينة */
export function WarrantyFormDrawer({ open, onClose, warranty, onSaved }: {
  open: boolean
  onClose: () => void
  warranty?: Warranty | null
  onSaved: () => void
}) {
  const { customers } = useCustomers()
  const { projects } = useProjects()
  const { saveWarranty, isSubmitting } = useMaintenanceActions()
  const [form, setForm] = useState<WarrantyForm>(EMPTY_WARRANTY_FORM)
  const [errors, setErrors] = useState<WarrantyErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const editing = Boolean(warranty)

  useEffect(() => {
    if (!open) return
    setForm(warranty ? warrantyToForm(warranty) : EMPTY_WARRANTY_FORM)
    setErrors({})
    setSubmitted(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = <K extends keyof WarrantyForm>(key: K, value: WarrantyForm[K]) => {
    const next = { ...form, [key]: value }
    setForm(next)
    if (submitted) setErrors(validateWarranty(next))
  }

  const customerProjects = useMemo(
    () => projects.filter(p => !form.customer_id || !p.customer_id || p.customer_id === form.customer_id),
    [projects, form.customer_id],
  )
  const endPreview = computeWarrantyEnd(form.start_date, Number(form.months))

  const submit = async () => {
    setSubmitted(true)
    const e = validateWarranty(form)
    setErrors(e)
    if (hasErrors(e)) return
    const { error } = await saveWarranty(warranty?.id ?? null, form)
    if (error) { toast.error(error); return }
    toast.success(editing ? 'حُدّث الضمان' : 'سُجّل الضمان')
    onSaved()
    onClose()
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? 'تعديل الضمان' : 'ضمان جديد'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>{editing ? 'حفظ' : 'تسجيل الضمان'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="العميل" required error={errors.customer_id}>
          <Select value={form.customer_id} onChange={e => setForm(f => ({ ...f, customer_id: e.target.value, project_id: '' }))}>
            <option value="">اختر العميل</option>
            {customers.filter(c => c.is_active || c.id === form.customer_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="المشروع" hint="اختياري">
          <Select value={form.project_id} onChange={e => set('project_id', e.target.value)}>
            <option value="">بدون</option>
            {customerProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="المعدّة أو الخدمة المضمونة" required error={errors.item_name}>
          <Input value={form.item_name} onChange={e => set('item_name', e.target.value)} placeholder="مثلاً: محوّل هجين 10kW" />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="الرقم التسلسلي" hint="اختياري">
            <Input dir="ltr" value={form.serial_number} onChange={e => set('serial_number', e.target.value)} />
          </Field>
          <Field label="نوع التغطية">
            <Select value={form.coverage_type} onChange={e => set('coverage_type', e.target.value as WarrantyForm['coverage_type'])}>
              {COVERAGE_LIST.map(c => <option key={c} value={c}>{COVERAGE_LABELS[c]}</option>)}
            </Select>
          </Field>
          <Field label="بداية الضمان" required error={errors.start_date}>
            <Input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
          </Field>
          <Field label="المدة بالأشهر" required error={errors.months}>
            <Input inputMode="numeric" dir="ltr" value={form.months} onChange={e => set('months', e.target.value)} />
          </Field>
        </div>
        <p className="text-sm text-neutral-600" aria-live="polite">
          {endPreview ? <>ينتهي الضمان في <strong className="text-fg">{formatDate(endPreview)}</strong> (شاملاً).</> : 'أدخل البداية والمدة لمعاينة تاريخ النهاية.'}
        </p>
        <Field label="ملاحظات">
          <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </Field>
      </div>
    </Drawer>
  )
}
