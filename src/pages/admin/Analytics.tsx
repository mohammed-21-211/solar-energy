import { Suspense, lazy, useMemo, useState } from 'react'
import { useReportData, type ReportTab } from '../../hooks/useReports'
import { DATE_PRESET_LABELS, presetRange, toInputValue, type DatePreset, type DateRange } from '../../lib/dateRange'
import { STAGE_META } from '../../lib/crm'
import { formatNumber } from '../../lib/format'
import {
  computeCrmReport, computeFinanceReport, computeOpsReport, computeSalesReport, rangeLastDay,
} from '../../lib/reports/reports'
import { crmDoc, financeDoc, opsDoc, salesDoc, type ReportDoc } from '../../lib/reports/reportDocs'
import { QUOTE_CURRENCIES } from '../../lib/quotes'
import PageHeader from '../../components/ui/PageHeader'
import Card from '../../components/ui/Card'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import { HBarChart } from '../../components/ui/Chart'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/ui/States'
import { ExportButtons, ReportKpis, ReportTableCard } from '../../components/reports/ReportBits'

// ======================================================
// التحليلات (المرحلة 9): أربعة تقارير من بيانات حقيقية فقط، بفترة يختارها المدير،
// مع تصدير CSV وPDF. الرسوم بـ Recharts تُحمَّل عند الحاجة. لا ترحيل ولا كتابة.
// ======================================================

const SalesTrendChart = lazy(() => import('../../components/reports/ReportCharts').then(m => ({ default: m.SalesTrendChart })))
const FinanceChart = lazy(() => import('../../components/reports/ReportCharts').then(m => ({ default: m.FinanceChart })))

const TABS = [
  { key: 'sales', label: 'المبيعات' },
  { key: 'finance', label: 'المالية' },
  { key: 'crm', label: 'العملاء والعروض' },
  { key: 'ops', label: 'التشغيل والصيانة' },
] satisfies { key: ReportTab; label: string }[]

const ChartFallback = () => <Skeleton className="h-64 sm:h-72 w-full" />

export default function AdminAnalytics() {
  const [tab, setTab] = useState<ReportTab>('sales')
  const [preset, setPreset] = useState<DatePreset>('last30')
  const [range, setRange] = useState<DateRange>(() => presetRange('last30'))
  const { data, isLoading, error, refetch } = useReportData(tab, range)

  const from = toInputValue(range.from)
  const to = rangeLastDay(range)
  const period = `${from} — ${to}`

  // الحساب محلي من صفوف حقيقية؛ يُعاد فقط عند تغيّر البيانات أو الفترة
  const sales = useMemo(() => (tab === 'sales' ? computeSalesReport(data.orders, range) : null), [tab, data.orders, range])
  const finance = useMemo(() => (tab === 'finance' ? computeFinanceReport(data.payments, data.expenses, range) : null), [tab, data.payments, data.expenses, range])
  const crm = useMemo(() => (tab === 'crm' ? computeCrmReport(data.leads, data.quotes, range) : null), [tab, data.leads, data.quotes, range])
  const ops = useMemo(() => (tab === 'ops' ? computeOpsReport(data.projects, data.tickets, data.warranties, range) : null), [tab, data.projects, data.tickets, data.warranties, range])

  const doc: ReportDoc | null = useMemo(() => {
    if (sales) return salesDoc(sales, period)
    if (finance) return financeDoc(finance, period)
    if (crm) return crmDoc(crm, period)
    if (ops) return opsDoc(ops, period)
    return null
  }, [sales, finance, crm, ops, period])

  const ready = !isLoading && !error && doc !== null

  return (
    <div>
      <PageHeader
        title="التحليلات"
        description="تقارير من بيانات الشركة الفعلية فقط. تصدير كل تقرير CSV أو PDF."
        actions={<DateRangeFilter value={preset} onChange={(p, r) => { setPreset(p); setRange(r) }} />}
      />

      <Tabs<ReportTab> items={TABS} value={tab} onChange={setTab} label="تقارير التحليلات" />

      <TabPanel>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <p className="text-sm text-neutral-600">
            الفترة: <span className="nums font-medium text-fg">{DATE_PRESET_LABELS[preset]} ({period})</span>
          </p>
          {doc && <ExportButtons doc={doc} from={from} to={to} disabled={!ready} />}
        </div>

        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : isLoading || !doc ? (
          <div className="space-y-6" role="status" aria-label="جاري التحميل">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
            </div>
            <Skeleton className="h-72" />
          </div>
        ) : (
          <div className="space-y-6">
            <ReportKpis doc={doc} />

            {sales && (
              <Card
                title={sales.bucket === 'day' ? 'الإيراد اليومي' : 'الإيراد الشهري'}
                description="معادل الليرة، طلبات غير ملغاة"
              >
                {sales.orders.current === 0 ? (
                  <p className="text-sm text-neutral-600">لا مبيعات في هذه الفترة.</p>
                ) : (
                  <Suspense fallback={<ChartFallback />}>
                    <SalesTrendChart points={sales.series} caption="الإيراد عبر الفترة بمعادل الليرة" />
                  </Suspense>
                )}
              </Card>
            )}

            {finance && (
              finance.currencies.length === 0 ? (
                <Card><p className="text-sm text-neutral-600">لا مقبوضات ولا مصاريف في هذه الفترة.</p></Card>
              ) : (
                finance.currencies.map(c => (
                  <Card
                    key={c}
                    title={`المقبوض والمصاريف — ${QUOTE_CURRENCIES[c].label}`}
                    description={finance.bucket === 'day' ? 'يومياً' : 'شهرياً'}
                  >
                    <Suspense fallback={<ChartFallback />}>
                      <FinanceChart points={finance.series[c]} currency={c} caption={`المقبوض والمصاريف بـ${QUOTE_CURRENCIES[c].label}`} />
                    </Suspense>
                  </Card>
                ))
              )
            )}

            {crm && (
              <Card title="قمع المبيعات" description="عملاء الفترة موزّعين على مرحلتهم الحالية">
                {crm.newLeads.current === 0 ? (
                  <p className="text-sm text-neutral-600">لا عملاء محتملون جدد في هذه الفترة.</p>
                ) : (
                  <HBarChart
                    caption="عدد العملاء المحتملين لكل مرحلة"
                    items={crm.funnel.map(f => ({ key: f.stage, label: STAGE_META[f.stage].label, value: f.count }))}
                    formatValue={v => formatNumber(v, 0)}
                    showShare={false}
                  />
                )}
              </Card>
            )}

            <div className="grid gap-6 lg:grid-cols-2 items-start">
              {doc.tables.map(t => <ReportTableCard key={t.title} table={t} />)}
            </div>

            {doc.notes.length > 0 && (
              <ul className="text-xs text-neutral-600 space-y-1 list-disc ps-5">
                {doc.notes.map(n => <li key={n}>{n}</li>)}
              </ul>
            )}
          </div>
        )}
      </TabPanel>
    </div>
  )
}
