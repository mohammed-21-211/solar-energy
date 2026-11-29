import { AlertTriangle } from 'lucide-react'

/** تنبيه عدم تطبيق ترحيل المرحلة 10 على القاعدة بعد */
export function RolesMigrationNotice() {
  return (
    <div className="mb-6 flex gap-3 rounded-xl bg-warning-50 border border-warning-200 p-4 text-sm text-warning-800 leading-relaxed">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
      <span>
        كائنات الأدوار وسجل التدقيق وأسعار الصرف غير مطبَّقة على قاعدة البيانات بعد. شغّل الترحيل{' '}
        <code dir="ltr" className="font-mono text-xs">20260711000012_roles_audit_fx.sql</code> ثم أعد تحميل الصفحة.
      </span>
    </div>
  )
}
