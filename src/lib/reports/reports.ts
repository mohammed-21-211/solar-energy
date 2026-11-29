// ======================================================
// حسابات التحليلات (المرحلة 9) — منطق خالص بلا React ولا Supabase
//
// • كل رقم يُشتق من صفوف حقيقية؛ لا قيم وهمية ولا تقديرات.
// • المبالغ بالعملة الأصلية لا تُجمع عبر العملات: المالية والعروض والصفقات لكل عملة على حدة.
//   الاستثناء الوحيد: إيراد المبيعات يُعرض بمعادل الليرة بسعر الصرف المثبَّت في كل طلب
//   (total_syp) — كما في «نظرة عامة»، ويُذكر ذلك في الواجهة.
// • الطلبات الملغاة تُستثنى من الإيراد وتُحصى كإلغاءات.
// ======================================================

import { delta, monthLabel, salesSeries, type Delta, type SeriesPoint } from '../analytics'
import { isInRange, previousRange, toInputValue, type DateRange } from '../dateRange'
import { roundHalfAway } from '../quotes'
import { summarizeFinance, type ByCurrency, type FinanceSummary } from '../sales'
import type {
  ContactSource, Expense, LeadStage, MaintenanceTicket, OrderChannel, OrderStatus, Payment,
  Project, ProjectStatus, Quote, QuoteCurrency, QuoteStatus, TicketCategory, TicketStatus, Warranty,
} from '../../types'

const CURRENCIES: QuoteCurrency[] = ['SYP', 'USD']

// ------------------------------------------------------
// أدوات مشتركة
// ------------------------------------------------------
const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
const DAY_MS = 86_400_000
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** آخر يوم مشمول في الفترة بصيغة YYYY-MM-DD (to غير مشمول) */
export const rangeLastDay = (range: DateRange): string => toInputValue(new Date(range.to.getTime() - 1))

function parseDay(value: string): Date | null {
  const d = DATE_ONLY.test(value)
    ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
    : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** أيام بين تاريخين (YYYY-MM-DD) — موجب إن كان b بعد a */
export function daysBetween(a: string, b: string): number | null {
  const da = parseDay(a)
  const db = parseDay(b)
  if (!da || !db) return null
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / DAY_MS)
}

export interface Bucketing {
  bucket: 'day' | 'month'
  slots: { key: string; label: string }[]
  /** مفتاح الدلو لتاريخ (YYYY-MM-DD أو طابع زمني)؛ null إن كان غير صالح */
  keyOf: (value: string) => string | null
}

/** دلاء الفترة: يومية للفترات ≤ 62 يوماً وشهرية لما هو أطول (مطابق لسلسلة المبيعات) */
export function bucketize(range: DateRange): Bucketing {
  const days = Math.max(1, Math.round((range.to.getTime() - range.from.getTime()) / DAY_MS))
  const bucket: 'day' | 'month' = days <= 62 ? 'day' : 'month'
  const slots: { key: string; label: string }[] = []
  if (bucket === 'day') {
    for (let i = 0; i < days; i++) {
      const d = new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate() + i)
      slots.push({ key: dayKey(d), label: `${d.getDate()} ${monthLabel(d.getMonth())}` })
    }
  } else {
    const cursor = new Date(range.from.getFullYear(), range.from.getMonth(), 1)
    const last = new Date(range.to.getTime() - 1)
    while (cursor <= last) {
      slots.push({ key: monthKey(cursor), label: `${monthLabel(cursor.getMonth())} ${cursor.getFullYear()}` })
      cursor.setMonth(cursor.getMonth() + 1)
    }
  }
  const keyOf = (value: string) => {
    const d = parseDay(value)
    return d ? (bucket === 'day' ? dayKey(d) : monthKey(d)) : null
  }
  return { bucket, slots, keyOf }
}

