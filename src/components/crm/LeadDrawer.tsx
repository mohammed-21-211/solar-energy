import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCrmActions } from '../../hooks/useCrm'
import {
  CONTACT_SOURCES, EMPTY_LEAD_FORM, GOVERNORATES, findDuplicatePhone, hasAnyError,
  validateLead, type LeadErrors, type LeadForm,
} from '../../lib/crm'
import type { ContactSource, Lead } from '../../types'
import Button from '../ui/Button'
import { Drawer } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'

// ======================================================
// درج إضافة/تعديل عميل محتمل. المرحلة لا تُعدَّل هنا (تُنقل من لوحة المراحل
// أو من تفاصيل العميل المحتمل ليبقى سجل التغييرات كاملاً).
// ======================================================

const CURRENCIES = [['SYP', 'ليرة سورية (SYP)'], ['USD', 'دولار أمريكي (USD)']] as const

function toForm(l: Lead | null): LeadForm {
  if (!l) return EMPTY_LEAD_FORM
  return {
    name: l.name, phone: l.phone, email: l.email, governorate: l.governorate, source: l.source,
    interest: l.interest, expected_value: l.expected_value == null ? '' : String(l.expected_value),
    currency: l.currency, expected_close_date: l.expected_close_date ?? '', notes: l.notes,
  }
}

export default function LeadDrawer({ open, onClose, lead, leads, onSaved }: {
  open: boolean
  onClose: () => void
  lead: Lead | null
  leads: Lead[]
  onSaved: () => void
}) {
  const { createLead, updateLead, isSubmitting } = useCrmActions()
  const [form, setForm] = useState<LeadForm>(EMPTY_LEAD_FORM)
  const [errors, setErrors] = useState<LeadErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (open) { setForm(toForm(lead)); setErrors({}); setSubmitError(null) }
  }, [open, lead])

  const set = <K extends keyof LeadForm>(key: K, value: LeadForm[K]) => {
    setForm(f => ({ ...f, [key]: value }))
    setErrors(e => ({ ...e, [key]: undefined }))
  }

  const duplicate = findDuplicatePhone(form.phone, leads, lead?.id)

  const submit = async () => {
    const found = validateLead(form)
    setErrors(found)
    if (hasAnyError(found)) return

    const value = form.expected_value.trim()
    const values = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      governorate: form.governorate,
      source: form.source,
      interest: form.interest.trim(),
      expected_value: value ? Number(value) : null,
      currency: form.currency,
      expected_close_date: form.expected_close_date || null,
      notes: form.notes.trim(),
    }
    const { error } = lead ? await updateLead(lead.id, values) : await createLead(values)
    if (error) { setSubmitError(error); return }
    toast.success(lead ? 'حُفظت البيانات' : 'أُضيف العميل المحتمل')
    onSaved()
    onClose()
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={lead ? 'تعديل عميل محتمل' : 'عميل محتمل جديد'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>{lead ? 'حفظ التعديلات' : 'إضافة'}</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="الاسم" required error={errors.name}>
          <Input value={form.name} onChange={e => set('name', e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الهاتف" error={errors.phone}>
            <Input type="tel" dir="ltr" className="nums" value={form.phone} onChange={e => set('phone', e.target.value)} />
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <Input type="email" dir="ltr" value={form.email} onChange={e => set('email', e.target.value)} />
          </Field>
        </div>
        {duplicate && (
          <p role="status" className="flex gap-2 rounded-lg bg-warning-50 border border-warning-200 p-3 text-sm text-warning-800">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden />
            <span>هذا الرقم مسجَّل لعميل محتمل آخر باسم «{duplicate.name}». تأكد أنه ليس التكرار نفسه.</span>
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="المحافظة">
            <Select value={form.governorate} onChange={e => set('governorate', e.target.value)}>
              <option value="">غير محددة</option>
              {GOVERNORATES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </Select>
          </Field>
          <Field label="المصدر">
            <Select value={form.source} onChange={e => set('source', e.target.value as ContactSource)}>
              {(Object.keys(CONTACT_SOURCES) as ContactSource[]).map(s => <option key={s} value={s}>{CONTACT_SOURCES[s]}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="ما يريده العميل" hint="مثال: منظومة 5kW مع بطاريات ليثيوم لمنزل.">
          <Input value={form.interest} onChange={e => set('interest', e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="القيمة المتوقعة" error={errors.expected_value}>
            <Input type="number" min={0} step="any" dir="ltr" className="nums" value={form.expected_value}
              onChange={e => set('expected_value', e.target.value)} />
          </Field>
          <Field label="العملة" error={errors.currency}>
            <Select value={form.currency} onChange={e => set('currency', e.target.value)}>
              {CURRENCIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="تاريخ الإغلاق المتوقع">
          <Input type="date" dir="ltr" value={form.expected_close_date} onChange={e => set('expected_close_date', e.target.value)} />
        </Field>
        <Field label="ملاحظات">
          <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </Field>
        {submitError && <p role="alert" className="text-sm text-danger-600">{submitError}</p>}
      </div>
    </Drawer>
  )
}
