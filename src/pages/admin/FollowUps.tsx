import { useMemo, useState } from 'react'
import { CalendarCheck, CalendarClock, CalendarX } from 'lucide-react'
import { useCustomers, useFollowUps, useLeads } from '../../hooks/useCrm'
import { FOLLOW_UP_BUCKETS, countFollowUps, followUpBucket, type FollowUpBucket } from '../../lib/crm'
import { formatNumber } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import Card from '../../components/ui/Card'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import { ErrorState } from '../../components/ui/States'
import { SkeletonRows } from '../../components/ui/Skeleton'
import { CrmMigrationNotice, FollowUpList } from '../../components/crm/CrmBits'
import type { FollowUp } from '../../types'

// ======================================================
// المتابعات (المرحلة 4): ما يجب فعله اليوم وما فات موعده.
// المتابعات تُنشأ من ملف العميل أو من تفاصيل العميل المحتمل.
// ======================================================

type Tab = Exclude<FollowUpBucket, 'cancelled'>

const EMPTY_TEXT: Record<Tab, string> = {
  overdue: 'لا توجد متابعات متأخرة. أحسنت!',
  today: 'لا توجد متابعات مجدولة لليوم.',
  upcoming: 'لا توجد متابعات قادمة.',
  done: 'لم تُنجَز أي متابعة بعد.',
}

export default function AdminFollowUps() {
  const { followUps, isLoading, error, missingTable, refetch } = useFollowUps()
  const { leads } = useLeads()
  const { customers } = useCustomers()
  const [tab, setTab] = useState<Tab | null>(null)

  const counts = useMemo(() => countFollowUps(followUps), [followUps])
  // التبويب الافتراضي: المتأخرة إن وُجدت وإلا اليوم
  const current: Tab = tab ?? (counts.overdue > 0 ? 'overdue' : 'today')

  const names = useMemo(() => {
    const leadName = new Map(leads.map(l => [l.id, l.name]))
    const customerName = new Map(customers.map(c => [c.id, c.name]))
    return (f: FollowUp): string | null => {
      if (f.lead_id && leadName.has(f.lead_id)) return `عميل محتمل: ${leadName.get(f.lead_id)}`
      if (f.customer_id && customerName.has(f.customer_id)) return `عميل: ${customerName.get(f.customer_id)}`
      return null
    }
  }, [leads, customers])

  const visible = useMemo(() => {
    const list = followUps.filter(f => followUpBucket(f) === current)
    // المنجزة: الأحدث إنجازاً أولاً؛ غيرها بالأقرب موعداً
    return current === 'done'
      ? [...list].sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
      : list
  }, [followUps, current])

  return (
    <div>
      <PageHeader title="المتابعات" description="ما يجب فعله اليوم، وما فات موعده." />

      {missingTable && <CrmMigrationNotice />}

      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <StatCard label="متأخرة" value={formatNumber(counts.overdue, 0)} icon={CalendarX}
          hint={counts.overdue > 0 ? 'تحتاج اهتماماً الآن' : undefined} />
        <StatCard label="اليوم" value={formatNumber(counts.today, 0)} icon={CalendarClock} />
        <StatCard label="قادمة" value={formatNumber(counts.upcoming, 0)} icon={CalendarCheck} />
      </div>

      <Tabs<Tab>
        label="حالة المتابعات"
        value={current}
        onChange={setTab}
        items={(['overdue', 'today', 'upcoming', 'done'] as Tab[]).map(key => ({
          key, label: FOLLOW_UP_BUCKETS[key].label, count: counts[key],
        }))}
      />

      <TabPanel>
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : isLoading ? (
          <SkeletonRows rows={4} columns={2} />
        ) : (
          <Card>
            <FollowUpList followUps={visible} onChanged={refetch} emptyText={EMPTY_TEXT[current]} target={names} />
          </Card>
        )}
      </TabPanel>
    </div>
  )
}
