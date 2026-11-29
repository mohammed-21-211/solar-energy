import { useEffect, useMemo, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { stageProgress, type ProjectProgress } from '../lib/projects'
import type { ProjectStage } from '../types'

/** تقدّم كل المشاريع (المراحل المكتملة/الكل) بقراءة واحدة لحالات المراحل — لقائمة المشاريع */
export function useProjectProgress(projectIds: string[]): Map<string, ProjectProgress> {
  const [stages, setStages] = useState<Pick<ProjectStage, 'project_id' | 'status'>[]>([])
  const key = projectIds.join(',')

  useEffect(() => {
    if (!key) { setStages([]); return }
    let cancelled = false
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(supabase.from('project_stages' as 'customers') as any)
      .select('project_id, status')
      .eq('organization_id', ORGANIZATION_ID)
      .then(({ data, error }: { data: typeof stages | null; error: unknown }) => {
        if (!cancelled) setStages(error ? [] : data ?? [])
      })
    return () => { cancelled = true }
  }, [key])

  return useMemo(() => {
    const byProject = new Map<string, Pick<ProjectStage, 'status'>[]>()
    for (const id of projectIds) byProject.set(id, [])
    for (const s of stages) byProject.get(s.project_id)?.push(s)
    return new Map([...byProject].map(([id, list]) => [id, stageProgress(list)]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stages, key])
}
