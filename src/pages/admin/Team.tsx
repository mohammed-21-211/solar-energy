import { useMemo, useState } from 'react'
import { Plus, Users } from 'lucide-react'
import toast from 'react-hot-toast'
import { useProjectActions, useTeamMembers } from '../../hooks/useProjects'
import { formatNumber } from '../../lib/format'
import {
  EMPTY_MEMBER_FORM, SPECIALTY_LABELS, SPECIALTY_LIST, hasErrors, memberToForm, validateMember, type MemberErrors, type MemberForm,
} from '../../lib/projects'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/Field'
import { ProjectsMigrationNotice } from '../../components/projects/ProjectsBits'
import type { TeamMember, TeamSpecialty } from '../../types'

// ======================================================
// فريق العمل: مهندسون وفنيون يُضافون لمشاريع التركيب. الأرشفة بدل الحذف (من شارك في مشروع لا يُحذف).
// ======================================================

export default function AdminTeam() {
  const { members, isLoading, error, missingTable, refetch } = useTeamMembers()
  const { saveTeamMember, deleteTeamMember, isSubmitting } = useProjectActions()
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<{ id: string | null; form: MemberForm } | null>(null)
  const [errors, setErrors] = useState<MemberErrors>({})
  const [toDelete, setToDelete] = useState<TeamMember | null>(null)

  const rows = useMemo(() => members.filter(m => showArchived || m.is_active), [members, showArchived])
  const archivedCount = members.filter(m => !m.is_active).length

  const columns = useMemo<Column<TeamMember>[]>(() => [
    {
      key: 'name', header: 'الاسم', sortValue: m => m.full_name,
      cell: m => (
        <div className="min-w-0">
          <p className="font-medium text-fg truncate">{m.full_name}</p>
          {m.notes && <p className="text-xs text-neutral-600 truncate">{m.notes}</p>}
        </div>
      ),
    },
    { key: 'specialty', header: 'الاختصاص', cell: m => SPECIALTY_LABELS[m.specialty], sortValue: m => SPECIALTY_LABELS[m.specialty] },
    {
      key: 'phone', header: 'الهاتف', hideOnMobile: true,
      cell: m => m.phone ? <a href={`tel:${m.phone}`} dir="ltr" className="nums text-primary-700 hover:underline" onClick={e => e.stopPropagation()}>{m.phone}</a> : '—',
    },
    { key: 'status', header: 'الحالة', cell: m => <Badge tone={m.is_active ? 'success' : 'neutral'} dot>{m.is_active ? 'نشط' : 'مؤرشف'}</Badge> },
    {
      key: 'actions', header: '', align: 'end',
      cell: m => (
        <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
          <Button variant="ghost" size="sm" aria-label={`تعديل ${m.full_name}`}
            onClick={() => { setErrors({}); setEditing({ id: m.id, form: memberToForm(m) }) }}>تعديل</Button>
          <Button variant="ghost" size="sm" aria-label={`حذف ${m.full_name}`} onClick={() => setToDelete(m)}>حذف</Button>
        </div>
      ),
    },
  ], [])

  const set = <K extends keyof MemberForm>(key: K, value: MemberForm[K]) => {
    setEditing(s => (s ? { ...s, form: { ...s.form, [key]: value } } : s))
    if (key in errors) setErrors(e => ({ ...e, [key]: undefined }))
  }

  const submit = async () => {
    if (!editing) return
    const e = validateMember(editing.form)
    setErrors(e)
    if (hasErrors(e)) return
    const { error: err } = await saveTeamMember(editing.id, editing.form)
    if (err) { toast.error(err); return }
    toast.success(editing.id ? 'حُدّثت بيانات العضو' : 'أُضيف العضو')
    setEditing(null)
    refetch()
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const { error: err } = await deleteTeamMember(toDelete.id)
    if (err) { toast.error(err); setToDelete(null); return }
    toast.success('حُذف العضو')
    setToDelete(null)
    refetch()
  }

  return (
    <div>
      {missingTable && <ProjectsMigrationNotice />}
      <PageHeader
        title="فريق العمل"
        description={isLoading || error || missingTable ? undefined : `${formatNumber(members.filter(m => m.is_active).length, 0)} عضو نشط`}
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} disabled={missingTable}
          onClick={() => { setErrors({}); setEditing({ id: null, form: EMPTY_MEMBER_FORM }) }}>إضافة عضو</Button>}
      />

      <DataTable<TeamMember>
        rows={rows}
        columns={columns}
        getRowId={m => m.id}
        caption="فريق العمل"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchText={m => `${m.full_name} ${m.phone} ${SPECIALTY_LABELS[m.specialty]}`}
        searchPlaceholder="بحث بالاسم أو الهاتف..."
        initialSort={{ key: 'name', dir: 'asc' }}
        empty={{
          title: 'لا أعضاء في الفريق بعد',
          description: 'أضف المهندسين والفنيين وعمال التركيب لتُسند إليهم مهام المشاريع.',
          icon: Users,
          action: !missingTable ? <Button size="sm" onClick={() => { setErrors({}); setEditing({ id: null, form: EMPTY_MEMBER_FORM }) }}>إضافة عضو</Button> : undefined,
        }}
        toolbar={archivedCount > 0 ? (
          <Checkbox label={`إظهار المؤرشفين (${formatNumber(archivedCount, 0)})`} checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
        ) : undefined}
      />

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'تعديل عضو الفريق' : 'عضو جديد'}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={submit} loading={isSubmitting}>حفظ</Button></>}
      >
        {editing && (
          <div className="space-y-4">
            <Field label="الاسم الكامل" required error={errors.full_name}>
              <Input value={editing.form.full_name} onChange={e => set('full_name', e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="الاختصاص">
                <Select value={editing.form.specialty} onChange={e => set('specialty', e.target.value as TeamSpecialty)}>
                  {SPECIALTY_LIST.map(s => <option key={s} value={s}>{SPECIALTY_LABELS[s]}</option>)}
                </Select>
              </Field>
              <Field label="الهاتف">
                <Input dir="ltr" inputMode="tel" value={editing.form.phone} onChange={e => set('phone', e.target.value)} />
              </Field>
            </div>
            <Field label="ملاحظات">
              <Textarea rows={2} value={editing.form.notes} onChange={e => set('notes', e.target.value)} />
            </Field>
            <Checkbox label="نشط" description="الأرشفة تُخفيه من قوائم الإضافة وتُبقي تاريخ مشاريعه."
              checked={editing.form.is_active} onChange={e => set('is_active', e.target.checked)} />
          </div>
        )}
      </Drawer>

      <ConfirmDialog open={toDelete !== null} onClose={() => setToDelete(null)} onConfirm={confirmDelete} loading={isSubmitting}
        title="حذف العضو؟" confirmLabel="حذف"
        description={toDelete ? `سيُحذف «${toDelete.full_name}». إن كان شارك في مشروع فلن يُحذف: أرشِفه بدلاً من ذلك.` : undefined} />
    </div>
  )
}
