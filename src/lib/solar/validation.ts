// ======================================================
// التحقق من مدخلات الحاسبة — رسائل عربية، حقل بحقل
// يقبل الأرقام الهندية (١٢٣) كما في بقية النماذج.
// ======================================================

import { LIMITS } from './constants'
import type { LoadInput, SolarSystemInput } from './types'

const ARABIC_DIGITS = /[٠-٩۰-۹]/g

/** يحوّل الأرقام الهندية/الفارسية إلى لاتينية ثم يقرأ الرقم */
export function parseNumber(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (raw === null || raw === undefined) return null
  const normalized = raw
    .toString()
    .trim()
    .replace(ARABIC_DIGITS, d => String(d.charCodeAt(0) & 0x0f))
    .replace(/[٫٬,]/g, m => (m === '٬' || m === ',' ? '' : '.'))
  if (normalized === '') return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

/** حدّ الرقم بين أدنى وأقصى */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export interface LoadErrors {
  name?: string
  watts?: string
  hoursPerDay?: string
  quantity?: string
}

/** أخطاء جهاز واحد */
export function validateLoad(load: LoadInput): LoadErrors {
  const errors: LoadErrors = {}
  if (!load.name.trim()) errors.name = 'أدخل اسم الجهاز'
  if (!Number.isFinite(load.watts) || load.watts <= 0) {
    errors.watts = 'أدخل قدرة أكبر من صفر'
  } else if (load.watts > LIMITS.watts.max) {
    errors.watts = `القدرة أكبر من المتوقع (الحد ${LIMITS.watts.max} واط)`
  }
  if (!Number.isFinite(load.hoursPerDay) || load.hoursPerDay < 0) {
    errors.hoursPerDay = 'أدخل ساعات صحيحة'
  } else if (load.hoursPerDay > LIMITS.hoursPerDay.max) {
    errors.hoursPerDay = 'اليوم ٢٤ ساعة فقط'
  }
  if (!Number.isFinite(load.quantity) || load.quantity < 1) {
    errors.quantity = 'العدد واحد على الأقل'
  } else if (load.quantity > LIMITS.quantity.max) {
    errors.quantity = `العدد أكبر من المتوقع (الحد ${LIMITS.quantity.max})`
  }
  return errors
}

export interface InputErrors {
  loads?: string
  loadErrors: Record<string, LoadErrors>
  sunHoursPerDay?: string
  panelWatts?: string
  autonomyDays?: string
}

export function hasErrors(errors: InputErrors): boolean {
  return Boolean(
    errors.loads ||
      errors.sunHoursPerDay ||
      errors.panelWatts ||
      errors.autonomyDays ||
      Object.values(errors.loadErrors).some(e => Object.keys(e).length > 0),
  )
}

/** تحقق كامل من مدخلات الحساب */
export function validateInput(input: SolarSystemInput): InputErrors {
  const loadErrors: Record<string, LoadErrors> = {}
  for (const load of input.loads) {
    const e = validateLoad(load)
    if (Object.keys(e).length > 0) loadErrors[load.id] = e
  }

  const errors: InputErrors = { loadErrors }

  const usable = input.loads.filter(l => l.watts > 0 && l.quantity > 0 && l.hoursPerDay > 0)
  if (usable.length === 0) errors.loads = 'أضف جهازاً واحداً على الأقل بقدرة وساعات وعدد أكبر من صفر'

  if (!Number.isFinite(input.sunHoursPerDay) || input.sunHoursPerDay < LIMITS.sunHours.min || input.sunHoursPerDay > LIMITS.sunHours.max) {
    errors.sunHoursPerDay = `ساعات الشمس بين ${LIMITS.sunHours.min} و${LIMITS.sunHours.max}`
  }
  if (!Number.isFinite(input.panelWatts) || input.panelWatts < LIMITS.panelWatts.min || input.panelWatts > LIMITS.panelWatts.max) {
    errors.panelWatts = `قدرة اللوح بين ${LIMITS.panelWatts.min} و${LIMITS.panelWatts.max} واط`
  }
  const days = input.battery.autonomyDays
  if (!Number.isFinite(days) || days < LIMITS.autonomyDays.min || days > LIMITS.autonomyDays.max) {
    errors.autonomyDays = `أيام الاستقلالية بين ${LIMITS.autonomyDays.min} و${LIMITS.autonomyDays.max}`
  }

  return errors
}
