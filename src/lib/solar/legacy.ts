// ======================================================
// توافق الحسابات المحفوظة قبل المرحلة 2
// الصفوف القديمة في saved_calculations تحتوي:
//   input_data  = { appliances, sunHoursPerDay, batteryDays }
//   result_data = { totalDailyWh, recommendedPanelWatts, panelCount,
//                   batteryCapacityKwh, inverterKva }
// الصفوف الجديدة تحتوي مدخلات ونتائج المرحلة 2 كاملة.
// كل دوال العرض تمر من هنا فلا تتعطل الحسابات القديمة.
// ======================================================

import { DEFAULT_LOSSES, DEFAULT_REGION_ID } from './constants'
import type { BatteryChemistry, LoadInput, SolarSystemInput, SystemType } from './types'

/** قدرة اللوح المفترضة في الحسابات القديمة (كانت مثبّتة في الكود) */
export const LEGACY_PANEL_WATTS = 400

/** الشكل القديم لمدخلات الحساب */
export interface LegacyInput {
  appliances?: Array<{ id?: string; name?: string; watts?: number; hoursPerDay?: number; quantity?: number }>
  sunHoursPerDay?: number
  batteryDays?: number
}

/** الشكل المخزَّن: قديم أو جديد */
export type StoredInput = Partial<SolarSystemInput> & LegacyInput & { regionId?: string }

export interface NormalizedStoredInput extends SolarSystemInput {
  regionId: string
  /** هل الصف محفوظ بالشكل القديم؟ */
  isLegacy: boolean
}

function toLoad(raw: NonNullable<LegacyInput['appliances']>[number], index: number): LoadInput {
  return {
    id: raw.id ?? `legacy-${index}`,
    name: typeof raw.name === 'string' ? raw.name : '',
    watts: Number(raw.watts) || 0,
    hoursPerDay: Number(raw.hoursPerDay) || 0,
    quantity: Number(raw.quantity) || 0,
  }
}

/**
 * يوحّد أي صف محفوظ إلى مدخلات المرحلة 2.
 * الصف القديم: منظومة مستقلة، ألواح 400W، بطاريات بعمق تفريغ ٨٠٪
 * (وهو ما كان الكود القديم يفترضه) حتى تبقى أرقامه مفهومة.
 */
export function normalizeStoredInput(stored: StoredInput | null | undefined): NormalizedStoredInput {
  const s = stored ?? {}
  const isLegacy = Array.isArray(s.appliances) && !Array.isArray(s.loads)

  const loads: LoadInput[] = Array.isArray(s.loads)
    ? s.loads
    : Array.isArray(s.appliances)
      ? s.appliances.map(toLoad)
      : []

  const systemType: SystemType = s.systemType ?? 'off_grid'
  const chemistry: BatteryChemistry = s.battery?.chemistry ?? 'lithium'

  return {
    systemType,
    loads,
    sunHoursPerDay: Number(s.sunHoursPerDay) || 5,
    panelWatts: Number(s.panelWatts) || LEGACY_PANEL_WATTS,
    battery: {
      chemistry,
      autonomyDays: Number(s.battery?.autonomyDays ?? s.batteryDays) || 1,
      depthOfDischarge: s.battery?.depthOfDischarge ?? (isLegacy ? 0.8 : undefined),
      unitVoltage: s.battery?.unitVoltage,
      unitAmpHours: s.battery?.unitAmpHours,
      systemVoltage: s.battery?.systemVoltage,
    },
    controllerType: s.controllerType,
    inverterEfficiency: s.inverterEfficiency,
    inverterPowerFactor: s.inverterPowerFactor,
    simultaneityFactor: s.simultaneityFactor,
    batteryShare: s.batteryShare,
    losses: { ...DEFAULT_LOSSES, ...s.losses },
    regionId: s.regionId ?? DEFAULT_REGION_ID,
    isLegacy,
  }
}

/** الحقول الخمسة المشتركة بين النتيجة القديمة والجديدة */
export interface LegacyResultFields {
  totalDailyWh: number
  recommendedPanelWatts: number
  panelCount: number
  batteryCapacityKwh: number
  inverterKva: number
}

/** هل النتيجة المحفوظة من المرحلة 2 (فيها التفاصيل)؟ */
export function isDetailedResult(result: unknown): boolean {
  return Boolean(result && typeof result === 'object' && 'panel' in (result as object) && 'inverter' in (result as object))
}
