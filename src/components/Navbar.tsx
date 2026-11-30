import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LayoutDashboard, LogOut, Menu, ShoppingCart, User, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useCompany } from '../context/CompanyContext'
import { whatsappUrl } from '../lib/whatsapp'
import { cn } from '../lib/cn'
import Logo from './Logo'
import ThemeToggle from './ui/ThemeToggle'
import { buttonClasses } from './ui/buttonStyles'
import WhatsAppIcon from './site/WhatsAppIcon'
import { SITE_LINKS } from '../config/siteLinks'


export default function Navbar() {
  const { user, profile, isStaff, signOut } = useAuth()
  const { totalItems } = useCart()
  const company = useCompany()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)

  // فوق بطل الرئيسية: شريط شفاف بنص فاتح، ويصبح صلباً بعد التمرير
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const overHero = location.pathname === '/' && !scrolled && !menuOpen
  const heroIcon = overHero ? 'text-white/90 hover:text-white hover:bg-white/10' : ''

  // إغلاق القوائم عند تغيّر الصفحة
  useEffect(() => {
    setMenuOpen(false)
    setUserMenuOpen(false)
  }, [location.pathname, location.hash])

  // قائمة المستخدم: إغلاق بالنقر خارجها أو Escape
  useEffect(() => {
    if (!userMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (!userMenuRef.current?.contains(e.target as Node)) setUserMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setUserMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [userMenuOpen])

  const handleSignOut = async () => {
    await signOut()
    toast.success('تم تسجيل الخروج')
    navigate('/')
  }

  const consultUrl = whatsappUrl(company.whatsapp, `مرحباً ${company.name}، أرغب بطلب استشارة لمنظومة طاقة شمسية.`)
  const accountLink = isStaff ? '/admin' : '/dashboard'
  const accountLabel = isStaff ? 'لوحة التحكم' : 'حسابي'
  const firstName = profile?.full_name?.split(' ')[0] || 'حسابي'

  // "الحلول" رابط لقسم داخل الرئيسية — نشط فقط عند وجود الـ hash
  const isLinkActive = (to: string, end?: boolean) => {
    if (to.includes('#')) return location.pathname === '/' && location.hash === to.slice(1)
    if (end) return location.pathname === to && !location.hash
    return location.pathname.startsWith(to)
  }

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-500',
        overHero ? 'bg-transparent border-transparent' : 'bg-surface/90 backdrop-blur-md border-line shadow-[0_8px_30px_-20px_rgb(var(--c-shadow)/0.25)]',
      )}
    >
      <div className="site-container">
        <div className="flex items-center justify-between gap-3 h-16 lg:h-[72px]">
          <Link to="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500" aria-label={`${company.name} — الرئيسية`}>
            <Logo size="sm" variant={overHero ? 'light' : 'default'} className="sm:hidden" />
            <Logo size="md" variant={overHero ? 'light' : 'default'} className="hidden sm:inline-flex" />
          </Link>

          {/* روابط الحاسوب */}
          <nav aria-label="القائمة الرئيسية" className="hidden lg:flex items-center gap-1">
            {SITE_LINKS.map(item => {
              const active = isLinkActive(item.to, item.end)
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'px-3 py-2 rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    overHero
                      ? (active ? 'text-white font-bold bg-white/15' : 'text-white/80 font-medium hover:text-white hover:bg-white/10')
                      : (active ? 'text-primary-600 font-bold bg-primary-50' : 'text-fg-muted font-medium hover:text-fg hover:bg-neutral-100'),
                  )}
                >
                  {item.label}
                </NavLink>
              )
            })}
          </nav>

          <div className="flex items-center gap-1">
            {consultUrl && (
              <a
                href={consultUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses('accent', 'sm', 'hidden md:inline-flex me-1')}
              >
                <WhatsAppIcon className="w-4 h-4" />
                اطلب استشارة
              </a>
            )}

            <ThemeToggle className={heroIcon} />

            <Link to="/cart" className={cn('icon-btn relative', heroIcon)} aria-label={totalItems > 0 ? `سلة التسوق — ${totalItems} قطعة` : 'سلة التسوق'}>
              <ShoppingCart className="w-5 h-5" aria-hidden />
              {totalItems > 0 && (
                <span className="absolute top-1 end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-accent-400 text-neutral-900 text-[11px] font-bold flex items-center justify-center leading-none nums" aria-hidden>
                  {totalItems > 99 ? '99+' : totalItems}
                </span>
              )}
            </Link>

            {/* الحساب — حاسوب */}
            {user ? (
              <div ref={userMenuRef} className="relative hidden lg:block">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen(o => !o)}
                  aria-haspopup="menu"
                  aria-expanded={userMenuOpen}
                  className={cn('flex items-center gap-2 ps-1.5 pe-2.5 py-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500', overHero ? 'hover:bg-white/10' : 'hover:bg-neutral-100')}
                >
                  <span className="w-8 h-8 rounded-full bg-primary-500 text-white flex items-center justify-center text-sm font-bold" aria-hidden>
                    {profile?.full_name?.charAt(0) || <User className="w-4 h-4" />}
                  </span>
                  <span className={cn('text-sm font-medium max-w-[110px] truncate', overHero ? 'text-white' : 'text-fg')}>{firstName}</span>
                  <ChevronDown className={cn('w-4 h-4 transition-transform', overHero ? 'text-white/70' : 'text-fg-muted', userMenuOpen && 'rotate-180')} aria-hidden />
                </button>
                {userMenuOpen && (
                  <div role="menu" className="absolute end-0 mt-2 w-60 bg-surface rounded-xl shadow-lift border border-line overflow-hidden animate-fade-in">
                    <div className="px-4 py-3 border-b border-line">
                      <p className="font-bold text-fg text-sm truncate">{profile?.full_name}</p>
                      <p className="text-xs text-fg-muted truncate mt-0.5" dir="ltr">{profile?.email}</p>
                    </div>
                    <div className="py-1">
                      <Link role="menuitem" to={accountLink} className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-fg hover:bg-neutral-100">
                        {isStaff ? <LayoutDashboard className="w-4 h-4 text-fg-muted" aria-hidden /> : <User className="w-4 h-4 text-fg-muted" aria-hidden />}
                        {accountLabel}
                      </Link>
                      <button role="menuitem" type="button" onClick={handleSignOut} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-danger-600 hover:bg-danger-50 text-start">
                        <LogOut className="w-4 h-4" aria-hidden />
                        تسجيل الخروج
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden lg:flex items-center gap-1 ms-1">
                <Link to="/login" className={overHero ? buttonClasses('ghost', 'sm', '!text-white hover:!bg-white/10') : buttonClasses('ghost', 'sm')}>دخول</Link>
                <Link to="/register" className={buttonClasses('primary', 'sm')}>إنشاء حساب</Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              className={cn('icon-btn lg:hidden', heroIcon)}
              aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
            >
              {menuOpen ? <X className="w-5 h-5" aria-hidden /> : <Menu className="w-5 h-5" aria-hidden />}
            </button>
          </div>
        </div>

        {/* قائمة الجوال واللوحي */}
        {menuOpen && (
          <nav id="mobile-menu" aria-label="القائمة الرئيسية" className="lg:hidden pb-4 pt-2 border-t border-line animate-fade-in">
            <ul className="space-y-0.5">
              {SITE_LINKS.map(item => {
                const active = isLinkActive(item.to, item.end)
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center min-h-[44px] px-3 rounded-lg text-[15px]',
                        active ? 'bg-primary-50 text-primary-600 font-bold' : 'text-fg font-medium hover:bg-neutral-100',
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
            <div className="mt-3 pt-3 border-t border-line space-y-2">
              {consultUrl && (
                <a href={consultUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('accent', 'lg', 'w-full md:hidden')}>
                  <WhatsAppIcon className="w-5 h-5" />
                  اطلب استشارة عبر واتساب
                </a>
              )}
              {user ? (
                <div className="grid grid-cols-2 gap-2">
                  <Link to={accountLink} className={buttonClasses('secondary', 'lg')}>{accountLabel}</Link>
                  <button type="button" onClick={handleSignOut} className={buttonClasses('ghost', 'lg', 'text-danger-600')}>تسجيل الخروج</button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link to="/login" className={buttonClasses('secondary', 'lg')}>دخول</Link>
                  <Link to="/register" className={buttonClasses('primary', 'lg')}>إنشاء حساب</Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </div>
    </header>
  )
}
