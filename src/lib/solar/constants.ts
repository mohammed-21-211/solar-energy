// ======================================================
// ثوابت محرك الحساب ومراجعها
// كل قيمة هنا قابلة للتعديل من المدخلات؛ هذه القيم الافتراضية فقط.
// المراجع:
// [1] NREL PVWatts v8 — خسائر المنظومة الافتراضية (حرارة، غبار، أسلاك، عدم تطابق).
// [2] IEC 61724-1 — تعريف نسبة الأداء (Performance Ratio).
// [3] أدلة الشركات المصنّعة: Victron Energy «Wiring Unlimited» و«Energy Storage»
//     لعمق التفريغ وكفاءة الشحن حسب الكيمياء.
// [4] IEEE Std 1013 — تحديد سعة بنك البطاريات في المنظومات الشمسية المستقلة.
// [5] NASA SSE / Global Solar Atlas — ساعات الشمس القياسية للمحافظات السورية.
// [6] NEC 690.8 — هامش ٢٥٪ على تيار منظّم الشحن.
// ======================================================

import type { BatteryChemistry, ControllerType, LossSettings, SystemType } from './types'

/** خسائر المنظومة الافتراضية — كسور [1] */
export const DEFAULT_LOSSES: LossSettings = {
  /** مناخ سوري حار: فقد ≈١٠٪ عند متوسط حرارة خلية مرتفع صيفاً */
  temperature: 0.10,
  /** غبار وتراب (المنطقة جافة ومغبرة — أعلى من افتراض PVWatts 2٪) */
  soiling: 0.05,
  /** أسلاك + عدم تطابق الألواح */
  wiring: 0.03,
  /** تدهور الألواح: تصميم على السنة العاشرة بمعدل ٠٫٥٪ سنوياً */
  degradation: 0.05,
}

/** كفاءة منظّم الشحن حسب نوعه [3] */
export const CONTROLLER_EFFICIENCY: Record<ControllerType, number> = {
  mppt: 0.97,
  pwm: 0.80,
}

/** كفاءة الإنفرتر الافتراضية (إنفرتر موجة جيبية نقية بحمل جزئي) */
export const DEFAULT_INVERTER_EFFICIENCY = 0.92

/** معامل قدرة الإنفرتر: الواط ÷ معامل القدرة = فولت أمبير */
export const DEFAULT_POWER_FACTOR = 0.8

/** هامش أمان على القدرة المستمرة للإنفرتر */
export const INVERTER_SAFETY_MARGIN = 1.25

/**
 * عامل التزامن الافتراضي: نسبة الأحمال التي تعمل في اللحظة نفسها.
 * المنازل لا تشغّل كل أجهزتها معاً؛ القيمة محافظة (٧٠٪).
 */
export const DEFAULT_SIMULTANEITY_FACTOR = 0.7

/** هامش أمان على تيار منظّم الشحن [6] */
export const CONTROLLER_SAFETY_MARGIN = 1.25

/** خصائص كل كيمياء بطارية [3] */
export interface ChemistryProfile {
  label: string
  /** عمق التفريغ الموصى به للعمر الطويل */
  depthOfDischarge: number
  /** كفاءة الشحن/التفريغ الكلية (round-trip) */
  roundTripEfficiency: number
  /** جهد الوحدة الشائع في السوق */
  unitVoltage: number
  /** سعة الوحدة الشائعة (Ah) */
  unitAmpHours: number
  /** أقصى عدد سلاسل على التفرّع قبل مشاكل توزيع التيار */
  maxParallelStrings: number
  /** عمر تقديري بالدورات عند عمق التفريغ أعلاه */
  cycleLife: number
}

export const BATTERY_CHEMISTRIES: Record<BatteryChemistry, ChemistryProfile> = {
  lithium: {
    label: 'ليثيوم (LiFePO4)',
    depthOfDischarge: 0.9,
    roundTripEfficiency: 0.95,
    unitVoltage: 48,
    unitAmpHours: 100,
    maxParallelStrings: 8,
    cycleLife: 4000,
  },
  agm: {
    label: 'رصاص AGM',
    depthOfDischarge: 0.5,
    roundTripEfficiency: 0.85,
    unitVoltage: 12,
    unitAmpHours: 200,
    maxParallelStrings: 4,
    cycleLife: 600,
  },
  gel: {
    label: 'رصاص GEL',
    depthOfDischarge: 0.5,
    roundTripEfficiency: 0.85,
    unitVoltage: 12,
    unitAmpHours: 200,
    maxParallelStrings: 4,
    cycleLife: 750,
  },
  flooded: {
    label: 'رصاص سائل (تقليدية)',
    depthOfDischarge: 0.5,
    roundTripEfficiency: 0.80,
    unitVoltage: 12,
    unitAmpHours: 150,
    maxParallelStrings: 4,
    cycleLife: 400,
  },
}

