import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { crmErrorMessage } from '../lib/crm'
import type {
  ContactSource, Customer, CustomerContact, FollowUp, FollowUpStatus, Lead, LeadActivity,
  LeadActivityType, LeadStage,
} from '../types'

// ======================================================
// CRM (المرحلة 4): العملاء، العملاء المحتملون، النشاط، المتابعات.
// كل الجداول لمدير المؤسسة فقط (RLS). قبل تطبيق الترحيل 7 تظهر
// missingTable = true بدل رسالة خطأ تقنية.
// ======================================================

interface ListState<T> {
  items: T[]
  isLoading: boolean
  error: string | null
  missingTable: boolean
}

type Filter = { column: string; value: string } | undefined

/** قراءة قائمة من جدول CRM لمؤسسة المشروع (مع فلتر اختياري وترتيب) */
export function useOrgList<T>(
  table: string, order: { column: string; ascending: boolean }, filter?: Filter, limit?: number, enabled = true, columns = '*',
) {
  const [state, setState] = useState<ListState<T>>({ items: [], isLoading: enabled, error: null, missingTable: false })
  const filterColumn = filter?.column
  const filterValue = filter?.value

  const fetchAll = useCallback(async () => {
    // قراءة مؤجَّلة (مثلاً درج مغلق): لا طلب إلى القاعدة
    if (!enabled) {
      setState({ items: [], isLoading: false, error: null, missingTable: false })
      return
    }
    setState(s => ({ ...s, isLoading: true }))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = supabase
      .from(table as 'customers')
      .select(columns)
      .eq('organization_id', ORGANIZATION_ID)
      .order(order.column, { ascending: order.ascending })
    if (filterColumn && filterValue) query = query.eq(filterColumn, filterValue)
    if (limit) query = query.limit(limit)

    const { data, error } = await query
    if (error) {
      const missing = isMissingObjectError(error)
      setState({ items: [], isLoading: false, missingTable: missing, error: missing ? null : error.message })
      return
    }
    setState({ items: (data as T[]) ?? [], isLoading: false, error: null, missingTable: false })
  }, [table, order.column, order.ascending, filterColumn, filterValue, limit, enabled, columns])

  useEffect(() => { fetchAll() }, [fetchAll])

  return { ...state, refetch: fetchAll }
}

const BY_NAME = { column: 'name', ascending: true }
const NEWEST = { column: 'created_at', ascending: false }
const OLDEST = { column: 'created_at', ascending: true }
const DUE = { column: 'due_at', ascending: true }

export function useCustomers() {
  const { items, ...rest } = useOrgList<Customer>('customers', BY_NAME)
  return { customers: items, ...rest }
}

export function useCustomerContacts(customerId: string | undefined) {
  const { items, ...rest } = useOrgList<CustomerContact>(
    'customer_contacts', OLDEST, customerId ? { column: 'customer_id', value: customerId } : undefined,
    undefined, Boolean(customerId))
  return { contacts: items, ...rest }
}

export function useLeads() {
  const { items, ...rest } = useOrgList<Lead>('leads', NEWEST)
  return { leads: items, ...rest }
}

/** سجل نشاط عميل محتمل — الأحدث أولاً */
export function useLeadActivities(leadId: string | undefined) {
  const { items, ...rest } = useOrgList<LeadActivity>(
    'lead_activities', NEWEST, leadId ? { column: 'lead_id', value: leadId } : undefined, 100, Boolean(leadId))
  return { activities: items, ...rest }
}

/** المتابعات: كلها، أو لعميل محتمل / عميل واحد. enabled=false يؤجّل القراءة (درج مغلق) */
export function useFollowUps(scope?: { leadId?: string; customerId?: string }, enabled = true) {
  const filter: Filter = scope?.leadId
    ? { column: 'lead_id', value: scope.leadId }
    : scope?.customerId ? { column: 'customer_id', value: scope.customerId } : undefined
  const { items, ...rest } = useOrgList<FollowUp>('follow_ups', DUE, filter, undefined, enabled)
  return { followUps: items, ...rest }
}

// ------------------------------------------------------
// الكتابة
// ------------------------------------------------------
type Result = { error: string | null }
type Writable = Record<string, unknown>

export function useCrmActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>): Promise<Result> => {
    setIsSubmitting(true)
    try {
      const { error } = await fn()
      return { error: error ? crmErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (name: string) => supabase.from(name as 'customers') as any

  return {
    isSubmitting,

    // العملاء
    createCustomer: (values: Writable) =>
      run(() => table('customers').insert({ ...values, organization_id: ORGANIZATION_ID })),
    updateCustomer: (id: string, values: Writable) =>
      run(() => table('customers').update(values).eq('id', id)),
    deleteCustomer: (id: string) =>
      run(() => table('customers').delete().eq('id', id)),

    // جهات الاتصال
    createContact: (customerId: string, values: Writable) =>
      run(() => table('customer_contacts').insert({ ...values, customer_id: customerId, organization_id: ORGANIZATION_ID })),
    deleteContact: (id: string) =>
      run(() => table('customer_contacts').delete().eq('id', id)),

    // العملاء المحتملون
    createLead: (values: Writable) =>
      run(() => table('leads').insert({ ...values, organization_id: ORGANIZATION_ID })),
    updateLead: (id: string, values: Writable) =>
      run(() => table('leads').update(values).eq('id', id)),
    deleteLead: (id: string) =>
      run(() => table('leads').delete().eq('id', id)),

    /** تغيير المرحلة — القاعدة تسجّل النشاط وتضبط closed_at وتشترط سبب الخسارة */
    moveLead: (id: string, stage: LeadStage, lostReason = '') =>
      run(() => table('leads').update({ stage, lost_reason: stage === 'lost' ? lostReason.trim() : '' }).eq('id', id)),

    /** تحويل عميل محتمل إلى عميل (دالة قاعدة: معاملة واحدة، بلا تكرار) */
    convertLead: async (id: string): Promise<Result & { customerId: string | null }> => {
      setIsSubmitting(true)
      try {
        const { data, error } = await supabase.rpc('convert_lead_to_customer', { p_lead_id: id })
        if (error) return { error: crmErrorMessage(error.message), customerId: null }
        return { error: null, customerId: data ?? null }
      } finally {
        setIsSubmitting(false)
      }
    },

    // النشاط (يدوي فقط: الملاحظات والمكالمات…)
    addActivity: (leadId: string, type: Exclude<LeadActivityType, 'stage_change' | 'converted'>, body: string) =>
      run(() => table('lead_activities').insert({
        lead_id: leadId, organization_id: ORGANIZATION_ID, activity_type: type, body: body.trim(),
      })),

    // المتابعات
    createFollowUp: (values: { lead_id?: string | null; customer_id?: string | null; title: string; note: string; due_at: string }) =>
      run(() => table('follow_ups').insert({ ...values, organization_id: ORGANIZATION_ID })),
    setFollowUpStatus: (id: string, status: FollowUpStatus) =>
      run(() => table('follow_ups').update({ status }).eq('id', id)),
    deleteFollowUp: (id: string) =>
      run(() => table('follow_ups').delete().eq('id', id)),
  }
}

export type CrmActions = ReturnType<typeof useCrmActions>
export type { ContactSource }
