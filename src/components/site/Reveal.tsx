import type { CSSProperties, ElementType, ReactNode } from 'react'
import { useInView } from '../../hooks/useInView'
import { cn } from '../../lib/cn'

// ======================================================
// ظهور تدريجي عند التمرير (IntersectionObserver) — بلا مكتبات.
// • يظهر مرة واحدة فقط ثم يتوقف المراقب.
// • بلا IntersectionObserver (بيئة الاختبار/متصفحات قديمة) ⇒ يظهر مباشرة.
// • "تقليل الحركة" في النظام يلغي الحركة من index.css تلقائياً.
// ======================================================

type RevealVariant = 'up' | 'fade' | 'start' | 'end' | 'zoom'

interface RevealProps {
  children: ReactNode
  as?: ElementType
  variant?: RevealVariant
  /** تأخير بالميلي ثانية (للتتابع بين العناصر) */
  delay?: number
  className?: string
}

export default function Reveal({ children, as: Tag = 'div', variant = 'up', delay = 0, className }: RevealProps) {
  const { ref, inView } = useInView<HTMLElement>()
  const style = delay ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined
  return (
    <Tag ref={ref} style={style} className={cn('reveal', `reveal-${variant}`, inView && 'is-visible', className)}>
      {children}
    </Tag>
  )
}
