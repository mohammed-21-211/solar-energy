import { Sun } from 'lucide-react'
import { useCompany } from '../context/CompanyContext'
import { cn } from '../lib/cn'

// ======================================================
// الشعار — صورة الشركة إن وُجدت في الإعدادات، وإلا أيقونة شمس + الاسم.
// (الملف القديم public/sun.svg حجمه 3.7MB وبخلفية بيضاء — لم يعد مستخدماً)
// ======================================================

interface LogoProps {
  size?: 'sm' | 'md' | 'lg'
  withText?: boolean
  /** فاتح: للأقسام الداكنة */
  variant?: 'default' | 'light'
  className?: string
}

const SIZES = {
  sm: { box: 'w-8 h-8 rounded-lg', icon: 'w-[18px] h-[18px]', title: 'text-base', sub: 'text-[11px]' },
  md: { box: 'w-10 h-10 rounded-xl', icon: 'w-[22px] h-[22px]', title: 'text-lg', sub: 'text-xs' },
  lg: { box: 'w-14 h-14 rounded-2xl', icon: 'w-8 h-8', title: 'text-2xl', sub: 'text-sm' },
}

export default function Logo({ size = 'md', withText = true, variant = 'default', className }: LogoProps) {
  const company = useCompany()
  const s = SIZES[size]
  const light = variant === 'light'

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      {company.logoUrl ? (
        <img src={company.logoUrl} alt="" className={cn(s.box, 'object-contain flex-shrink-0')} />
      ) : (
        <span className={cn(s.box, 'flex-shrink-0 flex items-center justify-center bg-primary-500 text-accent-400', light ? 'ring-1 ring-white/25' : 'dark:bg-primary-200')} aria-hidden>
          <Sun className={s.icon} strokeWidth={2.25} />
        </span>
      )}
      {withText ? (
        <span className="leading-tight">
          <span className={cn('block font-extrabold', s.title, light ? 'text-white' : 'text-fg')}>{company.name}</span>
          {company.tagline && (
            <span className={cn('block font-medium', s.sub, light ? 'text-white/70' : 'text-fg-muted')}>{company.tagline}</span>
          )}
        </span>
      ) : (
        <span className="sr-only">{company.name}</span>
      )}
    </span>
  )
}
