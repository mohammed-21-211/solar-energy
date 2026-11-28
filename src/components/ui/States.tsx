import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, type LucideIcon } from 'lucide-react'

// ======================================================
// حالات موحّدة: فراغ وخطأ — تُستخدم في كل الصفحات بدل نصوص متفرقة
// ======================================================

interface EmptyStateProps {
  title: string
  description?: string
  icon?: LucideIcon
  action?: ReactNode
  /** وسم العنوان — h1 عندما تكون الحالة هي محتوى الصفحة الوحيد */
  titleAs?: 'p' | 'h1' | 'h2'
}

export function EmptyState({ title, description, icon: Icon = Inbox, action, titleAs: Title = 'p' }: EmptyStateProps) {
  return (
    <div className="bg-surface border border-dashed border-neutral-300 rounded-xl px-6 py-14 text-center">
      <Icon className="w-10 h-10 mx-auto text-neutral-400 mb-4" aria-hidden strokeWidth={1.5} />
      <Title className="font-bold text-fg text-base">{title}</Title>
      {description && <p className="text-sm text-neutral-600 mt-1.5 max-w-md mx-auto">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

interface ErrorStateProps {
  title?: string
  message?: string | null
  onRetry?: () => void
}

export function ErrorState({ title = 'تعذّر تحميل البيانات', message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="bg-danger-50 border border-danger-200 rounded-xl px-6 py-10 text-center">
      <AlertTriangle className="w-9 h-9 mx-auto text-danger-600 mb-3" aria-hidden strokeWidth={1.5} />
      <p className="font-bold text-danger-700">{title}</p>
      {message && <p className="text-sm text-danger-600 mt-1.5 break-words">{message}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-danger mt-5 text-sm">
          إعادة المحاولة
        </button>
      )}
    </div>
  )
}
