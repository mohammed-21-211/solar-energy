import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Plus, UserRound, Users } from 'lucide-react'
import { useCustomers } from '../../hooks/useCrm'
import { CONTACT_SOURCES, CUSTOMER_TYPES, GOVERNORATES, customerSearchText, governorateLabel } from '../../lib/crm'
import { formatDate, formatNumber } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Select } from '../../components/ui/Field'
import { CrmMigrationNotice } from '../../components/crm/CrmBits'
import CustomerDrawer from '../../components/crm/CustomerDrawer'
import type { Customer } from '../../types'

// ======================================================
// العملاء (المرحلة 4) — النقر على الصف يفتح ملف العميل
// ======================================================

type StatusFilter = 'active' | 'archived' | 'all'

export default function AdminCustomers() {
  const { customers, isLoading, error, missingTable, refetch } = useCustomers()
  const navigate = useNavigate()
  const [formOpen, setFormOpen] = useState(false)
  const [governorate, setGovernorate] = useState('')
  const [status, setStatus] = useState<StatusFilter>('active')

  const rows = useMemo(
    () => customers.filter(c =>
      (status === 'all' || (status === 'active') === c.is_active) &&
      (!governorate || c.governorate === governorate)),
    [customers, status, governorate],
  )

  const active = customers.filter(c => c.is_active).length
  const companies = customers.filter(c => c.customer_type === 'company').length

  const columns: Column<Customer>[] = [
    { key: 'name', header: 'العميل', cell: c => (
      <div className="min-w-0">
        <p className="font-medium text-fg truncate">{c.name}</p>
        {c.company_name && <p className="text-xs text-neutral-600 truncate">{c.company_name}</p>}
      </div>
    ), sortValue: c => c.name },
    { key: 'phone', header: 'الهاتف',
      cell: c => c.phone ? <span dir="ltr" className="nums text-sm">{c.phone}</span> : <span className="text-neutral-400">—</span>,
      sortValue: c => c.phone },
    { key: 'governorate', header: 'المحافظة', hideOnMobile: true,
      cell: c => governorateLabel(c.governorate), sortValue: c => governorateLabel(c.governorate) },
    { key: 'type', header: 'النوع', hideOnMobile: true, cell: c => CUSTOMER_TYPES[c.customer_type], sortValue: c => c.customer_type },
    { key: 'source', header: 'المصدر', hideOnMobile: true, cell: c => CONTACT_SOURCES[c.source], sortValue: c => CONTACT_SOURCES[c.source] },
    { key: 'status', header: 'الحالة', align: 'center',
      cell: c => c.is_active ? <Badge tone="success" dot>نشط</Badge> : <Badge tone="neutral" dot>مؤرشف</Badge>,
      sortValue: c => (c.is_active ? 0 : 1) },
    { key: 'created', header: 'أُضيف', hideOnMobile: true,
      cell: c => <span className="text-sm text-fg-muted">{formatDate(c.created_at)}</span>, sortValue: c => c.created_at },
  ]

  return (
    <div>
      <PageHeader
        title="العملاء"
        description="سجل عملائك وبيانات التواصل معهم."
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={() => setFormOpen(true)}>عميل جديد</Button>}
      />

      {missingTable && <CrmMigrationNotice />}

      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <StatCard label="إجمالي العملاء" value={formatNumber(customers.length, 0)} icon={Users} />
        <StatCard label="عملاء نشطون" value={formatNumber(active, 0)} icon={UserRound}
          hint={customers.length - active > 0 ? `${formatNumber(customers.length - active, 0)} مؤرشف` : undefined} />
        <StatCard label="شركات ومؤسسات" value={formatNumber(companies, 0)} icon={Building2} />
      </div>

      <DataTable<Customer>
        rows={rows}
        columns={columns}
        getRowId={c => c.id}
        caption="قائمة العملاء"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={c => navigate(`/admin/customers/${c.id}`)}
        searchText={c => customerSearchText(c)}
        searchPlaceholder="بحث بالاسم أو الهاتف..."
        pageSize={12}
        empty={{
          title: customers.length === 0 ? 'لا يوجد عملاء بعد' : 'لا نتائج بهذه الفلاتر',
          description: customers.length === 0
            ? 'أضف عميلاً مباشرة، أو حوّل عميلاً محتملاً إلى عميل بعد إتمام البيع.'
            : 'غيّر المحافظة أو الحالة.',
          icon: Users,
          action: customers.length === 0
            ? <Button onClick={() => setFormOpen(true)} icon={<Plus className="w-4 h-4" aria-hidden />}>عميل جديد</Button>
            : undefined,
        }}
        toolbar={
          <>
            <div className="w-40">
              <Select aria-label="فلترة بالمحافظة" value={governorate} onChange={e => setGovernorate(e.target.value)}>
                <option value="">كل المحافظات</option>
                {GOVERNORATES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
              </Select>
            </div>
            <div className="w-36">
              <Select aria-label="فلترة بالحالة" value={status} onChange={e => setStatus(e.target.value as StatusFilter)}>
                <option value="active">النشطون</option>
                <option value="archived">المؤرشفون</option>
                <option value="all">الكل</option>
              </Select>
            </div>
          </>
        }
      />

      <CustomerDrawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        customer={null}
        customers={customers}
        onSaved={refetch}
      />
    </div>
  )
}
