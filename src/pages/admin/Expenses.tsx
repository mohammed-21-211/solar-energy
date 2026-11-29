import { useMemo, useState } from 'react'
import { Plus, Receipt } from 'lucide-react'
import toast from 'react-hot-toast'
import { useSuppliers } from '../../hooks/useCatalog'
import { useProjects } from '../../hooks/useProjects'
import { useExpenses, useSalesActions } from '../../hooks/useSales'
import { presetRange, isInRange, type DatePreset, type DateRange } from '../../lib/dateRange'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import { CURRENCY_LIST, QUOTE_CURRENCIES, todayISO } from '../../lib/quotes'
import {
  EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LIST, PAYMENT_METHODS, PAYMENT_METHOD_LIST, emptyExpenseForm, expenseToForm,
  hasErrors, summarizeFinance, validateExpense, type ExpenseErrors, type ExpenseForm,
} from '../../lib/sales'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Field, Input, Select } from '../../components/ui/Field'
import { SalesMigrationNotice } from '../../components/sales/SalesBits'
import type { Expense, ExpenseCategory, PaymentMethod, QuoteCurrency } from '../../types'

// ======================================================
// المصاريف: تسجيل وتعديل وحذف، بفلتر الفئة والفترة. لكل مصروف عملته؛ المجاميع لكل عملة على حدة
// (لا تُجمع الليرة والدولار ولا سعر صرف في الكود). سجل التدقيق للتعديلات يأتي في المرحلة 10.
// ======================================================

