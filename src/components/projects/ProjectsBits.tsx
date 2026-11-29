import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Plus, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCustomers } from '../../hooks/useCrm'
import { useProjectActions, useTeamMembers } from '../../hooks/useProjects'
import { GOVERNORATES } from '../../lib/crm'
import { formatPercent } from '../../lib/format'
import { CURRENCY_LIST, QUOTE_CURRENCIES } from '../../lib/quotes'
import {
  DEFAULT_STAGE_NAMES, EMPTY_PROJECT_FORM, PROJECT_STATUS_META, SYSTEM_TYPE_LABELS, SYSTEM_TYPE_LIST, hasErrors,
  validateProject, type ProjectErrors, type ProjectForm,
} from '../../lib/projects'
import type { Project, ProjectStatus, QuoteCurrency } from '../../types'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Drawer } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'

// ======================================================
// عناصر مشاريع التركيب المشتركة: الشارات، شريط التقدّم، تنبيه الترحيل، ونموذج المشروع (إنشاء/تعديل)
// ======================================================

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const meta = PROJECT_STATUS_META[status]
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}

export function ProjectsMigrationNotice() {
  return (
    <div className="mb-6 flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        جداول مشاريع التركيب غير مطبَّقة على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000010_projects.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}

/** شريط تقدّم (المراحل المكتملة). النص للقارئ الآلي عبر role=progressbar */
export function ProgressBar({ done, total, label = 'تقدّم المشروع' }: { done: number; total: number; label?: string }) {
  const ratio = total === 0 ? 0 : done / total
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
        aria-valuetext={`${done} من ${total}`}
        className="h-2 flex-1 min-w-16 rounded-full bg-neutral-200 overflow-hidden"
      >
        <div className="h-full rounded-full bg-primary-500 transition-[width]" style={{ width: `${Math.round(ratio * 100)}%` }} />
      </div>
      <span className="text-xs font-medium text-neutral-600 nums whitespace-nowrap">{total === 0 ? 'بلا مراحل' : formatPercent(ratio)}</span>
    </div>
  )
}

/** إنشاء مشروع (مع مراحله الأولى) أو تعديل بياناته. ربط أمر البيع يُحدَّد عند الإنشاء فقط */
export function ProjectFormDrawer({ open, onClose, project, initial, onSaved }: {
  open: boolean
  onClose: () => void
  /** مشروع قيد التعديل؛ بدونه يكون إنشاءً */
  project?: Project | null
  /** قيم أولية للإنشاء (مثلاً من أمر بيع) */
  initial?: Partial<ProjectForm>
  onSaved: (id: string | null) => void
}) {
  const { customers } = useCustomers()
  const { members } = useTeamMembers()
  const { createProject, updateProject, isSubmitting } = useProjectActions()
  const [form, setForm] = useState<ProjectForm>({ ...EMPTY_PROJECT_FORM, ...initial })
  const [stages, setStages] = useState<string[]>(DEFAULT_STAGE_NAMES)
  const [newStage, setNewStage] = useState('')
  const [errors, setErrors] = useState<ProjectErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const editing = Boolean(project)

  useEffect(() => {
    if (!open) return
    setForm(project
      ? { ...EMPTY_PROJECT_FORM, name: project.name, customer_id: project.customer_id ?? '', order_id: project.order_id ?? '',
          manager_id: project.manager_id ?? '', system_type: project.system_type,
          capacity_kw: project.capacity_kw === null ? '' : String(project.capacity_kw), governorate: project.governorate,
          address: project.address, start_date: project.start_date ?? '', due_date: project.due_date ?? '',
          budget: project.budget === null ? '' : String(project.budget), currency: project.currency, notes: project.notes }
      : { ...EMPTY_PROJECT_FORM, ...initial })
    setStages(DEFAULT_STAGE_NAMES)
    setNewStage('')
    setErrors({})
    setSubmitted(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = <K extends keyof ProjectForm>(key: K, value: ProjectForm[K]) => {
    const next = { ...form, [key]: value }
    setForm(next)
    if (submitted) setErrors(validateProject(next))
  }

  const activeMembers = useMemo(() => members.filter(m => m.is_active || m.id === form.manager_id), [members, form.manager_id])

  const addStage = () => {
    const name = newStage.trim()
    if (!name) return
    setStages(s => [...s, name])
    setNewStage('')
  }

  const submit = async () => {
    setSubmitted(true)
    const e = validateProject(form)
    setErrors(e)
    if (hasErrors(e)) return
    if (project) {
      const { error } = await updateProject(project.id, form)
      if (error) { toast.error(error); return }
      toast.success('حُدّثت بيانات المشروع')
      onSaved(project.id)
    } else {
      const { error, id } = await createProject(form, stages)
      if (error) { toast.error(error); return }
      toast.success('أُنشئ المشروع')
      onSaved(id)
    }
    onClose()
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? 'تعديل المشروع' : 'مشروع تركيب جديد'}
      description={editing ? undefined : 'تُنشأ المراحل أدناه مع المشروع، ويمكن تعديلها لاحقاً.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>{editing ? 'حفظ' : 'إنشاء المشروع'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="اسم المشروع" required error={errors.name}>
          <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="مثلاً: منظومة 10kW — مزرعة الفرات" />
        </Field>

        <Field label="العميل" hint="اختياري">
          <Select value={form.customer_id} onChange={e => set('customer_id', e.target.value)}>
            <option value="">بدون</option>
            {customers.filter(c => c.is_active || c.id === form.customer_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="نوع المنظومة">
            <Select value={form.system_type} onChange={e => set('system_type', e.target.value as ProjectForm['system_type'])}>
              {SYSTEM_TYPE_LIST.map(t => <option key={t} value={t}>{SYSTEM_TYPE_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="السعة (kW)" error={errors.capacity_kw}>
            <Input inputMode="decimal" dir="ltr" value={form.capacity_kw} onChange={e => set('capacity_kw', e.target.value)} />
          </Field>
          <Field label="المحافظة">
            <Select value={form.governorate} onChange={e => set('governorate', e.target.value)}>
              <option value="">غير محددة</option>
              {GOVERNORATES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </Select>
          </Field>
          <Field label="مدير المشروع" hint="يُضاف لفريقه تلقائياً">
            <Select value={form.manager_id} onChange={e => set('manager_id', e.target.value)} disabled={editing}>
              <option value="">بدون</option>
              {activeMembers.map(m => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </Select>
          </Field>
        </div>

        <Field label="عنوان الموقع">
          <Input value={form.address} onChange={e => set('address', e.target.value)} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="تاريخ البدء">
            <Input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
          </Field>
          <Field label="موعد التسليم" error={errors.due_date}>
            <Input type="date" value={form.due_date} onChange={e => set('due_date', e.target.value)} />
          </Field>
          <Field label="الميزانية" hint="سقف التكاليف (اختياري)" error={errors.budget}>
            <Input inputMode="decimal" dir="ltr" value={form.budget} onChange={e => set('budget', e.target.value)} />
          </Field>
          <Field label="عملة الميزانية">
            <Select value={form.currency} onChange={e => set('currency', e.target.value as QuoteCurrency)}>
              {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].label}</option>)}
            </Select>
          </Field>
        </div>

        <Field label="ملاحظات">
          <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </Field>

        {!editing && (
          <fieldset>
            <legend className="block text-sm font-medium text-neutral-700 mb-1.5">المراحل الأولى</legend>
            <ul className="space-y-1.5 mb-2">
              {stages.map((s, i) => (
                <li key={`${s}-${i}`} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
                  <span className="text-neutral-500 nums w-5">{i + 1}</span>
                  <span className="flex-1 min-w-0 truncate">{s}</span>
                  <button type="button" className="text-neutral-500 hover:text-danger-600 p-1" aria-label={`حذف مرحلة ${s}`}
                    onClick={() => setStages(list => list.filter((_, j) => j !== i))}>
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </li>
              ))}
              {stages.length === 0 && <li className="text-sm text-neutral-600">بلا مراحل — يمكن إضافتها لاحقاً.</li>}
            </ul>
            <div className="flex gap-2">
              <Input aria-label="اسم مرحلة جديدة" placeholder="مرحلة جديدة" value={newStage}
                onChange={e => setNewStage(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addStage() } }} />
              <Button variant="secondary" onClick={addStage} icon={<Plus className="w-4 h-4" aria-hidden />}>إضافة</Button>
            </div>
          </fieldset>
        )}
      </div>
    </Drawer>
  )
}
