import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import type { OrderStatus } from '../../types'
import { ORDER_STATUS_META, type BadgeTone } from '../../lib/status'

// ======================================================
// شارات الحالة — النص دائماً من نفس عائلة لون الخلفية (تباين AA في الوضعين)
// ======================================================


const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-neutral-100 text-neutral-700',
  primary: 'bg-primary-50 text-primary-700',
  accent:  'bg-accent-100 text-accent-700',
  success: 'bg-success-100 text-success-700',
  warning: 'bg-warning-100 text-warning-700',
  danger:  'bg-danger-50 text-danger-700',
  info:    'bg-info-100 text-info-700',
}

interface BadgeProps {
  tone?: BadgeTone
  children: ReactNode
  dot?: boolean
  className?: string
}

export function Badge({ tone = 'neutral', children, dot, className }: BadgeProps) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status] ?? { label: status, tone: 'neutral' as const }
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>
}
