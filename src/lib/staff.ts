import type { StaffRole } from './permissions'

// ======================================================
// الموظفون والأدوار (المرحلة 10): أنواع وتحقق ورسائل أخطاء بالعربية
// ======================================================

export interface StaffMember {
  user_id: string
  full_name: string | null
  email: string | null
  role: StaffRole
  created_at: string
}

export interface FoundUser {
  id: string
  full_name: string | null
  email: string | null
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateStaffEmail(raw: string): string | null {
  const v = raw.trim()
  if (!v) return 'أدخل البريد الإلكتروني للموظف'
  if (!EMAIL_RE.test(v)) return 'صيغة البريد غير صحيحة'
  return null
}

export function staffErrorMessage(raw: string | null | undefined): string {
  const m = raw ?? ''
  if (/NOT_AUTHORIZED/.test(m)) return 'هذه العملية لمالك الحساب أو مديره فقط'
  if (/USER_NOT_FOUND/.test(m)) return 'لا يوجد حساب بهذا البريد. اطلب من الموظف إنشاء حساب في الموقع أولاً'
  if (/USER_IS_ADMIN/.test(m)) return 'هذا المستخدم مالك أو مدير للمؤسسة بالفعل، فلا يحتاج دوراً'
  if (/INVALID_ROLE|staff_roles_role_valid/.test(m)) return 'الدور غير معروف'
  return m || 'تعذّر إتمام العملية'
}
