import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ChevronDown, ChevronLeft, LogOut, Menu, PanelRightClose, PanelRightOpen, Store, X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import Logo from '../Logo'
import Loader from '../Loader'
import ThemeToggle from '../ui/ThemeToggle'
import NotificationsBell from './NotificationsBell'
import { visibleNav, buildBreadcrumbs } from './navigation'
import { roleLabel } from '../../lib/permissions'

// ======================================================
// تخطيط لوحة التحكم: قائمة جانبية قابلة للطي + شريط علوي + Breadcrumbs
// على الجوال تتحول القائمة الجانبية إلى درج منزلق من اليمين
// ======================================================

const COLLAPSE_KEY = 'shams_pro_sidebar_collapsed'

function readCollapsed(): boolean {
  try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
}

export default function DashboardLayout() {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  // إغلاق الدرج عند الانتقال لصفحة أخرى
  useEffect(() => { setMobileOpen(false) }, [location.pathname])

  // إغلاق الدرج بزر Escape
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev
      try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0') } catch { /* غير متاح */ }
      return next
    })
  }

  return (
    <div className="min-h-screen bg-bg">
      {/* القائمة الجانبية — سطح المكتب */}
      <aside
        className={`hidden lg:flex fixed inset-y-0 right-0 z-30 flex-col bg-surface border-l border-line transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
        aria-label="القائمة الرئيسية"
      >
        <SidebarContent collapsed={collapsed} />
        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={toggleCollapsed}
            className="icon-btn w-full"
            aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
            title={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
          >
            {collapsed
              ? <PanelRightOpen className="w-5 h-5" aria-hidden />
              : <PanelRightClose className="w-5 h-5" aria-hidden />}
          </button>
        </div>
      </aside>

      {/* الدرج — الجوال والأجهزة اللوحية */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="القائمة الرئيسية">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[85vw] bg-surface border-l border-line flex flex-col animate-fade-in">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="icon-btn absolute top-4 left-3"
              aria-label="إغلاق القائمة"
            >
              <X className="w-5 h-5" aria-hidden />
            </button>
            <SidebarContent collapsed={false} />
          </aside>
        </div>
      )}

      {/* المحتوى */}
      <div className={`transition-[padding] duration-200 ${collapsed ? 'lg:pr-[76px]' : 'lg:pr-64'}`}>
        <Topbar onOpenMenu={() => setMobileOpen(true)} />
        <main className="px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1400px] mx-auto">
          <Suspense fallback={<Loader text="جاري التحميل..." />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

// ===== محتوى القائمة الجانبية (مشترك بين سطح المكتب والجوال) =====
function SidebarContent({ collapsed }: { collapsed: boolean }) {
  const { permissions } = useAuth()
  const nav = visibleNav(permissions)
  return (
    <>
      <div className={`h-16 flex items-center border-b border-line ${collapsed ? 'justify-center px-2' : 'px-5'}`}>
        <Link to="/admin" aria-label="لوحة التحكم">
          <Logo size="sm" withText={!collapsed} />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
        {nav.map(group => (
          <div key={group.label}>
            {!collapsed && (
              <p className="px-3 mb-2 text-[11px] font-bold text-neutral-500">{group.label}</p>
            )}
            <ul className="space-y-1">
              {group.items.map(item => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `relative flex items-center gap-3 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                        collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5'
                      } ${
                        isActive
                          // شريط ذهبي رفيع على جهة البداية — لمسة الهوية الوحيدة في القائمة
                          ? 'bg-primary-50 text-primary-700 font-bold before:absolute before:inset-y-2 before:start-0 before:w-1 before:rounded-full before:bg-accent-400'
                          : 'text-neutral-700 hover:bg-neutral-100 hover:text-fg'
                      }`
                    }
                  >
                    <item.icon className="w-5 h-5 flex-shrink-0" aria-hidden />
                    {collapsed ? <span className="sr-only">{item.label}</span> : <span>{item.label}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="px-3 pb-3">
        <Link
          to="/"
          title={collapsed ? 'عرض المتجر' : undefined}
          className={`flex items-center gap-3 rounded-lg text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-fg transition-colors ${
            collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5'
          }`}
        >
          <Store className="w-5 h-5 flex-shrink-0" aria-hidden />
          {collapsed ? <span className="sr-only">عرض المتجر</span> : <span>عرض المتجر</span>}
        </Link>
      </div>
    </>
  )
}

// ===== الشريط العلوي =====
function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const location = useLocation()
  const crumbs = buildBreadcrumbs(location.pathname)

  return (
    <header className="sticky top-0 z-20 h-16 bg-bg/90 backdrop-blur-md border-b border-line">
      <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center gap-3">
        <button type="button" onClick={onOpenMenu} className="icon-btn lg:hidden" aria-label="فتح القائمة">
          <Menu className="w-5 h-5" aria-hidden />
        </button>

        <nav aria-label="مسار التنقل" className="min-w-0 flex-1">
          <ol className="flex items-center gap-1.5 text-sm min-w-0">
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1
              return (
                <li key={`${c.label}-${i}`} className="flex items-center gap-1.5 min-w-0">
                  {c.to && !last ? (
                    <Link to={c.to} className="text-neutral-500 hover:text-fg truncate">{c.label}</Link>
                  ) : (
                    <span className="font-bold text-fg truncate" aria-current={last ? 'page' : undefined}>{c.label}</span>
                  )}
                  {!last && <ChevronLeft className="w-4 h-4 text-neutral-400 flex-shrink-0" aria-hidden />}
                </li>
              )
            })}
          </ol>
        </nav>

        <NotificationsBell />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  )
}

// ===== قائمة المستخدم =====
function UserMenu() {
  const { profile, accessRole, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const handleSignOut = async () => {
    setOpen(false)
    await signOut()
    toast.success('تم تسجيل الخروج بنجاح')
    navigate('/')
  }

  const name = profile?.full_name || 'المستخدم'

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 ps-1.5 pe-2 py-1.5 rounded-lg hover:bg-neutral-100 transition-colors"
      >
        <span className="w-8 h-8 rounded-full bg-fg text-surface flex items-center justify-center text-sm font-bold">
          {name.charAt(0)}
        </span>
        <span className="hidden sm:block text-sm font-medium text-neutral-700 max-w-[120px] truncate">
          {name.split(' ')[0]}
        </span>
        <ChevronDown className={`w-4 h-4 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute left-0 mt-2 w-60 bg-surface rounded-xl shadow-lift border border-line z-20 overflow-hidden animate-fade-in">
            <div className="px-4 py-3 border-b border-line bg-bg">
              <p className="font-bold text-fg text-sm truncate">{name}</p>
              {profile?.email && <p className="text-xs text-neutral-500 truncate mt-0.5" dir="ltr">{profile.email}</p>}
              {accessRole && <span className="tag bg-primary-100 text-primary-700 mt-2">{roleLabel(accessRole)}</span>}
            </div>
            <div className="py-1">
              <Link
                to="/"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-neutral-700 hover:bg-bg"
              >
                <Store className="w-4 h-4 text-neutral-400" aria-hidden />
                عرض المتجر
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-danger-600 hover:bg-danger-50 text-right"
              >
                <LogOut className="w-4 h-4" aria-hidden />
                تسجيل الخروج
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
