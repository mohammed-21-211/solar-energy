// ======================================================
// فترات التقارير — منطق مستقل وقابل للاختبار
// الفترة [from, to) : from مشمول، to غير مشمول (بداية اليوم التالي)
// تُحسب بتوقيت الجهاز المحلي.
// ======================================================

export type DatePreset = 'today' | 'last7' | 'last30' | 'thisMonth' | 'prevMonth' | 'custom'

export interface DateRange {
  from: Date
  to: Date
}

export const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  today: 'اليوم',
  last7: 'آخر 7 أيام',
  last30: 'آخر 30 يوماً',
  thisMonth: 'هذا الشهر',
  prevMonth: 'الشهر السابق',
  custom: 'فترة مخصصة',
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

export function presetRange(preset: Exclude<DatePreset, 'custom'>, now: Date = new Date()): DateRange {
  const today = startOfDay(now)
  const tomorrow = addDays(today, 1)
  switch (preset) {
    case 'today':     return { from: today, to: tomorrow }
    case 'last7':     return { from: addDays(today, -6), to: tomorrow }
    case 'last30':    return { from: addDays(today, -29), to: tomorrow }
    case 'thisMonth': return { from: new Date(today.getFullYear(), today.getMonth(), 1), to: tomorrow }
    case 'prevMonth': return {
      from: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      to: new Date(today.getFullYear(), today.getMonth(), 1),
    }
  }
}

/** فترة مخصصة من قيم حقول التاريخ (YYYY-MM-DD) — null إن كانت غير صالحة */
export function customRange(fromValue: string, toValue: string): DateRange | null {
  const parse = (v: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
    if (!m) return null
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return Number.isNaN(d.getTime()) || d.getMonth() !== Number(m[2]) - 1 ? null : d
  }
  const from = parse(fromValue)
  const toDay = parse(toValue)
  if (!from || !toDay || toDay < from) return null
  return { from, to: addDays(toDay, 1) }
}

/** الفترة السابقة بنفس الطول — للمقارنة في بطاقات المؤشرات */
export function previousRange(range: DateRange): DateRange {
  const ms = range.to.getTime() - range.from.getTime()
  return { from: new Date(range.from.getTime() - ms), to: new Date(range.from.getTime()) }
}

export function isInRange(value: string | Date, range: DateRange): boolean {
  const t = (value instanceof Date ? value : new Date(value)).getTime()
  return t >= range.from.getTime() && t < range.to.getTime()
}

/** قيمة حقل <input type="date"> من تاريخ محلي */
export function toInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
