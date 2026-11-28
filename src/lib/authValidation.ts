import { normalizePhone } from './whatsapp'

// ======================================================
// التحقق من نماذج المصادقة (الدخول، التسجيل، كلمة المرور)
// ======================================================

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** أقل طول لكلمة المرور الجديدة */
export const MIN_PASSWORD = 8

/** رسالة خطأ البريد أو undefined إن كان صالحاً */
export function emailError(email: string): string | undefined {
  if (!email.trim()) return 'أدخل بريدك الإلكتروني'
  if (!EMAIL_RE.test(email.trim())) return 'صيغة البريد الإلكتروني غير صحيحة'
  return undefined
}

/** رسائل أخطاء كلمة مرور جديدة + تأكيدها */
export function newPasswordErrors(password: string, confirm: string): { password?: string; confirm?: string } {
  const e: { password?: string; confirm?: string } = {}
  if (password.length < MIN_PASSWORD) e.password = `كلمة المرور ${MIN_PASSWORD} أحرف على الأقل`
  if (!confirm) e.confirm = 'أعد كتابة كلمة المرور'
  else if (confirm !== password) e.confirm = 'كلمتا المرور غير متطابقتين'
  return e
}

export interface RegisterForm { fullName: string; email: string; phone: string; password: string; confirm: string }
export type RegisterErrors = Partial<Record<keyof RegisterForm | 'form', string>>

export function validateRegister(f: RegisterForm): RegisterErrors {
  const e: RegisterErrors = {}
  if (f.fullName.trim().length < 2) e.fullName = 'أدخل اسمك الكامل'
  const em = emailError(f.email)
  if (em) e.email = em
  if (f.phone.trim() && !normalizePhone(f.phone)) e.phone = 'رقم الهاتف غير صحيح، مثال: 0944123456'
  Object.assign(e, newPasswordErrors(f.password, f.confirm))
  return e
}
