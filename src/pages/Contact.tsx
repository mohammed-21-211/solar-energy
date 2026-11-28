import { useState, type FormEvent } from 'react'
import { Clock, Globe, Mail, MapPin, Phone, Send } from 'lucide-react'
import { useCompany } from '../context/CompanyContext'
import { fullAddress, hasContactInfo } from '../config/company'
import { telUrl, whatsappUrl } from '../lib/whatsapp'
import { SitePageHeader } from '../components/site/SectionHeading'
import WhatsAppIcon from '../components/site/WhatsAppIcon'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import Button from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'

// ======================================================
// من نحن والتواصل /contact
// نموذج طلب الاستشارة يُرسل عبر واتساب حالياً؛ يُحفظ كعميل محتمل بعد بناء CRM.
// ======================================================

interface ConsultForm {
  name: string
  phone: string
  type: string
  message: string
}

type ConsultErrors = Partial<Record<keyof ConsultForm, string>>

function validate(f: ConsultForm): ConsultErrors {
  const e: ConsultErrors = {}
  if (!f.name.trim()) e.name = 'أدخل اسمك'
  if (!f.phone.trim()) e.phone = 'أدخل رقم هاتفك لنتواصل معك'
  if (!f.message.trim()) e.message = 'اكتب باختصار ما تحتاجه'
  return e
}