/** عدّ مجموعات: [{key, count}] مرتبة تنازلياً بالعدد ثم بالمفتاح (ثبات الترتيب) */
function countBy<T>(items: T[], keyOf: (item: T) => string | null | undefined): { key: string; count: number }[] {
  const map = new Map<string, number>()
  for (const item of items) {
    const k = keyOf(item)
    if (!k) continue
    map.set(k, (map.get(k) ?? 0) + 1)
  }
  return [...map.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

/** نسبة بين عددين؛ null عند عدم وجود مقام (لا تُعرض نسبة وهمية) */
const ratio = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null)

const addTo = (map: ByCurrency, currency: QuoteCurrency, value: number) => {
  map[currency] = roundHalfAway((map[currency] ?? 0) + value, 2)
}

// ======================================================
// المبيعات
// ======================================================
export interface ReportSaleItem {
  product_id: string | null
  name?: string | null
  quantity: number
  unit_price: number
  line_total?: number | null
  product?: { name?: string | null } | null
}

export interface ReportSaleOrder {
  id: string
  status: OrderStatus
  channel?: OrderChannel | null
  total_amount: number
  total_syp?: number | null
  currency?: QuoteCurrency | null
  exchange_rate?: number | null
  created_at: string
  items?: ReportSaleItem[] | null
}

export interface TopProduct { key: string; name: string; quantity: number; revenueSyp: number }

export interface SalesReport {
  revenue: Delta
  orders: Delta
  /** متوسط قيمة الطلب بمعادل الليرة؛ null بلا طلبات */
  averageOrder: number | null
  cancelled: number
  cancelRate: number | null
  series: SeriesPoint[]
  bucket: 'day' | 'month'
  byChannel: { channel: OrderChannel | 'unknown'; count: number; revenueSyp: number }[]
  byStatus: { status: OrderStatus; count: number }[]
  topProducts: TopProduct[]
}

const orderSyp = (o: ReportSaleOrder) => (o.total_syp && o.total_syp > 0 ? o.total_syp : o.total_amount ?? 0)
const itemFactor = (o: ReportSaleOrder) => (o.currency === 'USD' && o.exchange_rate && o.exchange_rate > 0 ? o.exchange_rate : 1)
const counted = (o: ReportSaleOrder) => o.status !== 'cancelled'

export const TOP_PRODUCTS_LIMIT = 10

export function computeSalesReport(orders: ReportSaleOrder[], range: DateRange): SalesReport {
  const cur = orders.filter(o => isInRange(o.created_at, range))
  const prev = orders.filter(o => isInRange(o.created_at, previousRange(range)))
  const curCounted = cur.filter(counted)
  const prevCounted = prev.filter(counted)
  const revenueOf = (list: ReportSaleOrder[]) => list.reduce((s, o) => s + orderSyp(o), 0)
  const revenue = revenueOf(curCounted)
  // salesSeries لا يحتاج البنود: نمرّر الحقول المالية فقط (يتجنّب عدم تطابق نوع البند)
  const { points, bucket } = salesSeries(
    cur.map(o => ({ id: o.id, status: o.status, total_amount: o.total_amount, total_syp: o.total_syp, currency: o.currency, exchange_rate: o.exchange_rate, created_at: o.created_at })),
    range,
  )

  const channels = new Map<OrderChannel | 'unknown', { count: number; revenueSyp: number }>()
  for (const o of curCounted) {
    const k = o.channel ?? 'unknown'
    const row = channels.get(k) ?? { count: 0, revenueSyp: 0 }
    row.count++
    row.revenueSyp += orderSyp(o)
    channels.set(k, row)
  }

  const products = new Map<string, TopProduct>()
  for (const o of curCounted) {
    for (const item of o.items ?? []) {
      const name = (item.name || item.product?.name || '').trim() || 'بند بلا اسم'
      const key = item.product_id ?? `name:${name}`
      const row = products.get(key) ?? { key, name, quantity: 0, revenueSyp: 0 }
      row.quantity += item.quantity
      row.revenueSyp += (item.line_total ?? item.unit_price * item.quantity) * itemFactor(o)
      products.set(key, row)
    }
  }

  return {
    revenue: delta(revenue, revenueOf(prevCounted)),
    orders: delta(curCounted.length, prevCounted.length),
    averageOrder: curCounted.length ? revenue / curCounted.length : null,
    cancelled: cur.length - curCounted.length,
    cancelRate: ratio(cur.length - curCounted.length, cur.length),
    series: points,
    bucket,
    byChannel: [...channels.entries()]
      .map(([channel, v]) => ({ channel, ...v }))
      .sort((a, b) => b.revenueSyp - a.revenueSyp),
    byStatus: countBy(cur, o => o.status).map(r => ({ status: r.key as OrderStatus, count: r.count })),
    topProducts: [...products.values()].sort((a, b) => b.revenueSyp - a.revenueSyp || a.name.localeCompare(b.name)).slice(0, TOP_PRODUCTS_LIMIT),
  }
}

// ======================================================
// المالية (لكل عملة على حدة)
// ======================================================
export type ReportPayment = Pick<Payment, 'amount' | 'currency' | 'voided_at' | 'paid_on'>
export type ReportExpense = Pick<Expense, 'amount' | 'currency' | 'category' | 'expense_date'>

export interface FinancePoint { key: string; label: string; collected: number; expenses: number }

export interface FinanceReport {
  summary: FinanceSummary
  /** العملات التي لها حركة في الفترة (للرسوم: رسم لكل عملة) */
  currencies: QuoteCurrency[]
  series: Record<QuoteCurrency, FinancePoint[]>
  bucket: 'day' | 'month'
  byMethod: { method: string; currency: QuoteCurrency; total: number }[]
}

export function computeFinanceReport(
  payments: (ReportPayment & { method?: string })[],
  expenses: ReportExpense[],
  range: DateRange,
): FinanceReport {
  const from = toInputValue(range.from)
  const to = rangeLastDay(range)
  const inside = (d: string) => d >= from && d <= to
  const summary = summarizeFinance({ payments, expenses, orders: [], from, to })

  const { bucket, slots, keyOf } = bucketize(range)
  const series = {} as Record<QuoteCurrency, FinancePoint[]>
  for (const c of CURRENCIES) {
    const points = slots.map(s => ({ key: s.key, label: s.label, collected: 0, expenses: 0 }))
    const index = new Map(points.map(p => [p.key, p]))
    for (const p of payments) {
      if (p.currency !== c || p.voided_at || !inside(p.paid_on)) continue
      const pt = index.get(keyOf(p.paid_on) ?? '')
      if (pt) pt.collected = roundHalfAway(pt.collected + p.amount, 2)
    }
    for (const e of expenses) {
      if (e.currency !== c || !inside(e.expense_date)) continue
      const pt = index.get(keyOf(e.expense_date) ?? '')
      if (pt) pt.expenses = roundHalfAway(pt.expenses + e.amount, 2)
    }
    series[c] = points
  }

  const byMethod = new Map<string, { method: string; currency: QuoteCurrency; total: number }>()
  for (const p of payments) {
    if (p.voided_at || !inside(p.paid_on) || !p.method) continue
    const key = `${p.method}|${p.currency}`
    const row = byMethod.get(key) ?? { method: p.method, currency: p.currency, total: 0 }
    row.total = roundHalfAway(row.total + p.amount, 2)
    byMethod.set(key, row)
  }

  const currencies = CURRENCIES.filter(c => summary.collected[c] !== undefined || summary.expenses[c] !== undefined)
  return { summary, currencies, series, bucket, byMethod: [...byMethod.values()].sort((a, b) => b.total - a.total) }
}

// ======================================================
// العملاء المحتملون وعروض الأسعار
// ======================================================
export interface ReportLead {
  stage: LeadStage
  source: ContactSource
  expected_value: number | null
  currency: string
  lost_reason: string
  closed_at: string | null
  created_at: string
}
export type ReportQuote = Pick<Quote, 'status' | 'total' | 'currency' | 'created_at'>

export interface CrmReport {
  newLeads: Delta
  won: number
  lost: number
  /** won / (won + lost) للصفقات المغلقة داخل الفترة؛ null بلا صفقات مغلقة */
  winRate: number | null
  /** عملاء أُنشئوا في الفترة موزّعين على مرحلتهم الحالية */
  funnel: { stage: LeadStage; count: number }[]
  bySource: { source: ContactSource; count: number }[]
  lostReasons: { reason: string; count: number }[]
  /** الصفقات المفتوحة الآن (كل الأزمنة): العدد وقيمتها المتوقعة لكل عملة */
  pipeline: { open: number; withoutValue: number; value: ByCurrency }
  quotes: {
    created: Delta
    byStatus: { status: QuoteStatus; count: number }[]
    /** مقبول / (مقبول + مرفوض) لعروض الفترة؛ null بلا ردود */
    acceptRate: number | null
    acceptedValue: ByCurrency
    sentValue: ByCurrency
  }
}

const LEAD_STAGE_ORDER: LeadStage[] = ['new', 'contacted', 'site_visit', 'quoted', 'negotiation', 'won', 'lost']
const OPEN_LEAD_STAGES = new Set<LeadStage>(['new', 'contacted', 'site_visit', 'quoted', 'negotiation'])
export const LOST_REASONS_LIMIT = 8

export function computeCrmReport(leads: ReportLead[], quotes: ReportQuote[], range: DateRange): CrmReport {
  const prev = previousRange(range)
  const createdIn = (l: ReportLead, r: DateRange) => isInRange(l.created_at, r)
  const closedIn = (l: ReportLead) => Boolean(l.closed_at) && isInRange(l.closed_at as string, range)

  const created = leads.filter(l => createdIn(l, range))
  const wonLeads = leads.filter(l => l.stage === 'won' && closedIn(l))
  const lostLeads = leads.filter(l => l.stage === 'lost' && closedIn(l))

  const stageCounts = new Map(countBy(created, l => l.stage).map(r => [r.key, r.count]))
  const open = leads.filter(l => OPEN_LEAD_STAGES.has(l.stage))
  const pipelineValue: ByCurrency = {}
  let withoutValue = 0
  for (const l of open) {
    if (l.expected_value && l.expected_value > 0 && (l.currency === 'SYP' || l.currency === 'USD')) addTo(pipelineValue, l.currency, l.expected_value)
    else withoutValue++
  }

  const qCur = quotes.filter(q => isInRange(q.created_at, range))
  const qPrev = quotes.filter(q => isInRange(q.created_at, prev))
  const accepted = qCur.filter(q => q.status === 'accepted')
  const rejected = qCur.filter(q => q.status === 'rejected')
  const acceptedValue: ByCurrency = {}
  const sentValue: ByCurrency = {}
  for (const q of accepted) addTo(acceptedValue, q.currency, q.total)
  for (const q of qCur) if (q.status === 'sent') addTo(sentValue, q.currency, q.total)

  return {
    newLeads: delta(created.length, leads.filter(l => createdIn(l, prev)).length),
    won: wonLeads.length,
    lost: lostLeads.length,
    winRate: ratio(wonLeads.length, wonLeads.length + lostLeads.length),
    funnel: LEAD_STAGE_ORDER.map(stage => ({ stage, count: stageCounts.get(stage) ?? 0 })),
    bySource: countBy(created, l => l.source).map(r => ({ source: r.key as ContactSource, count: r.count })),
    lostReasons: countBy(lostLeads, l => l.lost_reason.trim() || 'بلا سبب مسجَّل')
      .slice(0, LOST_REASONS_LIMIT).map(r => ({ reason: r.key, count: r.count })),
    pipeline: { open: open.length, withoutValue, value: pipelineValue },
    quotes: {
      created: delta(qCur.length, qPrev.length),
      byStatus: countBy(qCur, q => q.status).map(r => ({ status: r.key as QuoteStatus, count: r.count })),
      acceptRate: ratio(accepted.length, accepted.length + rejected.length),
      acceptedValue,
      sentValue,
    },
  }
}

// ======================================================
// التشغيل: المشاريع والصيانة والضمانات
// ======================================================
export type ReportProject = Pick<Project, 'status' | 'start_date' | 'due_date' | 'completed_at'>
export type ReportTicket = Pick<MaintenanceTicket, 'status' | 'category' | 'priority' | 'created_at' | 'resolved_at'>
export type ReportWarranty = Pick<Warranty, 'status' | 'end_date'>

export interface OpsReport {
  projects: {
    byStatus: { status: ProjectStatus; count: number }[]
    active: number
    overdue: number
    completed: Delta
    /** متوسط مدة المشاريع المكتملة في الفترة (أيام من البدء للإكمال)؛ null بلا بيانات */
    avgDurationDays: number | null
  }
  tickets: {
    created: Delta
    resolved: number
    openNow: number
    urgentOpenNow: number
    /** متوسط ساعات الحل (من الفتح إلى الحل) للتذاكر المحلولة في الفترة؛ null بلا بيانات */
    avgResolutionHours: number | null
    byCategory: { category: TicketCategory; count: number }[]
    byStatus: { status: TicketStatus; count: number }[]
  }
  warranties: { activeNow: number; expiring30: number; expiring90: number; expired: number }
}

const OPEN_TICKET = new Set<TicketStatus>(['open', 'in_progress', 'waiting_parts'])
const OPEN_PROJECT = new Set<ProjectStatus>(['planning', 'scheduled', 'in_progress', 'on_hold'])
const HOUR_MS = 3_600_000

export function computeOpsReport(
  projects: ReportProject[], tickets: ReportTicket[], warranties: ReportWarranty[],
  range: DateRange, now: Date = new Date(),
): OpsReport {
  const today = toInputValue(now)
  const prev = previousRange(range)

  const completedIn = (r: DateRange) => projects.filter(p => p.status === 'completed' && p.completed_at && isInRange(p.completed_at, r))
  const doneNow = completedIn(range)
  const durations = doneNow
    .map(p => (p.start_date && p.completed_at ? daysBetween(p.start_date, toInputValue(new Date(p.completed_at))) : null))
    .filter((d): d is number => d !== null && d >= 0)

  const created = tickets.filter(t => isInRange(t.created_at, range))
  const resolved = tickets.filter(t => t.resolved_at && isInRange(t.resolved_at, range))
  const hours = resolved
    .map(t => (new Date(t.resolved_at as string).getTime() - new Date(t.created_at).getTime()) / HOUR_MS)
    .filter(h => Number.isFinite(h) && h >= 0)

  const activeWarranties = warranties.filter(w => w.status === 'active')
  const live = activeWarranties.filter(w => w.end_date >= today)
  const within = (n: number) => live.filter(w => (daysBetween(today, w.end_date) ?? Infinity) <= n).length

  return {
    projects: {
      byStatus: countBy(projects, p => p.status).map(r => ({ status: r.key as ProjectStatus, count: r.count })),
      active: projects.filter(p => p.status === 'in_progress' || p.status === 'scheduled').length,
      overdue: projects.filter(p => OPEN_PROJECT.has(p.status) && p.due_date && p.due_date < today).length,
      completed: delta(doneNow.length, completedIn(prev).length),
      avgDurationDays: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    },
    tickets: {
      created: delta(created.length, tickets.filter(t => isInRange(t.created_at, prev)).length),
      resolved: resolved.length,
      openNow: tickets.filter(t => OPEN_TICKET.has(t.status)).length,
      urgentOpenNow: tickets.filter(t => OPEN_TICKET.has(t.status) && t.priority === 'urgent').length,
      avgResolutionHours: hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : null,
      byCategory: countBy(created, t => t.category).map(r => ({ category: r.key as TicketCategory, count: r.count })),
      byStatus: countBy(created, t => t.status).map(r => ({ status: r.key as TicketStatus, count: r.count })),
    },
    warranties: {
      activeNow: live.length,
      expiring30: within(30),
      expiring90: within(90),
      expired: activeWarranties.length - live.length,
    },
  }
}
