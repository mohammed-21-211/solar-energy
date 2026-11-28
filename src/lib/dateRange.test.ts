import { describe, expect, it } from 'vitest'
import { customRange, isInRange, presetRange, previousRange, toInputValue } from './dateRange'

// 2026-11-28 الساعة 15:30 بالتوقيت المحلي
const NOW = new Date(2026, 10, 28, 15, 30)
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

describe('presetRange', () => {
  it('اليوم: من منتصف الليل حتى بداية الغد', () => {
    expect(presetRange('today', NOW)).toEqual({ from: day(2026, 11, 28), to: day(2026, 11, 29) })
  })

  it('آخر 7 أيام تشمل اليوم', () => {
    expect(presetRange('last7', NOW)).toEqual({ from: day(2026, 11, 22), to: day(2026, 11, 29) })
  })

  it('آخر 30 يوماً', () => {
    expect(presetRange('last30', NOW)).toEqual({ from: day(2026, 10, 30), to: day(2026, 11, 29) })
  })

  it('هذا الشهر', () => {
    expect(presetRange('thisMonth', NOW)).toEqual({ from: day(2026, 11, 1), to: day(2026, 11, 29) })
  })

  it('الشهر السابق كاملاً', () => {
    expect(presetRange('prevMonth', NOW)).toEqual({ from: day(2026, 10, 1), to: day(2026, 11, 1) })
  })

  it('الشهر السابق في كانون الثاني يعود للسنة السابقة', () => {
    expect(presetRange('prevMonth', new Date(2027, 0, 15))).toEqual({ from: day(2026, 12, 1), to: day(2027, 1, 1) })
  })
})

describe('customRange', () => {
  it('يشمل يوم النهاية', () => {
    expect(customRange('2026-11-01', '2026-11-10')).toEqual({ from: day(2026, 11, 1), to: day(2026, 11, 11) })
  })

  it('يرفض نهاية قبل البداية', () => {
    expect(customRange('2026-11-10', '2026-11-01')).toBeNull()
  })

  it('يرفض تواريخ غير صالحة', () => {
    expect(customRange('2026-02-30', '2026-03-01')).toBeNull()
    expect(customRange('', '2026-03-01')).toBeNull()
    expect(customRange('abc', 'def')).toBeNull()
  })
})

describe('previousRange و isInRange', () => {
  it('الفترة السابقة بنفس الطول', () => {
    const r = presetRange('last7', NOW)
    expect(previousRange(r)).toEqual({ from: day(2026, 11, 15), to: day(2026, 11, 22) })
  })

  it('البداية مشمولة والنهاية غير مشمولة', () => {
    const r = { from: day(2026, 11, 1), to: day(2026, 11, 2) }
    expect(isInRange(day(2026, 11, 1), r)).toBe(true)
    expect(isInRange(new Date(2026, 10, 1, 23, 59), r)).toBe(true)
    expect(isInRange(day(2026, 11, 2), r)).toBe(false)
  })

  it('toInputValue بصيغة YYYY-MM-DD', () => {
    expect(toInputValue(day(2026, 3, 5))).toBe('2026-03-05')
  })
})
