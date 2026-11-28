import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import AuthLayout from '../components/site/AuthLayout'
import { Field, Input } from '../components/ui/Field'
import Button from '../components/ui/Button'
import { emailError } from '../lib/authValidation'

// نسيت كلمة المرور — يرسل Supabase رابطاً يعود إلى /reset-password
export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const err = emailError(email)
    setError(err)
    setFormError(null)
    if (err) return
    setIsLoading(true)
    const { error: apiError } = await requestPasswordReset(email.trim())
    setIsLoading(false)
    // لا نكشف إن كان البريد مسجّلاً — نفس الرسالة في الحالتين، إلا عند خطأ تقني واضح
    if (apiError && /rate limit|too many/i.test(apiError)) {
      setFormError('طلبات كثيرة خلال وقت قصير. انتظر دقيقة ثم أعد المحاولة.')
      return
    }
    setSent(true)
  }

  if (sent) {
    return (
      <AuthLayout title="تحقق من بريدك">
        <div className="rounded-xl border border-line bg-surface p-5 flex gap-4">
          <MailCheck className="w-8 h-8 text-success-600 flex-shrink-0" aria-hidden />
          <p className="text-sm text-fg leading-relaxed">
            إن كان <span dir="ltr" className="font-bold">{email.trim()}</span> مسجّلاً لدينا، فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة. تحقق أيضاً من مجلد الرسائل غير المرغوب فيها.
          </p>
        </div>
        <p className="mt-6 text-sm">
          <Link to="/login" className="font-bold text-primary-600 hover:underline">العودة إلى تسجيل الدخول</Link>
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="نسيت كلمة المرور؟" subtitle="أدخل بريدك الإلكتروني وسنرسل لك رابطاً لتعيين كلمة مرور جديدة.">
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        {formError && <p role="alert" className="rounded-lg bg-danger-50 border border-danger-200 px-4 py-3 text-sm text-danger-700">{formError}</p>}
        <Field label="البريد الإلكتروني" error={error}>
          <Input type="email" autoComplete="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isLoading}>إرسال رابط الاستعادة</Button>
        <p className="text-sm text-center">
          <Link to="/login" className="font-bold text-primary-600 hover:underline">العودة إلى تسجيل الدخول</Link>
        </p>
      </form>
    </AuthLayout>
  )
}
