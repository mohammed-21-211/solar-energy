// ======================================================
// أنواع محرك حساب المنظومات الشمسية
// محرك خالص (بدون React وبدون Supabase) — كل المعادلات في هذه المجلّد.
// المراجع في constants.ts وفي docs/SOLAR_ENGINE.md
// ======================================================

/** نوع المنظومة */
export type SystemType =
  | 'off_grid'  // مستقلة تماماً: كل الطاقة تمر بالبطاريات
  | 'hybrid'    // هجينة: شبكة/مولّدة + بطاريات
  | 'on_grid'   // مربوطة بالشبكة بلا بطاريات

/** كيمياء البطارية */
export type BatteryChemistry =
  | 'lithium'  // ليثيوم (LiFePO4)
  | 'agm'      // رصاص AGM
  | 'gel'      // رصاص GEL
  | 'flooded'  // رصاص سائل (تقليدية)

/** نوع منظّم الشحن */
export type ControllerType = 'mppt' | 'pwm'

/** حمل كهربائي واحد */
export interface LoadInput {
  id: string
  name: string
  /** قدرة الجهاز الواحد بالواط */
  watts: number
  /** ساعات التشغيل اليومية (0–24) */
  hoursPerDay: number
  /** العدد */
  quantity: number
  /**
   * مضاعف قدرة الإقلاع (تيار الانطلاق) للجهاز الواحد.
   * 1 = لا إقلاع (أحمال مقاومية/إلكترونية)، 3 = محرّك عادي، 5–6 = مكيّف/مضخة.
   * إن لم يُحدَّد يُفترض 1.
   */
  surgeFactor?: number
}

/** خسائر المنظومة — كسور (0.05 = ٥٪) */
export interface LossSettings {
  /** خسارة الحرارة على الألواح */
  temperature: number
  /** الغبار والتظليل الجزئي */
  soiling: number
  /** الأسلاك وعدم تطابق الألواح */
  wiring: number
  /** تدهور أداء الألواح مع العمر (سنة التصميم) */
  degradation: number
}

/** إعدادات البطاريات */
export interface BatterySettings {
  chemistry: BatteryChemistry
  /** أيام الاستقلالية */
  autonomyDays: number
  /** عمق التفريغ المسموح (كسر). إن لم يُحدَّد تُستخدم قيمة الكيمياء */
  depthOfDischarge?: number
  /** جهد وحدة البطارية (12/24/48) */
  unitVoltage?: number
  /** سعة وحدة البطارية بالأمبير/ساعة */
  unitAmpHours?: number
  /** جهد المنظومة (12/24/48). إن لم يُحدَّد يُشتق من قدرة الألواح */
  systemVoltage?: number
}

/** مدخلات الحساب */
export interface SolarSystemInput {
  systemType: SystemType
  loads: LoadInput[]
  /** ساعات الشمس القياسية اليومية (Peak Sun Hours) لشهر التصميم */
  sunHoursPerDay: number
  /** قدرة اللوح الواحد بالواط — من الكتالوج أو إدخال يدوي */
  panelWatts: number
  battery: BatterySettings
  /** نوع منظّم الشحن (للمنظومات ذات البطاريات) */
  controllerType?: ControllerType
  /** كفاءة الإنفرتر (كسر) */
  inverterEfficiency?: number
  /** معامل قدرة الإنفرتر لتحويل الواط إلى kVA */
  inverterPowerFactor?: number
  /** عامل التزامن: نسبة الأحمال التي تعمل في اللحظة نفسها */
  simultaneityFactor?: number
  /** حصة الطاقة التي تمرّ بالبطاريات (للهجينة). المستقلة = 1، المربوطة = 0 */
  batteryShare?: number
  /** الخسائر — إن لم تُحدَّد تُستخدم الافتراضية */
  losses?: Partial<LossSettings>
}

/** بند في قائمة الافتراضات المعروضة للعميل */
export interface Assumption {
  label: string
  value: string
  /** مرجع المعادلة أو القيمة */
  source?: string
}

/** خطوة في عرض المنهجية */
export interface MethodStep {
  key: string
  label: string
  /** المعادلة بصيغة نصية مقروءة */
  formula: string
  /** الناتج منسّقاً */
  value: string
}

export interface PanelResult {
  /** قدرة اللوح الواحد المستخدمة في الحساب */
  unitWatts: number
  /** عدد الألواح (أعلى عدد صحيح) */
  count: number
  /** القدرة المطلوبة نظرياً قبل التقريب */
  requiredWatts: number
  /** القدرة الفعلية بعد التقريب = count × unitWatts */
  installedWatts: number
  /** مساحة تقديرية للتركيب بالمتر المربع */
  areaM2: number
}

export interface BatteryResult {
  chemistry: BatteryChemistry
  depthOfDischarge: number
  autonomyDays: number
  /** الطاقة المطلوب سحبها من البنك فعلياً (kWh) */
  usableKwh: number
  /** السعة الإجمالية الاسمية للبنك (kWh) */
  nominalKwh: number
  /** جهد المنظومة */
  systemVoltage: number
  /** السعة بالأمبير/ساعة على جهد المنظومة */
  ampHours: number
  unitVoltage: number
  unitAmpHours: number
  /** عدد البطاريات على التسلسل لبلوغ جهد المنظومة */
  seriesCount: number
  /** عدد السلاسل على التفرّع */
  parallelCount: number
  totalUnits: number
}

export interface InverterResult {
  /** الحمل اللحظي المتوقع بعد عامل التزامن (واط) */
  simultaneousLoadW: number
  /** القدرة المستمرة المطلوبة بعد هامش الأمان (واط) */
  continuousW: number
  /** قدرة الإقلاع المطلوبة (واط) */
  surgeW: number
  powerFactor: number
  /** الحجم بالكيلو فولت أمبير */
  kva: number
}

export interface ControllerResult {
  type: ControllerType
  /** تيار الخرج المتوقع (أمبير) */
  currentA: number
  /** التيار الموصى به بعد هامش ٢٥٪ (أمبير) */
  recommendedA: number
}

export interface SolarSystemResult {
  // --- حقول متوافقة مع الحسابات المحفوظة قبل المرحلة 2 ---
  /** إجمالي الاستهلاك اليومي (Wh) */
  totalDailyWh: number
  /** إجمالي قدرة الألواح الموصى بها (W) */
  recommendedPanelWatts: number
  /** عدد الألواح */
  panelCount: number
  /** سعة البطاريات الاسمية (kWh) — صفر للمنظومة المربوطة بالشبكة */
  batteryCapacityKwh: number
  /** حجم الإنفرتر (kVA) */
  inverterKva: number

  // --- تفاصيل المرحلة 2 ---
  systemType: SystemType
  dailyKwh: number
  /** مجموع قدرة كل الأحمال لو عملت معاً (W) */
  connectedLoadW: number
  /** أعلى قدرة إقلاع متوقعة (W) */
  surgeLoadW: number
  /** نسبة الأداء الكلية للمنظومة (Performance Ratio) */
  performanceRatio: number
  /** الطاقة التي يجب أن تولّدها الألواح يومياً (Wh) */
  pvEnergyRequiredWh: number
  /** إنتاج تقديري شهري من القدرة المركّبة (kWh) */
  monthlyProductionKwh: number
  panel: PanelResult
  battery: BatteryResult | null
  inverter: InverterResult
  controller: ControllerResult | null
  /** تحذيرات هندسية بالعربية */
  warnings: string[]
  assumptions: Assumption[]
  steps: MethodStep[]
}
