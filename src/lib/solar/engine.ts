// ======================================================
// محرك الحساب — يجمع الخطوات ويبني النتيجة والمنهجية والتحذيرات
// ======================================================

import { formatNumber, formatPercent, formatUnit } from '../format'
import {
  BATTERY_CHEMISTRIES,
  BATTERY_SHARE,
  DEFAULT_INVERTER_EFFICIENCY,
  DEFAULT_LOSSES,
  DEFAULT_POWER_FACTOR,
  DEFAULT_SIMULTANEITY_FACTOR,
  INVERTER_SAFETY_MARGIN,
  SYSTEM_TYPES,
} from './constants'
import { connectedLoadW, dailyEnergyWh, isUsableLoad, simultaneousLoadW, surgeLoadW } from './energy'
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
import type { Assumption, MethodStep, SolarSystemInput, SolarSystemResult } from './types'

/** المدخلات بعد تعبئة الافتراضات */
function withDefaults(input: SolarSystemInput) {
  const hasBattery = SYSTEM_TYPES[input.systemType].hasBattery
  const losses = { ...DEFAULT_LOSSES, ...input.losses }
  return {
    loads: input.loads.filter(isUsableLoad),
    systemType: input.systemType,
    hasBattery,
    sunHoursPerDay: input.sunHoursPerDay,
    panelWatts: input.panelWatts,
    losses,
    inverterEfficiency: input.inverterEfficiency ?? DEFAULT_INVERTER_EFFICIENCY,
    powerFactor: input.inverterPowerFactor ?? DEFAULT_POWER_FACTOR,
    simultaneityFactor: input.simultaneityFactor ?? DEFAULT_SIMULTANEITY_FACTOR,
    controllerType: input.controllerType ?? 'mppt' as const,
    batteryShare: hasBattery
      ? clampFraction(input.batteryShare ?? BATTERY_SHARE[input.systemType])
      : 0,
    battery: input.battery,
  }
}

/** صيغة الجمع العربية للعدّ: بطارية / بطاريتان / بطاريات */
function countLabel(n: number, singular: string, dual: string, plural: string): string {
  if (n === 1) return singular
  if (n === 2) return dual
  if (n >= 3 && n <= 10) return plural
  return singular
}

