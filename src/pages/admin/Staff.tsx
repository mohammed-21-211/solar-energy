import { useMemo, useState } from 'react'
import { Plus, Search, UserCog } from 'lucide-react'
import toast from 'react-hot-toast'
import { useStaff, useStaffActions } from '../../hooks/useStaff'
import { formatDate } from '../../lib/format'
import { AREA_LABELS, AREA_LIST, ROLE_META, ROLE_PERMISSIONS, STAFF_ROLES, areaLevel, roleLabel, type StaffRole } from '../../lib/permissions'
import { validateStaffEmail, type FoundUser, type StaffMember } from '../../lib/staff'
import PageHeader from '../../components/ui/PageHeader'
import Card from '../../components/ui/Card'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog, Drawer } from '../../components/ui/Dialog'
import { Field, Input, Select } from '../../components/ui/Field'
import { RolesMigrationNotice } from '../../components/settings/SettingsBits'

// ======================================================
// الموظفون والأدوار (للمالك/المدير فقط). الموظف يملك حساباً في الموقع؛ نبحث ببريده الكامل ونعيّن له دوراً.
// الدور يحدّد ما يراه ويعدّله في القاعدة نفسها (RLS) لا في الواجهة وحدها.
// ======================================================

interface Editing {
  /** موظف موجود (تعديل دوره) أو null (إضافة) */
  member: StaffMember | null
  found: FoundUser | null
  email: string
  role: StaffRole
  emailError?: string
  lookedUp: boolean
}

