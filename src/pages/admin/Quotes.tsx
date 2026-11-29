import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, FileText, Percent, Plus, Send, Settings2 } from 'lucide-react'
import { useQuotes, useQuoteSettings } from '../../hooks/useQuotes'
import {
  QUOTE_STATUSES, QUOTE_STATUS_META, effectiveStatus, quoteSearchText, summarizeQuotes, todayISO,
  type QuoteDisplayStatus,
} from '../../lib/quotes'
import { formatCurrency, formatDate, formatNumber, formatPercent } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { QuoteSettingsDialog, QuoteStatusBadge, QuotesMigrationNotice } from '../../components/quotes/QuoteBits'
import type { Quote } from '../../types'

// ======================================================
// عروض الأسعار (المرحلة 5): قائمة، ملخص، فلترة بالحالة
// ======================================================

/** «١٥٠٬٠٠٠ ل.س · ١٠٠ $» — كل عملة بمجموعها */
function formatTotals(totals: Record<string, number>): string {
  const parts = Object.entries(totals).map(([cur, v]) => formatCurrency(v, cur))
  return parts.length ? parts.join(' · ') : '—'
}

export default function AdminQuotes() {
  const navigate = useNavigate()
  const { quotes, isLoading, error, missingTable, refetch } = useQuotes()
  const { settings, refetch: refetchSettings } = useQuoteSettings()
  const [statusFilter, setStatusFilter] = useState<QuoteDisplayStatus | 'all'>('all')
  const [settingsOpen, setSettingsOpen] = useState(false)

  const today = todayISO()
  const summary = useMemo(() => summarizeQuotes(quotes, today), [quotes, today])
  const rows = useMemo(
    () => quotes.filter(q => statusFilter === 'all' || effectiveStatus(q, today) === statusFilter),
    [quotes, statusFilter, today],
  )

  const columns: Column<Quote>[] = [
    { key: 'number', header: 'الرقم', cell: q => (
      <span dir="ltr" className="font-mono text-xs text-fg">{q.quote_number}</span>
    ), sortValue: q => q.quote_number },
    { key: 'recipient', header: 'المستلم', cell: q => (
      <div className="min-w-0">
        <p className="font-medium text-fg truncate">{q.recipient_name}</p>
        {q.title && <p className="text-xs text-neutral-600 truncate">{q.title}</p>}
      </div>
    ), sortValue: q => q.recipient_name },
    { key: 'status', header: 'الحالة', align: 'center', cell: q => <QuoteStatusBadge status={effectiveStatus(q, today)} />,
      sortValue: q => QUOTE_STATUSES.indexOf(q.status) },
    { key: 'total', header: 'الإجمالي', align: 'end', cell: q => <span className="nums font-medium">{formatCurrency(q.total, q.currency)}</span>,
      sortValue: q => q.total },
    { key: 'date', header: 'التاريخ', hideOnMobile: true, cell: q => <span className="text-sm text-fg-muted">{formatDate(q.issue_date)}</span>,
      sortValue: q => q.issue_date },
    { key: 'valid', header: 'الصلاحية', hideOnMobile: true,
      cell: q => <span className="text-sm text-fg-muted">{q.valid_until ? formatDate(q.valid_until) : '—'}</span>,
      sortValue: q => q.valid_until },
  ]

  const openNew = () => navigate('/admin/quotes/new')

  return (
    <div>
      <PageHeader
        title="عروض الأسعار"
        description="أنشئ عروضاً مرقّمة بالليرة أو الدولار، وأصدرها كملف PDF عربي جاهز للإرسال."
        actions={
          <>
            <Button variant="secondary" icon={<Settings2 className="w-4 h-4" aria-hidden />} onClick={() => setSettingsOpen(true)}>الإعدادات</Button>
            <Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>عرض سعر جديد</Button>
          </>
        }
      />

      {missingTable && <QuotesMigrationNotice />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard label="مسودات" value={formatNumber(summary.counts.draft, 0)} icon={FileText} />
        <StatCard label="عروض سارية" value={formatNumber(summary.counts.sent, 0)} icon={Send} hint={formatTotals(summary.pendingValue)} />
        <StatCard label="عروض مقبولة" value={formatNumber(summary.counts.accepted, 0)} icon={CheckCircle2} hint={formatTotals(summary.acceptedValue)} />
        <StatCard
          label="نسبة القبول"
          value={summary.acceptanceRate === null ? '—' : formatPercent(summary.acceptanceRate, 0)}
          icon={Percent}
          hint={summary.acceptanceRate === null ? 'تظهر بعد أول رد من عميل' : `من ${formatNumber(summary.counts.accepted + summary.counts.rejected, 0)} عرض تم الرد عليه`}
        />
      </div>

      <DataTable<Quote>
        rows={rows}
        columns={columns}
        getRowId={q => q.id}
        caption="قائمة عروض الأسعار"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={q => navigate(`/admin/quotes/${q.id}`)}
        searchText={quoteSearchText}
        searchPlaceholder="بحث بالرقم أو اسم المستلم..."
        pageSize={12}
        initialSort={{ key: 'date', dir: 'desc' }}
        empty={{
          title: statusFilter === 'all' ? 'لا توجد عروض أسعار بعد' : `لا توجد عروض بحالة «${QUOTE_STATUS_META[statusFilter].label}»`,
          description: statusFilter === 'all' ? 'أنشئ أول عرض سعر لعميل.' : 'جرّب حالة أخرى.',
          icon: FileText,
          action: statusFilter === 'all' ? <Button onClick={openNew} icon={<Plus className="w-4 h-4" aria-hidden />}>عرض سعر جديد</Button> : undefined,
        }}
        toolbar={
          <div className="w-44">
            <Select aria-label="فلترة بالحالة" value={statusFilter} onChange={e => setStatusFilter(e.target.value as QuoteDisplayStatus | 'all')}>
              <option value="all">كل الحالات</option>
              {(Object.keys(QUOTE_STATUS_META) as QuoteDisplayStatus[]).map(s => (
                <option key={s} value={s}>{QUOTE_STATUS_META[s].label}</option>
              ))}
            </Select>
          </div>
        }
      />

      <QuoteSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} onSaved={refetchSettings} />
    </div>
  )
}
