import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { cn } from '../../lib/cn'

// زر "العودة للأعلى": يظهر بعد التمرير، في الزاوية السفلية المقابلة لزر واتساب
export default function BackToTop() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > window.innerHeight * 0.8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="العودة إلى أعلى الصفحة"
      title="العودة إلى أعلى الصفحة"
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      className={cn(
        'group fixed bottom-5 start-5 z-30 w-12 h-12 rounded-full bg-primary-500 text-white shadow-lift',
        'flex items-center justify-center ring-4 ring-[#F2B53A]/25 hover:bg-primary-600 hover:ring-[#F2B53A]/50',
        'transition-all duration-500 focus-visible:outline-none focus-visible:ring-[#F2B53A]',
        show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none',
      )}
    >
      <ArrowUp className="w-5 h-5 transition-transform group-hover:-translate-y-0.5" aria-hidden />
    </button>
  )
}
