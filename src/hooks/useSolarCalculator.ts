import { useCallback, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import type { SavedCalculation } from '../types'
import { useAuth } from '../context/AuthContext'
import { APPLIANCE_PRESETS, calculateSystem } from '../lib/solar'
import type { SolarSystemInput, SolarSystemResult } from '../lib/solar'

// ======================================================
// Hook حاسبة الطاقة الشمسية
// كل المعادلات في src/lib/solar (محرك خالص مختبر) — هذا الملف للحالة والحفظ فقط.
// ======================================================

/** الأجهزة الشائعة — المصدر الآن قائمة المحرك */
export const COMMON_APPLIANCES = APPLIANCE_PRESETS

export function useSolarCalculator() {
  const { user } = useAuth()
  const [result, setResult] = useState<SolarSystemResult | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [savedCalculations, setSavedCalculations] = useState<SavedCalculation[]>([])
  const [isLoadingSaved, setIsLoadingSaved] = useState(false)

  /** تنفيذ الحساب (محلياً، بلا شبكة) */
  const calculate = useCallback((input: SolarSystemInput): SolarSystemResult => {
    const calcResult = calculateSystem(input)
    setResult(calcResult)
    return calcResult
  }, [])

  const reset = useCallback(() => setResult(null), [])

  /** جلب الحسابات المحفوظة */
  const fetchSavedCalculations = useCallback(async () => {
    if (!user) return
    setIsLoadingSaved(true)

    const { data, error } = await supabase
      .from('saved_calculations')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (!error) setSavedCalculations((data as unknown as SavedCalculation[]) ?? [])
    setIsLoadingSaved(false)
  }, [user])

  /** حفظ الحساب: تُخزَّن المدخلات والنتيجة كاملة (مع حقول النتيجة القديمة) */
  const saveCalculation = async (name: string, input: SolarSystemInput) => {
    if (!user || !result) return { error: 'يجب تسجيل الدخول لحفظ الحسابات' }
    setIsSaving(true)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.from('saved_calculations') as any).insert({
      organization_id: ORGANIZATION_ID,
      user_id: user.id,
      name,
      input_data: input,
      result_data: result,
    })

    setIsSaving(false)
    if (error) return { error: error.message }
    await fetchSavedCalculations()
    return { error: null }
  }

  const deleteCalculation = async (id: string) => {
    const { error } = await supabase.from('saved_calculations').delete().eq('id', id)
    if (!error) setSavedCalculations(prev => prev.filter(c => c.id !== id))
    return { error: error?.message ?? null }
  }

  return {
    result,
    calculate,
    reset,
    saveCalculation,
    isSaving,
    savedCalculations,
    isLoadingSaved,
    fetchSavedCalculations,
    deleteCalculation,
  }
}
