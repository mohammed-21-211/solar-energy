import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

// بطاقة موحّدة مع رأس اختياري (عنوان + وصف + إجراء)
interface CardProps {
  title?: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  /** بدون حشوة داخلية (للجداول التي تملأ البطاقة) */
  flush?: boolean
}

export default function Card({ title, description, action, children, className, flush }: CardProps) {
  return (
    <section className={cn('bg-surface border border-line rounded-xl', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-0">
          <div className="min-w-0">
            {title && <h2 className="text-base font-bold text-fg">{title}</h2>}
            {description && <p className="text-sm text-neutral-600 mt-0.5">{description}</p>}
          </div>
          {action && <div className="flex-shrink-0">{action}</div>}
        </header>
      )}
      <div className={flush ? (title || action ? 'mt-4' : '') : 'p-5'}>{children}</div>
    </section>
  )
}
