import { describe, it, expect } from 'vitest'
import {
  arrayDerateFactor,
  clampFraction,
  controllerEfficiency,
  monthlyProductionKwh,
  pvEnergyRequiredWh,
  round,
  sizeBattery,
  sizeController,
  sizeInverter,
  sizePanels,
} from './sizing'
import { DEFAULT_LOSSES, systemVoltageFor } from './constants'

describe('معامل الخسائر', () => {
  it('حاصل ضرب (1 − كل خسارة)', () => {
    const expected = (1 - 0.10) * (1 - 0.05) * (1 - 0.03) * (1 - 0.05)
    expect(arrayDerateFactor()).toBeCloseTo(expected, 6)
    expect(arrayDerateFactor(DEFAULT_LOSSES)).toBeCloseTo(expected, 6)
  })

  it('خسائر صفرية ⇒ معامل 1', () => {
    expect(arrayDerateFactor({ temperature: 0, soiling: 0, wiring: 0, degradation: 0 })).toBe(1)
  })

  it('خسارة واحدة فقط تُطبّق', () => {
    expect(arrayDerateFactor({ temperature: 0.2, soiling: 0, wiring: 0, degradation: 0 })).toBeCloseTo(0.8, 6)
  })
})

describe('الطاقة المطلوبة من الألواح', () => {
  const base = { dailyAcWh: 1000, inverterEfficiency: 0.92, controllerEfficiency: 0.97, batteryRoundTrip: 0.95 }

  it('كل الطاقة عبر البطاريات (مستقلة)', () => {
    const wh = pvEnergyRequiredWh({ ...base, batteryShare: 1 })
    expect(wh).toBeCloseTo(1000 / 0.92 / 0.95 / 0.97, 4)
  })

  it('بلا بطاريات (مربوطة بالشبكة): الإنفرتر فقط', () => {
    const wh = pvEnergyRequiredWh({ ...base, batteryShare: 0, controllerEfficiency: 1 })
    expect(wh).toBeCloseTo(1000 / 0.92, 4)
  })

  it('هجينة: نصف الطاقة عبر البطاريات', () => {
    const wh = pvEnergyRequiredWh({ ...base, batteryShare: 0.5 })
    const dc = 1000 / 0.92
    expect(wh).toBeCloseTo((dc * 0.5 / 0.95 + dc * 0.5) / 0.97, 4)
  })

  it('الطاقة أكبر دائماً مع مرور أكبر عبر البطاريات', () => {
    expect(pvEnergyRequiredWh({ ...base, batteryShare: 1 })).toBeGreaterThan(pvEnergyRequiredWh({ ...base, batteryShare: 0.3 }))
  })

  it('استهلاك صفر ⇒ صفر', () => {
    expect(pvEnergyRequiredWh({ ...base, dailyAcWh: 0, batteryShare: 1 })).toBe(0)
  })
})

describe('الألواح', () => {
  it('القدرة = الطاقة ÷ (ساعات الشمس × معامل الخسائر)، والعدد يُقرّب للأعلى', () => {
    const panel = sizePanels({ pvEnergyWh: 1179.55, sunHoursPerDay: 5, panelWatts: 550 })
    expect(panel.requiredWatts).toBe(300)
    expect(panel.count).toBe(1)
    expect(panel.installedWatts).toBe(550)
  })

  it('التقريب للأعلى حتى لو الزيادة واط واحد', () => {
    const panel = sizePanels({
      pvEnergyWh: 550 * 5 + 1, sunHoursPerDay: 5, panelWatts: 550,
      losses: { temperature: 0, soiling: 0, wiring: 0, degradation: 0 },
    })
    expect(panel.count).toBe(2)
  })

  it('المساحة التقديرية تتبع القدرة المركّبة', () => {
    const panel = sizePanels({ pvEnergyWh: 10000, sunHoursPerDay: 5, panelWatts: 500 })
    expect(panel.areaM2).toBeCloseTo(round(panel.installedWatts * 0.0049, 1), 2)
  })

  it('ساعات شمس صفر لا تُنتج قسمة على صفر', () => {
    const panel = sizePanels({ pvEnergyWh: 1000, sunHoursPerDay: 0, panelWatts: 400 })
    expect(panel.count).toBe(0)
    expect(panel.requiredWatts).toBe(0)
  })
})

describe('الإنتاج الشهري', () => {
  it('القدرة × ساعات الشمس × الخسائر × 30', () => {
    const kwh = monthlyProductionKwh({ installedWatts: 1000, sunHoursPerDay: 5 })
    expect(kwh).toBeCloseTo(round((1000 * 5 * arrayDerateFactor()) / 1000 * 30, 1), 2)
  })
})

