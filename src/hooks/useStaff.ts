import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { rpcText } from '../lib/sales'
import { staffErrorMessage, type FoundUser, type StaffMember } from '../lib/staff'
import type { StaffRole } from '../lib/permissions'

// ======================================================
// الموظفون والأدوار (المرحلة 10). كل شيء عبر دوال القاعدة (للمالك/المدير فقط):
// list_staff · find_user_by_email (تطابق تام) · set_staff_role. قبل تطبيق الترحيل 12: missingTable.
// ======================================================

export function useStaff() {
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const fetchAll = useCallback(async () => {
    setIsLoading(true)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: err } = await (supabase.rpc as any)('list_staff', { p_organization_id: ORGANIZATION_ID })
    if (err) {
      const missing = isMissingObjectError(err)
      setMissingTable(missing)
      setError(missing ? null : staffErrorMessage(rpcText(err)))
      setStaff([])
    } else {
      setMissingTable(false)
      setError(null)
      setStaff((data as StaffMember[]) ?? [])
    }
    setIsLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])
  return { staff, isLoading, error, missingTable, refetch: fetchAll }
}

export function useStaffActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  /** بحث بالبريد الكامل. user = null إن لم يوجد حساب */
  const findUser = async (email: string): Promise<{ error: string | null; user: FoundUser | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)('find_user_by_email', { p_organization_id: ORGANIZATION_ID, p_email: email.trim() })
      if (error) return { error: staffErrorMessage(rpcText(error)), user: null }
      const row = Array.isArray(data) ? data[0] : null
      return { error: null, user: (row as FoundUser | undefined) ?? null }
    } finally {
      setIsSubmitting(false)
    }
  }

  /** تعيين دور، أو إزالته (role = null) */
  const setRole = async (userId: string, role: StaffRole | null): Promise<{ error: string | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)('set_staff_role', { p_organization_id: ORGANIZATION_ID, p_user_id: userId, p_role: role })
      return { error: error ? staffErrorMessage(rpcText(error)) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  return { isSubmitting, findUser, setRole }
}
