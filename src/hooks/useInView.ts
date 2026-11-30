import { useEffect, useRef, useState } from 'react'

/** يصبح true مرة واحدة عند دخول العنصر نطاق الرؤية. بلا IntersectionObserver ⇒ true مباشرة. */
export function useInView<T extends Element>(rootMargin = '0px 0px -10% 0px') {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    const el = ref.current
    if (!el || inView) return
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        setInView(true)
        io.disconnect()
      }
    }, { rootMargin, threshold: 0.12 })
    io.observe(el)
    return () => io.disconnect()
  }, [inView, rootMargin])

  return { ref, inView }
}