describe('البطاريات', () => {
  const base = { dailyAcWh: 1000, autonomyDays: 1, inverterEfficiency: 0.92, arrayWatts: 550 }

  it('السعة الاسمية = الطاقة المسحوبة ÷ عمق التفريغ', () => {
    const b = sizeBattery({ ...base, chemistry: 'lithium', unitVoltage: 12, unitAmpHours: 100 })
    expect(b.usableKwh).toBeCloseTo(1.09, 2)
    expect(b.nominalKwh).toBeCloseTo(1.21, 2)
    expect(b.depthOfDischarge).toBe(0.9)
  })

  it('بطاريات الرصاص تحتاج ضعف سعة الليثيوم تقريباً (عمق تفريغ ٥٠٪)', () => {
    const li = sizeBattery({ ...base, chemistry: 'lithium' })
    const agm = sizeBattery({ ...base, chemistry: 'agm' })
    expect(agm.depthOfDischarge).toBe(0.5)
    expect(agm.nominalKwh / li.nominalKwh).toBeCloseTo(0.9 / 0.5, 1)
  })

  it('أيام الاستقلالية تضاعف السعة خطّياً', () => {
    const one = sizeBattery({ ...base, chemistry: 'gel' })
    const three = sizeBattery({ ...base, autonomyDays: 3, chemistry: 'gel' })
    expect(three.nominalKwh).toBeCloseTo(one.nominalKwh * 3, 1)
  })

  it('الأمبير/ساعة = السعة ÷ جهد المنظومة', () => {
    const b = sizeBattery({ ...base, chemistry: 'lithium', systemVoltage: 48 })
    expect(b.ampHours).toBe(Math.ceil((b.nominalKwh * 1000) / 48))
  })

  it('التسلسل والتفرّع يغطيان السعة المطلوبة', () => {
    const b = sizeBattery({
      dailyAcWh: 10000, autonomyDays: 2, inverterEfficiency: 0.92,
      chemistry: 'agm', arrayWatts: 6000, unitVoltage: 12, unitAmpHours: 200,
    })
    expect(b.systemVoltage).toBe(48)
    expect(b.seriesCount).toBe(4)
    const bankWh = b.totalUnits * b.unitVoltage * b.unitAmpHours
    expect(bankWh).toBeGreaterThanOrEqual(b.nominalKwh * 1000)
  })

  it('جهد وحدة البطارية لا يتجاوز جهد المنظومة', () => {
    // ليثيوم وحدته الشائعة 48V، لكن منظومة صغيرة جهدها 12V
    const small = sizeBattery({ ...base, chemistry: 'lithium', arrayWatts: 1100 })
    expect(small.systemVoltage).toBe(12)
    expect(small.unitVoltage).toBe(12)
    const big = sizeBattery({ ...base, chemistry: 'lithium', arrayWatts: 6000 })
    expect(big.unitVoltage).toBe(48)
  })

  it('جهد وحدة محدّد صراحةً يُحترم كما أُدخل', () => {
    const b = sizeBattery({ ...base, chemistry: 'lithium', arrayWatts: 1100, unitVoltage: 48 })
    expect(b.unitVoltage).toBe(48)
  })

  it('عمق تفريغ مخصّص يُستخدم كما هو', () => {
    const b = sizeBattery({ ...base, chemistry: 'agm', depthOfDischarge: 0.8 })
    expect(b.depthOfDischarge).toBe(0.8)
    expect(b.nominalKwh).toBeCloseTo(b.usableKwh / 0.8, 2)
  })

  it('جهد المنظومة يُشتق من قدرة الألواح', () => {
    expect(systemVoltageFor(900)).toBe(12)
    expect(systemVoltageFor(2500)).toBe(24)
    expect(systemVoltageFor(5000)).toBe(48)
    expect(sizeBattery({ ...base, chemistry: 'lithium', arrayWatts: 5000 }).systemVoltage).toBe(48)
  })
})

describe('الإنفرتر', () => {
  it('القدرة المستمرة = الحمل اللحظي × 1.25', () => {
    const inv = sizeInverter({ simultaneousLoadW: 140, surgeLoadW: 140, powerFactor: 0.8 })
    expect(inv.continuousW).toBe(175)
    expect(inv.kva).toBe(0.2)
  })

  it('kVA = الواط ÷ معامل القدرة', () => {
    const inv = sizeInverter({ simultaneousLoadW: 4000, surgeLoadW: 8000, powerFactor: 0.8 })
    expect(inv.continuousW).toBe(5000)
    expect(inv.kva).toBe(6.3)
    expect(inv.surgeW).toBe(8000)
  })

  it('معامل قدرة 1 ⇒ kVA = kW', () => {
    expect(sizeInverter({ simultaneousLoadW: 800, surgeLoadW: 800, powerFactor: 1 }).kva).toBe(1)
  })
})

describe('منظّم الشحن', () => {
  it('التيار = القدرة ÷ الجهد، والموصى به بهامش ٢٥٪', () => {
    const c = sizeController({ installedWatts: 2400, systemVoltage: 48, type: 'mppt' })
    expect(c.currentA).toBe(50)
    expect(c.recommendedA).toBe(63)
  })

  it('كفاءة المنظّم: MPPT أعلى من PWM، وبلا بطاريات = 1', () => {
    expect(controllerEfficiency('mppt', true)).toBe(0.97)
    expect(controllerEfficiency('pwm', true)).toBe(0.8)
    expect(controllerEfficiency('pwm', false)).toBe(1)
    expect(controllerEfficiency(undefined, true)).toBe(0.97)
  })
})

describe('دوال مساعدة', () => {
  it('round يتجنّب أخطاء الفاصلة العائمة', () => {
    expect(round(0.1 + 0.2, 2)).toBe(0.3)
    expect(round(1.005, 2)).toBe(1)
  })

  it('clampFraction يحصر بين 0 و1', () => {
    expect(clampFraction(-1)).toBe(0)
    expect(clampFraction(2)).toBe(1)
    expect(clampFraction(Number.NaN)).toBe(0)
    expect(clampFraction(0.42)).toBe(0.42)
  })
})
