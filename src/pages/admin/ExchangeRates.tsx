import { useMemo, useState } from 'react'
import { Coins, Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import { useExchangeRateActions, useExchangeRates } from '../../hooks/useExchangeRates'
import { formatDate, formatNumber } from '../../lib/format'
import { todayISO } from '../../lib/quotes'
import { emptyRateForm, latestRate, rateToForm, validateRate, type ExchangeRate, type RateErrors, type RateForm } from '../../lib/exchangeRates'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Field, Input } from '../../components/ui/Field'
import { RolesMigrationNotice } from '../../components/settings/SettingsBits'

// ======================================================
// أسعار الصرف التاريخية: ليرة سورية لكل 1 دولار، سعر لكل تاريخ.
// العروض والطلبات تثبّت سعرها وقت الإصدار، فتعديل سعر هنا لا يغيّر مستنداً صدر. السعر الأحدث يُقترح في المحرّرات.
// ======================================================

export default function AdminExchangeRates() {
  const { rates, isLoading, error, missingTable, refetch } = useExchangeRates()
  const { saveRate, deleteRate, isSubmitting } = useExchangeRateActions()
  const [editing, setEditing] = useState<{ id: string | null; form: RateForm } | null>(null)
  const [errors, setErrors] = useState<RateErrors>({})
  const [toDelete, setToDelete] = useState<ExchangeRate | null>(null)
  const today = todayISO()
  const current = latestRate(rates)

  const columns = useMemo<Column<ExchangeRate>[]>(() => [
    { key: 'date', header: 'التاريخ', sortValue: r => r.effective_on, cell: r => formatDate(r.effective_on) },
    { key: 'rate', header: 'ليرة لكل دولار', sortValue: r => Number(r.syp_per_usd), cell: r => <span className="nums font-bold">{formatNumber(Number(r.syp_per_usd), 2)}</span> },
    { key: 'note', header: 'ملاحظة', hideOnMobile: true, cell: r => r.note || '—' },
    {
      key: 'actions', header: '', align: 'end',
      cell: r => (
        <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
          <Button variant="ghost" size="sm" aria-label={`تعديل سعر ${r.effective_on}`} onClick={() => { setErrors({}); setEditing({ id: r.id, form: rateToForm(r) }) }}>تعديل</Button>
          <Button variant="ghost" size="sm" aria-label={`حذف سعر ${r.effective_on}`} onClick={() => setToDelete(r)}>حذف</Button>
        </div>
      ),
    },
  ], [])

  const set = <K extends keyof RateForm>(key: K, value: RateForm[K]) => {
    setEditing(s => (s ? { ...s, form: { ...s.form, [key]: value } } : s))
    if (key in errors) setErrors(e => ({ ...e, [key]: undefined }))
  }

  const submit = async () => {
    if (!editing) return
    const e = validateRate(editing.form, today)
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    const { error: err } = await saveRate(editing.id, editing.form)
    if (err) { toast.error(err); return }
    toast.success(editing.id ? 'حُدّث السعر' : 'سُجّل السعر')
    setEditing(null)
    refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await deleteRate(toDelete.id)
    if (err) { toast.error(err); setToDelete(null); return }
    toast.success('حُذف السعر')
    setToDelete(null)
    refetch()
  }

  return (
    <div>
      {missingTable && <RolesMigrationNotice />}
      <PageHeader
        title="أسعار الصرف"
        description={current ? `السعر الأحدث: ${formatNumber(current, 2)} ليرة لكل دولار` : 'لم يُسجَّل سعر بعد. لا يُقترح سعر تلقائياً في العروض والمبيعات.'}
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} disabled={missingTable}
          onClick={() => { setErrors({}); setEditing({ id: null, form: emptyRateForm(today) }) }}>إضافة سعر</Button>}
      />
      <p className="mb-5 text-sm text-neutral-600 leading-relaxed">
        سجّل سعر السوق الذي تعتمده شركتك وقت تغيّره. المستندات الصادرة تحتفظ بسعرها المثبَّت ولا تتأثر بما تعدّله هنا.
      </p>

      <DataTable<ExchangeRate>
        rows={rates}
        columns={columns}
        getRowId={r => r.id}
        caption="أسعار الصرف"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        initialSort={{ key: 'date', dir: 'desc' }}
        empty={{
          title: 'لا أسعار صرف مسجّلة',
          description: 'أضف أول سعر ليُقترح تلقائياً في عروض الأسعار وأوامر البيع بالدولار.',
          icon: Coins,
          action: !missingTable ? <Button size="sm" onClick={() => { setErrors({}); setEditing({ id: null, form: emptyRateForm(today) }) }}>إضافة سعر</Button> : undefined,
        }}
      />

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'تعديل سعر الصرف' : 'سعر صرف جديد'}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={submit} loading={isSubmitting}>حفظ</Button></>}
      >
        {editing && (
          <div className="space-y-4">
            <Field label="التاريخ" required error={errors.effective_on} hint="سعر واحد لكل تاريخ.">
              <Input type="date" dir="ltr" max={today} value={editing.form.effective_on} onChange={e => set('effective_on', e.target.value)} />
            </Field>
            <Field label="ليرة سورية لكل 1 دولار" required error={errors.syp_per_usd}>
              <Input inputMode="decimal" dir="ltr" value={editing.form.syp_per_usd} onChange={e => set('syp_per_usd', e.target.value)} />
            </Field>
            <Field label="ملاحظة" error={errors.note} hint="مثلاً: مصدر السعر.">
              <Input value={editing.form.note} onChange={e => set('note', e.target.value)} />
            </Field>
          </div>
        )}
      </Drawer>

      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} onConfirm={confirmDelete} loading={isSubmitting}
        title="حذف السعر؟" confirmLabel="حذف"
        description={toDelete ? `سيُحذف سعر ${formatDate(toDelete.effective_on)}. المستندات التي ثبّتت هذا السعر لا تتأثر.` : undefined} />
    </div>
  )
}
