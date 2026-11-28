import { formatNumber, formatUnit } from './format'
import { BATTERY_CHEMISTRIES, SYSTEM_TYPES } from './solar'
import type { SolarSystemInput, SolarSystemResult } from './solar'

/** نص نتيجة الحاسبة لرسالة واتساب */
export function resultMessage(companyName: string, input: SolarSystemInput, r: SolarSystemResult): string {
  const lines = [
    `مرحباً ${companyName}، هذه نتيجة الحاسبة الشمسية من موقعكم:`,
    '',
    `• نوع المنظومة: ${SYSTEM_TYPES[r.systemType].label}`,
    `• الاستهلاك اليومي: ${formatUnit(r.totalDailyWh, 'Wh', 0)}`,
    `• قدرة الألواح: ${formatUnit(r.panel.installedWatts, 'W', 0)} (${formatNumber(r.panel.count, 0)} لوح ${formatNumber(r.panel.unitWatts, 0)}W)`,
  ]

  if (r.battery) {
    lines.push(
      `• البطاريات: ${formatUnit(r.battery.nominalKwh, 'kWh', 1)} — ${BATTERY_CHEMISTRIES[r.battery.chemistry].label}` +
        ` (${formatUnit(r.battery.ampHours, 'Ah', 0)} على ${formatUnit(r.battery.systemVoltage, 'V', 0)}، ${formatNumber(r.battery.autonomyDays, 1)} يوم استقلالية)`,
    )
  }

  lines.push(
    `• الإنفرتر: ${formatUnit(r.inverter.kva, 'kVA', 1)} (${formatUnit(r.inverter.continuousW, 'W', 0)} مستمر، إقلاع ${formatUnit(r.inverter.surgeW, 'W', 0)})`,
  )

  if (r.controller) {
    lines.push(`• منظّم الشحن: ${formatUnit(r.controller.recommendedA, 'A', 0)} ${r.controller.type.toUpperCase()}`)
  }

  lines.push(
    `• ساعات الشمس: ${formatNumber(input.sunHoursPerDay, 1)} ساعة/يوم`,
    '',
    'الأجهزة:',
    ...input.loads.map(a => `- ${a.name || 'جهاز'}: ${formatNumber(a.quantity, 0)} × ${formatNumber(a.watts, 0)}W × ${formatNumber(a.hoursPerDay, 1)} ساعة`),
    '',
    'أرغب بعرض سعر لهذه المنظومة.',
  )
  return lines.join('\n')
}
