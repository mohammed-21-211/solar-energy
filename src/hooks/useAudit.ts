import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import type { AuditEntry } from '../lib/audit'

// ======================================================
// سجل التدقيق (المرحلة 10): قراءة فقط لمالك/مدير المؤسسة (RLS)، الأحدث أولاً، صفحات من ٥٠.
// ======================================================

export const AUDIT_PAGE_SIZE = 50

export interface AuditFilters {
  table: string      // '' = الكل
  action: string     // '' = الكل
}

export function useAuditLog(filters: AuditFilters) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)
  const [hasMore, setHasMore] = useState(false)

  const query = useCallback((from: number) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any = supabase
      .from('audit_log' as 'orders')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .order('occurred_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + AUDIT_PAGE_SIZE - 1)
    if (filters.table) q = q.eq('table_name', filters.table)
    if (filters.action) q = q.eq('action', filters.action)
    return q
  }, [filters.table, filters.action])

  const fetchFirst = useCallback(async () => {
    setIsLoading(true)
    const { data, error: err } = await query(0)
    if (err) {
      const missing = isMissingObjectError(err)
      setMissingTable(missing)
      setError(missing ? null : err.message)
      setEntries([])
      setHasMore(false)
    } else {
      setMissingTable(false)
      setError(null)
      const rows = (data as AuditEntry[]) ?? []
      setEntries(rows)
      setHasMore(rows.length === AUDIT_PAGE_SIZE)
    }
    setIsLoading(false)
  }, [query])

  const loadMore = async () => {
    setIsLoadingMore(true)
    const { data, error: err } = await query(entries.length)
    if (err) {
      setError(err.message)
    } else {
      const rows = (data as AuditEntry[]) ?? []
      setEntries(prev => [...prev, ...rows])
      setHasMore(rows.length === AUDIT_PAGE_SIZE)
    }
    setIsLoadingMore(false)
  }

  useEffect(() => { fetchFirst() }, [fetchFirst])
  return { entries, isLoading, isLoadingMore, error, missingTable, hasMore, loadMore, refetch: fetchFirst }
}
