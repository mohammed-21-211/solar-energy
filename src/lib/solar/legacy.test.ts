import { describe, it, expect } from 'vitest'
import { calculateSystem } from './engine'
import { isDetailedResult, LEGACY_PANEL_WATTS, normalizeStoredInput } from './legacy'

const legacyRow = {
  appliances: [
    { id: 'a1', name: 'ثلاجة', watts: 150, hoursPerDay: 8, quantity: 1 },
    { id: 'a2', name: 'إضاءة LED (لمبة)', watts: 12, hoursPerDay: 6, quantity: 6 },
  ],
  sunHoursPerDay: 6,
  batteryDays: 2,
}

describe('توافق الحسابات المحفوظة القديمة', () => {
  it('يتعرّف على الشكل القديم ويحوّل appliances إلى loads', () => {
    const n = normalizeStoredInput(legacyRow)
    expect(n.isLegacy).toBe(true)
    expect(n.loads).toHaveLength(2)
    expect(n.loads[0].name).toBe('ثلاجة')
  })

  it('يستخدم ألواح 400W وعمق تفريغ ٨٠٪ كما كان الكود القديم', () => {
    const n = normalizeStoredInput(legacyRow)
    expect(n.panelWatts).toBe(LEGACY_PANEL_WATTS)
    expect(n.battery.depthOfDischarge).toBe(0.8)
    expect(n.battery.autonomyDays).toBe(2)
    expect(n.systemType).toBe('off_grid')
  })

  it('إعادة حساب صف قديم تعمل وتُنتج نفس الاستهلاك اليومي', () => {
    const n = normalizeStoredInput(legacyRow)
    const r = calculateSystem(n)
    // 150×8 + 12×6×6 = 1200 + 432
    expect(r.totalDailyWh).toBe(1632)
    expect(r.panelCount).toBeGreaterThan(0)
    expect(r.battery?.depthOfDischarge).toBe(0.8)
  })

  it('الشكل الجديد يُعاد كما هو', () => {
    const modern = {
      systemType: 'hybrid' as const,
      loads: [{ id: 'l1', name: 'مكيف', watts: 1500, hoursPerDay: 5, quantity: 1 }],
      sunHoursPerDay: 4.3,
      panelWatts: 550,
      battery: { chemistry: 'lithium' as const, autonomyDays: 1 },
      regionId: 'homs',
    }
    const n = normalizeStoredInput(modern)
    expect(n.isLegacy).toBe(false)
    expect(n.systemType).toBe('hybrid')
    expect(n.panelWatts).toBe(550)
    expect(n.regionId).toBe('homs')
    expect(n.battery.depthOfDischarge).toBeUndefined()
  })

  it('صف فارغ أو تالف لا يُسقط التطبيق', () => {
    for (const bad of [null, undefined, {}, { appliances: [] }, { appliances: [{}] }]) {
      const n = normalizeStoredInput(bad as never)
      expect(Array.isArray(n.loads)).toBe(true)
      expect(Number.isFinite(n.sunHoursPerDay)).toBe(true)
      expect(() => calculateSystem(n)).not.toThrow()
    }
  })

  it('يميّز النتيجة القديمة عن المفصّلة', () => {
    const old = { totalDailyWh: 1000, recommendedPanelWatts: 300, panelCount: 1, batteryCapacityKwh: 1.2, inverterKva: 0.3 }
    expect(isDetailedResult(old)).toBe(false)
    expect(isDetailedResult(calculateSystem(normalizeStoredInput(legacyRow)))).toBe(true)
    expect(isDetailedResult(null)).toBe(false)
  })

  it('النتيجة الجديدة تحمل كل حقول النتيجة القديمة', () => {
    const r = calculateSystem(normalizeStoredInput(legacyRow)) as unknown as Record<string, unknown>
    for (const key of ['totalDailyWh', 'recommendedPanelWatts', 'panelCount', 'batteryCapacityKwh', 'inverterKva']) {
      expect(typeof r[key]).toBe('number')
    }
  })
})