export const SYSTEM_TYPES: Record<SystemType, { label: string; description: string; hasBattery: boolean }> = {
  off_grid: {
    label: 'مستقلة (Off-Grid)',
    description: 'لا تعتمد على الشبكة؛ كل الطاقة تُخزَّن في البطاريات.',
    hasBattery: true,
  },
  hybrid: {
    label: 'هجينة (Hybrid)',
    description: 'شبكة أو مولّدة مع بطاريات — جزء من الطاقة يُستهلك نهاراً مباشرة.',
    hasBattery: true,
  },
  on_grid: {
    label: 'مربوطة بالشبكة (On-Grid)',
    description: 'بلا بطاريات؛ الفائض يُصرَّف على الشبكة والنقص منها.',
    hasBattery: false,
  },
}

/** حصة الطاقة التي تمر بالبطاريات حسب نوع المنظومة */
export const BATTERY_SHARE: Record<SystemType, number> = {
  off_grid: 1,
  hybrid: 0.5,
  on_grid: 0,
}

/** حدود المدخلات المقبولة */
export const LIMITS = {
  hoursPerDay: { min: 0, max: 24 },
  quantity: { min: 1, max: 999 },
  watts: { min: 1, max: 100_000 },
  sunHours: { min: 2, max: 9 },
  autonomyDays: { min: 0.5, max: 7 },
  panelWatts: { min: 50, max: 1000 },
  surgeFactor: { min: 1, max: 10 },
} as const

/** مساحة اللوح لكل واط (م²/واط) — ألواح أحادية البلورة بكفاءة ≈٢٠٫٥٪ */
export const PANEL_AREA_PER_WATT = 0.0049

/** أيام الشهر المستخدمة في تقدير الإنتاج الشهري */
export const DAYS_PER_MONTH = 30

/**
 * ساعات الشمس القياسية اليومية (kWh/m²/يوم) للمحافظات السورية [5].
 * `design` = متوسط شهر التصميم (كانون الأول، أسوأ شهر) ويُستخدم افتراضياً
 * للمنظومات المستقلة. `annual` = المتوسط السنوي.
 */
export interface Region {
  id: string
  label: string
  design: number
  annual: number
}

export const SYRIAN_REGIONS: Region[] = [
  { id: 'damascus', label: 'دمشق وريفها', design: 4.3, annual: 5.6 },
  { id: 'aleppo', label: 'حلب', design: 3.6, annual: 5.1 },
  { id: 'homs', label: 'حمص', design: 3.9, annual: 5.4 },
  { id: 'hama', label: 'حماة', design: 3.8, annual: 5.3 },
  { id: 'latakia', label: 'اللاذقية', design: 3.4, annual: 5.0 },
  { id: 'tartus', label: 'طرطوس', design: 3.5, annual: 5.0 },
  { id: 'idlib', label: 'إدلب', design: 3.5, annual: 5.0 },
  { id: 'daraa', label: 'درعا', design: 4.4, annual: 5.7 },
  { id: 'sweida', label: 'السويداء', design: 4.4, annual: 5.8 },
  { id: 'quneitra', label: 'القنيطرة', design: 4.3, annual: 5.6 },
  { id: 'deir_ezzor', label: 'دير الزور', design: 4.0, annual: 5.6 },
  { id: 'raqqa', label: 'الرقة', design: 3.8, annual: 5.4 },
  { id: 'hasakah', label: 'الحسكة', design: 3.6, annual: 5.2 },
  { id: 'palmyra', label: 'تدمر والبادية', design: 4.2, annual: 5.8 },
]

export const DEFAULT_REGION_ID = 'damascus'

export function findRegion(id: string | undefined): Region | undefined {
  return SYRIAN_REGIONS.find(r => r.id === id)
}

/** جهود المنظومة الشائعة */
export const SYSTEM_VOLTAGES = [12, 24, 48] as const

/**
 * اختيار جهد المنظومة من قدرة الألواح المركّبة.
 * القاعدة العملية: 12V حتى ١٢٠٠W، 24V حتى ٣٠٠٠W، وما فوقها 48V
 * (لتبقى تيارات الأسلاك ومنظّم الشحن في حدود معقولة).
 */
export function systemVoltageFor(arrayWatts: number): number {
  if (arrayWatts <= 1200) return 12
  if (arrayWatts <= 3000) return 24
  return 48
}
