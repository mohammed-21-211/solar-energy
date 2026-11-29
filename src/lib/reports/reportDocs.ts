// ======================================================
// نماذج التقارير القابلة للعرض والتصدير — دوال نقية
//
// كل تقرير = مؤشرات (نص منسَّق للعرض) + جداول (أرقام خام + تسميات عربية).
// الصفحة تعرض النموذج نفسه، وCSV وPDF يُولَّدان منه، فلا يختلف المعروض عن المُصدَّر.
// الأرقام الخام في الجداول تُنسَّق عند العرض/PDF وتُكتب كما هي في CSV (قابلة للحساب في Excel).
// ======================================================

import { formatNumber, formatPercent } from '../format'
import { CONTACT_SOURCES, STAGE_META } from '../crm'
import { TICKET_CATEGORY_LABELS, TICKET_STATUS_META } from '../maintenance'
import { PROJECT_STATUS_META } from '../projects'
import { QUOTE_CURRENCIES, QUOTE_STATUS_META, currencyScale } from '../quotes'
import { CHANNEL_LABELS, EXPENSE_CATEGORIES, PAYMENT_METHODS, type ByCurrency } from '../sales'
import { ORDER_STATUS_META } from '../status'
import type { CsvSection, Cell } from './csv'
import type { CrmReport, FinanceReport, OpsReport, SalesReport } from './reports'
import type { ExpenseCategory, PaymentMethod, QuoteCurrency } from '../../types'

export interface ReportKpi {
  label: string
  value: string
  hint?: string
  /** نسبة التغيّر عن الفترة السابقة؛ undefined = لا مقارنة، null = لا قاعدة للمقارنة */
  deltaRatio?: number | null
}

export interface ReportTable {
  title: string
  headers: string[]
  rows: Cell[][]
  /** أعمدة رقمية: تُنسَّق في العرض/PDF (فهرس العمود ⇒ عدد الخانات العشرية) */
  numeric?: Record<number, number>
  note?: string
}

export interface ReportDoc {
  title: string
  /** نص الفترة، مثال: «2026-11-01 — 2026-11-29» */
  period: string
  kpis: ReportKpi[]
  tables: ReportTable[]
  notes: string[]
}

const CURRENCY_ORDER: QuoteCurrency[] = ['SYP', 'USD']

/**
 * مبلغ بعملته: «١٬٠٠٠ ل.س» أو «٥٠٫٠٠ $» (رمز ثابت كما في عرض السعر، والسالب بـ «− » صريحة).
 * لا يُستعمل Intl للعملة هنا: رمزه في ar-SY يحوي نقطة أخيرة («ل.س.») و«US$» فينقلبان في PDF.
 */
export function money(value: number, currency: QuoteCurrency = 'SYP'): string {
  const body = `${formatNumber(Math.abs(value), currencyScale(currency))} ${QUOTE_CURRENCIES[currency].symbol}`
  return value < 0 ? `− ${body}` : body
}

/** «١٬٠٠٠ ل.س + ٥٠٫٠٠ $» أو «—» */
export function moneyText(map: ByCurrency): string {
  const parts = CURRENCY_ORDER.filter(c => map[c] !== undefined).map(c => money(map[c] as number, c))
  return parts.length ? parts.join(' + ') : '—'
}

const pct = (r: number | null, digits = 0) => (r === null ? '—' : formatPercent(r, digits))
const num = (n: number) => formatNumber(n, 0)

/** جدول التقرير كقسم CSV (الأرقام خام، العنوان سطر مستقل) */
export function docToCsvSections(doc: ReportDoc): CsvSection[] {
  const kpiSection: CsvSection = {
    title: `${doc.title} — ${doc.period}`,
    headers: ['المؤشر', 'القيمة'],
    rows: doc.kpis.map(k => [k.label, k.value]),
  }
  return [kpiSection, ...doc.tables.map(t => ({ title: t.title, headers: t.headers, rows: t.rows }))]
}

