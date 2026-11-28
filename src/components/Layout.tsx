import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Loader from './Loader'
import Navbar from './Navbar'
import Footer from './Footer'
import FloatingWhatsApp from './site/FloatingWhatsApp'

// يعيد التمرير لأعلى الصفحة عند التنقل، أو إلى القسم المطلوب عند وجود #hash
function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      // ننتظر رسم الصفحة (قد تكون محمّلة عند الطلب)
      const id = decodeURIComponent(hash.slice(1))
      let tries = 0
      const timer = window.setInterval(() => {
        const el = document.getElementById(id)
        if (el || ++tries > 20) {
          window.clearInterval(timer)
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      }, 50)
      return () => window.clearInterval(timer)
    }
    window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

// تخطيط الموقع العام — يُغلّف جميع الصفحات العامة
export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 focus:bg-surface focus:px-4 focus:py-2 focus:rounded-lg focus:ring-2 focus:ring-primary-500">
        تخطَّ إلى المحتوى
      </a>
      <ScrollManager />
      <Navbar />
      <main id="main" className="flex-1">
        <Suspense fallback={<Loader text="جاري التحميل..." />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </div>
  )
}
