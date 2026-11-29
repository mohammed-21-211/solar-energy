import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { rpcText } from '../lib/sales'
import {
  createTicketPayload, maintenanceErrorMessage, updateTicketPayload, warrantyPayload,
  type TicketForm, type WarrantyForm,
} from '../lib/maintenance'
import { useOrgList } from './useCrm'
import type { Customer, MaintenanceTicket, Project, TicketEvent, TicketStatus, Warranty } from '../types'

// ======================================================
// الصيانة (المرحلة 8). الإنشاء وتغيير الحالة وإبطال الضمان عبر دوال القاعدة (الترحيل 11)؛
// الباقي يُكتب مباشرة (RLS لمدير المؤسسة + قيود وTriggers في القاعدة).
// قبل تطبيق الترحيل تظهر missingTable = true بدل رسالة خطأ تقنية.
// ======================================================

const NEWEST = { column: 'created_at', ascending: false }
const ENDING_SOON_FIRST = { column: 'end_date', ascending: true }

export function useTickets() {
  const { items, ...rest } = useOrgList<MaintenanceTicket>('maintenance_tickets', NEWEST)
  return { tickets: items, ...rest }
}

export function useWarranties() {
  const { items, ...rest } = useOrgList<Warranty>('warranties', ENDING_SOON_FIRST)
  return { warranties: items, ...rest }
}

/** تذكرة واحدة مع سجلها وعميلها ومشروعها وضمانها */
export function useTicket(id: string | undefined) {
  const [ticket, setTicket] = useState<MaintenanceTicket | null>(null)
  const [events, setEvents] = useState<TicketEvent[]>([])
  const [customer, setCustomer] = useState<Pick<Customer, 'id' | 'name' | 'phone'> | null>(null)
  const [project, setProject] = useState<Pick<Project, 'id' | 'name' | 'project_number'> | null>(null)
  const [warranty, setWarranty] = useState<Warranty | null>(null)
  const [isLoading, setIsLoading] = useState(Boolean(id))
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const fetchOne = useCallback(async () => {
    if (!id) { setIsLoading(false); return }
    setIsLoading(true)
    setError(null)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const from = (t: string) => supabase.from(t as 'customers') as any

    const t = await from('maintenance_tickets').select('*').eq('id', id).eq('organization_id', ORGANIZATION_ID).maybeSingle()
    if (t.error) {
      const missing = isMissingObjectError(t.error)
      setMissingTable(missing)
      setError(missing ? null : t.error.message)
      setIsLoading(false)
      return
    }
    const tk = t.data as MaintenanceTicket | null
    setTicket(tk)
    if (!tk) { setIsLoading(false); return }

    const none = Promise.resolve({ data: null, error: null })
    const [ev, cu, pr, wa] = await Promise.all([
      from('ticket_events').select('*').eq('ticket_id', id).order('created_at', { ascending: false }),
      tk.customer_id ? from('customers').select('id, name, phone').eq('id', tk.customer_id).maybeSingle() : none,
      tk.project_id ? from('projects').select('id, name, project_number').eq('id', tk.project_id).maybeSingle() : none,
      tk.warranty_id ? from('warranties').select('*').eq('id', tk.warranty_id).maybeSingle() : none,
    ])
    if (ev.error) {
      setError(ev.error.message)
      setIsLoading(false)
      return
    }
    setEvents((ev.data as TicketEvent[]) ?? [])
    setCustomer((cu.data as typeof customer) ?? null)
    setProject((pr.data as typeof project) ?? null)
    setWarranty((wa.data as Warranty) ?? null)
    setIsLoading(false)
  }, [id])

  useEffect(() => { fetchOne() }, [fetchOne])

  return { ticket, events, customer, project, warranty, isLoading, error, missingTable, refetch: fetchOne }
}

type Result = { error: string | null }

export function useMaintenanceActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<{ error: string | null; data: T | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)(fn, args)
      if (error) return { error: maintenanceErrorMessage(rpcText(error)), data: null }
      return { error: null, data: (data as T) ?? null }
    } finally {
      setIsSubmitting(false)
    }
  }

  const direct = async (run: () => PromiseLike<{ error: { message: string } | null }>): Promise<Result> => {
    setIsSubmitting(true)
    try {
      const { error } = await run()
      return { error: error ? maintenanceErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (name: string) => supabase.from(name as 'customers') as any

  return {
    isSubmitting,

    createTicket: async (form: TicketForm) => {
      const r = await rpc<string>('create_ticket', { p_organization_id: ORGANIZATION_ID, p_data: createTicketPayload(form) })
      return { error: r.error, id: r.data }
    },
    updateTicket: (id: string, form: TicketForm): Promise<Result> =>
      direct(() => table('maintenance_tickets').update(updateTicketPayload(form)).eq('id', id)),
    assignTicket: (id: string, assigneeId: string | null): Promise<Result> =>
      direct(() => table('maintenance_tickets').update({ assignee_id: assigneeId }).eq('id', id)),
    setStatus: async (id: string, status: TicketStatus, note = ''): Promise<Result> =>
      ({ error: (await rpc('set_ticket_status', { p_ticket_id: id, p_status: status, p_note: note })).error }),
    deleteTicket: (id: string): Promise<Result> => direct(() => table('maintenance_tickets').delete().eq('id', id)),
    addNote: (ticketId: string, body: string): Promise<Result> =>
      direct(() => table('ticket_events').insert({ ticket_id: ticketId, kind: 'note', body: body.trim(), organization_id: ORGANIZATION_ID })),

    saveWarranty: (id: string | null, form: WarrantyForm): Promise<Result> =>
      id
        ? direct(() => table('warranties').update(warrantyPayload(form)).eq('id', id))
        : direct(() => table('warranties').insert({ ...warrantyPayload(form), organization_id: ORGANIZATION_ID })),
    voidWarranty: async (id: string, reason: string): Promise<Result> =>
      ({ error: (await rpc('void_warranty', { p_warranty_id: id, p_reason: reason })).error }),
    deleteWarranty: (id: string): Promise<Result> => direct(() => table('warranties').delete().eq('id', id)),
  }
}
