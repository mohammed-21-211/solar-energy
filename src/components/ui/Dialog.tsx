import { useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useOverlay } from '../../hooks/useOverlay'
import { cn } from '../../lib/cn'
import Button from './Button'

// ======================================================
// نافذة حوار (Modal) ودرج جانبي (Drawer) — كلاهما:
// يُغلق بـ Escape أو النقر خارجه، يحبس التركيز، ويعيده للعنصر السابق عند الإغلاق.
// ======================================================

interface OverlayProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
}

export function Dialog({ open, onClose, title, description, children, footer, size = 'md' }: OverlayProps & { size?: 'sm' | 'md' | 'lg' }) {
  const ref = useOverlay<HTMLDivElement>(open, onClose)
  const titleId = useId()
  const descId = useId()
  if (!open) return null

  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' }[size]

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'relative w-full bg-surface border border-line shadow-lift animate-slide-up focus:outline-none',
          'rounded-t-2xl sm:rounded-2xl max-h-[90vh] flex flex-col',
          width,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-fg">{title}</h2>
            {description && <p id={descId} className="text-sm text-neutral-600 mt-1">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="icon-btn -m-1.5" aria-label="إغلاق">
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>
        {children && <div className="px-5 py-4 overflow-y-auto">{children}</div>}
        {footer && <div className="flex flex-wrap justify-end gap-2 px-5 pb-5 pt-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description?: string
  confirmLabel?: string
  tone?: 'danger' | 'primary'
  loading?: boolean
}

/** بديل confirm() المتصفح — للحذف والإجراءات غير القابلة للتراجع */
export function ConfirmDialog({
  open, onClose, onConfirm, title, description, confirmLabel = 'تأكيد', tone = 'danger', loading,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-autofocus>إلغاء</Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      }
    />
  )
}

/** درج جانبي لنماذج الإضافة والتعديل — يظهر من جهة النهاية (اليسار في RTL) */
export function Drawer({ open, onClose, title, description, children, footer }: OverlayProps) {
  const ref = useOverlay<HTMLDivElement>(open, onClose)
  const titleId = useId()
  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="absolute inset-y-0 end-0 w-full sm:max-w-lg bg-surface border-s border-line shadow-lift flex flex-col animate-fade-in focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-line">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-fg">{title}</h2>
            {description && <p className="text-sm text-neutral-600 mt-1">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="icon-btn -m-1.5" aria-label="إغلاق">
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-5 py-4 border-t border-line">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
