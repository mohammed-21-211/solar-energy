import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check } from 'lucide-react'
import Logo from '../Logo'
import ThemeToggle from '../ui/ThemeToggle'
import { useCompany } from '../../context/CompanyContext'

// ======================================================
// تخطيط صفحات المصادقة: لوحة هوية (حاسوب) + نموذج
// ======================================================

const BENEFITS = ['تابع حالة طلباتك', 'احفظ حسابات الطاقة وارجع إليها', 'اطلب بسرعة دون إعادة إدخال بياناتك']

interface AuthLayoutProps {
  title: string
  subtitle?: ReactNode
  children: ReactNode
}

export default function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  const company = useCompany()
  return (
    <div className="min-h-screen flex bg-bg">
      <aside className="on-night hidden lg:flex lg:w-[44%] xl:w-1/2 bg-primary-500 text-white">
        <div className="flex flex-col justify-between p-12 xl:p-16 w-full">
          <Link to="/" className="self-start rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Logo variant="light" />
          </Link>
          <div>
            <h2 className="text-3xl xl:text-4xl font-extrabold text-white leading-tight max-w-md">{company.heroTitle}</h2>
            <ul className="mt-8 space-y-3">
              {BENEFITS.map(b => (
                <li key={b} className="flex items-center gap-3 text-white/90">
                  <span className="w-6 h-6 rounded-full bg-accent-400 text-neutral-900 flex items-center justify-center flex-shrink-0" aria-hidden>
                    <Check className="w-4 h-4" strokeWidth={3} />
                  </span>
                  {b}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-white/70">© {company.name}</p>
        </div>
      </aside>

      <main className="flex-1 flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-8 h-16">
          <Link to="/" className="lg:hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
            <Logo size="sm" />
          </Link>
          <Link to="/" className="hidden lg:inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
            <ArrowRight className="w-4 h-4" aria-hidden /> العودة إلى الموقع
          </Link>
          <ThemeToggle />
        </div>
        <div className="flex-1 flex items-center justify-center px-4 sm:px-8 py-8">
          <div className="w-full max-w-md">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-fg">{title}</h1>
            {subtitle && <div className="mt-2 text-sm text-fg-muted">{subtitle}</div>}
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </main>
    </div>
  )
}
