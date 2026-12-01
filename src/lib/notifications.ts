import { formatCurrency, formatDateTime } from './format'
import { safeRedirectPath } from './safeRedirect'

// ======================================================
// إشعارات لوحة التحكم (الترحيل 14) — تحويل الصفوف ونصوص العرض
// ======================================================

export type NotificationKind = 'new_order'

export interface AppNotification {
  id: string
  kind: NotificationKind | string
  title: string
  body: string
  link: string
  data: Record<string, unknown>
  createdAt: string
  read: boolean
}

interface NotificationRow {
  id: string
  kind: string
  title: string
  body: string | null
  link: string | null
  data: Record<string, unknown> | null
  created_at: string
  notification_reads?: { read_at: string }[] | null
}

export function toNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body ?? '',
    // الرابط داخلي دائماً (قيد في القاعدة)؛ نحصّنه هنا أيضاً
    link: row.link ? safeRedirectPath(row.link, '') : '',
    data: row.data ?? {},
    createdAt: row.created_at,
    read: (row.notification_reads?.length ?? 0) > 0,
  }
}

/** السطر الثاني في القائمة: اسم العميل والمبلغ */
export function notificationDetail(n: AppNotification): string {
  if (n.kind === 'new_order') {
    const total = typeof n.data.total === 'number' ? n.data.total : Number(n.data.total)
    const currency = typeof n.data.currency === 'string' ? n.data.currency : 'SYP'
    const parts = [n.body, Number.isFinite(total) ? formatCurrency(total, currency) : ''].filter(Boolean)
    return parts.join(' · ')
  }
  return n.body
}

const rtf = new Intl.RelativeTimeFormat('ar-SY-u-nu-latn', { numeric: 'auto' })

/** «الآن»، «قبل 5 دقائق»، «أمس»… وبعد أسبوع تاريخ كامل */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return ''
  const sec = Math.round((t - now) / 1000)
  const abs = Math.abs(sec)
  if (abs < 45) return 'الآن'
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour')
  if (abs < 7 * 86400) return rtf.format(Math.round(sec / 86400), 'day')
  return formatDateTime(iso)
}

/** نص شارة العدّاد: حتى 99 ثم «99+» */
export function badgeLabel(count: number): string {
  return count > 99 ? '99+' : String(count)
}
