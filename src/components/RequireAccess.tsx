import { Lock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { areaLevel, canAccess, type Access } from '../lib/permissions'

// ======================================================
// حارس صلاحيات الصفحة داخل لوحة التحكم (المرحلة 10).
// الفرض الحقيقي في القاعدة؛ هذا يمنع فتح صفحة فارغة/مضلِّلة ويُعلِم صاحب صلاحية القراءة فقط.
// ======================================================

interface Props {
  access?: Access
  /** القسم الذي تكتب فيه الصفحة: إن كان للمستخدم قراءة فقط يظهر تنبيه */
  writeArea?: string
  children: React.ReactNode
}

export default function RequireAccess({ access, writeArea, children }: Props) {
  const { permissions } = useAuth()

  if (!canAccess(permissions, access)) {
    return (
      <div className="max-w-md mx-auto text-center py-16" role="alert">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
          <Lock className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="text-lg font-bold text-fg mb-2">لا تملك صلاحية لهذه الصفحة</h1>
        <p className="text-sm text-neutral-600 leading-relaxed mb-5">
          دورك الحالي لا يشمل هذا القسم. إن احتجته فاطلب من مالك الحساب تعديل دورك.
        </p>
        <Link to="/admin" className="btn-primary inline-flex">العودة إلى لوحة التحكم</Link>
      </div>
    )
  }

  const readOnly = writeArea ? areaLevel(permissions, writeArea) === 'read' : false
  return (
    <>
      {readOnly && (
        <div role="status" className="mb-5 rounded-xl border border-line bg-neutral-100 px-4 py-3 text-sm text-neutral-700">
          صلاحيتك في هذا القسم <strong>قراءة فقط</strong>؛ أي محاولة تعديل ستُرفض من النظام.
        </div>
      )}
      {children}
    </>
  )
}