// ------------------------------------------------------
// المبيعات
// ------------------------------------------------------
export function salesDoc(r: SalesReport, period: string): ReportDoc {
  return {
    title: 'تقرير المبيعات',
    period,
    kpis: [
      { label: 'الإيراد (معادل ليرة)', value: money(r.revenue.current), deltaRatio: r.revenue.ratio, hint: 'طلبات غير ملغاة، بسعر الصرف المثبَّت في كل طلب' },
      { label: 'عدد الطلبات', value: num(r.orders.current), deltaRatio: r.orders.ratio },
      { label: 'متوسط قيمة الطلب', value: r.averageOrder === null ? '—' : money(r.averageOrder) },
      { label: 'الإلغاءات', value: num(r.cancelled), hint: r.cancelRate === null ? undefined : `${pct(r.cancelRate)} من طلبات الفترة` },
    ],
    tables: [
      {
        title: 'المبيعات حسب القناة',
        headers: ['القناة', 'عدد الطلبات', 'الإيراد (معادل ليرة)'],
        rows: r.byChannel.map(c => [c.channel === 'unknown' ? 'غير محددة' : CHANNEL_LABELS[c.channel], c.count, Math.round(c.revenueSyp)]),
        numeric: { 1: 0, 2: 0 },
      },
      {
        title: 'أكثر المنتجات مبيعاً',
        headers: ['المنتج', 'الكمية', 'الإيراد (معادل ليرة)'],
        rows: r.topProducts.map(p => [p.name, p.quantity, Math.round(p.revenueSyp)]),
        numeric: { 1: 2, 2: 0 },
        note: 'بحسب الإيراد؛ أعلى 10 منتجات.',
      },
      {
        title: 'الطلبات حسب الحالة',
        headers: ['الحالة', 'عدد الطلبات'],
        rows: r.byStatus.map(s => [ORDER_STATUS_META[s.status].label, s.count]),
        numeric: { 1: 0 },
      },
    ],
    notes: ['الإيراد بمعادل الليرة السورية بسعر الصرف المثبَّت في كل طلب؛ لا أسعار صرف مفترضة.'],
  }
}

// ------------------------------------------------------
// المالية
// ------------------------------------------------------
export function financeDoc(r: FinanceReport, period: string): ReportDoc {
  const s = r.summary
  const catRows = s.expensesByCategory.map(c => [EXPENSE_CATEGORIES[c.category as ExpenseCategory] ?? c.category, c.currency, c.total])
  return {
    title: 'التقرير المالي',
    period,
    kpis: [
      { label: 'المقبوض', value: moneyText(s.collected), hint: 'دفعات غير ملغاة بتاريخ الدفع' },
      { label: 'المصاريف', value: moneyText(s.expenses) },
      { label: 'الصافي (مقبوض − مصاريف)', value: moneyText(s.net), hint: 'قبل مستحقات الطلبات غير المدفوعة' },
    ],
    tables: [
      {
        title: `المقبوض والمصاريف (${r.bucket === 'day' ? 'يومياً' : 'شهرياً'})`,
        headers: ['الفترة', 'العملة', 'المقبوض', 'المصاريف', 'الصافي'],
        rows: r.currencies.flatMap(c =>
          r.series[c].filter(p => p.collected !== 0 || p.expenses !== 0)
            .map(p => [p.label, c, p.collected, p.expenses, Math.round((p.collected - p.expenses) * 100) / 100])),
        numeric: { 2: 2, 3: 2, 4: 2 },
        note: 'تظهر الفترات التي فيها حركة فقط.',
      },
      {
        title: 'المصاريف حسب الفئة',
        headers: ['الفئة', 'العملة', 'الإجمالي'],
        rows: catRows,
        numeric: { 2: 2 },
      },
      {
        title: 'المقبوض حسب وسيلة الدفع',
        headers: ['الوسيلة', 'العملة', 'الإجمالي'],
        rows: r.byMethod.map(m => [PAYMENT_METHODS[m.method as PaymentMethod] ?? m.method, m.currency, m.total]),
        numeric: { 2: 2 },
      },
    ],
    notes: ['كل عملة منفصلة ولا تُجمع الليرة مع الدولار. ليس نظاماً محاسبياً قانونياً: أرقام تشغيلية من الدفعات والمصاريف المسجَّلة.'],
  }
}

