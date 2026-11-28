import { describe, it, expect } from 'vitest'
import { calculateSystem } from './engine'
import { BATTERY_CHEMISTRIES } from './constants'
import type { LoadInput, SolarSystemInput } from './types'

const simpleLoad: LoadInput = { id: 'l1', name: 'جهاز', watts: 100, hoursPerDay: 5, quantity: 2 }

const input = (over: Partial<SolarSystemInput> = {}): SolarSystemInput => ({
  systemType: 'off_grid',
  loads: [simpleLoad],
  sunHoursPerDay: 5,
  panelWatts: 550,
  battery: { chemistry: 'lithium', autonomyDays: 1, unitVoltage: 12, unitAmpHours: 100 },
  ...over,
})

describe('المحرك — مثال محسوب يدوياً', () => {
  const r = calculateSystem(input())

  it('الاستهلاك اليومي 1000 واط/ساعة', () => {
    expect(r.totalDailyWh).toBe(1000)
    expect(r.dailyKwh).toBe(1)
  })

  it('الطاقة المطلوبة من الألواح ≈ 1180 واط/ساعة', () => {
    expect(r.pvEnergyRequiredWh).toBe(1180)
  })

  it('قدرة الألواح ≈ 300 واط ⇒ لوح واحد 550W', () => {
    expect(r.recommendedPanelWatts).toBe(300)
    expect(r.panelCount).toBe(1)
    expect(r.panel.installedWatts).toBe(550)
  })

  it('البطاريات: 1.21 kWh على 12V ⇒ بطاريتان 12V/100Ah', () => {
    expect(r.batteryCapacityKwh).toBeCloseTo(1.21, 2)
    expect(r.battery?.systemVoltage).toBe(12)
    expect(r.battery?.seriesCount).toBe(1)
    expect(r.battery?.totalUnits).toBe(2)
  })

  it('الإنفرتر: 140W لحظي ⇒ 175W مستمر ⇒ 0.2 kVA', () => {
    expect(r.inverter.simultaneousLoadW).toBe(140)
    expect(r.inverter.continuousW).toBe(175)
    expect(r.inverterKva).toBe(0.2)
  })

  it('منظّم الشحن يُحسب من القدرة المركّبة وجهد المنظومة', () => {
    expect(r.controller?.type).toBe('mppt')
    expect(r.controller?.recommendedA).toBe(Math.ceil((550 / 12) * 1.25))
  })

  it('نسبة الأداء = الطاقة المفيدة ÷ (القدرة المطلوبة × ساعات الشمس)', () => {
    expect(r.performanceRatio).toBeCloseTo(1000 / (r.recommendedPanelWatts * 5), 2)
    expect(r.performanceRatio).toBeGreaterThan(0.5)
    expect(r.performanceRatio).toBeLessThan(1)
  })

  it('تقريب عدد الألواح للأعلى لا يخفض نسبة الأداء', () => {
    const big = calculateSystem(input({ panelWatts: 1000 }))
    expect(big.performanceRatio).toBeCloseTo(r.performanceRatio, 2)
  })

  it('يعرض منهجية وافتراضات غير فارغة', () => {
    expect(r.steps.length).toBeGreaterThanOrEqual(8)
    expect(r.assumptions.length).toBeGreaterThanOrEqual(10)
    expect(r.steps.map(s => s.key)).toContain('battery-nominal')
    expect(r.assumptions.some(a => a.label === 'عمق التفريغ')).toBe(true)
  })

  it('كل خطوة لها معادلة وقيمة', () => {
    for (const step of r.steps) {
      expect(step.formula.length).toBeGreaterThan(0)
      expect(step.value.length).toBeGreaterThan(0)
    }
  })
})

describe('أنواع المنظومات', () => {
  it('المربوطة بالشبكة: بلا بطاريات ولا منظّم شحن', () => {
    const r = calculateSystem(input({ systemType: 'on_grid' }))
    expect(r.battery).toBeNull()
    expect(r.controller).toBeNull()
    expect(r.batteryCapacityKwh).toBe(0)
    expect(r.steps.some(s => s.key.startsWith('battery'))).toBe(false)
  })

  it('المربوطة بالشبكة تحتاج ألواحاً أقل من المستقلة لنفس الاستهلاك', () => {
    const off = calculateSystem(input())
    const on = calculateSystem(input({ systemType: 'on_grid' }))
    expect(on.recommendedPanelWatts).toBeLessThan(off.recommendedPanelWatts)
  })

  it('الهجينة بين الاثنتين', () => {
    const off = calculateSystem(input())
    const hybrid = calculateSystem(input({ systemType: 'hybrid' }))
    const on = calculateSystem(input({ systemType: 'on_grid' }))
    expect(hybrid.recommendedPanelWatts).toBeLessThan(off.recommendedPanelWatts)
    expect(hybrid.recommendedPanelWatts).toBeGreaterThan(on.recommendedPanelWatts)
    expect(hybrid.battery).not.toBeNull()
  })
})

