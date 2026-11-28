import type { ReactNode } from 'react'

// رأس صفحة موحّد للوحة التحكم: عنوان + وصف + إجراءات سياقية
interface PageHeaderProps {
  title: string
  description?: string
  actions?: ReactNode
}

export default function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl text-fg">{title}</h1>
        {description && <p className="text-sm text-neutral-600 mt-1.5">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
