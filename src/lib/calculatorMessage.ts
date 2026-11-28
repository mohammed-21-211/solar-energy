import { formatNumber, formatUnit } from './format'
import type { ApplianceInput, SolarCalculationResult } from '../types'

/** نص نتيجة الحاسبة لرسالة واتساب */
export function resultMessage(companyName: string, appliances: ApplianceInput[], r: SolarCalculationResult, sunHours: number, batteryDays: number): string {
  const lines = [
    `مرحباً ${companyName}، هذه نتيجة الحاسبة الشمسية من موقعكم:`,
    '',
    `• الاستهلاك اليومي: ${formatUnit(r.totalDailyWh, 'Wh', 0)}`,
    `• قدرة الألواح: ${formatUnit(r.recommendedPanelWatts, 'W', 0)} (${formatNumber(r.panelCount, 0)} لوح 400W)`,
    `• سعة البطاريات: ${formatUnit(r.batteryCapacityKwh, 'kWh', 1)}`,
    `• الإنفرتر: ${formatUnit(r.inverterKva, 'kVA', 1)}`,
    `• ساعات الشمس: ${formatNumber(sunHours, 1)} · أيام الاستقلالية: ${formatNumber(batteryDays, 0)}`,
    '',
    'الأجهزة:',
    ...appliances.map(a => `- ${a.name || 'جهاز'}: ${formatNumber(a.quantity, 0)} × ${formatNumber(a.watts, 0)}W × ${formatNumber(a.hoursPerDay, 1)} ساعة`),
    '',
    'أرغب بعرض سعر لهذه المنظومة.',
  ]
  return lines.join('\n')
}