describe('كيمياء البطاريات', () => {
  it('كل كيمياء تستخدم عمق التفريغ وكفاءتها', () => {
    for (const [key, profile] of Object.entries(BATTERY_CHEMISTRIES)) {
      const r = calculateSystem(input({ battery: { chemistry: key as never, autonomyDays: 1 } }))
      expect(r.battery?.depthOfDischarge).toBe(profile.depthOfDischarge)
    }
  })

  it('الرصاص يحتاج سعة أكبر من الليثيوم', () => {
    const li = calculateSystem(input()).batteryCapacityKwh
    const flooded = calculateSystem(input({ battery: { chemistry: 'flooded', autonomyDays: 1 } })).batteryCapacityKwh
    expect(flooded).toBeGreaterThan(li)
  })

  it('الرصاص السائل (كفاءة ٨٠٪) يحتاج ألواحاً أكثر من الليثيوم', () => {
    const li = calculateSystem(input()).recommendedPanelWatts
    const flooded = calculateSystem(input({ battery: { chemistry: 'flooded', autonomyDays: 1 } })).recommendedPanelWatts
    expect(flooded).toBeGreaterThan(li)
  })
})

describe('الإقلاع', () => {
  it('قدرة الإقلاع تظهر في النتيجة وتزيد مع المحرّكات', () => {
    const pump: LoadInput = { id: 'p', name: 'مضخة ري (3 حصان)', watts: 2200, hoursPerDay: 5, quantity: 1 }
    const r = calculateSystem(input({ loads: [pump] }))
    expect(r.surgeLoadW).toBe(2200 * 5)
    expect(r.inverter.surgeW).toBeGreaterThan(r.inverter.continuousW)
  })

  it('يُحذّر عندما يتجاوز الإقلاع ضعف القدرة المستمرة', () => {
    const r = calculateSystem(input({ loads: [{ id: 'p', name: 'مضخة', watts: 1000, hoursPerDay: 2, quantity: 1, surgeFactor: 5 }] }))
    expect(r.warnings.some(w => w.includes('الإقلاع'))).toBe(true)
  })
})

describe('التحذيرات', () => {
  it('بلا أجهزة: تحذير ونتيجة صفرية بلا أخطاء', () => {
    const r = calculateSystem(input({ loads: [] }))
    expect(r.totalDailyWh).toBe(0)
    expect(r.panelCount).toBe(0)
    expect(r.warnings.length).toBeGreaterThan(0)
  })

  it('جهد البطارية أعلى من جهد المنظومة', () => {
    const r = calculateSystem(input({ battery: { chemistry: 'lithium', autonomyDays: 1, unitVoltage: 48, unitAmpHours: 100 } }))
    expect(r.warnings.some(w => w.includes('جهد البطارية'))).toBe(true)
  })

  it('تجاوز عدد السلاسل على التفرّع', () => {
    const big: LoadInput = { id: 'b', name: 'حمل كبير', watts: 3000, hoursPerDay: 10, quantity: 1 }
    const r = calculateSystem(input({
      loads: [big],
      battery: { chemistry: 'agm', autonomyDays: 2, unitVoltage: 12, unitAmpHours: 100, systemVoltage: 12 },
    }))
    expect(r.warnings.some(w => w.includes('التفرّع'))).toBe(true)
  })

  it('PWM مع قدرة عالية', () => {
    const big: LoadInput = { id: 'b', name: 'حمل كبير', watts: 1000, hoursPerDay: 8, quantity: 1 }
    const r = calculateSystem(input({ loads: [big], controllerType: 'pwm' }))
    expect(r.controller?.type).toBe('pwm')
    expect(r.warnings.some(w => w.includes('PWM'))).toBe(true)
  })

  it('عمق تفريغ أعلى من الموصى به', () => {
    const r = calculateSystem(input({ battery: { chemistry: 'agm', autonomyDays: 1, depthOfDischarge: 0.9 } }))
    expect(r.warnings.some(w => w.includes('عمق التفريغ'))).toBe(true)
  })

  it('استقلالية طويلة ببطاريات رصاص', () => {
    const r = calculateSystem(input({ battery: { chemistry: 'agm', autonomyDays: 3 } }))
    expect(r.warnings.some(w => w.includes('استقلالية'))).toBe(true)
  })

  it('منظومة سليمة بلا تحذيرات', () => {
    expect(calculateSystem(input()).warnings).toEqual([])
  })
})

describe('استقرار الحساب', () => {
  it('نفس المدخلات ⇒ نفس النتيجة', () => {
    expect(calculateSystem(input())).toEqual(calculateSystem(input()))
  })

  it('مضاعفة الاستهلاك تضاعف الطاقة والسعة', () => {
    const one = calculateSystem(input())
    const two = calculateSystem(input({ loads: [{ ...simpleLoad, quantity: 4 }] }))
    expect(two.totalDailyWh).toBe(one.totalDailyWh * 2)
    expect(two.batteryCapacityKwh).toBeCloseTo(one.batteryCapacityKwh * 2, 1)
  })

  it('ساعات شمس أكثر ⇒ ألواح أقل', () => {
    const low = calculateSystem(input({ sunHoursPerDay: 3.5 }))
    const high = calculateSystem(input({ sunHoursPerDay: 7 }))
    expect(high.recommendedPanelWatts).toBeLessThan(low.recommendedPanelWatts)
  })

  it('كل الأرقام منتهية (لا NaN ولا Infinity)', () => {
    const r = calculateSystem(input({ sunHoursPerDay: 0, panelWatts: 0 }))
    for (const v of [r.totalDailyWh, r.recommendedPanelWatts, r.panelCount, r.batteryCapacityKwh, r.inverterKva, r.performanceRatio, r.monthlyProductionKwh]) {
      expect(Number.isFinite(v)).toBe(true)
    }
  })
})
