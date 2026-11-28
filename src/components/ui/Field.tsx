import {
  cloneElement, forwardRef, isValidElement, useId,
  type InputHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

// ======================================================
// حقول النماذج — Field يربط التسمية والتلميح ورسالة الخطأ بالحقل
// (htmlFor / aria-describedby / aria-invalid) تلقائياً.
// الحقول تدعم ref لتعمل مع react-hook-form لاحقاً.
// ======================================================

const CONTROL =
  'w-full rounded-lg bg-surface border text-fg placeholder:text-neutral-500 transition-colors ' +
  'focus:outline-none focus:ring-2 disabled:bg-neutral-100 disabled:cursor-not-allowed'
const controlState = (invalid?: boolean) =>
  invalid
    ? 'border-danger-500 focus:border-danger-500 focus:ring-danger-500/25'
    : 'border-neutral-300 focus:border-primary-500 focus:ring-primary-500/25'

interface FieldProps {
  label: string
  children: ReactElement
  hint?: string
  error?: string | null
  required?: boolean
  className?: string
}

export function Field({ label, children, hint, error, required, className }: FieldProps) {
  const id = useId()
  const controlId = (isValidElement(children) && (children.props as { id?: string }).id) || `f-${id}`
  const hintId = hint ? `${controlId}-hint` : undefined
  const errorId = error ? `${controlId}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined

  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: controlId,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        'aria-required': required || undefined,
        invalid: error ? true : undefined,
      })
    : children

  return (
    <div className={className}>
      <label htmlFor={controlId} className="block text-sm font-medium text-neutral-700 mb-1.5">
        {label}
        {required && <span className="text-danger-600 ms-0.5" aria-hidden>*</span>}
      </label>
      {control}
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger-600">{error}</p>
      ) : hint ? (
        <p id={hintId} className="mt-1.5 text-xs text-neutral-600">{hint}</p>
      ) : null}
    </div>
  )
}

type WithInvalid = { invalid?: boolean }

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & WithInvalid>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} className={cn(CONTROL, controlState(invalid), 'h-10 px-3', className)} {...rest} />
  },
)

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & WithInvalid>(
  function Textarea({ className, invalid, rows = 4, ...rest }, ref) {
    return <textarea ref={ref} rows={rows} className={cn(CONTROL, controlState(invalid), 'px-3 py-2 resize-y', className)} {...rest} />
  },
)

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & WithInvalid>(
  function Select({ className, invalid, children, ...rest }, ref) {
    return (
      <div className="relative">
        <select
          ref={ref}
          className={cn(CONTROL, controlState(invalid), 'h-10 ps-3 pe-9 appearance-none', className)}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 -translate-y-1/2 end-3 w-4 h-4 text-neutral-500" aria-hidden />
      </div>
    )
  },
)

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode
  description?: string
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox({ label, description, id, className, ...rest }, ref) {
    const autoId = useId()
    const inputId = id ?? `cb-${autoId}`
    return (
      <div className={cn('flex items-start gap-2.5', className)}>
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          className="mt-0.5 w-4 h-4 rounded border-neutral-300 accent-primary-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          {...rest}
        />
        <label htmlFor={inputId} className="text-sm text-fg cursor-pointer">
          {label}
          {description && <span className="block text-xs text-neutral-600 mt-0.5">{description}</span>}
        </label>
      </div>
    )
  },
)
