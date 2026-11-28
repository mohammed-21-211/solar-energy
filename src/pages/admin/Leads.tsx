import { useMemo, useState } from 'react'
import { ChevronLeft, Handshake, List, Plus, Target, Trophy, Wallet } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCrmActions, useLeads } from '../../hooks/useCrm'
import {
  CONTACT_SOURCES, LEAD_STAGES, STAGE_META, governorateLabel, groupByStage, leadSearchText,
  nextStage, summarizePipeline,
} from '../../lib/crm'
import { formatCurrency, formatDate, formatNumber, formatPercent } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { ErrorState } from '../../components/ui/States'
import { CrmMigrationNotice, LostReasonDialog, StageBadge } from '../../components/crm/CrmBits'
import LeadDrawer from '../../components/crm/LeadDrawer'
import LeadDetailDrawer from '../../components/crm/LeadDetailDrawer'
import type { Lead, LeadStage } from '../../types'

// ======================================================
// العملاء المحتملون ومراحل البيع (المرحلة 4)
// لوحة مراحل + قائمة. النقل بالأزرار (لا سحب وإفلات) ليعمل بلوحة المفاتيح والجوال.
// ======================================================

type View = 'board' | 'list'

/** «١٥٠٬٠٠٠ ل.س · ١٠٠ $» — كل عملة بمجموعها */
function formatTotals(totals: Record<string, number>): string {
  const parts = Object.entries(totals).map(([cur, v]) => formatCurrency(v, cur))
  return parts.length ? parts.join(' · ') : '—'
}

