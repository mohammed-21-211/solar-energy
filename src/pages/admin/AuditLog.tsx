import { useMemo, useState } from 'react'
import { History } from 'lucide-react'
import { AUDIT_PAGE_SIZE, useAuditLog } from '../../hooks/useAudit'
import { formatDateTime } from '../../lib/format'
import {
  AUDIT_ACTION_LABELS, AUDIT_TABLE_LIST, auditTableLabel, describeChange, summarizeChange, type AuditEntry,
} from '../../lib/audit'
import PageHeader from '../../components/ui/PageHeader'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Drawer } from '../../components/ui/Dialog'
import { Select } from '../../components/ui/Field'
import { RolesMigrationNotice } from '../../components/settings/SettingsBits'

// ======================================================
// سجل التدقيق (لمالك/مدير المؤسسة): من فعل ماذا ومتى. إلحاقي: لا تعديل ولا حذف من أي مستخدم.
// ======================================================

export default function AdminAuditLog() {
  const [table, setTable] = useState('')
  const [action, setAction] = useState('')
  const { entries, isLoading, isLoadingMore, error, missingTable, hasMore, loadMore, refetch } = useAuditLog({ table, action })
  const [selected, setSelected] = useState<AuditEntry | null>(null)

  const columns = useMemo<Column<AuditEntry>[]>(() => [
    { key: 'time', header: 'الوقت', sortValue: e => e.occurred_at, cell: e => <span className="nums whitespace-nowrap">{formatDateTime(e.occurred_at)}</span> },
    { key: 'actor', header: 'المنفّذ', cell: e => e.actor_name || <span className="text-neutral-500">النظام</span> },
    {
      key: 'action', header: 'الإجراء',
      cell: e => <Badge tone={AUDIT_ACTION_LABELS[e.action].tone}>{AUDIT_ACTION_LABELS[e.action].label}</Badge>,
    },
    { key: 'table', header: 'القسم', cell: e => auditTableLabel(e.table_name) },
    { key: 'what', header: 'التفاصيل', hideOnMobile: true, cell: e => <span className="text-neutral-700 truncate block max-w-[280px]">{summarizeChange(e) || '—'}</span> },
  ], [])

  const lines = selected ? describeChange(selected) : []

  return (
    <div>
      {missingTable && <RolesMigrationNotice />}
      <PageHeader
        title="سجل التدقيق"
        description="تعديلات الإعدادات والأدوار وأسعار الصرف والمنتجات والتكاليف والمصاريف والمدفوعات والطلبات والعملاء والمشاريع. لا يُعدَّل ولا يُحذف."
      />
      <DataTable<AuditEntry>
        rows={entries}
        columns={columns}
        getRowId={e => String(e.id)}
        caption="سجل التدقيق"
        loading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={setSelected}
        searchText={e => `${e.actor_name} ${auditTableLabel(e.table_name)} ${summarizeChange(e)}`}
        searchPlaceholder="بحث بالمنفّذ أو القسم..."
        empty={{ title: 'لا أحداث مسجّلة', description: 'تظهر هنا التعديلات على الأقسام الحسّاسة فور حدوثها.', icon: History }}
        toolbar={(
          <div className="flex flex-wrap gap-2">
            <Select aria-label="تصفية حسب القسم" value={table} onChange={e => setTable(e.target.value)}>
              <option value="">كل الأقسام</option>
              {AUDIT_TABLE_LIST.map(t => <option key={t} value={t}>{auditTableLabel(t)}</option>)}
            </Select>
            <Select aria-label="تصفية حسب الإجراء" value={action} onChange={e => setAction(e.target.value)}>
              <option value="">كل الإجراءات</option>
              {(['insert', 'update', 'delete'] as const).map(a => <option key={a} value={a}>{AUDIT_ACTION_LABELS[a].label}</option>)}
            </Select>
          </div>
        )}
      />
      {hasMore && (
        <div className="mt-4 text-center">
          <Button variant="secondary" onClick={loadMore} loading={isLoadingMore}>تحميل المزيد ({AUDIT_PAGE_SIZE})</Button>
        </div>
      )}

      <Drawer open={selected !== null} onClose={() => setSelected(null)} title="تفاصيل الحدث">
        {selected && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs text-neutral-600">الوقت</dt><dd className="nums">{formatDateTime(selected.occurred_at)}</dd></div>
              <div><dt className="text-xs text-neutral-600">المنفّذ</dt><dd>{selected.actor_name || 'النظام'}</dd></div>
              <div><dt className="text-xs text-neutral-600">القسم</dt><dd>{auditTableLabel(selected.table_name)}</dd></div>
              <div><dt className="text-xs text-neutral-600">الإجراء</dt><dd>{AUDIT_ACTION_LABELS[selected.action].label}</dd></div>
            </dl>
            {lines.length === 0 ? (
              <p className="text-neutral-600">لا تفاصيل مسجّلة.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <caption className="sr-only">التغييرات</caption>
                  <thead>
                    <tr className="text-xs text-neutral-600 border-b border-line">
                      <th scope="col" className="py-2 text-start font-medium">الحقل</th>
                      <th scope="col" className="py-2 text-start font-medium">قبل</th>
                      <th scope="col" className="py-2 text-start font-medium">بعد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(l => (
                      <tr key={l.column} className="border-b border-line last:border-0 align-top">
                        <th scope="row" className="py-2 pe-3 text-start font-normal text-fg">{l.label}</th>
                        <td className="py-2 pe-3 text-neutral-600 break-words">{l.before}</td>
                        <td className="py-2 text-fg break-words">{l.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}
