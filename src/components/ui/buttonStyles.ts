import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANTS: Record<ButtonVariant, string> = {
  primary:   'bg-primary-500 text-surface border-primary-500 hover:bg-primary-600 hover:border-primary-600',
  // الذهبي تعبئة فقط مع نص داكن (قاعدة التباين)
  accent:    'bg-accent-400 text-neutral-900 dark:text-neutral-50 border-accent-400 hover:bg-accent-300 hover:border-accent-300',
  secondary: 'bg-surface text-fg border-neutral-300 hover:bg-neutral-100 hover:border-neutral-400',
  ghost:     'bg-transparent text-fg border-transparent hover:bg-neutral-100',
  danger:    'bg-danger-600 text-white border-danger-600 hover:bg-danger-700 hover:border-danger-700',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
}

/** أصناف الزر — لاستخدامها على <Link> أيضاً */
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra?: string): string {
  return cn(
    'inline-flex items-center justify-center rounded-lg border font-bold transition-colors select-none',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
    'disabled:opacity-50 disabled:cursor-not-allowed',
    VARIANTS[variant],
    SIZES[size],
    extra,
  )
}
