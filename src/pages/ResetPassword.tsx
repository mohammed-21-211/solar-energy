import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import AuthLayout from '../components/site/AuthLayout'
import PasswordInput from '../components/site/PasswordInput'
import { Field } from '../components/ui/Field'
import Button from '../components/ui/Button'
import Loader from '../components/Loader'
import { MIN_PASSWORD, newPasswordErrors } from '../lib/authValidation'

// ======================================================
// تعيين كلمة مرور جديدة — يُفتح من رابط البريد.
// Supabase يقرأ الرمز من الرابط وينشئ جلسة استعادة (حدث PASSWORD_RECOVERY).
// ======================================================

export default function ResetPassword() {
  const { user, isLoading, updatePassword } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)

  // رابط منتهي أو غير صالح: يعيد Supabase الخطأ في جزء الـ hash
  const linkError = typeof window !== 'undefined' && /error_code=|error=/.test(window.location.hash)

  if (isLoading) return <Loader fullPage text="جاري التحقق من الرابط…" />

  if (linkError || !user) {
    return (
      <AuthLayout title="الرابط غير صالح" subtitle="انتهت صلاحية رابط الاستعادة أو استُخدم من قبل. اطلب رابطاً جديداً.">
        <Link to="/forgot-password" className="font-bold text-primary-600 hover:underline">طلب رابط جديد</Link>
      </AuthLayout>
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const errs = newPasswordErrors(password, confirm)
    setErrors(errs)
    if (errs.password || errs.confirm) return
    setSaving(true)
    const { error } = await updatePassword(password)
    setSaving(false)
    if (error) {
      setErrors({ form: /different from the old/i.test(error) ? 'اختر كلمة مرور مختلفة عن السابقة.' : `تعذّر حفظ كلمة المرور: ${error}` })
      return
    }
    toast.success('حُفظت كلمة المرور الجديدة')
    navigate('/', { replace: true })
  }

  return (
    <AuthLayout title="كلمة مرور جديدة" subtitle={<>للحساب <span dir="ltr" className="font-bold text-fg">{user.email}</span></>}>
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        {errors.form && <p role="alert" className="rounded-lg bg-danger-50 border border-danger-200 px-4 py-3 text-sm text-danger-700">{errors.form}</p>}
        <Field label="كلمة المرور الجديدة" required error={errors.password} hint={`${MIN_PASSWORD} أحرف على الأقل`}>
          <PasswordInput autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        <Field label="تأكيد كلمة المرور" required error={errors.confirm}>
          <PasswordInput autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={saving}>حفظ كلمة المرور</Button>
      </form>
    </AuthLayout>
  )
}
