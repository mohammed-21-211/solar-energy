import { describe, expect, it } from 'vitest'
import {
  formatCurrency, formatDate, formatDateTime, formatNumber, formatPercent, formatUnit,
} from './format'

// إزالة علامات الاتجاه غير المرئية (RLM/ALM) التي يضيفها Intl للنص العربي
const clean = (s: string) => s.replace(/[‎‏؜]/g, '').trim()
const latn = { numbering: 'latn' as const }

describe('formatNumber', () => {
  it('يضيف فواصل الآلاف بالأرقام الإنجليزية افتراضياً', () => {
    expect(clean(formatNumber(1250000))).toBe('1,250,000')
  })

  it('يدعم الأرقام اللاتينية', () => {
    expect(clean(formatNumber(1250000, 2, latn))).toBe('1,250,000')
  })

  it('يقرّب حسب عدد الخانات', () => {
    expect(clean(formatNumber(3.14159, 2, latn))).toBe('3.14')
  })

  it('يعرض — للقيم غير الصالحة', () => {
    expect(formatNumber(NaN)).toBe('—')
    expect(formatNumber(Infinity)).toBe('—')
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(undefined)).toBe('—')
  })
})

describe('formatCurrency', () => {
  it('الليرة السورية بدون كسور', () => {
    const s = clean(formatCurrency(1250000.6, 'SYP', latn))
    expect(s).toContain('1,250,001')
    expect(s).toContain('ل.س')
  })

  it('الدولار بخانتين عشريتين', () => {
    const s = clean(formatCurrency(1250.5, 'USD', latn))
    expect(s).toContain('1,250.50')
    expect(s).toMatch(/US\$|\$/)
  })

  it('الافتراضي ليرة سورية', () => {
    expect(clean(formatCurrency(5, undefined, latn))).toContain('ل.س')
  })

  it('يعرض — للقيم غير الصالحة', () => {
    expect(formatCurrency(NaN)).toBe('—')
  })
})

describe('formatUnit و formatPercent', () => {
  it('يضيف الوحدة', () => {
    expect(clean(formatUnit(400, 'W', 0, latn))).toBe('400 W')
  })

  it('النسبة من كسر عشري', () => {
    expect(clean(formatPercent(0.8, 0, latn))).toMatch(/^80\s?٪|^80\s?%/)
  })
})

describe('formatDate', () => {
  it('يعرض التاريخ بالعربية', () => {
    const s = clean(formatDate('2026-11-28T10:00:00Z', latn))
    expect(s).toContain('2026')
    expect(s).toContain('28')
  })

  it('يعرض — لتاريخ غير صالح أو فارغ', () => {
    expect(formatDate('not-a-date')).toBe('—')
    expect(formatDate(null)).toBe('—')
    expect(formatDateTime('')).toBe('—')
  })
})
