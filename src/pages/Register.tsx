import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import AuthLayout from '../components/site/AuthLayout'
import PasswordInput from '../components/site/PasswordInput'
import { Field, Input } from '../components/ui/Field'
import Button from '../components/ui/Button'
import { MIN_PASSWORD, validateRegister, type RegisterErrors, type RegisterForm } from '../lib/authValidation'
import { safeRedirectPath } from '../lib/safeRedirect'
import GoogleSignIn from '../components/site/GoogleSignIn'

export default function Register() {
  const { signUp, user } = useAuth()
  const location = useLocation()
  const from = safeRedirectPath((location.state as { from?: { pathname: string } } | null)?.from?.pathname)

  const [form, setForm] = useState<RegisterForm>({ fullName: '', email: '', phone: '', password: '', confirm: '' })
  const [errors, setErrors] = useState<RegisterErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [awaitingConfirm, setAwaitingConfirm] = useState(false)

  if (user) return <Navigate to={from} replace />

  const set = (k: keyof RegisterForm) => (v: string) => {
    const next = { ...form, [k]: v }
    setForm(next)
    if (submitted) setErrors(validateRegister(next))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const errs = validateRegister(form)
    setErrors(errs)
    if (Object.keys(errs).length) return

    setIsLoading(true)
    const { error } = await signUp(form.email.trim(), form.password, form.fullName.trim(), form.phone.trim() || undefined)
    setIsLoading(false)

    if (error) {
      setErrors({ form: /already registered|already exists/i.test(error) ? 'هذا البريد مسجّل مسبقاً. سجّل دخولك أو استعد كلمة المرور.' : `تعذّر إنشاء الحساب: ${error}` })
      return
    }
    // إن أنشأ Supabase جلسة فوراً، يتحول المستخدم تلقائياً (if (user) أعلاه).
    // وإن كان تفعيل البريد مطلوباً فلا جلسة — نعرض رسالة التفعيل.
    toast.success('أُنشئ حسابك')
    setAwaitingConfirm(true)
  }

  if (awaitingConfirm) {
    return (
      <AuthLayout title="تحقق من بريدك" subtitle="أرسلنا رابط تفعيل إلى بريدك الإلكتروني. افتحه ثم سجّل دخولك.">
        <Link to="/login" className="font-bold text-primary-600 hover:underline">الذهاب إلى تسجيل الدخول</Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="إنشاء حساب"
      subtitle={<>لديك حساب؟ <Link to="/login" state={location.state} className="font-bold text-primary-600 hover:underline">سجّل دخولك</Link></>}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        {errors.form && <p role="alert" className="rounded-lg bg-danger-50 border border-danger-200 px-4 py-3 text-sm text-danger-700">{errors.form}</p>}
        <GoogleSignIn next={from} label="التسجيل بحساب Google" />
        <Field label="الاسم الكامل" required error={errors.fullName}>
          <Input autoComplete="name" value={form.fullName} onChange={e => set('fullName')(e.target.value)} />
        </Field>
        <Field label="البريد الإلكتروني" required error={errors.email}>
          <Input type="email" autoComplete="email" dir="ltr" value={form.email} onChange={e => set('email')(e.target.value)} placeholder="name@example.com" />
        </Field>
        <Field label="رقم الهاتف" error={errors.phone} hint="اختياري — يسهّل التواصل بشأن طلباتك">
          <Input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={form.phone} onChange={e => set('phone')(e.target.value)} placeholder="09XX XXX XXX" />
        </Field>
        <Field label="كلمة المرور" required error={errors.password} hint={`${MIN_PASSWORD} أحرف على الأقل`}>
          <PasswordInput autoComplete="new-password" value={form.password} onChange={e => set('password')(e.target.value)} />
        </Field>
        <Field label="تأكيد كلمة المرور" required error={errors.confirm}>
          <PasswordInput autoComplete="new-password" value={form.confirm} onChange={e => set('confirm')(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isLoading}>إنشاء الحساب</Button>
      </form>
    </AuthLayout>
  )
}