export default function AdminLeads() {
  const { leads, isLoading, error, missingTable, refetch } = useLeads()
  const { moveLead, isSubmitting } = useCrmActions()

  const [view, setView] = useState<View>('board')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Lead | null>(null)
  const [lostFor, setLostFor] = useState<Lead | null>(null)
  const [stageFilter, setStageFilter] = useState<LeadStage | 'all'>('all')

  // السجل المختار يُقرأ دائماً من القائمة الحيّة ليتحدّث بعد كل تغيير
  const selected = useMemo(() => leads.find(l => l.id === selectedId) ?? null, [leads, selectedId])
  const summary = useMemo(() => summarizePipeline(leads), [leads])
  const columns = useMemo(() => groupByStage(leads), [leads])

  const listRows = useMemo(
    () => leads.filter(l => stageFilter === 'all' || l.stage === stageFilter),
    [leads, stageFilter],
  )

  const openNew = () => { setEditing(null); setFormOpen(true) }
  const openEdit = (lead: Lead) => { setEditing(lead); setFormOpen(true) }

  const advance = async (lead: Lead) => {
    const next = nextStage(lead.stage)
    if (!next) return
    const { error: err } = await moveLead(lead.id, next)
    if (err) { toast.error(err); return }
    toast.success(`${lead.name}: ${STAGE_META[next].label}`)
    refetch()
  }

  const confirmLost = async (reason: string) => {
    if (!lostFor) return
    const { error: err } = await moveLead(lostFor.id, 'lost', reason)
    if (err) { toast.error(err); return }
    toast.success('سُجّلت الصفقة كمفقودة')
    setLostFor(null)
    refetch()
  }

  const listColumns: Column<Lead>[] = [
    { key: 'name', header: 'الاسم', cell: l => (
      <div className="min-w-0">
        <p className="font-medium text-fg truncate">{l.name}</p>
        {l.interest && <p className="text-xs text-neutral-600 truncate">{l.interest}</p>}
      </div>
    ), sortValue: l => l.name },
    { key: 'stage', header: 'المرحلة', align: 'center', cell: l => <StageBadge stage={l.stage} />,
      sortValue: l => LEAD_STAGES.indexOf(l.stage) },
    { key: 'value', header: 'القيمة', align: 'end',
      cell: l => l.expected_value != null ? <span className="nums">{formatCurrency(l.expected_value, l.currency)}</span> : <span className="text-neutral-400">—</span>,
      sortValue: l => l.expected_value },
    { key: 'governorate', header: 'المحافظة', hideOnMobile: true, cell: l => governorateLabel(l.governorate), sortValue: l => governorateLabel(l.governorate) },
    { key: 'source', header: 'المصدر', hideOnMobile: true, cell: l => CONTACT_SOURCES[l.source], sortValue: l => CONTACT_SOURCES[l.source] },
    { key: 'created', header: 'أُضيف', hideOnMobile: true,
      cell: l => <span className="text-sm text-fg-muted">{formatDate(l.created_at)}</span>, sortValue: l => l.created_at },
  ]

  return (
    <div>
      <PageHeader
        title="العملاء المحتملون"
        description="تابع كل فرصة بيع من أول تواصل حتى إغلاق الصفقة."
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={openNew}>عميل محتمل جديد</Button>}
      />

      {missingTable && <CrmMigrationNotice />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard label="صفقات مفتوحة" value={formatNumber(summary.open, 0)} icon={Target} />
        <StatCard label="قيمة الصفقات المفتوحة" value={formatTotals(summary.openValue)} icon={Wallet} />
        <StatCard label="تم البيع" value={formatNumber(summary.won, 0)} icon={Trophy} />
        <StatCard
          label="نسبة الفوز"
          value={summary.winRate === null ? '—' : formatPercent(summary.winRate, 0)}
          icon={Handshake}
          hint={summary.winRate === null ? 'تظهر بعد إغلاق أول صفقة' : `من ${formatNumber(summary.won + summary.lost, 0)} صفقة مغلقة`}
        />
      </div>

      <Tabs
        label="طريقة العرض"
        value={view}
        onChange={setView}
        items={[
          { key: 'board', label: 'لوحة المراحل' },
          { key: 'list', label: 'القائمة', count: leads.length },
        ]}
      />

      <TabPanel>
        {view === 'board' ? (
          error ? (
            <ErrorState message={error} onRetry={refetch} />
          ) : isLoading ? (
            <p role="status" className="text-sm text-neutral-600">جاري التحميل...</p>
          ) : leads.length === 0 ? (
            <div className="bg-surface border border-dashed border-neutral-300 rounded-xl px-6 py-14 text-center">
              <Target className="w-10 h-10 mx-auto text-neutral-400 mb-4" aria-hidden strokeWidth={1.5} />
              <p className="font-bold text-fg">لا يوجد عملاء محتملون بعد</p>
              <p className="text-sm text-neutral-600 mt-1.5 max-w-md mx-auto">
                أضف أول عميل محتمل لتبدأ بتتبّع مراحل البيع من التواصل الأول حتى الإغلاق.
              </p>
              <div className="mt-5"><Button onClick={openNew} icon={<Plus className="w-4 h-4" aria-hidden />}>عميل محتمل جديد</Button></div>
            </div>
          ) : (
            <div className="flex gap-4 overflow-x-auto pb-3 -mx-1 px-1" role="list" aria-label="مراحل البيع">
              {columns.map(col => (
                <section
                  key={col.stage}
                  role="listitem"
                  aria-label={`مرحلة ${STAGE_META[col.stage].label}`}
                  className="w-72 flex-shrink-0 rounded-xl bg-neutral-100/60 border border-line flex flex-col"
                >
                  <header className="px-3 pt-3 pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-bold text-fg text-sm">{STAGE_META[col.stage].label}</h2>
                      <span className="rounded-full bg-surface border border-line px-2 text-xs text-neutral-700 nums">{formatNumber(col.leads.length, 0)}</span>
                    </div>
                    <p className="text-xs text-neutral-600 mt-1 nums">{formatTotals(col.totals)}</p>
                  </header>
                  <ul className="p-2 pt-1 space-y-2 min-h-[4rem]">
                    {col.leads.map(l => {
                      const next = nextStage(l.stage)
                      return (
                        <li key={l.id} className="bg-surface border border-line rounded-lg shadow-whisper">
                          <button
                            type="button"
                            onClick={() => setSelectedId(l.id)}
                            className="w-full text-start p-3 rounded-t-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                            aria-label={`فتح تفاصيل ${l.name}`}
                          >
                            <p className="font-medium text-fg">{l.name}</p>
                            {l.interest && <p className="text-xs text-neutral-600 mt-0.5 line-clamp-2">{l.interest}</p>}
                            <p className="text-xs text-fg-muted mt-2 flex flex-wrap gap-x-3 gap-y-1">
                              {l.expected_value != null && <span className="nums font-medium text-fg">{formatCurrency(l.expected_value, l.currency)}</span>}
                              {l.governorate && <span>{governorateLabel(l.governorate)}</span>}
                            </p>
                          </button>
                          {(next || (!STAGE_META[l.stage].closed)) && (
                            <div className="flex items-center justify-between gap-2 border-t border-line px-2 py-1.5">
                              {next && (
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => advance(l)}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold text-primary-700 hover:bg-primary-50 disabled:opacity-50"
                                  aria-label={`نقل ${l.name} إلى ${STAGE_META[next].label}`}
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
                                  {STAGE_META[next].label}
                                </button>
                              )}
                              {!STAGE_META[l.stage].closed && (
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => setLostFor(l)}
                                  className="rounded-md px-2 py-1 text-xs font-medium text-danger-700 hover:bg-danger-50 disabled:opacity-50 ms-auto"
                                  aria-label={`تسجيل ${l.name} كمفقود`}
                                >
                                  مفقود
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )
        ) : (
          <DataTable<Lead>
            rows={listRows}
            columns={listColumns}
            getRowId={l => l.id}
            caption="قائمة العملاء المحتملين"
            loading={isLoading}
            error={error}
            onRetry={refetch}
            onRowClick={l => setSelectedId(l.id)}
            searchText={l => leadSearchText(l)}
            searchPlaceholder="بحث بالاسم أو الهاتف..."
            pageSize={12}
            initialSort={{ key: 'created', dir: 'desc' }}
            empty={{
              title: stageFilter === 'all' ? 'لا يوجد عملاء محتملون بعد' : `لا يوجد عملاء في مرحلة «${STAGE_META[stageFilter].label}»`,
              description: stageFilter === 'all' ? 'أضف أول عميل محتمل لتبدأ.' : 'جرّب مرحلة أخرى.',
              icon: List,
            }}
            toolbar={
              <div className="w-44">
                <Select aria-label="فلترة بالمرحلة" value={stageFilter} onChange={e => setStageFilter(e.target.value as LeadStage | 'all')}>
                  <option value="all">كل المراحل</option>
                  {LEAD_STAGES.map(s => <option key={s} value={s}>{STAGE_META[s].label}</option>)}
                </Select>
              </div>
            }
          />
        )}
      </TabPanel>

      <LeadDetailDrawer
        lead={selected}
        open={selected !== null}
        onClose={() => setSelectedId(null)}
        onChanged={refetch}
        onEdit={openEdit}
      />
      <LeadDrawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        lead={editing}
        leads={leads}
        onSaved={refetch}
      />
      <LostReasonDialog
        open={lostFor !== null}
        onClose={() => setLostFor(null)}
        leadName={lostFor?.name}
        loading={isSubmitting}
        onConfirm={confirmLost}
      />
    </div>
  )
}
