import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { cn } from '../../lib/cn'
import { formatNumber } from '../../lib/format'
import { normalizeArabic } from '../../lib/text'
import { SkeletonRows } from './Skeleton'
import { EmptyState, ErrorState } from './States'
import type { LucideIcon } from 'lucide-react'

// ======================================================
// جدول بيانات موحّد: ترتيب، بحث، ترقيم صفحات، حالات تحميل/خطأ/فراغ.
// يعمل على البيانات المحمّلة في الذاكرة. للجداول الكبيرة جداً
// يُنقل الترقيم والبحث إلى الخادم لاحقاً بنفس الواجهة.
// ======================================================

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  /** قيمة الترتيب — إن وُجدت يصبح العمود قابلاً للترتيب */
  sortValue?: (row: T) => string | number | null | undefined
  align?: 'start' | 'center' | 'end'
  /** يُخفى على الشاشات الصغيرة لتقليل التمرير الأفقي */
  hideOnMobile?: boolean
  className?: string
}

interface DataTableProps<T> {
  rows: T[]
  columns: Column<T>[]
  getRowId: (row: T) => string
  caption: string
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  empty: { title: string; description?: string; icon?: LucideIcon; action?: ReactNode }
  /** نص البحث لكل صف — إن وُجد يظهر حقل البحث */
  searchText?: (row: T) => string
  searchPlaceholder?: string
  pageSize?: number
  onRowClick?: (row: T) => void
  toolbar?: ReactNode
  initialSort?: { key: string; dir: 'asc' | 'desc' }
}

const ALIGN = { start: 'text-start', center: 'text-center', end: 'text-end' }

export default function DataTable<T>({
  rows, columns, getRowId, caption, loading, error, onRetry, empty,
  searchText, searchPlaceholder = 'بحث...', pageSize = 10, onRowClick, toolbar, initialSort,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(initialSort ?? null)
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const q = normalizeArabic(query)
    if (!q || !searchText) return rows
    return rows.filter(r => normalizeArabic(searchText(r)).includes(q))
  }, [rows, query, searchText])

  const sorted = useMemo(() => {
    if (!sort) return filtered
    const col = columns.find(c => c.key === sort.key)
    if (!col?.sortValue) return filtered
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      const va = col.sortValue!(a)
      const vb = col.sortValue!(b)
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb), 'ar') * dir
    })
  }, [filtered, sort, columns])

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, pageCount - 1)
  const visible = sorted.slice(safePage * pageSize, safePage * pageSize + pageSize)

  const toggleSort = (key: string) => {
    setPage(0)
    setSort(prev => (prev?.key !== key ? { key, dir: 'asc' } : prev.dir === 'asc' ? { key, dir: 'desc' } : null))
  }

  const showToolbar = searchText || toolbar

  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden">
      {showToolbar && (
        <div className="flex flex-wrap items-center gap-3 p-3 border-b border-line">
          {searchText && (
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute top-1/2 -translate-y-1/2 start-3 w-4 h-4 text-neutral-500 pointer-events-none" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={e => { setQuery(e.target.value); setPage(0) }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full h-9 ps-9 pe-3 rounded-lg bg-bg border border-neutral-300 text-sm text-fg placeholder:text-neutral-500 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/25"
              />
            </div>
          )}
          {toolbar && <div className="flex flex-wrap items-center gap-2 ms-auto">{toolbar}</div>}
        </div>
      )}

      {error ? (
        <div className="p-4"><ErrorState message={error} onRetry={onRetry} /></div>
      ) : loading ? (
        <SkeletonRows columns={Math.min(columns.length, 5)} />
      ) : sorted.length === 0 ? (
        <div className="p-4">
          {query
            ? <EmptyState title="لا نتائج مطابقة" description={`لم نجد ما يطابق «${query}».`} action={
                <button type="button" className="btn-ghost text-sm" onClick={() => setQuery('')}>مسح البحث</button>
              } />
            : <EmptyState {...empty} />}
        </div>
      ) : (
        <>
        {/* الجوال: كل صف بطاقة مختصرة (العمود الأول عنوان، والباقي "تسمية: قيمة") */}
        <ul className="md:hidden divide-y divide-line" aria-label={caption}>
          {visible.map(row => {
            const [titleCol, ...rest] = columns.filter(c => !c.hideOnMobile)
            const content = (
              <>
                <div className="font-medium text-fg mb-2">{titleCol.cell(row)}</div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  {rest.map(col => (
                    <div key={col.key} className="contents">
                      <dt className="text-neutral-600">{col.header}</dt>
                      <dd className="text-fg text-end">{col.cell(row)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )
            return (
              <li key={getRowId(row)}>
                {onRowClick ? (
                  <button type="button" onClick={() => onRowClick(row)} className="w-full text-start px-4 py-3.5 hover:bg-bg focus-visible:outline-none focus-visible:bg-bg">
                    {content}
                  </button>
                ) : <div className="px-4 py-3.5">{content}</div>}
              </li>
            )
          })}
        </ul>

        {/* الشاشات المتوسطة فأكبر: جدول كامل */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="bg-bg">
              <tr>
                {columns.map(col => {
                  const active = sort?.key === col.key
                  const ariaSort = active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={ariaSort}
                      className={cn('px-4 py-2.5 font-medium text-neutral-600 whitespace-nowrap', ALIGN[col.align ?? 'start'], col.hideOnMobile && 'hidden md:table-cell')}
                    >
                      {col.sortValue ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className="inline-flex items-center gap-1 hover:text-fg focus-visible:outline-none focus-visible:underline"
                        >
                          {col.header}
                          {active
                            ? sort!.dir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" aria-hidden /> : <ArrowDown className="w-3.5 h-3.5" aria-hidden />
                            : <ArrowUpDown className="w-3.5 h-3.5 opacity-40" aria-hidden />}
                        </button>
                      ) : col.header}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map(row => (
                <tr
                  key={getRowId(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn('transition-colors', onRowClick && 'cursor-pointer hover:bg-bg')}
                >
                  {columns.map(col => (
                    <td
                      key={col.key}
                      className={cn('px-4 py-3 text-fg', ALIGN[col.align ?? 'start'], col.hideOnMobile && 'hidden md:table-cell', col.className)}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {!loading && !error && sorted.length > pageSize && (
        <nav aria-label="ترقيم الصفحات" className="flex items-center justify-between gap-3 px-4 py-3 border-t border-line text-sm">
          <p className="text-neutral-600 nums">
            {formatNumber(safePage * pageSize + 1, 0)}–{formatNumber(Math.min((safePage + 1) * pageSize, sorted.length), 0)} من {formatNumber(sorted.length, 0)}
          </p>
          <div className="flex items-center gap-1">
            {/* في RTL: "السابق" يشير لليمين و"التالي" لليسار */}
            <button type="button" className="icon-btn p-2" onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label="الصفحة السابقة">
              <ChevronRight className="w-4 h-4" aria-hidden />
            </button>
            <span className="px-2 text-neutral-700 nums">{formatNumber(safePage + 1, 0)} / {formatNumber(pageCount, 0)}</span>
            <button type="button" className="icon-btn p-2" onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1} aria-label="الصفحة التالية">
              <ChevronLeft className="w-4 h-4" aria-hidden />
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}
