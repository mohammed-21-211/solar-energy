import { parseDecimal } from './quotes'

// ======================================================
// أسعار الصرف التاريخية (المرحلة 10): ليرة سورية لكل 1 دولار، سعر واحد لكل تاريخ.
// العروض والطلبات تثبّت سعرها وقت الإصدار ولا تتأثر بتعديل هذا الجدول لاحقاً.
// لا سعر مفترض في الكود: إن لم يوجد سعر لا يُقترح شيء.
// ======================================================

export interface ExchangeRate {
  id: string
  organization_id: string
  effective_on: string
  syp_per_usd: number
  note: string
  created_at: string
}

export interface RateForm {
  effective_on: string
  syp_per_usd: string
  note: string
}

export type RateErrors = Partial<Record<keyof RateForm, string>>

export const MAX_RATE = 1_000_000_000

export function emptyRateForm(todayIso: string): RateForm {
  return { effective_on: todayIso, syp_per_usd: '', note: '' }
}

export function rateToForm(r: ExchangeRate): RateForm {
  return { effective_on: r.effective_on, syp_per_usd: String(r.syp_per_usd), note: r.note }
}

export function validateRate(form: RateForm, todayIso: string): RateErrors {
  const e: RateErrors = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.effective_on)) e.effective_on = 'اختر التاريخ'
  else if (form.effective_on > todayIso) e.effective_on = 'لا يُسجَّل سعر بتاريخ مستقبلي'
  const n = parseDecimal(form.syp_per_usd)
  if (!Number.isFinite(n) || n <= 0) e.syp_per_usd = 'أدخل سعراً أكبر من صفر'
  else if (n > MAX_RATE) e.syp_per_usd = 'السعر كبير جداً'
  if (form.note.length > 200) e.note = 'الملاحظة أطول من ٢٠٠ حرف'
  return e
}

export function ratePayload(form: RateForm) {
  return {
    effective_on: form.effective_on,
    syp_per_usd: Math.round(parseDecimal(form.syp_per_usd) * 100) / 100,
    note: form.note.trim(),
  }
}

/** السعر النافذ في تاريخ: آخر سعر بتاريخ ≤ التاريخ. null إن لم يوجد */
export function rateOnDate(rates: Pick<ExchangeRate, 'effective_on' | 'syp_per_usd'>[], dateIso: string): number | null {
  let best: { on: string; rate: number } | null = null
  for (const r of rates) {
    if (r.effective_on <= dateIso && (!best || r.effective_on > best.on)) best = { on: r.effective_on, rate: Number(r.syp_per_usd) }
  }
  return best ? best.rate : null
}

/** أحدث سعر مسجَّل */
export function latestRate(rates: Pick<ExchangeRate, 'effective_on' | 'syp_per_usd'>[]): number | null {
  let best: { on: string; rate: number } | null = null
  for (const r of rates) {
    if (!best || r.effective_on > best.on) best = { on: r.effective_on, rate: Number(r.syp_per_usd) }
  }
  return best ? best.rate : null
}

export function rateErrorMessage(raw: string | null | undefined): string {
  const m = raw ?? ''
  if (/exchange_rates_one_per_day|duplicate key/.test(m)) return 'يوجد سعر مسجَّل لهذا التاريخ. عدّله بدل إضافة آخر'
  if (/exchange_rates_rate_positive/.test(m)) return 'السعر يجب أن يكون أكبر من صفر'
  if (/row-level security|permission denied/i.test(m)) return 'تسجيل أسعار الصرف لمالك الحساب أو مديره فقط'
  return m || 'تعذّر حفظ السعر'
}
