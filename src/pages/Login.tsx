import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import AuthLayout from '../components/site/AuthLayout'
import PasswordInput from '../components/site/PasswordInput'
import { Field, Input } from '../components/ui/Field'
import Button from '../components/ui/Button'
import { emailError } from '../lib/authValidation'
import { safeRedirectPath } from '../lib/safeRedirect'
import { oauthErrorFromUrl } from '../lib/oauth'
import GoogleSignIn from '../components/site/GoogleSignIn'

export default function Login() {
  const { signIn, user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // الوجهة: من الحالة (تحويل داخلي) أو من ?next= (العودة من Google)
  const from = safeRedirectPath(
    (location.state as { from?: { pathname: string } } | null)?.from?.pathname
      ?? new URLSearchParams(location.search).get('next'),
  )

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>(() => {
    const oauthError = oauthErrorFromUrl(location.search, location.hash)
    return oauthError ? { form: oauthError } : {}
  })
  const [isLoading, setIsLoading] = useState(false)

  if (user) return <Navigate to={from} replace />

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: typeof errors = {}
    errs.email = emailError(email)
    if (!password) errs.password = 'أدخل كلمة المرور'
    setErrors(errs)
    if (errs.email || errs.password) return

    setIsLoading(true)
    const { error } = await signIn(email.trim(), password)
    setIsLoading(false)
    if (error) {
      setErrors({
        form: /not confirmed/i.test(error)
          ? 'لم يُفعَّل الحساب بعد. افتح رابط التفعيل المرسل إلى بريدك.'
          : 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      })
    } else {
      toast.success('أهلاً بعودتك')
      navigate(from, { replace: true })
    }
  }

  return (
    <AuthLayout
      title="تسجيل الدخول"
      subtitle={<>ليس لديك حساب؟ <Link to="/register" state={location.state} className="font-bold text-primary-600 hover:underline">أنشئ حساباً</Link></>}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        {errors.form && <p role="alert" className="rounded-lg bg-danger-50 border border-danger-200 px-4 py-3 text-sm text-danger-700">{errors.form}</p>}
        <GoogleSignIn next={from} />
        <Field label="البريد الإلكتروني" error={errors.email}>
          <Input type="email" autoComplete="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" />
        </Field>
        <div>
          <Field label="كلمة المرور" error={errors.password}>
            <PasswordInput autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
          </Field>
          <div className="mt-2 text-end">
            <Link to="/forgot-password" className="text-sm font-bold text-primary-600 hover:underline">نسيت كلمة المرور؟</Link>
          </div>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isLoading}>دخول</Button>
      </form>
    </AuthLayout>
  )
}
