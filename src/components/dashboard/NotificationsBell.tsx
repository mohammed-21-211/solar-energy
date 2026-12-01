import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, ShoppingBag } from 'lucide-react'
import toast from 'react-hot-toast'
import { useNotifications } from '../../hooks/useNotifications'
import { badgeLabel, notificationDetail, relativeTime, type AppNotification } from '../../lib/notifications'

// ======================================================
// جرس الإشعارات في الشريط العلوي للوحة التحكم
// شارة بعدد غير المقروء + قائمة منسدلة بآخر الإشعارات
// ======================================================

export default function NotificationsBell() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const { items, unread, isLoading, unavailable, markRead, markAllRead } = useNotifications(fresh => {
    const first = fresh[0]
    toast(fresh.length === 1 ? `${first.title} — ${notificationDetail(first)}` : `${fresh.length} إشعارات جديدة`, {
      icon: '🔔',
      duration: 6000,
    })
  })

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (unavailable) return null

  const openItem = (n: AppNotification) => {
    setOpen(false)
    markRead([n.id])
    if (n.link) navigate(n.link)
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="icon-btn relative"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={unread ? `الإشعارات (${unread} غير مقروء)` : 'الإشعارات'}
        title="الإشعارات"
      >
        <Bell className="w-5 h-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute -top-0.5 -start-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger-600 text-white text-[10px] font-bold leading-[18px] text-center ring-2 ring-bg">
            {badgeLabel(unread)}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            aria-label="الإشعارات"
            className="fixed sm:absolute inset-x-3 sm:inset-x-auto top-16 sm:top-auto sm:left-0 sm:mt-2 sm:w-96 bg-surface rounded-xl shadow-lift border border-line z-20 overflow-hidden animate-fade-in"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line bg-bg">
              <p className="font-bold text-fg text-sm">الإشعارات</p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-600 hover:underline"
                >
                  <CheckCheck className="w-4 h-4" aria-hidden />
                  تعليم الكل كمقروء
                </button>
              )}
            </div>

            <div className="max-h-[min(70vh,420px)] overflow-y-auto">
              {isLoading ? (
                <p className="px-4 py-8 text-center text-sm text-neutral-500">جاري التحميل...</p>
              ) : items.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <Bell className="w-8 h-8 mx-auto text-neutral-300" aria-hidden />
                  <p className="mt-3 text-sm font-bold text-fg">لا إشعارات بعد</p>
                  <p className="mt-1 text-xs text-neutral-500">ستظهر هنا الطلبات الجديدة من المتجر.</p>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {items.map(n => (
                    <li key={n.id}>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openItem(n)}
                        className={`w-full flex items-start gap-3 px-4 py-3 text-right transition-colors hover:bg-bg ${n.read ? '' : 'bg-primary-50/60'}`}
                      >
                        <span className={`mt-0.5 w-9 h-9 flex-shrink-0 rounded-full flex items-center justify-center ${n.read ? 'bg-neutral-100 text-neutral-500' : 'bg-primary-100 text-primary-700'}`}>
                          <ShoppingBag className="w-4 h-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm truncate ${n.read ? 'text-neutral-700' : 'font-bold text-fg'}`}>{n.title}</span>
                          <span className="block text-xs text-neutral-500 truncate mt-0.5">{notificationDetail(n)}</span>
                          <span className="block text-[11px] text-neutral-400 mt-1">{relativeTime(n.createdAt)}</span>
                        </span>
                        {!n.read && <span className="mt-2 w-2 h-2 flex-shrink-0 rounded-full bg-primary-500" aria-label="غير مقروء" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
