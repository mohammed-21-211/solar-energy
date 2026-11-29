import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { previousRange, toInputValue, type DateRange } from '../lib/dateRange'
import type {
  ReportExpense, ReportLead, ReportPayment, ReportProject, ReportQuote, ReportSaleOrder, ReportTicket, ReportWarranty,
} from '../lib/reports/reports'

// ======================================================
// بيانات صفحة التحليلات: كل تبويب يجلب جداوله فقط عند فتحه.
// • الجلب مُرقَّم (1000 صف لكل صفحة) لأن PostgREST يقتطع النتائج عند حدّ الخادم الأقصى —
//   بدون الترقيم تُحسب الأرقام على جزء من البيانات بصمت.
// • المبيعات والمالية تُقيَّد بالفترة (مع الفترة السابقة للمقارنة) من الخادم.
// • القراءة فقط؛ لا ترحيل ولا كتابة. RLS تحصر الجداول الحساسة بمدير المؤسسة.
// ======================================================

export const PAGE_SIZE = 1000

interface PageResult<T> { data: T[] | null; error: { message: string } | null }

/** يجلب كل الصفحات حتى تُستنفد؛ يرمي أول خطأ */
export async function fetchAllPages<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) return rows
  }
}

interface QueryOptions {
  select: string
  /** عمود الترتيب الثابت (مع id) كي لا تتكرر/تضيع صفوف بين الصفحات */
  order: string
  /** قيد زمني اختياري: العمود وحدّاه [from, to) */
  between?: { column: string; from: string; to: string }
}

/** يقرأ كل صفوف جدول المؤسسة (قراءة فقط) */
function readTable<T>(table: string, o: QueryOptions): Promise<T[]> {
  return fetchAllPages<T>((from, to) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any = supabase.from(table as 'orders').select(o.select).eq('organization_id', ORGANIZATION_ID)
    if (o.between) q = q.gte(o.between.column, o.between.from).lt(o.between.column, o.between.to)
    return q.order(o.order, { ascending: true }).order('id', { ascending: true }).range(from, to)
  })
}

export type ReportTab = 'sales' | 'finance' | 'crm' | 'ops'

export interface ReportData {
  orders: ReportSaleOrder[]
  payments: (ReportPayment & { method?: string })[]
  expenses: ReportExpense[]
  leads: ReportLead[]
  quotes: ReportQuote[]
  projects: ReportProject[]
  tickets: ReportTicket[]
  warranties: ReportWarranty[]
}

const EMPTY: ReportData = { orders: [], payments: [], expenses: [], leads: [], quotes: [], projects: [], tickets: [], warranties: [] }

async function load(tab: ReportTab, range: DateRange): Promise<Partial<ReportData>> {
  switch (tab) {
    case 'sales': {
      // من بداية الفترة السابقة (للمقارنة) حتى نهاية الفترة الحالية
      const from = previousRange(range).from.toISOString()
      const to = range.to.toISOString()
      return {
        orders: await readTable<ReportSaleOrder>('orders', {
          select: 'id, status, channel, total_amount, total_syp, currency, exchange_rate, created_at, items:order_items(product_id, name, quantity, unit_price, line_total, product:products(name))',
          order: 'created_at',
          between: { column: 'created_at', from, to },
        }),
      }
    }
    case 'finance': {
      const from = toInputValue(range.from)
      const to = toInputValue(range.to) // غير مشمول
      const [payments, expenses] = await Promise.all([
        readTable<ReportData['payments'][number]>('payments', {
          select: 'amount, currency, voided_at, paid_on, method', order: 'paid_on', between: { column: 'paid_on', from, to },
        }),
        readTable<ReportExpense>('expenses', {
          select: 'amount, currency, category, expense_date', order: 'expense_date', between: { column: 'expense_date', from, to },
        }),
      ])
      return { payments, expenses }
    }
    case 'crm': {
      const [leads, quotes] = await Promise.all([
        readTable<ReportLead>('leads', { select: 'stage, source, expected_value, currency, lost_reason, closed_at, created_at', order: 'created_at' }),
        readTable<ReportQuote>('quotes', { select: 'status, total, currency, created_at', order: 'created_at' }),
      ])
      return { leads, quotes }
    }
    case 'ops': {
      const [projects, tickets, warranties] = await Promise.all([
        readTable<ReportProject>('projects', { select: 'status, start_date, due_date, completed_at', order: 'created_at' }),
        readTable<ReportTicket>('maintenance_tickets', { select: 'status, category, priority, created_at, resolved_at', order: 'created_at' }),
        readTable<ReportWarranty>('warranties', { select: 'status, end_date', order: 'created_at' }),
      ])
      return { projects, tickets, warranties }
    }
  }
}

/** بيانات التبويب الحالي؛ تُعاد عند تغيّر التبويب أو الفترة (الفترة تؤثر في المبيعات والمالية فقط) */
export function useReportData(tab: ReportTab, range: DateRange) {
  const [data, setData] = useState<ReportData>(EMPTY)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  // CRM والتشغيل لا تتبع الفترة في الجلب (تُصفّى محلياً) فلا حاجة لإعادة الجلب عند تغيّرها
  const dependsOnRange = tab === 'sales' || tab === 'finance'
  const fromMs = dependsOnRange ? range.from.getTime() : 0
  const toMs = dependsOnRange ? range.to.getTime() : 0

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)
    load(tab, dependsOnRange ? { from: new Date(fromMs), to: new Date(toMs) } : range)
      .then(part => { if (!cancelled) setData({ ...EMPTY, ...part }) })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'فشل جلب بيانات التقرير') })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
    // range يُستعمل فقط حين لا يؤثر في الجلب؛ التبعية الفعلية هي fromMs/toMs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, dependsOnRange, fromMs, toMs, nonce])

  const refetch = useCallback(() => setNonce(n => n + 1), [])
  return { data, isLoading, error, refetch }
}
