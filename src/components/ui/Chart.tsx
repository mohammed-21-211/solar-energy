import { useId } from 'react'
import { cn } from '../../lib/cn'
import { formatPercent } from '../../lib/format'
import type { SeriesPoint } from '../../lib/analytics'

// ======================================================
// رسوم خفيفة بـ CSS/SVG بلا أي مكتبة خارجية:
//   • الاتجاه RTL تلقائياً (أول نقطة على اليمين) لأن التخطيط يتبع اتجاه الصفحة.
//   • كل رسم مصحوب بجدول مخفي بصرياً (sr-only) يقرأه قارئ الشاشة.
//   • الألوان من متغيرات النظام، فتعمل في الوضعين الفاتح والداكن.
// ======================================================

interface BarChartProps {
  points: SeriesPoint[]
  /** تنسيق القيمة في التلميح والجدول البديل */
  formatValue: (value: number) => string
  /** وصف الرسم لقارئ الشاشة */
  caption: string
  /** تسمية محور القيم (العمود الأول في الجدول البديل) */
  valueHeader?: string
  className?: string
}

/** عدد تسميات المحور الأفقي الظاهرة — الباقي يُخفى لتجنّب التزاحم */
const MAX_TICKS = 7

export function BarChart({ points, formatValue, caption, valueHeader = 'القيمة', className }: BarChartProps) {
  const max = Math.max(...points.map(p => p.value), 0)
  const step = Math.max(1, Math.ceil(points.length / MAX_TICKS))
  const allZero = max === 0
  // سلسلة كثيفة: التسميات لا تتسع على عرض الجوال
  const dense = points.length > 14

  return (
    <figure className={cn('m-0', className)}>
      <div
        className="flex items-end gap-1 h-44 sm:h-52 border-b border-line pb-px"
        role="img"
        aria-label={caption}
      >
        {points.map(p => {
          // نسبة الارتفاع من أعلى قيمة؛ 2px حدّ أدنى ليبقى العمود الفارغ مرئياً كخط
          const height = allZero ? 0 : (p.value / max) * 100
          return (
            <div key={p.key} className="flex-1 min-w-[6px] h-full flex items-end" title={`${p.label}: ${formatValue(p.value)}`}>
              <div
                className={cn(
                  'w-full rounded-t transition-[height] duration-200',
                  p.value > 0 ? 'bg-primary-500' : 'bg-neutral-200',
                )}
                style={{ height: p.value > 0 ? `max(2px, ${height}%)` : '2px' }}
              />
            </div>
          )
        })}
      </div>

      {/* تسميات المحور الأفقي — تُخفى على الجوال عندما تتزاحم، ويظهر بدلاً منها طرفا الفترة */}
      <div className={cn('gap-1 mt-2', dense ? 'hidden sm:flex' : 'flex')} aria-hidden>
        {points.map((p, i) => (
          <div key={p.key} className="flex-1 min-w-[6px] text-center text-[11px] text-neutral-500 nums truncate">
            {i % step === 0 ? p.label : ''}
          </div>
        ))}
      </div>
      {dense && points.length > 0 && (
        <div className="flex sm:hidden justify-between mt-2 text-[11px] text-neutral-500 nums" aria-hidden>
          <span>{points[0].label}</span>
          <span>{points[points.length - 1].label}</span>
        </div>
      )}

      {/* جدول بديل لقارئات الشاشة */}
      <figcaption className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr><th scope="col">الفترة</th><th scope="col">{valueHeader}</th></tr>
          </thead>
          <tbody>
            {points.map(p => (
              <tr key={p.key}><th scope="row">{p.label}</th><td>{formatValue(p.value)}</td></tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  )
}

export interface HBarItem {
  key: string
  label: string
  value: number
}

interface HBarChartProps {
  items: HBarItem[]
  formatValue: (value: number) => string
  caption: string
  /** إظهار نسبة كل بند من المجموع */
  showShare?: boolean
  className?: string
}

/** أعمدة أفقية — للمقارنة بين فئات قليلة (المبيعات حسب الفئة) */
export function HBarChart({ items, formatValue, caption, showShare = true, className }: HBarChartProps) {
  const id = useId()
  const total = items.reduce((s, i) => s + i.value, 0)
  const max = Math.max(...items.map(i => i.value), 0)

  return (
    <ul className={cn('space-y-3.5', className)} aria-label={caption} id={id}>
      {items.map(item => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-3 mb-1.5">
            <span className="text-sm text-fg">{item.label}</span>
            <span className="text-sm font-bold text-fg nums">
              {formatValue(item.value)}
              {showShare && total > 0 && (
                <span className="ms-2 text-xs font-medium text-neutral-600">{formatPercent(item.value / total)}</span>
              )}
            </span>
          </div>
          <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-primary-500"
              style={{ width: max === 0 ? '0%' : `${(item.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
