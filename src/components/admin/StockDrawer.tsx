import { useEffect, useState } from 'react'
import { ArrowDownCircle, ArrowUpCircle, ClipboardList } from 'lucide-react'
import toast from 'react-hot-toast'
import { MANUAL_MOVEMENT_TYPES, MOVEMENT_TYPES, signedQuantity } from '../../lib/catalog'
import { formatDateTime, formatNumber } from '../../lib/format'
import { useInventoryMovements, useStockActions } from '../../hooks/useInventory'
import type { MovementType, Product } from '../../types'
import { Drawer } from '../ui/Dialog'
import Button from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { Badge } from '../ui/Badge'
import { SkeletonRows } from '../ui/Skeleton'
import { cn } from '../../lib/cn'

// ======================================================
// درج حركة المخزون: توريد / مرتجع / تالف / جرد — ومعه سجل حركات المنتج.
// كل تغيير يمر بدالة القاعدة adjust_stock أو set_stock (معاملة واحدة،
// قفل صف المنتج، رفض المخزون السالب، وتسجيل الحركة).
// ======================================================

type Mode = 'movement' | 'count'

export default function StockDrawer({ product, open, onClose, onDone }: {
  product: Product | null
  open: boolean
  onClose: () => void
  onDone: () => void
}) {
  const { adjustStock, setStock, isSubmitting } = useStockActions()
  const { movements, isLoading, refetch } = useInventoryMovements(product?.id, 20)

  const [mode, setMode] = useState<Mode>('movement')
  const [type, setType] = useState<MovementType>('purchase')
  const [quantity, setQuantity] = useState('')
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setMode('movement'); setType('purchase'); setQuantity(''); setNote(''); setError(null)
      setCounted(String(product?.stock_quantity ?? 0))
    }
  }, [open, product])

  if (!product) return null

  const submit = async () => {
    setError(null)
    if (mode === 'count') {
      const value = Number(counted)
      if (!Number.isInteger(value) || value < 0) { setError('أدخل رصيداً صحيحاً غير سالب'); return }
      const { error: err, stock } = await setStock(product.id, value, note.trim())
      if (err) { setError(err); return }
      toast.success(`ضُبط الرصيد على ${formatNumber(stock ?? value, 0)}`)
    } else {
      const value = Number(quantity)
      if (!Number.isInteger(value) || value <= 0) { setError('أدخل كمية صحيحة أكبر من صفر'); return }
      const { error: err, stock } = await adjustStock({
        productId: product.id,
        quantityChange: signedQuantity(type, value),
        movementType: type,
        note: note.trim(),
      })
      if (err) { setError(err); return }
      toast.success(`الرصيد الجديد: ${formatNumber(stock ?? 0, 0)}`)
    }
    setQuantity(''); setNote('')
    refetch()
    onDone()
  }

  const direction = MOVEMENT_TYPES[type].direction

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="حركة مخزون"
      description={product.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>إغلاق</Button>
          <Button onClick={submit} loading={isSubmitting}>
            {mode === 'count' ? 'ضبط الرصيد' : 'تسجيل الحركة'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="rounded-xl bg-primary-50 p-4">
          <p className="text-xs text-fg-muted">الرصيد الحالي</p>
          <p className="text-2xl font-extrabold text-primary-700 nums">{formatNumber(product.stock_quantity, 0)}</p>
          {(product.min_stock ?? 0) > 0 && (
            <p className="mt-1 text-xs text-fg-muted nums">الحد الأدنى للتنبيه: {formatNumber(product.min_stock ?? 0, 0)}</p>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-line bg-bg p-0.5" role="group" aria-label="نوع العملية">
          {([['movement', 'حركة'], ['count', 'جرد']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => { setMode(value); setError(null) }}
              className={mode === value
                ? 'px-4 py-2 text-xs font-bold rounded-md bg-surface text-fg shadow-whisper'
                : 'px-4 py-2 text-xs font-medium rounded-md text-neutral-600 hover:text-fg'}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'movement' ? (
          <div className="grid gap-4">
            <Field label="نوع الحركة" required>
              <Select value={type} onChange={e => setType(e.target.value as MovementType)}>
                {MANUAL_MOVEMENT_TYPES.map(t => (
                  <option key={t} value={t}>{MOVEMENT_TYPES[t].label}</option>
                ))}
              </Select>
            </Field>
            <Field
              label="الكمية"
              required
              hint={direction === 'out' ? 'ستُخصم من الرصيد الحالي.' : 'ستُضاف إلى الرصيد الحالي.'}
            >
              <Input type="number" min={1} step={1} dir="ltr" className="nums" value={quantity}
                onChange={e => { setQuantity(e.target.value); setError(null) }} />
            </Field>
          </div>
        ) : (
          <Field label="الرصيد الفعلي بعد الجرد" required hint="يُسجَّل الفرق كتسوية جرد في السجل.">
            <Input type="number" min={0} step={1} dir="ltr" className="nums" value={counted}
              onChange={e => { setCounted(e.target.value); setError(null) }} />
          </Field>
        )}

        <Field label="ملاحظة" hint="رقم الفاتورة أو سبب التسوية مثلاً.">
          <Textarea rows={2} value={note} onChange={e => setNote(e.target.value)} />
        </Field>

        {error && <p role="alert" className="rounded-lg bg-danger-50 border border-danger-200 p-3 text-sm text-danger-700">{error}</p>}

        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-fg mb-3">
            <ClipboardList className="w-4 h-4 text-fg-muted" aria-hidden />
            آخر الحركات
          </h3>
          {isLoading ? (
            <SkeletonRows rows={3} columns={3} />
          ) : movements.length === 0 ? (
            <p className="text-sm text-fg-muted">لا توجد حركات مسجّلة لهذا المنتج بعد.</p>
          ) : (
            <ul className="divide-y divide-line">
              {movements.map(m => (
                <li key={m.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">{MOVEMENT_TYPES[m.movement_type].label}</p>
                    <p className="text-xs text-fg-muted">{formatDateTime(m.created_at)}</p>
                    {m.note && <p className="text-xs text-fg-muted truncate">{m.note}</p>}
                  </div>
                  <div className="text-end flex-shrink-0">
                    <MovementChange value={m.quantity_change} />
                    <p className="text-xs text-fg-muted nums">الرصيد {formatNumber(m.resulting_stock, 0)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Drawer>
  )
}

export function MovementChange({ value }: { value: number }) {
  const positive = value > 0
  return (
    <span className={cn('inline-flex items-center gap-1 font-bold nums', positive ? 'text-success-700' : 'text-danger-600')}>
      {positive
        ? <ArrowUpCircle className="w-3.5 h-3.5" aria-hidden />
        : <ArrowDownCircle className="w-3.5 h-3.5" aria-hidden />}
      <span dir="ltr">{positive ? '+' : '−'}{formatNumber(Math.abs(value), 0)}</span>
    </span>
  )
}

export function MovementBadge({ type }: { type: MovementType }) {
  const info = MOVEMENT_TYPES[type]
  return <Badge tone={info.direction === 'in' ? 'success' : info.direction === 'out' ? 'danger' : 'neutral'}>{info.label}</Badge>
}
