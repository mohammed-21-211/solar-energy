// ======================================================
// تحديد مقاسات المنظومة: الألواح، البطاريات، الإنفرتر، منظّم الشحن
// كل الدوال خالصة وقابلة للاختبار منفردة.
// ======================================================

import {
  BATTERY_CHEMISTRIES,
  CONTROLLER_EFFICIENCY,
  CONTROLLER_SAFETY_MARGIN,
  DAYS_PER_MONTH,
  DEFAULT_LOSSES,
  INVERTER_SAFETY_MARGIN,
  PANEL_AREA_PER_WATT,
  systemVoltageFor,
} from './constants'
import type {
  BatteryChemistry,
  BatteryResult,
  ControllerResult,
  ControllerType,
  InverterResult,
  LossSettings,
  PanelResult,
} from './types'

/** تقريب لأقرب عدد خانات عشرية (يتجنّب أخطاء الفاصلة العائمة) */
export function round(value: number, digits = 2): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

/** معامل الخسائر على الألواح: حاصل ضرب (1 − كل خسارة) */
export function arrayDerateFactor(losses?: Partial<LossSettings>): number {
  const l: LossSettings = { ...DEFAULT_LOSSES, ...losses }
  return (1 - l.temperature) * (1 - l.soiling) * (1 - l.wiring) * (1 - l.degradation)
}

/**
 * الطاقة التي يجب أن تولّدها الألواح يومياً (Wh) من استهلاك التيار المتردد.
 * المسار: الألواح → منظّم الشحن → (بطاريات لحصة batteryShare) → إنفرتر → الحمل.
 * لذلك نقسم على كفاءة كل حلقة في المسار.
 */
export function pvEnergyRequiredWh(params: {
  dailyAcWh: number
  inverterEfficiency: number
  controllerEfficiency: number
  batteryShare: number
  batteryRoundTrip: number
}): number {
  const { dailyAcWh, inverterEfficiency, controllerEfficiency, batteryShare, batteryRoundTrip } = params
  if (dailyAcWh <= 0) return 0
  const dcEnergy = dailyAcWh / inverterEfficiency
  const share = Math.min(1, Math.max(0, batteryShare))
  const throughBattery = (dcEnergy * share) / batteryRoundTrip
  const direct = dcEnergy * (1 - share)
  return (throughBattery + direct) / controllerEfficiency
}

/** قدرة الألواح وعددها */
export function sizePanels(params: {
  pvEnergyWh: number
  sunHoursPerDay: number
  panelWatts: number
  losses?: Partial<LossSettings>
}): PanelResult {
  const { pvEnergyWh, sunHoursPerDay, panelWatts, losses } = params
  const derate = arrayDerateFactor(losses)
  const requiredWatts = sunHoursPerDay > 0 ? pvEnergyWh / (sunHoursPerDay * derate) : 0
  const count = requiredWatts > 0 ? Math.ceil(requiredWatts / panelWatts) : 0
  const installedWatts = count * panelWatts
  return {
    unitWatts: panelWatts,
    count,
    requiredWatts: Math.ceil(requiredWatts),
    installedWatts,
    areaM2: round(installedWatts * PANEL_AREA_PER_WATT, 1),
  }
}

/** الإنتاج التقديري الشهري (kWh) من القدرة المركّبة */
export function monthlyProductionKwh(params: {
  installedWatts: number
  sunHoursPerDay: number
  losses?: Partial<LossSettings>
}): number {
  const { installedWatts, sunHoursPerDay, losses } = params
  const daily = (installedWatts * sunHoursPerDay * arrayDerateFactor(losses)) / 1000
  return round(daily * DAYS_PER_MONTH, 1)
}

/** بنك البطاريات */
export function sizeBattery(params: {
  dailyAcWh: number
  autonomyDays: number
  chemistry: BatteryChemistry
  inverterEfficiency: number
  depthOfDischarge?: number
  unitVoltage?: number
  unitAmpHours?: number
  systemVoltage?: number
  arrayWatts: number
}): BatteryResult {
  const profile = BATTERY_CHEMISTRIES[params.chemistry]
  const dod = clampFraction(params.depthOfDischarge ?? profile.depthOfDischarge)
  const systemVoltage = params.systemVoltage ?? systemVoltageFor(params.arrayWatts)
  // وحدة البطارية لا يمكن أن يتجاوز جهدها جهد المنظومة: البطاريات الشائعة
  // تأتي بـ 12/24/48 فولت، فنختار الأعلى الذي لا يتجاوز جهد المنظومة.
  const unitVoltage = params.unitVoltage ?? Math.min(profile.unitVoltage, systemVoltage)
  const unitAmpHours = params.unitAmpHours ?? profile.unitAmpHours

  // الطاقة التي يجب سحبها من البنك على طرف التيار المستمر
  const usableWh = (params.dailyAcWh * params.autonomyDays) / params.inverterEfficiency
  // السعة الاسمية = الطاقة المستخدمة ÷ عمق التفريغ المسموح
  const nominalWh = dod > 0 ? usableWh / dod : 0
  const ampHours = systemVoltage > 0 ? Math.ceil(nominalWh / systemVoltage) : 0

  const seriesCount = Math.max(1, Math.round(systemVoltage / unitVoltage))
  const unitWh = unitVoltage * unitAmpHours
  const stringWh = unitWh * seriesCount
  const parallelCount = stringWh > 0 && nominalWh > 0 ? Math.ceil(nominalWh / stringWh) : 0

  return {
    chemistry: params.chemistry,
    depthOfDischarge: dod,
    autonomyDays: params.autonomyDays,
    usableKwh: round(usableWh / 1000, 2),
    nominalKwh: round(nominalWh / 1000, 2),
    systemVoltage,
    ampHours,
    unitVoltage,
    unitAmpHours,
    seriesCount,
    parallelCount,
    totalUnits: seriesCount * parallelCount,
  }
}

/** الإنفرتر */
export function sizeInverter(params: {
  simultaneousLoadW: number
  surgeLoadW: number
  powerFactor: number
}): InverterResult {
  const continuousW = Math.ceil(params.simultaneousLoadW * INVERTER_SAFETY_MARGIN)
  const pf = params.powerFactor > 0 ? params.powerFactor : 1
  return {
    simultaneousLoadW: Math.round(params.simultaneousLoadW),
    continuousW,
    surgeW: Math.ceil(params.surgeLoadW),
    powerFactor: pf,
    kva: round(continuousW / pf / 1000, 1),
  }
}

/** منظّم الشحن (للمنظومات ذات البطاريات) */
export function sizeController(params: {
  installedWatts: number
  systemVoltage: number
  type: ControllerType
}): ControllerResult {
  const currentA = params.systemVoltage > 0 ? params.installedWatts / params.systemVoltage : 0
  return {
    type: params.type,
    currentA: round(currentA, 1),
    recommendedA: Math.ceil(currentA * CONTROLLER_SAFETY_MARGIN),
  }
}

export function controllerEfficiency(type: ControllerType | undefined, hasBattery: boolean): number {
  if (!hasBattery) return 1
  return CONTROLLER_EFFICIENCY[type ?? 'mppt']
}

export function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}
