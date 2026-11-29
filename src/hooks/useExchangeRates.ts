import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { rateErrorMessage, ratePayload, type ExchangeRate, type RateForm } from '../lib/exchangeRates'
import { useOrgList } from './useCrm'

// ======================================================
// أسعار الصرف التاريخية (المرحلة 10). القراءة لكل الموظفين، الكتابة لمالك/مدير المؤسسة (RLS).
// ======================================================

const NEWEST_DAY = { column: 'effective_on', ascending: false }

export function useExchangeRates() {
  const { items, ...rest } = useOrgList<ExchangeRate>('exchange_rates', NEWEST_DAY)
  return { rates: items, ...rest }
}

/** أحدث الأسعار لمحرّرات العروض والمبيعات (اقتراح فقط). فشل القراءة = لا اقتراح */
export function useRecentRates() {
  const [rates, setRates] = useState<Pick<ExchangeRate, 'effective_on' | 'syp_per_usd'>[]>([])
  const fetchRates = useCallback(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from('exchange_rates' as 'orders') as any)
      .select('effective_on, syp_per_usd').eq('organization_id', ORGANIZATION_ID)
      .order('effective_on', { ascending: false }).limit(30)
    if (error && !isMissingObjectError(error)) return
    setRates(error ? [] : (data as typeof rates) ?? [])
  }, [])
  useEffect(() => { fetchRates() }, [fetchRates])
  return rates
}

export function useExchangeRateActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  /** إضافة (id = null) أو تعديل سعر */
  const saveRate = async (id: string | null, form: RateForm): Promise<{ error: string | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const table = supabase.from('exchange_rates' as 'orders') as any
      const payload = ratePayload(form)
      const { error } = id
        ? await table.update(payload).eq('id', id)
        : await table.insert({ ...payload, organization_id: ORGANIZATION_ID })
      return { error: error ? rateErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  const deleteRate = async (id: string): Promise<{ error: string | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from('exchange_rates' as 'orders') as any).delete().eq('id', id)
      return { error: error ? rateErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  return { isSubmitting, saveRate, deleteRate }
}