export default function AdminExpenses() {
  const { expenses, isLoading, error, missingTable, refetch } = useExpenses()
  const { suppliers } = useSuppliers()
  const { projects } = useProjects()
  const { saveExpense, deleteExpense, isSubmitting } = useSalesActions()

  const [category, setCategory] = useState<ExpenseCategory | 'all'>('all')
  const [preset, setPreset] = useState<DatePreset>('thisMonth')
  const [range, setRange] = useState<DateRange>(() => presetRange('thisMonth'))
  const [editing, setEditing] = useState<{ id: string | null; form: ExpenseForm } | null>(null)
  const [errors, setErrors] = useState<ExpenseErrors>({})
  const [toDelete, setToDelete] = useState<Expense | null>(null)

  const rows = useMemo(
    () => expenses.filter(e => (category === 'all' || e.category === category) && isInRange(`${e.expense_date}T12:00:00`, range)),
    [expenses, category, range],
  )

  const totals = useMemo(() => summarizeFinance({ payments: [], orders: [], expenses: rows }).expenses, [rows])
  const totalsText = CURRENCY_LIST.filter(c => totals[c] !== undefined).map(c => formatCurrency(totals[c], c)).join(' + ')

  const projectName = useMemo(() => new Map(projects.map(p => [p.id, p.name])), [projects])

  const columns = useMemo<Column<Expense>[]>(() => [
    {
      key: 'date', header: 'التاريخ', cell: e => formatDate(e.expense_date), sortValue: e => e.expense_date,
    },
    {
      key: 'description', header: 'الوصف',
      cell: e => (
        <div className="min-w-0">
          <p className="truncate">{e.description}</p>
          {e.project_id && projectName.get(e.project_id) && <p className="text-xs text-primary-700 truncate">مشروع: {projectName.get(e.project_id)}</p>}
          {e.reference && <p className="text-xs text-neutral-500" dir="ltr">{e.reference}</p>}
        </div>
      ),
      sortValue: e => e.description,
    },
    {
      key: 'category', header: 'الفئة', hideOnMobile: true,
      cell: e => <Badge>{EXPENSE_CATEGORIES[e.category]}</Badge>, sortValue: e => EXPENSE_CATEGORIES[e.category],
    },
    {
      key: 'method', header: 'الدفع', hideOnMobile: true,
      cell: e => PAYMENT_METHODS[e.payment_method], sortValue: e => PAYMENT_METHODS[e.payment_method],
    },
    {
      key: 'amount', header: 'المبلغ', align: 'end',
      cell: e => <span className="font-bold nums">{formatCurrency(e.amount, e.currency)}</span>, sortValue: e => e.amount,
    },
    {
      key: 'actions', header: '', align: 'end',
      cell: e => (
        <div className="flex justify-end gap-1" onClick={ev => ev.stopPropagation()}>
          <Button variant="ghost" size="sm" onClick={() => { setErrors({}); setEditing({ id: e.id, form: expenseToForm(e) }) }}
            aria-label={`تعديل مصروف ${e.description}`}>تعديل</Button>
          <Button variant="ghost" size="sm" onClick={() => setToDelete(e)} aria-label={`حذف مصروف ${e.description}`}>حذف</Button>
        </div>
      ),
    },
  ], [projectName])

  const openNew = () => { setErrors({}); setEditing({ id: null, form: emptyExpenseForm(todayISO()) }) }
  const set = <K extends keyof ExpenseForm>(key: K, value: ExpenseForm[K]) =>
    setEditing(s => (s ? { ...s, form: { ...s.form, [key]: value } } : s))

  const submit = async () => {
    if (!editing) return
    const e = validateExpense(editing.form)
    setErrors(e)
    if (hasErrors(e)) return
    const { error: err } = await saveExpense(editing.id, editing.form)
    if (err) { toast.error(err); return }
    toast.success(editing.id ? 'حُدّث المصروف' : 'سُجّل المصروف')
    setEditing(null)
    refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await deleteExpense(toDelete.id)
    if (err) { toast.error(err); return }
    toast.success('حُذف المصروف')
    setToDelete(null)
    refetch()
  }

  return (
    <div>
      {missingTable && <SalesMigrationNotice />}
      <PageHeader
        title="المصاريف"
        description={isLoading || error || missingTable
          ? undefined
          : `${formatNumber(rows.length, 0)} مصروف في الفترة${totalsText ? ` — الإجمالي: ${totalsText}` : ''}`}
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>تسجيل مصروف</Button>}
      />

      <DataTable<Expense>
        rows={rows}
        columns={columns}
        getRowId={e => e.id}
        caption="مصاريف الشركة"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={e => `${e.description} ${e.reference} ${EXPENSE_CATEGORIES[e.category]}`}
        searchPlaceholder="بحث في الوصف أو المرجع..."
        initialSort={{ key: 'date', dir: 'desc' }}
        pageSize={15}
        empty={{
          title: 'لا مصاريف في هذه الفترة',
          description: 'سجّل الإيجار والرواتب والوقود وغيرها لتظهر في الملخص المالي.',
          icon: Receipt,
          action: <Button size="sm" onClick={openNew}>تسجيل مصروف</Button>,
        }}
        toolbar={
          <>
            <div className="w-44">
              <Select aria-label="فئة المصروف" value={category} onChange={e => setCategory(e.target.value as ExpenseCategory | 'all')}>
                <option value="all">كل الفئات</option>
                {EXPENSE_CATEGORY_LIST.map(c => <option key={c} value={c}>{EXPENSE_CATEGORIES[c]}</option>)}
              </Select>
            </div>
            <DateRangeFilter value={preset} onChange={(p, r) => { setPreset(p); setRange(r) }} />
          </>
        }
      />

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'تعديل المصروف' : 'تسجيل مصروف'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button>
            <Button onClick={submit} loading={isSubmitting}>حفظ</Button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <Field label="الوصف" required error={errors.description}>
              <Input value={editing.form.description} onChange={e => set('description', e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="المبلغ" required error={errors.amount}>
                <Input inputMode="decimal" dir="ltr" value={editing.form.amount} onChange={e => set('amount', e.target.value)} />
              </Field>
              <Field label="العملة">
                <Select value={editing.form.currency} onChange={e => set('currency', e.target.value as QuoteCurrency)}>
                  {CURRENCY_LIST.map(c => <option key={c} value={c}>{QUOTE_CURRENCIES[c].label}</option>)}
                </Select>
              </Field>
              <Field label="الفئة">
                <Select value={editing.form.category} onChange={e => set('category', e.target.value as ExpenseCategory)}>
                  {EXPENSE_CATEGORY_LIST.map(c => <option key={c} value={c}>{EXPENSE_CATEGORIES[c]}</option>)}
                </Select>
              </Field>
              <Field label="التاريخ" required error={errors.expense_date}>
                <Input type="date" value={editing.form.expense_date} onChange={e => set('expense_date', e.target.value)} />
              </Field>
              <Field label="طريقة الدفع">
                <Select value={editing.form.payment_method} onChange={e => set('payment_method', e.target.value as PaymentMethod)}>
                  {PAYMENT_METHOD_LIST.map(m => <option key={m} value={m}>{PAYMENT_METHODS[m]}</option>)}
                </Select>
              </Field>
              <Field label="المورّد" hint="اختياري">
                <Select value={editing.form.supplier_id} onChange={e => set('supplier_id', e.target.value)}>
                  <option value="">بدون</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="مشروع التركيب" hint="يُحتسب كتكلفة على المشروع (اختياري)">
              <Select value={editing.form.project_id} onChange={e => set('project_id', e.target.value)}>
                <option value="">بدون</option>
                {projects.filter(p => p.status !== 'cancelled' || p.id === editing.form.project_id).map(p => (
                  <option key={p.id} value={p.id}>{p.project_number} — {p.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="رقم المرجع" hint="رقم الفاتورة أو الإيصال (اختياري)">
              <Input dir="ltr" value={editing.form.reference} onChange={e => set('reference', e.target.value)} />
            </Field>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={isSubmitting}
        title="حذف المصروف؟"
        description={toDelete ? `سيُحذف «${toDelete.description}» (${formatCurrency(toDelete.amount, toDelete.currency)}) نهائياً ويخرج من الملخص المالي.` : undefined}
        confirmLabel="حذف"
      />
    </div>
  )
}
