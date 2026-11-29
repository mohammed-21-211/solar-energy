import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { rpcText } from '../lib/sales'
import {
  createProjectPayload, projectErrorMessage, stagePayload, taskPayload, updateProjectPayload, memberPayload,
  type MemberForm, type ProjectForm, type StageForm, type TaskForm,
} from '../lib/projects'
import { useOrgList } from './useCrm'
import type {
  Customer, Expense, Order, Project, ProjectMember, ProjectStage, ProjectStatus, ProjectTask, TeamMember,
} from '../types'

// ======================================================
// مشاريع التركيب (المرحلة 7). الإنشاء والحالة وتبديل المراحل عبر دوال القاعدة (الترحيل 10)؛
// المراحل والمهام والفريق تُكتب مباشرة (RLS لمدير المؤسسة + قيود وTriggers في القاعدة).
// قبل تطبيق الترحيل تظهر missingTable = true بدل رسالة خطأ تقنية.
// ======================================================

const NEWEST = { column: 'created_at', ascending: false }
const BY_NAME = { column: 'full_name', ascending: true }

export function useProjects() {
  const { items, ...rest } = useOrgList<Project>('projects', NEWEST)
  return { projects: items, ...rest }
}

export function useTeamMembers() {
  const { items, ...rest } = useOrgList<TeamMember>('team_members', BY_NAME)
  return { members: items, ...rest }
}