// ------------------------------------------------------
// العملاء المحتملون وعروض الأسعار
// ------------------------------------------------------
export function crmDoc(r: CrmReport, period: string): ReportDoc {
  return {
    title: 'تقرير العملاء والعروض',
    period,
    kpis: [
      { label: 'عملاء محتملون جدد', value: num(r.newLeads.current), deltaRatio: r.newLeads.ratio },
      { label: 'معدل الفوز', value: pct(r.winRate), hint: r.winRate === null ? 'لا صفقات مغلقة في الفترة' : `${num(r.won)} فوز / ${num(r.lost)} خسارة` },
      { label: 'قيمة الصفقات المفتوحة', value: moneyText(r.pipeline.value), hint: `${num(r.pipeline.open)} صفقة مفتوحة الآن${r.pipeline.withoutValue ? ` (${num(r.pipeline.withoutValue)} بلا قيمة متوقعة)` : ''}` },
      { label: 'عروض الأسعار', value: num(r.quotes.created.current), deltaRatio: r.quotes.created.ratio, hint: r.quotes.acceptRate === null ? 'لا ردود بعد' : `${pct(r.quotes.acceptRate)} نسبة القبول` },
    ],
    tables: [
      {
        title: 'قمع المبيعات (عملاء الفترة بحسب مرحلتهم الآن)',
        headers: ['المرحلة', 'العدد'],
        rows: r.funnel.map(f => [STAGE_META[f.stage].label, f.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'مصادر العملاء المحتملين',
        headers: ['المصدر', 'العدد'],
        rows: r.bySource.map(s => [CONTACT_SOURCES[s.source] ?? s.source, s.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'أسباب الخسارة',
        headers: ['السبب', 'العدد'],
        rows: r.lostReasons.map(l => [l.reason, l.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'عروض الأسعار حسب الحالة',
        headers: ['الحالة', 'العدد'],
        rows: r.quotes.byStatus.map(q => [QUOTE_STATUS_META[q.status].label, q.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'قيمة العروض (لكل عملة)',
        headers: ['البند', 'القيمة'],
        rows: [['مقبولة', moneyText(r.quotes.acceptedValue)], ['مُرسلة بانتظار الرد', moneyText(r.quotes.sentValue)]],
      },
    ],
    notes: ['معدل الفوز = الفوز ÷ (الفوز + الخسارة) للصفقات المغلقة داخل الفترة. القيم المالية لكل عملة على حدة.'],
  }
}

// ------------------------------------------------------
// التشغيل
// ------------------------------------------------------
export function opsDoc(r: OpsReport, period: string): ReportDoc {
  const p = r.projects
  const t = r.tickets
  const w = r.warranties
  return {
    title: 'تقرير التشغيل والصيانة',
    period,
    kpis: [
      { label: 'مشاريع قيد التنفيذ/مجدولة', value: num(p.active), hint: p.overdue ? `${num(p.overdue)} متأخر عن موعد التسليم` : 'لا مشاريع متأخرة' },
      { label: 'مشاريع مكتملة في الفترة', value: num(p.completed.current), deltaRatio: p.completed.ratio, hint: p.avgDurationDays === null ? undefined : `متوسط المدة ${formatNumber(p.avgDurationDays, 0)} يوماً` },
      { label: 'تذاكر مفتوحة الآن', value: num(t.openNow), hint: t.urgentOpenNow ? `${num(t.urgentOpenNow)} عاجلة` : undefined },
      { label: 'متوسط زمن الحل', value: t.avgResolutionHours === null ? '—' : t.avgResolutionHours >= 48 ? `${formatNumber(t.avgResolutionHours / 24, 1)} يوماً` : `${formatNumber(t.avgResolutionHours, 1)} ساعة`, hint: `${num(t.resolved)} تذكرة محلولة في الفترة` },
    ],
    tables: [
      {
        title: 'المشاريع حسب الحالة (كل المشاريع)',
        headers: ['الحالة', 'العدد'],
        rows: p.byStatus.map(s => [PROJECT_STATUS_META[s.status].label, s.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'تذاكر الفترة حسب الفئة',
        headers: ['الفئة', 'العدد'],
        rows: t.byCategory.map(c => [TICKET_CATEGORY_LABELS[c.category] ?? c.category, c.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'تذاكر الفترة حسب الحالة',
        headers: ['الحالة', 'العدد'],
        rows: t.byStatus.map(s => [TICKET_STATUS_META[s.status].label, s.count]),
        numeric: { 1: 0 },
      },
      {
        title: 'الضمانات',
        headers: ['البند', 'العدد'],
        rows: [
          ['سارية الآن', w.activeNow],
          ['تنتهي خلال 30 يوماً', w.expiring30],
          ['تنتهي خلال 90 يوماً', w.expiring90],
          ['منتهية (لم تُبطَل)', w.expired],
        ],
        numeric: { 1: 0 },
      },
    ],
    notes: ['زمن الحل = من فتح التذكرة إلى حلّها، للتذاكر المحلولة داخل الفترة. المشاريع والضمانات تُحسب على كامل السجل لا على الفترة فقط ما لم يُذكر خلاف ذلك.'],
  }
}