export function calculateSystem(input: SolarSystemInput): SolarSystemResult {
  const cfg = withDefaults(input)
  const chemistry = BATTERY_CHEMISTRIES[cfg.battery.chemistry]
  const warnings: string[] = []

  // ① الطاقة والأحمال
  const totalDailyWh = dailyEnergyWh(cfg.loads)
  const connected = connectedLoadW(cfg.loads)
  const simultaneous = simultaneousLoadW(cfg.loads, cfg.simultaneityFactor)
  const surge = surgeLoadW(cfg.loads, cfg.simultaneityFactor)

  // ② الطاقة المطلوبة من الألواح بعد كفاءات المسار
  const ctrlEff = controllerEfficiency(cfg.controllerType, cfg.hasBattery)
  const pvWh = pvEnergyRequiredWh({
    dailyAcWh: totalDailyWh,
    inverterEfficiency: cfg.inverterEfficiency,
    controllerEfficiency: ctrlEff,
    batteryShare: cfg.batteryShare,
    batteryRoundTrip: chemistry.roundTripEfficiency,
  })

  // ③ الألواح
  const panel = sizePanels({
    pvEnergyWh: pvWh,
    sunHoursPerDay: cfg.sunHoursPerDay,
    panelWatts: cfg.panelWatts,
    losses: cfg.losses,
  })

  // ④ البطاريات
  const battery = cfg.hasBattery
    ? sizeBattery({
        dailyAcWh: totalDailyWh,
        autonomyDays: cfg.battery.autonomyDays,
        chemistry: cfg.battery.chemistry,
        inverterEfficiency: cfg.inverterEfficiency,
        depthOfDischarge: cfg.battery.depthOfDischarge,
        unitVoltage: cfg.battery.unitVoltage,
        unitAmpHours: cfg.battery.unitAmpHours,
        systemVoltage: cfg.battery.systemVoltage,
        arrayWatts: panel.installedWatts,
      })
    : null

  // ⑤ الإنفرتر
  const inverter = sizeInverter({
    simultaneousLoadW: simultaneous,
    surgeLoadW: surge,
    powerFactor: cfg.powerFactor,
  })

  // ⑥ منظّم الشحن
  const controller = battery
    ? sizeController({
        installedWatts: panel.installedWatts,
        systemVoltage: battery.systemVoltage,
        type: cfg.controllerType,
      })
    : null

  // ⑦ نسبة الأداء (PR): الطاقة المفيدة ÷ الطاقة النظرية للقدرة المطلوبة.
  // تُحسب على القدرة المطلوبة لا المركّبة، كي لا يخفضها تقريب عدد الألواح للأعلى.
  const theoretical = panel.requiredWatts * cfg.sunHoursPerDay
  const performanceRatio = theoretical > 0 ? round(totalDailyWh / theoretical, 3) : 0

  // ⑧ التحذيرات الهندسية
  if (cfg.loads.length === 0) {
    warnings.push('لم تُدخل أي جهاز بقدرة وعدد صحيحين، فلا يمكن تحديد المنظومة.')
  }
  if (battery && battery.parallelCount > chemistry.maxParallelStrings) {
    warnings.push(
      `عدد سلاسل البطاريات على التفرّع (${formatNumber(battery.parallelCount, 0)}) يتجاوز الحد الموصى به ` +
        `(${formatNumber(chemistry.maxParallelStrings, 0)}) لـ${chemistry.label}. استخدم بطاريات بسعة أكبر أو جهد منظومة أعلى.`,
    )
  }
  if (battery && battery.unitVoltage > battery.systemVoltage) {
    warnings.push('جهد البطارية الواحدة أعلى من جهد المنظومة المحدّد — راجع جهد المنظومة.')
  }
  if (inverter.surgeW > inverter.continuousW * 2) {
    warnings.push(
      'قدرة الإقلاع المطلوبة تتجاوز ضعف القدرة المستمرة؛ اختر إنفرتراً بقدرة إقلاع عالية أو أضف مُشغّلاً ناعماً (Soft Starter) للمحرّكات.',
    )
  }
  if (cfg.controllerType === 'pwm' && panel.installedWatts > 1000) {
    warnings.push('منظّم PWM يهدر نحو ٢٠٪ من الطاقة؛ عند هذه القدرة يُنصح بمنظّم MPPT.')
  }
  if (cfg.battery.depthOfDischarge !== undefined && cfg.battery.depthOfDischarge > chemistry.depthOfDischarge) {
    warnings.push(
      `عمق التفريغ المحدّد أعلى من الموصى به لـ${chemistry.label} ` +
        `(${formatPercent(chemistry.depthOfDischarge)}) وسيقصّر عمر البطاريات.`,
    )
  }
  if (cfg.hasBattery && cfg.battery.autonomyDays >= 3 && cfg.battery.chemistry !== 'lithium') {
    warnings.push('استقلالية ٣ أيام أو أكثر ببطاريات الرصاص تعني بنكاً كبيراً وثقيلاً؛ قارن تكلفته بالليثيوم.')
  }

  // ⑨ الافتراضات المعروضة
  const assumptions: Assumption[] = [
    { label: 'نوع المنظومة', value: SYSTEM_TYPES[cfg.systemType].label },
    { label: 'ساعات الشمس القياسية', value: `${formatNumber(cfg.sunHoursPerDay, 1)} ساعة/يوم`, source: 'Global Solar Atlas — شهر التصميم' },
    { label: 'قدرة اللوح الواحد', value: formatUnit(cfg.panelWatts, 'W', 0) },
    { label: 'خسارة الحرارة', value: formatPercent(cfg.losses.temperature), source: 'NREL PVWatts v8' },
    { label: 'الغبار والتظليل', value: formatPercent(cfg.losses.soiling), source: 'NREL PVWatts v8' },
    { label: 'الأسلاك وعدم التطابق', value: formatPercent(cfg.losses.wiring), source: 'NREL PVWatts v8' },
    { label: 'تدهور الألواح (سنة التصميم)', value: formatPercent(cfg.losses.degradation) },
    { label: 'كفاءة الإنفرتر', value: formatPercent(cfg.inverterEfficiency) },
    { label: 'عامل التزامن', value: formatPercent(cfg.simultaneityFactor), source: 'لا تعمل كل الأجهزة في اللحظة نفسها' },
    { label: 'هامش أمان الإنفرتر', value: `× ${formatNumber(INVERTER_SAFETY_MARGIN, 2)}` },
    { label: 'معامل القدرة', value: formatNumber(cfg.powerFactor, 2), source: 'لتحويل الواط إلى kVA' },
  ]
  if (cfg.hasBattery) {
    assumptions.push(
      { label: 'نوع البطاريات', value: chemistry.label },
      { label: 'عمق التفريغ', value: formatPercent(battery?.depthOfDischarge ?? chemistry.depthOfDischarge), source: 'دليل الشركة المصنّعة — للعمر الطويل' },
      { label: 'كفاءة الشحن والتفريغ', value: formatPercent(chemistry.roundTripEfficiency) },
      { label: 'أيام الاستقلالية', value: formatNumber(cfg.battery.autonomyDays, 1) },
      { label: 'حصة الطاقة عبر البطاريات', value: formatPercent(cfg.batteryShare) },
      { label: 'كفاءة منظّم الشحن', value: formatPercent(ctrlEff), source: cfg.controllerType === 'mppt' ? 'MPPT' : 'PWM' },
    )
  }

  // ⑩ عرض المنهجية خطوة خطوة
  const derate = arrayDerateFactor(cfg.losses)
  const steps: MethodStep[] = [
    {
      key: 'daily',
      label: 'الاستهلاك اليومي',
      formula: 'Σ (قدرة الجهاز × ساعات التشغيل × العدد)',
      value: formatUnit(totalDailyWh, 'Wh', 0),
    },
    {
      key: 'pv-energy',
      label: 'الطاقة المطلوبة من الألواح',
      formula: cfg.hasBattery
        ? 'الاستهلاك ÷ كفاءة الإنفرتر، ثم حصة البطاريات ÷ كفاءة الشحن والتفريغ، ثم ÷ كفاءة منظّم الشحن'
        : 'الاستهلاك ÷ كفاءة الإنفرتر',
      value: formatUnit(Math.round(pvWh), 'Wh', 0),
    },
    {
      key: 'array',
      label: 'قدرة الألواح',
      formula: `الطاقة المطلوبة ÷ (ساعات الشمس × معامل الخسائر ${formatNumber(derate, 2)})`,
      value: formatUnit(panel.requiredWatts, 'W', 0),
    },
    {
      key: 'panels',
      label: 'عدد الألواح',
      formula: `قدرة الألواح ÷ ${formatUnit(cfg.panelWatts, 'W', 0)} (تقريب للأعلى)`,
      value: `${formatNumber(panel.count, 0)} لوح = ${formatUnit(panel.installedWatts, 'W', 0)}`,
    },
  ]

  if (battery) {
    steps.push(
      {
        key: 'battery-usable',
        label: 'الطاقة المطلوبة من البطاريات',
        formula: 'الاستهلاك اليومي × أيام الاستقلالية ÷ كفاءة الإنفرتر',
        value: formatUnit(battery.usableKwh, 'kWh', 2),
      },
      {
        key: 'battery-nominal',
        label: 'السعة الاسمية للبنك',
        formula: `الطاقة المطلوبة ÷ عمق التفريغ (${formatPercent(battery.depthOfDischarge)})`,
        value: `${formatUnit(battery.nominalKwh, 'kWh', 2)} = ${formatUnit(battery.ampHours, 'Ah', 0)} على ${formatUnit(battery.systemVoltage, 'V', 0)}`,
      },
      {
        key: 'battery-units',
        label: 'توصيل البطاريات',
        formula: `جهد المنظومة ÷ جهد البطارية على التسلسل، والسعة ÷ سعة السلسلة على التفرّع`,
        value: `${formatNumber(battery.seriesCount, 0)} تسلسل × ${formatNumber(battery.parallelCount, 0)} تفرّع = ${formatNumber(battery.totalUnits, 0)} ${countLabel(battery.totalUnits, 'بطارية', 'بطاريتان', 'بطاريات')} ${formatUnit(battery.unitVoltage, 'V', 0)}/${formatUnit(battery.unitAmpHours, 'Ah', 0)}`,
      },
    )
  }

  steps.push(
    {
      key: 'inverter-continuous',
      label: 'القدرة المستمرة للإنفرتر',
      formula: `(مجموع الأحمال × عامل التزامن) × ${formatNumber(INVERTER_SAFETY_MARGIN, 2)}`,
      value: `${formatUnit(inverter.continuousW, 'W', 0)} ≈ ${formatUnit(inverter.kva, 'kVA', 1)}`,
    },
    {
      key: 'inverter-surge',
      label: 'قدرة الإقلاع المطلوبة',
      formula: 'الحمل اللحظي مع إقلاع أكبر محرّك (قدرته × مضاعف الإقلاع)',
      value: formatUnit(inverter.surgeW, 'W', 0),
    },
  )

  if (controller) {
    steps.push({
      key: 'controller',
      label: 'تيار منظّم الشحن',
      formula: `قدرة الألواح ÷ جهد المنظومة × ${formatNumber(1.25, 2)} (هامش NEC 690.8)`,
      value: formatUnit(controller.recommendedA, 'A', 0),
    })
  }

  return {
    // حقول متوافقة مع القديم
    totalDailyWh: Math.round(totalDailyWh),
    recommendedPanelWatts: panel.requiredWatts,
    panelCount: panel.count,
    batteryCapacityKwh: battery ? battery.nominalKwh : 0,
    inverterKva: inverter.kva,

    systemType: cfg.systemType,
    dailyKwh: round(totalDailyWh / 1000, 2),
    connectedLoadW: Math.round(connected),
    surgeLoadW: Math.ceil(surge),
    performanceRatio,
    pvEnergyRequiredWh: Math.round(pvWh),
    monthlyProductionKwh: monthlyProductionKwh({
      installedWatts: panel.installedWatts,
      sunHoursPerDay: cfg.sunHoursPerDay,
      losses: cfg.losses,
    }),
    panel,
    battery,
    inverter,
    controller,
    warnings,
    assumptions,
    steps,
  }
}