export default function Contact() {
  const company = useCompany()
  const address = fullAddress(company)
  const tel = telUrl(company.phone)
  const wa = whatsappUrl(company.whatsapp)
  const canSend = Boolean(wa)

  const [form, setForm] = useState<ConsultForm>({ name: '', phone: '', type: '', message: '' })
  const [errors, setErrors] = useState<ConsultErrors>({})
  const set = (k: keyof ConsultForm) => (v: string) => {
    const next = { ...form, [k]: v }
    setForm(next)
    if (Object.keys(errors).length) setErrors(validate(next))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs = validate(form)
    setErrors(errs)
    if (Object.keys(errs).length) {
      const first = (['name', 'phone', 'message'] as const).find(k => errs[k])
      if (first) document.getElementById(`consult-${first}`)?.focus()
      return
    }
    const text = [
      `مرحباً ${company.name}، أرغب بطلب استشارة.`,
      `الاسم: ${form.name.trim()}`,
      `الهاتف: ${form.phone.trim()}`,
      form.type && `نوع المنظومة: ${form.type}`,
      `التفاصيل: ${form.message.trim()}`,
    ].filter(Boolean).join('\n')
    const url = whatsappUrl(company.whatsapp, text)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  return (
    <>
      <SitePageHeader title="من نحن والتواصل" description={company.description} />

      <div className="site-container py-8 sm:py-12 grid gap-8 lg:grid-cols-5">
        <div className="lg:col-span-2 space-y-6">
          <section id="about" className="bg-surface border border-line rounded-xl p-5 scroll-mt-24" aria-labelledby="about-title">
            <h2 id="about-title" className="text-lg font-bold text-fg">من نحن</h2>
            <p className="mt-3 text-fg-muted leading-relaxed">{company.about}</p>
            {company.services.length > 0 && (
              <ul className="mt-4 space-y-2 text-sm">
                {company.services.map(s => (
                  <li key={s.key} className="flex gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-accent-500 flex-shrink-0" aria-hidden />
                    <span><span className="font-bold text-fg">{s.title}:</span> <span className="text-fg-muted">{s.description}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-surface border border-line rounded-xl p-5" aria-labelledby="channels-title">
            <h2 id="channels-title" className="text-lg font-bold text-fg mb-4">طرق التواصل</h2>
            {hasContactInfo(company) ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 mb-5">
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClasses('primary', 'lg')}>
                      <WhatsAppIcon className="w-5 h-5" /> واتساب
                    </a>
                  )}
                  {tel && (
                    <a href={tel} className={buttonClasses('secondary', 'lg')}>
                      <Phone className="w-5 h-5" aria-hidden /> اتصال
                    </a>
                  )}
                </div>
                <ul className="space-y-3 text-sm">
                  {company.phone && <ContactLine icon={Phone} label="الهاتف"><span dir="ltr" className="nums">{company.phone}</span></ContactLine>}
                  {company.phoneAlt && <ContactLine icon={Phone} label="رقم إضافي"><span dir="ltr" className="nums">{company.phoneAlt}</span></ContactLine>}
                  {company.whatsapp && <ContactLine icon={WhatsAppIcon} label="واتساب"><span dir="ltr" className="nums">{company.whatsapp}</span></ContactLine>}
                  {company.email && <ContactLine icon={Mail} label="البريد"><a href={`mailto:${company.email}`} dir="ltr" className="hover:underline">{company.email}</a></ContactLine>}
                  {address && <ContactLine icon={MapPin} label="العنوان">{address}</ContactLine>}
                  {company.website && (
                    <ContactLine icon={Globe} label="الموقع">
                      <a href={company.website} target="_blank" rel="noopener noreferrer" dir="ltr" className="hover:underline">{company.website}</a>
                    </ContactLine>
                  )}
                  {company.workingHours && <ContactLine icon={Clock} label="ساعات العمل">{company.workingHours}</ContactLine>}
                </ul>
              </>
            ) : (
              <p className="text-sm text-fg-muted leading-relaxed">لم تُضف بيانات التواصل بعد. ستظهر هنا أرقام الهاتف وواتساب والعنوان عند إضافتها من إعدادات الشركة.</p>
            )}
          </section>
        </div>

        <section className="lg:col-span-3 bg-surface border border-line rounded-xl p-5 sm:p-6" aria-labelledby="consult-title">
          <h2 id="consult-title" className="text-lg font-bold text-fg">اطلب استشارة</h2>
          <p className="mt-1.5 text-sm text-fg-muted">
            {canSend ? 'املأ البيانات وسنفتح لك محادثة واتساب جاهزة بالرسالة.' : 'سيتفعّل هذا النموذج عند إضافة رقم واتساب الشركة.'}
          </p>
          <form noValidate onSubmit={submit} className="mt-6 space-y-5">
            <fieldset disabled={!canSend} className="space-y-5 disabled:opacity-60">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="الاسم" required error={errors.name}>
                  <Input id="consult-name" autoComplete="name" value={form.name} onChange={e => set('name')(e.target.value)} />
                </Field>
                <Field label="رقم الهاتف" required error={errors.phone}>
                  <Input id="consult-phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={form.phone} onChange={e => set('phone')(e.target.value)} placeholder="09XX XXX XXX" />
                </Field>
              </div>
              <Field label="نوع المنظومة">
                <Select id="consult-type" value={form.type} onChange={e => set('type')(e.target.value)}>
                  <option value="">غير محدد</option>
                  {company.solutions.map(s => <option key={s.key} value={s.title}>{s.title}</option>)}
                </Select>
              </Field>
              <Field label="ماذا تحتاج؟" required error={errors.message} hint="مثال: منزل فيه ثلاجة وغسالة ومكيف، والكهرباء تنقطع 20 ساعة يومياً">
                <Textarea id="consult-message" rows={5} value={form.message} onChange={e => set('message')(e.target.value)} />
              </Field>
              <Button type="submit" size="lg" className="w-full sm:w-auto" icon={<Send className="w-4 h-4" aria-hidden />}>
                إرسال عبر واتساب
              </Button>
            </fieldset>
          </form>
        </section>
      </div>
    </>
  )
}

function ContactLine({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <Icon className="w-4 h-4 mt-0.5 text-primary-600 flex-shrink-0" aria-hidden />
      <span><span className="text-fg-muted">{label}: </span><span className="text-fg font-medium">{children}</span></span>
    </li>
  )
}
