// ======================================================
// حساب الطاقة والأحمال — دوال خالصة
// ======================================================

import { surgeFactorFor } from './appliances'
import type { LoadInput } from './types'

/** حمل صالح للحساب: قدرة وعدد أكبر من صفر */
export function isUsableLoad(load: LoadInput): boolean {
  return (
    Number.isFinite(load.watts) && load.watts > 0 &&
    Number.isFinite(load.quantity) && load.quantity > 0 &&
    Number.isFinite(load.hoursPerDay) && load.hoursPerDay >= 0
  )
}

/** الاستهلاك اليومي لجهاز واحد (Wh) = قدرة × ساعات × عدد */
export function loadDailyWh(load: LoadInput): number {
  if (!isUsableLoad(load)) return 0
  return load.watts * load.hoursPerDay * load.quantity
}

/** إجمالي الاستهلاك اليومي لكل الأحمال (Wh) */
export function dailyEnergyWh(loads: LoadInput[]): number {
  return loads.reduce((sum, load) => sum + loadDailyWh(load), 0)
}

/** مجموع قدرة كل الأحمال لو عملت معاً (W) */
export function connectedLoadW(loads: LoadInput[]): number {
  return loads.reduce((sum, load) => (isUsableLoad(load) ? sum + load.watts * load.quantity : sum), 0)
}

/** أكبر حمل منفرد (W) — الإنفرتر يجب أن يتحمله على الأقل */
export function largestLoadW(loads: LoadInput[]): number {
  return loads.reduce((max, load) => (isUsableLoad(load) && load.watts > max ? load.watts : max), 0)
}

/**
 * الحمل اللحظي المتوقع (W): مجموع الأحمال × عامل التزامن،
 * ولا يقل عن أكبر حمل منفرد (لأنه قد يعمل وحده).
 */
export function simultaneousLoadW(loads: LoadInput[], simultaneityFactor: number): number {
  const connected = connectedLoadW(loads)
  if (connected === 0) return 0
  return Math.max(connected * simultaneityFactor, largestLoadW(loads))
}

/**
 * أعلى قدرة إقلاع متوقعة (W).
 * الحالة الأسوأ المعقولة: جهاز واحد يُقلع بينما بقية الأحمال اللحظية تعمل.
 * قدرة الإقلاع للجهاز = قدرته × مضاعف الإقلاع، وتحلّ محلّ قدرته العادية.
 */
export function surgeLoadW(loads: LoadInput[], simultaneityFactor: number): number {
  const running = simultaneousLoadW(loads, simultaneityFactor)
  if (running === 0) return 0

  let worst = running
  for (const load of loads) {
    if (!isUsableLoad(load)) continue
    const factor = surgeFactorFor(load.name, load.surgeFactor)
    if (factor <= 1) continue
    // الجهاز المُقلِع كان محسوباً بقدرته العادية ضمن الحمل اللحظي
    const candidate = running - load.watts + load.watts * factor
    if (candidate > worst) worst = candidate
  }
  return worst
}

/** الجهاز الأعلى استهلاكاً يومياً — لعرضه في النتيجة */
export function topConsumer(loads: LoadInput[]): { load: LoadInput; wh: number } | null {
  let best: { load: LoadInput; wh: number } | null = null
  for (const load of loads) {
    const wh = loadDailyWh(load)
    if (wh > 0 && (!best || wh > best.wh)) best = { load, wh }
  }
  return best
}
