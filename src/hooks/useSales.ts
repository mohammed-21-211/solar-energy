import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { paymentArgs, rpcText, salesErrorMessage, type ExpenseForm, type PaymentForm, expensePayload } from '../lib/sales'
import { useOrgList } from './useCrm'
import type { Expense, Order, OrderFinancial, OrderStatus, Payment } from '../types'

// ======================================================
// المبيعات والمدفوعات والمصاريف (المرحلة 6). كل الكتابة على الطلبات والدفعات عبر دوال القاعدة
// (الترحيل 9) — لا كتابة مباشرة. المصاريف تُكتب مباشرة (RLS لمدير المؤسسة).
// قبل تطبيق الترحيل 9 تظهر missingTable = true بدل رسالة خطأ تقنية.
// ======================================================

type Result = { error: string | null }

/** طلب واحد ببنوده ودفعاته وتكلفته/ربحه (للمدير) */
export function useOrder(id: string | undefined) {
  const [order, setOrder] = useState<(Order & { user?: { full_name: string | null; email: string | null; phone: string | null } | null }) | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [financial, setFinancial] = useState<OrderFinancial | null>(null)
  const [isLoading, setIsLoading] = useState(Boolean(id))
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const fetchOne = useCallback(async () => {
    if (!id) { setIsLoading(false); return }
    setIsLoading(true)
    setError(null)
    const o = await supabase
      .from('orders')
      .select('*, items:order_items(*, product:products(id, name, sku)), user:profiles!orders_user_id_fkey(full_name, email, phone)')
      .eq('id', id)
      .eq('organization_id', ORGANIZATION_ID)
      .maybeSingle()
    if (o.error) {
      setError(o.error.message)
      setIsLoading(false)
      return
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = await (supabase.from('payments' as 'orders') as any).select('*').eq('order_id', id).order('created_at', { ascending: false })
    if (p.error) {
      const missing = isMissingObjectError(p.error)
      setMissingTable(missing)
      setError(missing ? null : p.error.message)
      setIsLoading(false)
      return
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const f = await (supabase.from('order_financials' as 'orders') as any).select('*').eq('order_id', id).maybeSingle()
    const row = o.data as unknown as (Order & { items?: Order['items'] }) | null
    if (row?.items) row.items = [...row.items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    setOrder(row as never)
    setPayments((p.data as Payment[]) ?? [])
    setFinancial((f.data as OrderFinancial | null) ?? null)
    setIsLoading(false)
  }, [id])

  useEffect(() => { fetchOne() }, [fetchOne])

  return { order, payments, financial, isLoading, error, missingTable, refetch: fetchOne }
}

/** كل الدفعات (للملخص المالي) */
export function usePayments() {
  const { items, ...rest } = useOrgList<Payment>('payments', { column: 'paid_on', ascending: false })
  return { payments: items, ...rest }
}

export function useExpenses() {
  const { items, ...rest } = useOrgList<Expense>('expenses', { column: 'expense_date', ascending: false })
  return { expenses: items, ...rest }
}

/** الطلب الفعّال المرتبط بعرض (لمنع التحويل المكرر وإظهار الرابط) */
export function useOrderForQuote(quoteId: string | undefined) {
  const [order, setOrder] = useState<{ id: string; order_number: string } | null>(null)

  const fetchOne = useCallback(async () => {
    if (!quoteId) return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.from('orders') as any)
      .select('id, order_number')
      .eq('organization_id', ORGANIZATION_ID)
      .eq('source_quote_id', quoteId)
      .neq('status', 'cancelled')
      .maybeSingle()
    setOrder((data as { id: string; order_number: string } | null) ?? null)
  }, [quoteId])

  useEffect(() => { fetchOne() }, [fetchOne])
  return { order, refetch: fetchOne }
}

export function useSalesActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<{ error: string | null; data: T | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)(fn, args)
      if (error) return { error: salesErrorMessage(rpcText(error)), data: null }
      return { error: null, data: (data as T) ?? null }
    } finally {
      setIsSubmitting(false)
    }
  }

  const direct = async (run: () => PromiseLike<{ error: { message: string } | null }>): Promise<Result> => {
    setIsSubmitting(true)
    try {
      const { error } = await run()
      return { error: error ? salesErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const expensesTable = () => supabase.from('expenses' as 'orders') as any

  return {
    isSubmitting,

    /** أمر بيع يدوي: الحمولة بنفس شكل العرض (بنود، عملة، خصم، ضريبة). الخادم يحسب ويخصم المخزون */
    createSale: async (payload: Record<string, unknown>) => {
      const r = await rpc<string>('create_sale', { p_organization_id: ORGANIZATION_ID, p_data: payload })
      return { error: r.error, id: r.data }
    },
    createSaleFromQuote: async (quoteId: string) => {
      const r = await rpc<string>('create_sale_from_quote', { p_quote_id: quoteId })
      return { error: r.error, id: r.data }
    },
    setStatus: async (orderId: string, status: OrderStatus, reason = ''): Promise<Result> =>
      ({ error: (await rpc('set_order_status', { p_order_id: orderId, p_status: status, p_reason: reason })).error }),
    recordPayment: async (orderId: string, form: PaymentForm): Promise<Result> =>
      ({ error: (await rpc('record_payment', paymentArgs(orderId, form))).error }),
    voidPayment: async (paymentId: string, reason: string): Promise<Result> =>
      ({ error: (await rpc('void_payment', { p_payment_id: paymentId, p_reason: reason })).error }),

    saveExpense: (id: string | null, form: ExpenseForm): Promise<Result> =>
      id
        ? direct(() => expensesTable().update(expensePayload(form)).eq('id', id))
        : direct(() => expensesTable().insert({ ...expensePayload(form), organization_id: ORGANIZATION_ID })),
    deleteExpense: (id: string): Promise<Result> => direct(() => expensesTable().delete().eq('id', id)),
  }
}