export default function AdminStaff() {
  const { staff, isLoading, error, missingTable, refetch } = useStaff()
  const { findUser, setRole, isSubmitting } = useStaffActions()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [toRemove, setToRemove] = useState<StaffMember | null>(null)

  const columns = useMemo<Column<StaffMember>[]>(() => [
    {
      key: 'name', header: 'الموظف', sortValue: m => m.full_name ?? m.email ?? '',
      cell: m => (
        <div className="min-w-0">
          <p className="font-medium text-fg truncate">{m.full_name || '—'}</p>
          <p className="text-xs text-neutral-600 truncate" dir="ltr">{m.email}</p>
        </div>
      ),
    },
    { key: 'role', header: 'الدور', sortValue: m => roleLabel(m.role), cell: m => <Badge tone="primary" dot>{roleLabel(m.role)}</Badge> },
    { key: 'since', header: 'منذ', hideOnMobile: true, sortValue: m => m.created_at, cell: m => formatDate(m.created_at) },
    {
      key: 'actions', header: '', align: 'end',
      cell: m => (
        <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
          <Button variant="ghost" size="sm" aria-label={`تغيير دور ${m.full_name ?? m.email}`}
            onClick={() => setEditing({ member: m, found: null, email: m.email ?? '', role: m.role, lookedUp: true })}>تغيير الدور</Button>
          <Button variant="ghost" size="sm" aria-label={`إزالة ${m.full_name ?? m.email}`} onClick={() => setToRemove(m)}>إزالة</Button>
        </div>
      ),
    },
  ], [])

  const openAdd = () => setEditing({ member: null, found: null, email: '', role: 'sales', lookedUp: false })

  const lookup = async () => {
    if (!editing) return
    const emailError = validateStaffEmail(editing.email)
    if (emailError) { setEditing({ ...editing, emailError, lookedUp: false, found: null }); return }
    const { error: err, user } = await findUser(editing.email)
    if (err) { toast.error(err); return }
    setEditing(s => (s ? { ...s, found: user, emailError: user ? undefined : 'لا يوجد حساب بهذا البريد. اطلب من الموظف إنشاء حساب في الموقع أولاً', lookedUp: true } : s))
  }

  const save = async () => {
    if (!editing) return
    const userId = editing.member?.user_id ?? editing.found?.id
    if (!userId) return
    const { error: err } = await setRole(userId, editing.role)
    if (err) { toast.error(err); return }
    toast.success(editing.member ? 'تغيّر دور الموظف' : 'أُضيف الموظف')
    setEditing(null)
    refetch()
  }

  const confirmRemove = async () => {
    if (!toRemove) return
    const { error: err } = await setRole(toRemove.user_id, null)
    if (err) { toast.error(err); setToRemove(null); return }
    toast.success('أُزيل دور الموظف')
    setToRemove(null)
    refetch()
  }

  const canSave = editing ? Boolean(editing.member || editing.found) : false

  return (
    <div className="space-y-8">
      {missingTable && <RolesMigrationNotice />}
      <div>
        <PageHeader
          title="الموظفون والأدوار"
          description="من يدخل لوحة التحكم وماذا يرى ويعدّل. المالك والمديرون (من إعدادات المؤسسة) لهم كل الصلاحيات ولا يحتاجون دوراً."
          actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} disabled={missingTable} onClick={openAdd}>إضافة موظف</Button>}
        />
        <DataTable<StaffMember>
          rows={staff}
          columns={columns}
          getRowId={m => m.user_id}
          caption="الموظفون"
          loading={isLoading}
          error={error}
          onRetry={refetch}
          searchText={m => `${m.full_name ?? ''} ${m.email ?? ''} ${roleLabel(m.role)}`}
          searchPlaceholder="بحث بالاسم أو البريد..."
          initialSort={{ key: 'name', dir: 'asc' }}
          empty={{
            title: 'لا موظفين بعد',
            description: 'أضف موظفاً بدور مناسب ليدخل لوحة التحكم بحدود صلاحياته.',
            icon: UserCog,
            action: !missingTable ? <Button size="sm" onClick={openAdd}>إضافة موظف</Button> : undefined,
          }}
        />
      </div>

      <Card title="مصفوفة الأدوار" description="ما يستطيعه كل دور في كل قسم. تُفرض في قاعدة البيانات، فلا تتجاوزها الواجهة.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">صلاحيات الأدوار حسب القسم</caption>
            <thead>
              <tr className="text-start text-xs text-neutral-600 border-b border-line">
                <th scope="col" className="py-2 pe-4 text-start font-medium">القسم</th>
                {STAFF_ROLES.map(r => <th key={r} scope="col" className="py-2 px-2 text-center font-medium">{ROLE_META[r].label}</th>)}
              </tr>
            </thead>
            <tbody>
              {AREA_LIST.map(area => (
                <tr key={area} className="border-b border-line last:border-0">
                  <th scope="row" className="py-2 pe-4 text-start font-normal text-fg">{AREA_LABELS[area]}</th>
                  {STAFF_ROLES.map(r => {
                    const lvl = areaLevel(ROLE_PERMISSIONS[r], area)
                    return (
                      <td key={r} className="py-2 px-2 text-center">
                        {lvl === 'write' ? <Badge tone="success">تعديل</Badge> : lvl === 'read' ? <Badge tone="info">قراءة</Badge> : <span className="text-neutral-400" aria-label="لا وصول">—</span>}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-neutral-600 leading-relaxed">
          الإعدادات والموظفون وسجل التدقيق وأسعار الصرف (كتابة) لمالك الحساب ومديره فقط.
        </p>
      </Card>

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.member ? 'تغيير دور الموظف' : 'إضافة موظف'}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={save} loading={isSubmitting} disabled={!canSave}>حفظ</Button></>}
      >
        {editing && (
          <div className="space-y-5">
            {editing.member ? (
              <div className="rounded-lg bg-bg border border-line p-3 text-sm">
                <p className="font-medium text-fg">{editing.member.full_name || '—'}</p>
                <p className="text-xs text-neutral-600" dir="ltr">{editing.member.email}</p>
              </div>
            ) : (
              <>
                <Field label="بريد الموظف الإلكتروني" required error={editing.emailError}
                  hint="يجب أن يكون للموظف حساب في الموقع. البحث بالبريد الكامل فقط.">
                  <div className="flex gap-2">
                    <Input dir="ltr" inputMode="email" value={editing.email} placeholder="name@example.com"
                      onChange={e => setEditing({ ...editing, email: e.target.value, found: null, lookedUp: false, emailError: undefined })}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); lookup() } }} />
                    <Button type="button" variant="secondary" icon={<Search className="w-4 h-4" aria-hidden />} onClick={lookup} loading={isSubmitting && !editing.lookedUp}>بحث</Button>
                  </div>
                </Field>
                {editing.found && (
                  <div className="rounded-lg bg-success-50 border border-success-200 p-3 text-sm" role="status">
                    <p className="font-medium text-success-800">{editing.found.full_name || '—'}</p>
                    <p className="text-xs text-success-700" dir="ltr">{editing.found.email}</p>
                  </div>
                )}
              </>
            )}

            {(editing.member || editing.found) && (
              <Field label="الدور" hint={ROLE_META[editing.role].description}>
                <Select value={editing.role} onChange={e => setEditing({ ...editing, role: e.target.value as StaffRole })}>
                  {STAFF_ROLES.map(r => <option key={r} value={r}>{ROLE_META[r].label}</option>)}
                </Select>
              </Field>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog open={toRemove !== null} onClose={() => setToRemove(null)} onConfirm={confirmRemove} loading={isSubmitting}
        title="إزالة دور الموظف؟" confirmLabel="إزالة"
        description={toRemove ? `لن يعود «${toRemove.full_name ?? toRemove.email}» قادراً على دخول لوحة التحكم. حسابه في الموقع يبقى.` : undefined} />
    </div>
  )
}