/** مشروع واحد بكل ما يخصه: مراحل، مهام، فريق، مصاريف، العميل، أمر البيع */
export function useProject(id: string | undefined) {
  const [project, setProject] = useState<Project | null>(null)
  const [stages, setStages] = useState<ProjectStage[]>([])
  const [tasks, setTasks] = useState<ProjectTask[]>([])
  const [team, setTeam] = useState<ProjectMember[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [customer, setCustomer] = useState<Pick<Customer, 'id' | 'name' | 'phone'> | null>(null)
  const [order, setOrder] = useState<Pick<Order, 'id' | 'order_number' | 'subtotal' | 'discount_amount' | 'currency' | 'exchange_rate' | 'status' | 'total_amount'> | null>(null)
  const [isLoading, setIsLoading] = useState(Boolean(id))
  const [error, setError] = useState<string | null>(null)
  const [missingTable, setMissingTable] = useState(false)

  const fetchOne = useCallback(async () => {
    if (!id) { setIsLoading(false); return }
    setIsLoading(true)
    setError(null)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const from = (t: string) => supabase.from(t as 'customers') as any

    const p = await from('projects').select('*').eq('id', id).eq('organization_id', ORGANIZATION_ID).maybeSingle()
    if (p.error) {
      const missing = isMissingObjectError(p.error)
      setMissingTable(missing)
      setError(missing ? null : p.error.message)
      setIsLoading(false)
      return
    }
    const proj = p.data as Project | null
    setProject(proj)
    if (!proj) { setIsLoading(false); return }

    const [st, tk, tm, ex, cu, or] = await Promise.all([
      from('project_stages').select('*').eq('project_id', id).order('position', { ascending: true }),
      from('project_tasks').select('*').eq('project_id', id).order('created_at', { ascending: true }),
      from('project_members').select('*').eq('project_id', id).order('created_at', { ascending: true }),
      from('expenses').select('*').eq('project_id', id).order('expense_date', { ascending: false }),
      proj.customer_id ? from('customers').select('id, name, phone').eq('id', proj.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      proj.order_id
        ? from('orders').select('id, order_number, subtotal, discount_amount, currency, exchange_rate, status, total_amount').eq('id', proj.order_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ])
    const firstError = [st, tk, tm, ex].find(r => r.error)?.error
    if (firstError) {
      setError(firstError.message)
      setIsLoading(false)
      return
    }
    setStages((st.data as ProjectStage[]) ?? [])
    setTasks((tk.data as ProjectTask[]) ?? [])
    setTeam((tm.data as ProjectMember[]) ?? [])
    setExpenses((ex.data as Expense[]) ?? [])
    setCustomer((cu.data as typeof customer) ?? null)
    setOrder((or.data as typeof order) ?? null)
    setIsLoading(false)
  }, [id])

  useEffect(() => { fetchOne() }, [fetchOne])

  return { project, stages, tasks, team, expenses, customer, order, isLoading, error, missingTable, refetch: fetchOne }
}

/** المشروع الفعّال المرتبط بأمر بيع (لمنع الإنشاء المكرر وإظهار الرابط في صفحة الطلب) */
export function useProjectForOrder(orderId: string | undefined) {
  const [project, setProject] = useState<Pick<Project, 'id' | 'project_number' | 'status'> | null>(null)

  const fetchOne = useCallback(async () => {
    if (!orderId) return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from('projects' as 'customers') as any)
      .select('id, project_number, status')
      .eq('order_id', orderId)
      .neq('status', 'cancelled')
      .maybeSingle()
    // قبل الترحيل (الجدول مفقود) أو بلا نتيجة: لا مشروع، ولا خطأ يُعرض
    setProject(error ? null : (data as typeof project) ?? null)
  }, [orderId])

  useEffect(() => { fetchOne() }, [fetchOne])
  return { project, refetch: fetchOne }
}

type Result = { error: string | null }

export function useProjectActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<{ error: string | null; data: T | null }> => {
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)(fn, args)
      if (error) return { error: projectErrorMessage(rpcText(error)), data: null }
      return { error: null, data: (data as T) ?? null }
    } finally {
      setIsSubmitting(false)
    }
  }

  const direct = async (run: () => PromiseLike<{ error: { message: string } | null }>): Promise<Result> => {
    setIsSubmitting(true)
    try {
      const { error } = await run()
      return { error: error ? projectErrorMessage(error.message) : null }
    } finally {
      setIsSubmitting(false)
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (name: string) => supabase.from(name as 'customers') as any

  return {
    isSubmitting,

    createProject: async (form: ProjectForm, stages: string[]) => {
      const r = await rpc<string>('create_project', { p_organization_id: ORGANIZATION_ID, p_data: createProjectPayload(form, stages) })
      return { error: r.error, id: r.data }
    },
    updateProject: (id: string, form: ProjectForm): Promise<Result> =>
      direct(() => table('projects').update(updateProjectPayload(form)).eq('id', id)),
    setStatus: async (id: string, status: ProjectStatus, reason = ''): Promise<Result> =>
      ({ error: (await rpc('set_project_status', { p_project_id: id, p_status: status, p_reason: reason })).error }),
    deleteProject: (id: string): Promise<Result> => direct(() => table('projects').delete().eq('id', id)),

    saveStage: (projectId: string, id: string | null, form: StageForm): Promise<Result> =>
      id
        ? direct(() => table('project_stages').update(stagePayload(form)).eq('id', id))
        : direct(() => table('project_stages').insert({ ...stagePayload(form), project_id: projectId, organization_id: ORGANIZATION_ID })),
    deleteStage: (id: string): Promise<Result> => direct(() => table('project_stages').delete().eq('id', id)),
    moveStage: async (id: string, direction: -1 | 1): Promise<Result> =>
      ({ error: (await rpc('move_project_stage', { p_stage_id: id, p_direction: direction })).error }),
    setStageStatus: (id: string, status: StageForm['status']): Promise<Result> =>
      direct(() => table('project_stages').update({ status }).eq('id', id)),

    saveTask: (projectId: string, id: string | null, form: TaskForm): Promise<Result> =>
      id
        ? direct(() => table('project_tasks').update(taskPayload(form)).eq('id', id))
        : direct(() => table('project_tasks').insert({ ...taskPayload(form), project_id: projectId, organization_id: ORGANIZATION_ID })),
    setTaskStatus: (id: string, status: TaskForm['status']): Promise<Result> =>
      direct(() => table('project_tasks').update({ status }).eq('id', id)),
    deleteTask: (id: string): Promise<Result> => direct(() => table('project_tasks').delete().eq('id', id)),

    addProjectMember: (projectId: string, memberId: string, roleTitle: string): Promise<Result> =>
      direct(() => table('project_members').insert({
        project_id: projectId, member_id: memberId, role_title: roleTitle.trim(), organization_id: ORGANIZATION_ID,
      })),
    removeProjectMember: (projectId: string, memberId: string): Promise<Result> =>
      direct(() => table('project_members').delete().eq('project_id', projectId).eq('member_id', memberId)),

    saveTeamMember: (id: string | null, form: MemberForm): Promise<Result> =>
      id
        ? direct(() => table('team_members').update(memberPayload(form)).eq('id', id))
        : direct(() => table('team_members').insert({ ...memberPayload(form), organization_id: ORGANIZATION_ID })),
    deleteTeamMember: (id: string): Promise<Result> => direct(() => table('team_members').delete().eq('id', id)),
  }
}
