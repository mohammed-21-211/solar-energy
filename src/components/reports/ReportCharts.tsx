import {
  Area, AreaChart, Bar, BarChart as RBarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipProps,
} from 'recharts'
import { formatCurrency, formatNumber } from '../../lib/format'
import type { SeriesPoint } from '../../lib/analytics'
import type { FinancePoint } from '../../lib/reports/reports'
import type { QuoteCurrency } from '../../types'

// ======================================================
// رسوم التحليلات بمكتبة Recharts — تُحمَّل عند الطلب فقط (lazy) فلا تزيد حجم التطبيق الأساسي.
//   • RTL: أول نقطة على اليمين (XAxis معكوس) ومحور القيم على اليمين، والتلميحات HTML ترث الاتجاه.
//   • الألوان من متغيرات النظام (rgb(var(--c-*))) فتتبع الوضع الفاتح/الداكن وهوية الشركة.
//   • كل رسم مصحوب بجدول sr-only يقرؤه قارئ الشاشة، والرسم نفسه aria-hidden.
// ======================================================

const COLOR = {
  primary: 'rgb(var(--c-primary-500))',
  accent: 'rgb(var(--c-accent-500))',
  grid: 'rgb(var(--c-border))',
  tick: 'rgb(var(--c-fg-muted))',
}

/** تسمية مختصرة لمحور القيم (آلاف/ملايين/مليارات) كي لا يتزاحم المحور */
function compactNumber(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${formatNumber(n / 1e9, 1)} مليار`
  if (abs >= 1e6) return `${formatNumber(n / 1e6, 1)} مليون`
  if (abs >= 1e3) return `${formatNumber(n / 1e3, 1)} ألف`
  return formatNumber(n, 0)
}

/** عدد التسميات الظاهرة على المحور الأفقي */
const MAX_TICKS = 7
const tickInterval = (count: number) => Math.max(0, Math.ceil(count / MAX_TICKS) - 1)

interface TipRow { name?: string | number; value?: number | string; color?: string }

function Tip({ active, payload, label, format }: TooltipProps<number, string> & { format: (v: number, name: string) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-surface border border-line rounded-lg shadow-lg px-3 py-2 text-sm" dir="rtl">
      <p className="font-bold text-fg mb-1">{label}</p>
      {(payload as TipRow[]).map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-fg-muted">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
          <span>{p.name}:</span>
          <span className="font-medium text-fg nums">{format(Number(p.value ?? 0), String(p.name ?? ''))}</span>
        </p>
      ))}
    </div>
  )
}

const axisProps = {
  tick: { fill: COLOR.tick, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: COLOR.grid },
} as const

// ------------------------------------------------------
// اتجاه المبيعات (معادل ليرة)
// ------------------------------------------------------
export function SalesTrendChart({ points, caption }: { points: SeriesPoint[]; caption: string }) {
  return (
    <figure className="m-0">
      <div className="h-64 sm:h-72" aria-hidden dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <defs>
              <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLOR.primary} stopOpacity={0.35} />
                <stop offset="100%" stopColor={COLOR.primary} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={COLOR.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" reversed interval={tickInterval(points.length)} {...axisProps} />
            <YAxis orientation="right" width={64} tickFormatter={compactNumber} {...axisProps} />
            <Tooltip content={<Tip format={v => formatCurrency(v)} />} />
            <Area type="monotone" dataKey="value" name="الإيراد" stroke={COLOR.primary} strokeWidth={2} fill="url(#salesFill)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead><tr><th scope="col">الفترة</th><th scope="col">الإيراد</th></tr></thead>
          <tbody>{points.map(p => <tr key={p.key}><th scope="row">{p.label}</th><td>{formatCurrency(p.value)}</td></tr>)}</tbody>
        </table>
      </figcaption>
    </figure>
  )
}

// ------------------------------------------------------
// المقبوض مقابل المصاريف (عملة واحدة)
// ------------------------------------------------------
export function FinanceChart({ points, currency, caption }: { points: FinancePoint[]; currency: QuoteCurrency; caption: string }) {
  return (
    <figure className="m-0">
      <div className="h-64 sm:h-72" aria-hidden dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <RBarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barGap={2}>
            <CartesianGrid stroke={COLOR.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" reversed interval={tickInterval(points.length)} {...axisProps} />
            <YAxis orientation="right" width={64} tickFormatter={compactNumber} {...axisProps} />
            <Tooltip content={<Tip format={v => formatCurrency(v, currency)} />} cursor={{ fill: 'rgb(var(--c-neutral-100))' }} />
            <Legend verticalAlign="top" align="center" wrapperStyle={{ fontSize: 12, paddingBottom: 8 }} />
            <Bar dataKey="collected" name="المقبوض" fill={COLOR.primary} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="expenses" name="المصاريف" fill={COLOR.accent} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </RBarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead><tr><th scope="col">الفترة</th><th scope="col">المقبوض</th><th scope="col">المصاريف</th></tr></thead>
          <tbody>
            {points.map(p => (
              <tr key={p.key}>
                <th scope="row">{p.label}</th>
                <td>{formatCurrency(p.collected, currency)}</td>
                <td>{formatCurrency(p.expenses, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  )
}
