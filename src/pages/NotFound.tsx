import { Link } from 'react-router-dom'
import { Calculator, Home, MessageCircle, ShoppingBag } from 'lucide-react'
import Logo from '../components/Logo'
import { buttonClasses } from '../components/ui/buttonStyles'

const QUICK_LINKS = [
  { to: '/', label: 'الرئيسية', icon: Home },
  { to: '/shop', label: 'المنتجات', icon: ShoppingBag },
  { to: '/calculator', label: 'الحاسبة الشمسية', icon: Calculator },
  { to: '/contact', label: 'تواصل معنا', icon: MessageCircle },
]

export default function NotFound() {
  return (
    <div className="min-h-screen bg-bg flex flex-col">
      <header className="px-4 sm:px-8 h-16 flex items-center">
        <Link to="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"><Logo size="sm" /></Link>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg text-center">
          <p className="text-sm font-bold text-primary-600 nums">خطأ 404</p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold text-fg">الصفحة غير موجودة</h1>
          <p className="mt-3 text-fg-muted leading-relaxed">ربما تغيّر الرابط أو حُذفت الصفحة. يمكنك المتابعة من أحد هذه الروابط:</p>
          <ul className="mt-8 grid grid-cols-2 gap-3">
            {QUICK_LINKS.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link to={to} className={buttonClasses('secondary', 'lg', 'w-full')}>
                  <Icon className="w-4 h-4" aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  )
}
