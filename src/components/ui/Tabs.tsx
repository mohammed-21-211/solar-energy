import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

// ======================================================
// تبويبات قابلة للوصول (role=tablist) مع التنقل بالأسهم.
// في RTL: السهم الأيسر = التبويب التالي، الأيمن = السابق.
// ======================================================

export interface TabItem<K extends string> {
  key: K
  label: string
  count?: number
}

interface TabsProps<K extends string> {
  items: TabItem<K>[]
  value: K
  onChange: (key: K) => void
  label: string
  className?: string
}

export function Tabs<K extends string>({ items, value, onChange, label, className }: TabsProps<K>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const baseId = useId()

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex(t => t.key === value)
    // الاتجاه من أقرب سمة dir (التطبيق RTL من <html dir="rtl">)
    const dir = e.currentTarget.closest('[dir]')?.getAttribute('dir') ?? document.documentElement.dir
    const rtl = dir !== 'ltr'
    let next = -1
    if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (i + 1) % items.length
    else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = (i - 1 + items.length) % items.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = items.length - 1
    if (next < 0) return
    e.preventDefault()
    onChange(items[next].key)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      // تمرير أفقي على الشاشات الضيقة بدون إظهار شريط التمرير
      className={cn('flex gap-1 border-b border-line overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
    >
      {items.map((t, i) => {
        const selected = t.key === value
        return (
          <button
            key={t.key}
            ref={el => { refs.current[i] = el }}
            id={`${baseId}-${t.key}`}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.key)}
            className={cn(
              '-mb-px px-4 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors focus-visible:outline-none focus-visible:bg-neutral-100',
              selected ? 'border-primary-500 text-fg font-bold' : 'border-transparent text-neutral-600 hover:text-fg font-medium',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className="ms-2 rounded-full bg-neutral-100 px-1.5 text-xs text-neutral-700 nums">{t.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function TabPanel({ children }: { children: ReactNode }) {
  return <div role="tabpanel" className="pt-5">{children}</div>
}
