import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { useAuth } from '../context/AuthContext'
import {
  QUOTE_ITEM_PUBLIC_COLUMNS, QUOTE_PUBLIC_COLUMNS, mergeQuoteCosts, parseQuoteCosts, quoteErrorMessage, type QuoteCosts,
} from '../lib/quotes'
import { useOrgList } from './useCrm'
import type { Quote, QuoteItem, QuoteSettings, QuoteStatus } from '../types'

// ======================================================
// عروض الأسعار (المرحلة 5). الوصول بصلاحية قسم العروض (RLS)؛ التكلفة والربح لمن يملك صلاحية costs فقط:
// أعمدتها محجوبة في القاعدة وتُجلب عبر get_quote_costs (لا select('*') على العروض).
// الكتابة على العروض وبنودها عبر دالتَي save_quote وset_quote_status حصراً.
// قبل تطبيق الترحيل 8 تظهر missingTable = true بدل رسالة خطأ تقنية.
// ======================================================

const NEWEST = { column: 'created_at', ascending: false }

export function useQuotes() {
  const { items, ...rest } = useOrgList<Quote>('quotes', NEWEST, undefined, undefined, true, QUOTE_PUBLIC_COLUMNS)
  return { quotes: items, ...rest }
}

/** عرض واحد مع بنوده */
export function useQuote(id: string | undefined) {
  const [quote, setQuote] = useState<Quote | null>(null)
  const [items, setItems] = useState<QuoteItem[]>([])
  const [isLoading, setIsLoading] = useState(Boolean(id))
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const { can } = useAuth()
  const canCosts = can('costs')

  const fetchOne = useCallback(async () => {
    if (!id) { setIsLoading(false); return }
    setIsLoading(true)
    setError(null)
    const q = await supabase.from('quotes' as 'orders').select(QUOTE_PUBLIC_COLUMNS).eq('id', id).eq('organization_id', ORGANIZATION_ID).maybeSingle()
    if (q.error) {
      const missing = isMissingObjectError(q.error)
      setMissingTable(missing)
      setError(missing ? null : q.error.message)
      setIsLoading(false)
      return
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await (supabase.from('quote_items' as 'orders') as any).select(QUOTE_ITEM_PUBLIC_COLUMNS).eq('quote_id', id).order('position', { ascending: true })
    if (rows.error) {
      setError(rows.error.message)
      setIsLoading(false)
      return
    }
    // التكلفة: عبر الدالة لمن يملك الصلاحية. قبل تطبيق الترحيل 12 تُقرأ الأعمدة مباشرة (كما كان).
    let costs: QuoteCosts | null = null
    if (canCosts) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = await (supabase.rpc as any)('get_quote_costs', { p_quote_id: id })
      if (!c.error) {
        costs = parseQuoteCosts(c.data)
      } else if (isMissingObjectError(c.error)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const direct = await (supabase.from('quotes' as 'orders') as any).select('cost_total, uncosted_items').eq('id', id).maybeSingle()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const dItems = await (supabase.from('quote_items' as 'orders') as any).select('id, unit_cost, cost_currency').eq('quote_id', id)
        if (!direct.error && !dItems.error) costs = parseQuoteCosts({ ...direct.data, items: dItems.data })
      }
    }
    const merged = mergeQuoteCosts((q.data as unknown as Quote | null) ?? null, (rows.data as unknown as QuoteItem[]) ?? [], costs)
    setQuote(merged.quote)
    setItems(merged.items)
    setIsLoading(false)
  }, [id, canCosts])

  useEffect(() => { fetchOne() }, [fetchOne])

  return { quote, items, isLoading, error, missingTable, refetch: fetchOne }
}

/** افتراضيات العروض (صف المؤسسة). غيابه = null ⇒ القيم الافتراضية في الواجهة */
export function useQuoteSettings() {
  const [settings, setSettings] = useState<QuoteSettings | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const fetchSettings = useCallback(async () => {
    const { data } = await supabase
      .from('quote_settings' as 'orders').select('*').eq('organization_id', ORGANIZATION_ID).maybeSingle()
    setSettings((data as unknown as QuoteSettings | null) ?? null)
    setIsLoading(false)
  }, [])

  useEffect(() => { fetchSettings() }, [fetchSettings])
  return { settings, isLoading, refetch: fetchSettings }
}

export function useQuoteActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  /** إنشاء (id = null) أو تعديل مسودة. المجاميع يحسبها الخادم */
  const saveQuote = async (id: string | null, payload: Record<string, unknown>): Promise<{ error: string | null; id: string | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)('save_quote', {
        p_organization_id: ORGANIZATION_ID, p_quote_id: id, p_data: payload,
      })
      if (error) return { error: quoteErrorMessage(error.message), id: null }
      return { error: null, id: (data as string) ?? null }
    } finally {
      setIsSubmitting(false)
    }
  }

  const setStatus = async (id: string, status: QuoteStatus): Promise<{ error: string | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)('set_quote_status', { p_quote_id: id, p_status: status })
      return { error: error ? quoteErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  /** حذف مسودة فقط (سياسة RLS ترفض غيرها) */
  const deleteQuote = async (id: string): Promise<{ error: string | null }> => {
    setIsSubmitting(true)
    try {
      const { data, error } = await supabase.from('quotes' as 'orders').delete().eq('id', id).select('id')
      if (error) return { error: quoteErrorMessage(error.message) }
      if (!data || data.length === 0) return { error: 'لا يمكن حذف عرض صادر. يبقى في السجل' }
      return { error: null }
    } finally {
      setIsSubmitting(false)
    }
  }

  const saveSettings = async (values: Omit<QuoteSettings, 'organization_id' | 'updated_at'>): Promise<{ error: string | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from('quote_settings' as 'orders') as any).upsert({
        ...values, organization_id: ORGANIZATION_ID,
      })
      return { error: error ? quoteErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  return { isSubmitting, saveQuote, setStatus, deleteQuote, saveSettings }
}
