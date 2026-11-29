import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowRight, CalendarPlus, FilePlus2, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCrmActions, useCustomerContacts, useCustomers, useFollowUps, useLeads } from '../../hooks/useCrm'
import { useQuotes } from '../../hooks/useQuotes'
import { effectiveStatus } from '../../lib/quotes'
import {
  CONTACT_SOURCES, CUSTOMER_TYPES, EMPTY_CONTACT_FORM, governorateLabel, hasAnyError, validateContact,
  whatsappLink, type ContactErrors, type ContactForm,
} from '../../lib/crm'
import { formatCurrency, formatDate } from '../../lib/format'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Checkbox, Field, Input } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { FollowUpDialog, FollowUpList, StageBadge } from '../../components/crm/CrmBits'
import { QuoteStatusBadge } from '../../components/quotes/QuoteBits'
import CustomerDrawer from '../../components/crm/CustomerDrawer'
import type { CustomerContact } from '../../types'

// ======================================================
// ملف العميل: البيانات، جهات الاتصال، فرص البيع، المتابعات
// ======================================================

export default function AdminCustomerDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { customers, isLoading, error, refetch } = useCustomers()
  const contacts = useCustomerContacts(id)
  const { quotes } = useQuotes()
  const followUps = useFollowUps({ customerId: id }, Boolean(id))
  const { leads } = useLeads()
  const { updateCustomer, deleteCustomer, createContact, deleteContact, isSubmitting } = useCrmActions()

  const customer = useMemo(() => customers.find(c => c.id === id) ?? null, [customers, id])
  const customerLeads = useMemo(() => leads.filter(l => l.customer_id === id), [leads, id])

  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  const [contactForm, setContactForm] = useState<ContactForm>(EMPTY_CONTACT_FORM)
  const [contactErrors, setContactErrors] = useState<ContactErrors>({})
  const [contactError, setContactError] = useState<string | null>(null)
  const [contactToDelete, setContactToDelete] = useState<CustomerContact | null>(null)

  if (isLoading) return <SkeletonRows rows={6} columns={3} />
  if (error) return <ErrorState message={error} onRetry={refetch} />
  if (!customer) {
    return (
      <EmptyState
        titleAs="h1"
        title="العميل غير موجود"
        description="ربما حُذف أو أن الرابط غير صحيح."
        action={<Link to="/admin/customers" className="btn-secondary text-sm">العودة إلى العملاء</Link>}
      />
    )
  }

  const wa = whatsappLink(customer.phone)

  const toggleArchive = async () => {
    const { error: err } = await updateCustomer(customer.id, { is_active: !customer.is_active })
    if (err) { toast.error(err); return }
    toast.success(customer.is_active ? 'أُرشف العميل' : 'أُعيد تفعيل العميل')
    refetch()
  }

  const remove = async () => {
    const { error: err } = await deleteCustomer(customer.id)
    if (err) { toast.error(err); return }
    toast.success('حُذف العميل')
    navigate('/admin/customers')
  }

  const openContact = () => { setContactForm(EMPTY_CONTACT_FORM); setContactErrors({}); setContactError(null); setContactOpen(true) }

  const saveContact = async () => {
    const found = validateContact(contactForm)
    setContactErrors(found)
    if (hasAnyError(found)) return
    const { error: err } = await createContact(customer.id, {
      name: contactForm.name.trim(), job_title: contactForm.job_title.trim(),
      phone: contactForm.phone.trim(), email: contactForm.email.trim(), is_primary: contactForm.is_primary,
    })
    if (err) { setContactError(err); return }
    toast.success('أُضيفت جهة الاتصال')
    setContactOpen(false)
    contacts.refetch()
  }

  const removeContact = async () => {
    if (!contactToDelete) return
    const { error: err } = await deleteContact(contactToDelete.id)
    if (err) { toast.error(err); return }
    toast.success('حُذفت جهة الاتصال')
    setContactToDelete(null)
    contacts.refetch()
  }

  return (
    <div>
      <Link to="/admin/customers" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
        <ArrowRight className="w-4 h-4" aria-hidden /> كل العملاء
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl text-fg flex flex-wrap items-center gap-3">
            {customer.name}
            {customer.is_active ? <Badge tone="success" dot>نشط</Badge> : <Badge tone="neutral" dot>مؤرشف</Badge>}
          </h1>
          {customer.company_name && <p className="text-sm text-neutral-600 mt-1.5">{customer.company_name}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon={<Pencil className="w-4 h-4" aria-hidden />} onClick={() => setEditOpen(true)}>تعديل</Button>
          <Button variant="secondary" loading={isSubmitting}
            icon={customer.is_active ? <Archive className="w-4 h-4" aria-hidden /> : <ArchiveRestore className="w-4 h-4" aria-hidden />}
            onClick={toggleArchive}>
            {customer.is_active ? 'أرشفة' : 'إعادة تفعيل'}
          </Button>
          <Button variant="danger" icon={<Trash2 className="w-4 h-4" aria-hidden />} onClick={() => setDeleteOpen(true)}>حذف</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="بيانات العميل">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
            <Item label="النوع">{CUSTOMER_TYPES[customer.customer_type]}</Item>
            <Item label="المصدر">{CONTACT_SOURCES[customer.source]}</Item>
            <Item label="الهاتف">
              {customer.phone ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <a href={`tel:${customer.phone}`} dir="ltr" className="nums text-primary-700 hover:underline">{customer.phone}</a>
                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-success-700 hover:underline">واتساب</a>}
                </span>
              ) : '—'}
            </Item>
            <Item label="هاتف إضافي">{customer.phone_secondary ? <span dir="ltr" className="nums">{customer.phone_secondary}</span> : '—'}</Item>
            <Item label="البريد">{customer.email ? <a href={`mailto:${customer.email}`} dir="ltr" className="text-primary-700 hover:underline">{customer.email}</a> : '—'}</Item>
            <Item label="المحافظة">{governorateLabel(customer.governorate)}</Item>
            <Item label="العنوان">{customer.address || '—'}</Item>
            <Item label="تاريخ الإضافة">{formatDate(customer.created_at)}</Item>
          </dl>
          {customer.notes && <p className="mt-4 text-sm text-fg-muted whitespace-pre-line">{customer.notes}</p>}
        </Card>

        <Card
          title="جهات الاتصال"
          description="أشخاص آخرون للتواصل مع هذا العميل."
          action={<Button size="sm" variant="secondary" icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openContact}>إضافة</Button>}
        >
          {contacts.isLoading ? (
            <SkeletonRows rows={2} columns={2} />
          ) : contacts.contacts.length === 0 ? (
            <p className="text-sm text-neutral-600">لا توجد جهات اتصال إضافية.</p>
          ) : (
            <ul className="divide-y divide-line">
              {contacts.contacts.map(c => (
                <li key={c.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-fg flex items-center gap-2">
                      {c.name}
                      {c.is_primary && <Badge tone="accent"><Star className="w-3 h-3" aria-hidden />رئيسية</Badge>}
                    </p>
                    {c.job_title && <p className="text-xs text-neutral-600">{c.job_title}</p>}
                    <p className="text-sm text-fg-muted mt-1 flex flex-wrap gap-x-4">
                      {c.phone && <span dir="ltr" className="nums">{c.phone}</span>}
                      {c.email && <span dir="ltr">{c.email}</span>}
                    </p>
                  </div>
                  <button type="button" className="icon-btn" aria-label={`حذف جهة الاتصال ${c.name}`} onClick={() => setContactToDelete(c)}>
                    <Trash2 className="w-4 h-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="فرص البيع" description="العملاء المحتملون المحوَّلون إلى هذا العميل.">
          {customerLeads.length === 0 ? (
            <p className="text-sm text-neutral-600">لا توجد فرص بيع مرتبطة بهذا العميل.</p>
          ) : (
            <ul className="divide-y divide-line">
              {customerLeads.map(l => (
                <li key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-fg">{l.interest || l.name}</p>
                    {l.expected_value != null && <p className="text-sm text-fg-muted nums">{formatCurrency(l.expected_value, l.currency)}</p>}
                  </div>
                  <StageBadge stage={l.stage} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="عروض الأسعار"
          action={
            <Link to={`/admin/quotes/new?customer=${customer.id}`} className="btn-secondary text-sm inline-flex items-center gap-1.5">
              <FilePlus2 className="w-4 h-4" aria-hidden /> عرض جديد
            </Link>
          }
        >
          {quotes.filter(q => q.customer_id === customer.id).length === 0 ? (
            <p className="text-sm text-neutral-600">لا توجد عروض أسعار لهذا العميل.</p>
          ) : (
            <ul className="divide-y divide-line">
              {quotes.filter(q => q.customer_id === customer.id).map(q => (
                <li key={q.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link to={`/admin/quotes/${q.id}`} dir="ltr" className="font-mono text-xs text-primary-700 hover:underline">{q.quote_number}</Link>
                    <p className="text-sm text-fg-muted nums">{formatCurrency(q.total, q.currency)}</p>
                  </div>
                  <QuoteStatusBadge status={effectiveStatus(q)} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="المتابعات"
          action={<Button size="sm" variant="secondary" icon={<CalendarPlus className="w-4 h-4" aria-hidden />} onClick={() => setFollowUpOpen(true)}>متابعة جديدة</Button>}
        >
          <FollowUpList followUps={followUps.followUps} onChanged={followUps.refetch} emptyText="لا توجد متابعات لهذا العميل." />
        </Card>
      </div>

      <CustomerDrawer open={editOpen} onClose={() => setEditOpen(false)} customer={customer} customers={customers} onSaved={refetch} />
      <FollowUpDialog open={followUpOpen} onClose={() => setFollowUpOpen(false)} target={{ customerId: customer.id }} onSaved={followUps.refetch} />

      <Dialog
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title="جهة اتصال جديدة"
        footer={
          <>
            <Button variant="secondary" onClick={() => setContactOpen(false)}>إلغاء</Button>
            <Button onClick={saveContact} loading={isSubmitting}>إضافة</Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="الاسم" required error={contactErrors.name}>
            <Input value={contactForm.name} onChange={e => setContactForm(f => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="المسمّى الوظيفي">
            <Input value={contactForm.job_title} onChange={e => setContactForm(f => ({ ...f, job_title: e.target.value }))} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="الهاتف" error={contactErrors.phone}>
              <Input type="tel" dir="ltr" className="nums" value={contactForm.phone} onChange={e => setContactForm(f => ({ ...f, phone: e.target.value }))} />
            </Field>
            <Field label="البريد الإلكتروني" error={contactErrors.email}>
              <Input type="email" dir="ltr" value={contactForm.email} onChange={e => setContactForm(f => ({ ...f, email: e.target.value }))} />
            </Field>
          </div>
          <Checkbox label="جهة الاتصال الرئيسية" checked={contactForm.is_primary}
            onChange={e => setContactForm(f => ({ ...f, is_primary: e.target.checked }))} />
          {contactError && <p role="alert" className="text-sm text-danger-600">{contactError}</p>}
        </div>
      </Dialog>

      <ConfirmDialog
        open={contactToDelete !== null}
        onClose={() => setContactToDelete(null)}
        onConfirm={removeContact}
        loading={isSubmitting}
        title="حذف جهة الاتصال؟"
        description={contactToDelete ? `ستُحذف «${contactToDelete.name}» نهائياً.` : undefined}
        confirmLabel="حذف نهائياً"
      />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={remove}
        loading={isSubmitting}
        title="حذف العميل؟"
        description={`سيُحذف «${customer.name}» مع جهات اتصاله ومتابعاته نهائياً. العملاء المحتملون المرتبطون به يبقون بلا ربط. إن أردت الحفاظ على التاريخ فاختر «أرشفة» بدل الحذف.`}
        confirmLabel="حذف نهائياً"
      />
    </div>
  )
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-neutral-600">{label}</dt>
      <dd className="text-fg font-medium mt-0.5">{children}</dd>
    </div>
  )
}
