import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from 'lucide-react'
import { formatPercent } from '../../lib/format'

// بطاقة مؤشر رقمي (KPI) مع مقارنة اختيارية بالفترة السابقة
interface StatCardProps {
  label: string
  value: string
  icon?: LucideIcon
  hint?: string
  /** نسبة التغيّر ككسر عشري؛ null = لا توجد قاعدة للمقارنة، undefined = لا تُعرض مقارنة */
  deltaRatio?: number | null
  /** نص الفترة المقارَن بها (يُعرض بجانب النسبة) */
  deltaLabel?: string
}

export default function StatCard({ label, value, icon: Icon, hint, deltaRatio, deltaLabel = 'عن الفترة السابقة' }: StatCardProps) {
  const showDelta = deltaRatio !== undefined
  const up = typeof deltaRatio === 'number' && deltaRatio > 0
  const down = typeof deltaRatio === 'number' && deltaRatio < 0
  const DeltaIcon = up ? ArrowUpRight : down ? ArrowDownRight : Minus

  return (
    <div className="bg-surface border border-line rounded-xl p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <p className="text-sm font-medium text-neutral-600">{label}</p>
        {Icon && (
          <span className="w-9 h-9 rounded-lg bg-primary-50 text-primary-600 flex items-center justify-center">
            <Icon className="w-[18px] h-[18px]" aria-hidden />
          </span>
        )}
      </div>
      <p className="text-2xl xl:text-3xl font-bold text-fg nums leading-none">{value}</p>

      {showDelta && (
        <p className="flex items-center gap-1.5 mt-3 text-xs">
          <span
            className={
              up ? 'inline-flex items-center gap-0.5 font-bold text-success-700 nums'
                : down ? 'inline-flex items-center gap-0.5 font-bold text-danger-700 nums'
                : 'inline-flex items-center gap-0.5 font-bold text-neutral-600 nums'
            }
          >
            <DeltaIcon className="w-3.5 h-3.5" aria-hidden />
            {deltaRatio === null ? 'لا مقارنة' : formatPercent(Math.abs(deltaRatio), 1)}
          </span>
          <span className="text-neutral-500">{deltaRatio === null ? 'بالفترة السابقة' : deltaLabel}</span>
        </p>
      )}

      {hint && <p className="text-xs text-neutral-500 mt-2">{hint}</p>}
    </div>
  )
}
