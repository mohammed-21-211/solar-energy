import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError } from '../lib/catalog'
import { toNotification, type AppNotification } from '../lib/notifications'

// ======================================================
// إشعارات لوحة التحكم: آخر 20 إشعاراً + عدد غير المقروء.
// تحديث دوري كل 30 ثانية ما دامت الصفحة ظاهرة، وفوراً عند العودة للتبويب.
// onNew يُستدعى عند وصول إشعارات جديدة بعد التحميل الأول.
// ======================================================

const POLL_MS = 30_000
const LIMIT = 20

export function useNotifications(onNew?: (fresh: AppNotification[]) => void) {
  const [items, setItems] = useState<AppNotification[]>([])
  const [unread, setUnread] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const seen = useRef<Set<string> | null>(null)
  const onNewRef = useRef(onNew)
  onNewRef.current = onNew

  const refresh = useCallback(async () => {
    const [listRes, countRes] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.from('notifications' as 'orders') as any)
        .select('id, kind, title, body, link, data, created_at, notification_reads(read_at)')
        .eq('organization_id', ORGANIZATION_ID)
        .order('created_at', { ascending: false })
        .limit(LIMIT),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.rpc as any)('notifications_unread_count', { p_organization_id: ORGANIZATION_ID }),
    ])
    setIsLoading(false)
    if (listRes.error) {
      // الترحيل 14 غير مطبَّق بعد: نخفي الجرس بهدوء
      if (isMissingObjectError(listRes.error)) setUnavailable(true)
      return
    }
    setUnavailable(false)
    const list = ((listRes.data ?? []) as Parameters<typeof toNotification>[0][]).map(toNotification)
    setItems(list)
    if (!countRes.error && typeof countRes.data === 'number') setUnread(countRes.data)
    else setUnread(list.filter(n => !n.read).length)

    if (seen.current) {
      const fresh = list.filter(n => !n.read && !seen.current!.has(n.id))
      if (fresh.length) onNewRef.current?.(fresh)
    }
    seen.current = new Set(list.map(n => n.id))
  }, [])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const markRead = useCallback(async (ids: string[]) => {
    const targets = ids.filter(id => items.some(n => n.id === id && !n.read))
    if (!targets.length) return
    setItems(prev => prev.map(n => (targets.includes(n.id) ? { ...n, read: true } : n)))
    setUnread(u => Math.max(0, u - targets.length))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.rpc as any)('mark_notifications_read', { p_ids: targets })
    if (error) refresh()
  }, [items, refresh])

  const markAllRead = useCallback(async () => {
    setItems(prev => prev.map(n => ({ ...n, read: true })))
    setUnread(0)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.rpc as any)('mark_all_notifications_read', { p_organization_id: ORGANIZATION_ID })
    if (error) refresh()
  }, [refresh])

  return { items, unread, isLoading, unavailable, refresh, markRead, markAllRead }
}
