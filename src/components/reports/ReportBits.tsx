import { useState } from 'react'
import { FileDown, FileSpreadsheet } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCompany } from '../../context/CompanyContext'
import { formatNumber } from '../../lib/format'
import { toCsv, reportFileName } from '../../lib/reports/csv'
import { docToCsvSections, type ReportDoc, type ReportTable } from '../../lib/reports/reportDocs'
import { saveBlob } from '../../lib/reports/download'
import Button from '../ui/Button'
import Card from '../ui/Card'
import StatCard from '../ui/StatCard'

// ======================================================
// عرض نموذج التقرير (مؤشرات + جداول) وأزرار التصدير — الواجهة والملفات من النموذج نفسه
// ======================================================

export function ReportKpis({ doc }: { doc: ReportDoc }) {
  return (
    <section aria-label="المؤشرات" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {doc.kpis.map(k => (
        <StatCard key={k.label} label={k.label} value={k.value} hint={k.hint} deltaRatio={k.deltaRatio} />
      ))}
    </section>
  )
}

function cell(table: ReportTable, col: number, v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '—'
  return typeof v === 'number' ? formatNumber(v, table.numeric?.[col] ?? 0) : v
}

export function ReportTableCard({ table }: { table: ReportTable }) {
  return (
    <Card title={table.title} description={table.note}>
      {table.rows.length === 0 ? (
        <p className="text-sm text-neutral-600">لا بيانات في هذه الفترة.</p>
      ) : (
        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full text-sm">
            <caption className="sr-only">{table.title}</caption>
            <thead>
              <tr className="text-neutral-600 border-b border-line">
                {table.headers.map((h, i) => (
                  <th key={h} scope="col" className={i === 0 ? 'py-2 text-start font-medium' : 'py-2 text-end font-medium whitespace-nowrap ps-3'}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((v, c) =>
                    c === 0
                      ? <th key={c} scope="row" className="py-2.5 text-start font-normal text-fg">{cell(table, c, v)}</th>
                      : <td key={c} className="py-2.5 text-end font-medium nums whitespace-nowrap ps-3">{cell(table, c, v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

/** تواريخ الفترة في اسم الملف: YYYY-MM-DD */
export function ExportButtons({ doc, from, to, disabled }: { doc: ReportDoc; from: string; to: string; disabled?: boolean }) {
  const company = useCompany()
  const [pdfBusy, setPdfBusy] = useState(false)

  const csv = () => {
    const text = toCsv(docToCsvSections(doc))
    saveBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), reportFileName(doc.title, 'csv', from, to))
  }

  const pdf = async () => {
    setPdfBusy(true)
    try {
      const { generateReportPdf } = await import('../../lib/pdf/reportPdf')
      const bytes = await generateReportPdf({ doc, company })
      saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), reportFileName(doc.title, 'pdf', from, to))
    } catch (e) {
      toast.error(e instanceof Error ? `تعذّر إنشاء الملف: ${e.message}` : 'تعذّر إنشاء ملف PDF')
    } finally {
      setPdfBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" disabled={disabled} icon={<FileSpreadsheet className="w-4 h-4" aria-hidden />} onClick={csv}>تصدير CSV</Button>
      <Button variant="secondary" disabled={disabled} loading={pdfBusy} icon={<FileDown className="w-4 h-4" aria-hidden />} onClick={pdf}>تصدير PDF</Button>
    </div>
  )
}
