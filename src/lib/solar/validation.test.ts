import { describe, it, expect } from 'vitest'
import { clamp, hasErrors, parseNumber, validateInput, validateLoad } from './validation'
import type { LoadInput, SolarSystemInput } from './types'

const load = (over: Partial<LoadInput> = {}): LoadInput => ({
  id: 'l1', name: 'ثلاجة', watts: 150, hoursPerDay: 8, quantity: 1, ...over,
})

const input = (over: Partial<SolarSystemInput> = {}): SolarSystemInput => ({
  systemType: 'off_grid',
  loads: [load()],
  sunHoursPerDay: 5,
  panelWatts: 550,
  battery: { chemistry: 'lithium', autonomyDays: 1 },
  ...over,
})

describe('قراءة الأرقام', () => {
  it('يقرأ الأرقام الهندية', () => {
    expect(parseNumber('١٢٣')).toBe(123)
    expect(parseNumber('٤٫٥')).toBe(4.5)
  })

  it('يقرأ الأرقام اللاتينية والفواصل', () => {
    expect(parseNumber('1,500')).toBe(1500)
    expect(parseNumber('2.5')).toBe(2.5)
    expect(parseNumber(42)).toBe(42)
  })

  it('يرجع null للفراغ وغير الرقم', () => {
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('   ')).toBeNull()
    expect(parseNumber('كلمة')).toBeNull()
    expect(parseNumber(undefined)).toBeNull()
    expect(parseNumber(Number.NaN)).toBeNull()
  })

  it('clamp يحصر القيمة', () => {
    expect(clamp(30, 0, 24)).toBe(24)
    expect(clamp(-5, 0, 24)).toBe(0)
  })
})

describe('تحقق الجهاز', () => {
  it('جهاز سليم بلا أخطاء', () => {
    expect(validateLoad(load())).toEqual({})
  })

  it('اسم فارغ', () => {
    expect(validateLoad(load({ name: '  ' })).name).toBeTruthy()
  })

  it('قدرة صفر أو سالبة', () => {
    expect(validateLoad(load({ watts: 0 })).watts).toBeTruthy()
    expect(validateLoad(load({ watts: -5 })).watts).toBeTruthy()
  })

  it('ساعات أكثر من ٢٤ — الثغرة القديمة', () => {
    expect(validateLoad(load({ hoursPerDay: 30 })).hoursPerDay).toBe('اليوم 24 ساعة فقط')
    expect(validateLoad(load({ hoursPerDay: 24 })).hoursPerDay).toBeUndefined()
  })

  it('عدد أقل من واحد', () => {
    expect(validateLoad(load({ quantity: 0 })).quantity).toBeTruthy()
  })
})

describe('تحقق المدخلات الكاملة', () => {
  it('مدخلات سليمة', () => {
    const errors = validateInput(input())
    expect(hasErrors(errors)).toBe(false)
  })

  it('لا أجهزة صالحة', () => {
    const errors = validateInput(input({ loads: [load({ watts: 0 })] }))
    expect(errors.loads).toBeTruthy()
    expect(hasErrors(errors)).toBe(true)
  })

  it('ساعات شمس خارج المجال', () => {
    expect(validateInput(input({ sunHoursPerDay: 12 })).sunHoursPerDay).toBeTruthy()
    expect(validateInput(input({ sunHoursPerDay: 1 })).sunHoursPerDay).toBeTruthy()
  })

  it('قدرة لوح غير معقولة', () => {
    expect(validateInput(input({ panelWatts: 5 })).panelWatts).toBeTruthy()
    expect(validateInput(input({ panelWatts: 2000 })).panelWatts).toBeTruthy()
  })

  it('أيام استقلالية خارج المجال', () => {
    expect(validateInput(input({ battery: { chemistry: 'agm', autonomyDays: 10 } })).autonomyDays).toBeTruthy()
  })

  it('أخطاء الأجهزة مفهرسة بالمعرّف', () => {
    const errors = validateInput(input({ loads: [load({ id: 'bad', hoursPerDay: 40 })] }))
    expect(errors.loadErrors.bad?.hoursPerDay).toBeTruthy()
  })
})
