import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCustomers } from '../../hooks/useCrm'
import { useMaintenanceActions, useWarranties } from '../../hooks/useMaintenance'
import { formatDate, formatNumber } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import {
  COVERAGE_LABELS, WARRANTY_STATE_LIST, WARRANTY_STATE_META, summarizeWarranties, warrantyDaysLeft, warrantySearchText, warrantyState,
  type WarrantyState,
} from '../../lib/maintenance'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import StatCard from '../../components/ui/StatCard'
import Button from '../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { Field, Select, Textarea } from '../../components/ui/Field'
import { MaintenanceMigrationNotice, WarrantyFormDrawer, WarrantyStateBadge } from '../../components/maintenance/MaintenanceBits'
import type { Warranty } from '../../types'

// ======================================================
// الضمانات: حالة كل ضمان تُشتق من التاريخ (ساري، ينتهي خلال 30 يوماً، منتهٍ، لم يبدأ)؛ الإبطال بسبب إلزامي ونهائي.
// من الضمان يُفتح بلاغ صيانة مُعبَّأ به.
// ======================================================

export default function AdminWarranties() {
  const navigate = useNavigate()
  const { warranties, isLoading, error, missingTable, refetch } = useWarranties()
  const { customers } = useCustomers()
  const { voidWarranty, deleteWarranty, isSubmitting } = useMaintenanceActions()
  const [filter, setFilter] = useState<WarrantyState | 'all' | 'valid'>('valid')
  const [editing, setEditing] = useState<{ warranty: Warranty | null } | null>(null)
  const [toVoid, setToVoid] = useState<Warranty | null>(null)
  const [reason, setReason] = useState('')
  const [toDelete, setToDelete] = useState<Warranty | null>(null)
  const today = todayISO()

  const customerName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers])
  const stats = useMemo(() => summarizeWarranties(warranties, today), [warranties, today])

  const rows = useMemo(() => warranties.filter(w => {
    const s = warrantyState(w, today)
    if (filter === 'all') return true
    if (filter === 'valid') return s === 'active' || s === 'expiring' || s === 'upcoming'
    return s === filter
  }), [warranties, filter, today])

  const columns = useMemo<Column<Warranty>[]>(() => [
    {
      key: 'item', header: 'المعدّة', sortValue: w => w.item_name,
      cell: w => (
        <div className="min-w-0">
          <p className="font-medium text-fg truncate">{w.item_name}</p>
          <p className="text-xs text-neutral-600 mt-0.5">
            {w.customer_id && customerName.get(w.customer_id) ? customerName.get(w.customer_id) : 'بلا عميل'}
            {w.serial_number ? <> · <span dir="ltr" className="font-mono">{w.serial_number}</span></> : null}
          </p>
        </div>
      ),
    },
    { key: 'coverage', header: 'التغطية', hideOnMobile: true, cell: w => COVERAGE_LABELS[w.coverage_type] },
    { key: 'state', header: 'الحالة', cell: w => <WarrantyStateBadge state={warrantyState(w, today)} />, sortValue: w => WARRANTY_STATE_META[warrantyState(w, today)].label },
    {
      key: 'end', header: 'ينتهي', sortValue: w => w.end_date,
      cell: w => {
        const s = warrantyState(w, today)
        const left = warrantyDaysLeft(w, today)
        return (
          <span className={s === 'expired' ? 'text-danger-700' : s === 'expiring' ? 'text-warning-700 font-medium' : ''}>
            {formatDate(w.end_date)}
            {s === 'expiring' ? ` (بعد ${formatNumber(left, 0)} يوم)` : ''}
          </span>
        )
      },
    },
    {
      key: 'actions', header: '', align: 'end',
      cell: w => {
        const s = warrantyState(w, today)
        return (
          <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
            {s !== 'void' && (
              <Button variant="ghost" size="sm" aria-label={`فتح تذكرة لضمان ${w.item_name}`}
                onClick={() => navigate(`/admin/maintenance?warranty=${w.id}`)}>فتح تذكرة</Button>
            )}
            {s !== 'void' && (
              <Button variant="ghost" size="sm" aria-label={`تعديل ${w.item_name}`} onClick={() => setEditing({ warranty: w })}>تعديل</Button>
            )}
            {s !== 'void' && (
              <Button variant="ghost" size="sm" aria-label={`إبطال ${w.item_name}`} onClick={() => { setReason(''); setToVoid(w) }}>إبطال</Button>
            )}
            <Button variant="ghost" size="sm" aria-label={`حذف ${w.item_name}`} onClick={() => setToDelete(w)}>حذف</Button>
          </div>
        )
      },
    },
  ], [customerName, navigate, today])

  const confirmVoid = async () => {
    if (!toVoid) return
    const { error: err } = await voidWarranty(toVoid.id, reason.trim())
    if (err) { toast.error(err); return }
    toast.success('أُبطل الضمان')
    setToVoid(null)
    refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await deleteWarranty(toDelete.id)
    if (err) { toast.error(err); setToDelete(null); return }
    toast.success('حُذف الضمان')
    setToDelete(null)
    refetch()
  }

  return (
    <div>
      {missingTable && <MaintenanceMigrationNotice />}
      <PageHeader
        title="الضمانات"
        description="ضمانات المعدات والتركيب: تاريخ النهاية يُحسب تلقائياً وتُنبَّه قبل انتهائها بـ 30 يوماً."
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} disabled={missingTable} onClick={() => setEditing({ warranty: null })}>ضمان جديد</Button>}
      />

      {!missingTable && !error && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
          <StatCard label="سارية" value={formatNumber(stats.active + stats.expiring, 0)} icon={ShieldCheck} />
          <StatCard label="تنتهي خلال 30 يوماً" value={formatNumber(stats.expiring, 0)} icon={ShieldCheck} />
          <StatCard label="منتهية" value={formatNumber(stats.expired, 0)} icon={ShieldCheck} />
          <StatCard label="مُبطَلة" value={formatNumber(stats.void, 0)} icon={ShieldCheck} />
        </div>
      )}

      <DataTable<Warranty>
        rows={rows}
        columns={columns}
        getRowId={w => w.id}
        caption="الضمانات"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={w => warrantySearchText(w, w.customer_id ? customerName.get(w.customer_id) : '')}
        searchPlaceholder="بحث بالمعدّة أو الرقم التسلسلي أو العميل..."
        initialSort={{ key: 'end', dir: 'asc' }}
        empty={{
          title: warranties.length === 0 ? 'لا ضمانات بعد' : 'لا ضمانات بهذه الحالة',
          description: warranties.length === 0 ? 'سجّل ضمان كل منظومة أو معدّة تسلّمها لعميل لتُنبَّه قبل انتهائه.' : undefined,
          icon: ShieldCheck,
          action: warranties.length === 0 && !missingTable ? <Button size="sm" onClick={() => setEditing({ warranty: null })}>ضمان جديد</Button> : undefined,
        }}
        toolbar={
          <div className="w-44">
            <Select aria-label="حالة الضمان" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
              <option value="valid">السارية والقادمة</option>
              <option value="all">كل الضمانات</option>
              {WARRANTY_STATE_LIST.map(s => <option key={s} value={s}>{WARRANTY_STATE_META[s].label}</option>)}
            </Select>
          </div>
        }
      />

      <WarrantyFormDrawer open={editing !== null} onClose={() => setEditing(null)} warranty={editing?.warranty} onSaved={refetch} />

      <Dialog
        open={toVoid !== null}
        onClose={() => setToVoid(null)}
        title="إبطال الضمان؟"
        description="الإبطال نهائي ويُجمَّد الضمان. التذاكر السابقة تحتفظ بحالة تغطيتها لحظة فتحها."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setToVoid(null)}>تراجع</Button>
            <Button variant="danger" onClick={confirmVoid} loading={isSubmitting} disabled={!reason.trim()}>إبطال</Button>
          </>
        }
      >
        <Field label="سبب الإبطال" required>
          <Textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} />
        </Field>
      </Dialog>

      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} onConfirm={confirmDelete} loading={isSubmitting}
        title="حذف الضمان؟" confirmLabel="حذف"
        description={toDelete ? `سيُحذف ضمان «${toDelete.item_name}». إن كانت له تذاكر فلن يُحذف: أبطِله بدلاً من ذلك.` : undefined} />
    </div>
  )
}
