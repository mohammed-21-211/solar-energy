import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

// عنوان قسم موحّد للموقع العام: عنوان صغير + عنوان + وصف + إجراء اختياري
interface SectionHeadingProps {
  eyebrow?: string
  title: string
  description?: string
  action?: ReactNode
  align?: 'start' | 'center'
  as?: 'h1' | 'h2'
  className?: string
}

export default function SectionHeading({
  eyebrow, title, description, action, align = 'start', as: Tag = 'h2', className,
}: SectionHeadingProps) {
  const center = align === 'center'
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4 mb-8 sm:mb-10', center && 'justify-center text-center', className)}>
      <div className={cn('max-w-2xl', center && 'mx-auto')}>
        {eyebrow && <p className="text-sm font-bold text-primary-600 mb-2">{eyebrow}</p>}
        <Tag className={cn(Tag === 'h1' ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl', 'font-extrabold text-fg')}>{title}</Tag>
        {description && <p className="mt-3 text-fg-muted leading-relaxed">{description}</p>}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  )
}

/** رأس صفحة داخلية في الموقع العام (المتجر، الحاسبة، السلة…) */
export function SitePageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <section className="border-b border-line bg-surface">
      <div className="site-container py-8 sm:py-12">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-fg">{title}</h1>
        {description && <p className="mt-3 text-fg-muted max-w-2xl leading-relaxed">{description}</p>}
        {children}
      </div>
    </section>
  )
}
