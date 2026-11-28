import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCrmActions } from '../../hooks/useCrm'
import {
  CONTACT_SOURCES, CUSTOMER_TYPES, EMPTY_CUSTOMER_FORM, GOVERNORATES, findDuplicatePhone, hasAnyError,
  validateCustomer, type CustomerErrors, type CustomerForm,
} from '../../lib/crm'
import type { ContactSource, Customer, CustomerType } from '../../types'
import Button from '../ui/Button'
import { Drawer } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'

// ======================================================
// درج إضافة/تعديل عميل. تكرار رقم الهاتف تنبيه لا منع:
// أفراد العائلة الواحدة قد يتشاركون رقماً.
// ======================================================

function toForm(c: Customer | null): CustomerForm {
  if (!c) return EMPTY_CUSTOMER_FORM
  return {
    customer_type: c.customer_type, name: c.name, company_name: c.company_name, phone: c.phone,
    phone_secondary: c.phone_secondary, email: c.email, governorate: c.governorate, address: c.address,
    source: c.source, notes: c.notes,
  }
}

export default function CustomerDrawer({ open, onClose, customer, customers, onSaved }: {
  open: boolean
  onClose: () => void
  customer: Customer | null
  customers: Customer[]
  onSaved: () => void
}) {
  const { createCustomer, updateCustomer, isSubmitting } = useCrmActions()
  const [form, setForm] = useState<CustomerForm>(EMPTY_CUSTOMER_FORM)
  const [errors, setErrors] = useState<CustomerErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (open) { setForm(toForm(customer)); setErrors({}); setSubmitError(null) }
  }, [open, customer])

  const set = <K extends keyof CustomerForm>(key: K, value: CustomerForm[K]) => {
    setForm(f => ({ ...f, [key]: value }))
    setErrors(e => ({ ...e, [key]: undefined }))
  }

  const duplicate = findDuplicatePhone(form.phone, customers, customer?.id)

  const submit = async () => {
    const found = validateCustomer(form)
    setErrors(found)
    if (hasAnyError(found)) return

    const values = {
      customer_type: form.customer_type,
      name: form.name.trim(),
      company_name: form.customer_type === 'company' ? form.company_name.trim() : '',
      phone: form.phone.trim(),
      phone_secondary: form.phone_secondary.trim(),
      email: form.email.trim(),
      governorate: form.governorate,
      address: form.address.trim(),
      source: form.source,
      notes: form.notes.trim(),
    }
    const { error } = customer ? await updateCustomer(customer.id, values) : await createCustomer(values)
    if (error) { setSubmitError(error); return }
    toast.success(customer ? 'حُفظت بيانات العميل' : 'أُضيف العميل')
    onSaved()
    onClose()
  }

  const title = customer ? 'تعديل عميل' : 'عميل جديد'

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
          <Button onClick={submit} loading={isSubmitting}>{customer ? 'حفظ التعديلات' : 'إضافة العميل'}</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="نوع العميل">
          <Select value={form.customer_type} onChange={e => set('customer_type', e.target.value as CustomerType)}>
            {(Object.keys(CUSTOMER_TYPES) as CustomerType[]).map(t => <option key={t} value={t}>{CUSTOMER_TYPES[t]}</option>)}
          </Select>
        </Field>
        <Field label="الاسم" required error={errors.name}>
          <Input value={form.name} onChange={e => set('name', e.target.value)} />
        </Field>
        {form.customer_type === 'company' && (
          <Field label="اسم الشركة" required error={errors.company_name}>
            <Input value={form.company_name} onChange={e => set('company_name', e.target.value)} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الهاتف" error={errors.phone}>
            <Input type="tel" dir="ltr" className="nums" value={form.phone} onChange={e => set('phone', e.target.value)} />
          </Field>
          <Field label="هاتف إضافي" error={errors.phone_secondary}>
            <Input type="tel" dir="ltr" className="nums" value={form.phone_secondary} onChange={e => set('phone_secondary', e.target.value)} />
          </Field>
        </div>
        {duplicate && (
          <p role="status" className="flex gap-2 rounded-lg bg-warning-50 border border-warning-200 p-3 text-sm text-warning-800">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden />
            <span>هذا الرقم مسجَّل باسم «{duplicate.name}». تأكد أنه ليس العميل نفسه قبل الحفظ.</span>
          </p>
        )}
        <Field label="البريد الإلكتروني" error={errors.email}>
          <Input type="email" dir="ltr" value={form.email} onChange={e => set('email', e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="المحافظة">
            <Select value={form.governorate} onChange={e => set('governorate', e.target.value)}>
              <option value="">غير محددة</option>
              {GOVERNORATES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </Select>
          </Field>
          <Field label="مصدر التعرف">
            <Select value={form.source} onChange={e => set('source', e.target.value as ContactSource)}>
              {(Object.keys(CONTACT_SOURCES) as ContactSource[]).map(s => <option key={s} value={s}>{CONTACT_SOURCES[s]}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="العنوان">
          <Input value={form.address} onChange={e => set('address', e.target.value)} />
        </Field>
        <Field label="ملاحظات">
          <Textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </Field>
        {submitError && <p role="alert" className="text-sm text-danger-600">{submitError}</p>}
      </div>
    </Drawer>
  )
}
