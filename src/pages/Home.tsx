import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Building2, Calculator as CalculatorIcon, CheckCircle2, ClipboardList,
  Factory, HardHat, Headset, Home as HomeIcon, Minus, PackageCheck, Plus, ShieldCheck, Sprout,
  Sun, Wrench, Zap, type LucideIcon,
} from 'lucide-react'
import { useFeaturedProducts } from '../hooks/useProducts'
import { COMMON_APPLIANCES } from '../hooks/useSolarCalculator'
import { useCompany } from '../context/CompanyContext'
import { whatsappUrl } from '../lib/whatsapp'
import { formatNumber, formatUnit } from '../lib/format'
import ProductCard, { ProductGridSkeleton } from '../components/ProductCard'
import SectionHeading from '../components/site/SectionHeading'
import Reveal from '../components/site/Reveal'
import EnergyFlowCard from '../components/site/EnergyFlowCard'
import { CareTips, Faq, GeneratorVsSolar, QualityBand, SystemComponents, SystemTypes, WhySolar } from '../components/home/HomeSections'
import { useInView } from '../hooks/useInView'
import WhatsAppIcon from '../components/site/WhatsAppIcon'
import { buttonClasses } from '../components/ui/buttonStyles'
import { EmptyState, ErrorState } from '../components/ui/States'
import Button from '../components/ui/Button'
import { cn } from '../lib/cn'
import type { CalculatorPrefill } from './Calculator'

import residentialImg from '../assets/home/residential.webp'
import agriculturalImg from '../assets/home/agricultural.webp'
import commercialImg from '../assets/home/commercial.webp'
import industrialImg from '../assets/home/industrial.webp'
import studyImg from '../assets/home/study.webp'
import panelsImg from '../assets/home/panels.webp'
import installImg from '../assets/home/install.webp'
import technicianImg from '../assets/home/technician.webp'
import fieldImg from '../assets/home/field.webp'
import ctaImg from '../assets/home/cta.webp'

// ======================================================
// الصفحة الرئيسية — المحتوى من إعدادات الشركة (CompanyContext)
// لا أرقام إنجاز ولا شهادات ثابتة: قسم الأرقام يظهر فقط إن أدخلها المدير.
// الصور: Unsplash (رخصة Unsplash — استخدام تجاري مسموح) محفوظة محلياً في assets/home.
// الألوان الداكنة في الأقسام ذات الخلفية المصوّرة ثابتة (لا تنقلب مع الوضع الداكن).
// ======================================================

const SOLUTION_ICONS: Record<string, LucideIcon> = {
  residential: HomeIcon, agricultural: Sprout, commercial: Building2, industrial: Factory,
}
const SOLUTION_IMAGES: Record<string, string> = {
  residential: residentialImg, agricultural: agriculturalImg, commercial: commercialImg, industrial: industrialImg,
}
const SERVICE_ICONS: Record<string, LucideIcon> = {
  study: ClipboardList, supply: PackageCheck, install: HardHat, maintenance: Wrench,
}
const SERVICE_IMAGES: Record<string, string> = {
  study: studyImg, supply: panelsImg, install: installImg, maintenance: technicianImg,
}

const STEPS = [
  { title: 'تواصل وحصر الأحمال', desc: 'نتعرّف على أجهزتك وساعات تشغيلها، أو تستخدم الحاسبة.' },
  { title: 'عرض منظومة مناسبة', desc: 'نقترح المكوّنات والسعة بناءً على الاستهلاك الفعلي.' },
  { title: 'التوريد والتركيب', desc: 'نورّد المعدات ونركّبها ونختبر المنظومة قبل التسليم.' },
  { title: 'المتابعة', desc: 'صيانة دورية ودعم عند الحاجة.' },
]

const HERO_POINTS = [
  { icon: ShieldCheck, label: 'معدات أصلية بضمان' },
  { icon: HardHat, label: 'تركيب بفريق مختص' },
  { icon: Headset, label: 'متابعة بعد التركيب' },
]

const MARQUEE = [
  'ألواح أحادية البلورة', 'إنفرترات هجينة', 'بطاريات ليثيوم LiFePO4', 'ضخ مياه بالطاقة الشمسية',
  'هياكل تثبيت مجلفنة', 'حماية وتأريض', 'مراقبة المنظومة عن بُعد', 'صيانة وتنظيف دوري',
]

// صورة البطل في public/hero (مسار ثابت ليُحمَّل مبكراً عبر preload في index.html) بثلاثة أحجام WebP
/** معرّف خلفية البطل الثابتة في index.html */
const STATIC_HERO_ID = 'home-hero-bg'
const HERO_IMG = {
  src: '/hero/hero-1280.webp',
  srcSet: '/hero/hero-768.webp 768w, /hero/hero-1280.webp 1280w, /hero/hero-1440.webp 1440w, /hero/hero-1920.webp 1920w',
}

// ثابتة في الوضعين: خلفيات داكنة فوق الصور
const NIGHT = '#06170f'

export default function Home() {
  const company = useCompany()
  const consultUrl = whatsappUrl(company.whatsapp, `مرحباً ${company.name}، أرغب بطلب استشارة لمنظومة طاقة شمسية.`)

  useHeroChrome()

  return (
    <>
      <ScrollProgress />
      <Hero consultUrl={consultUrl} />
      <Marquee />
      <Solutions />
      <WhySolar />
      <FeaturedProducts />
      <SystemComponents />
      <CalculatorPreview />
      <SystemTypes />
      <GeneratorVsSolar />
      <Services />
      <QualityBand />
      <About />
      <HowWeWork />
      <CareTips />
      <Faq />
      <ContactCta consultUrl={consultUrl} />
    </>
  )
}

/**
 * أثناء ظهور البطل: لون الجذر وشريط التمرير داكنان (بدل الأبيض في الوضع الفاتح)،
 * فلا تظهر حواف بيضاء عند السحب الزائد أو بجانب الصورة. يُزال عند التمرير أسفله وعند مغادرة الصفحة.
 */
function useHeroChrome() {
  useEffect(() => {
    const root = document.documentElement
    // يُظهر خلفية البطل الثابتة (index.html) طالما الرئيسية معروضة
    root.classList.add('on-home')
    const onScroll = () => root.classList.toggle('hero-top', window.scrollY < window.innerHeight * 0.85)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      root.classList.remove('hero-top', 'on-home')
    }
  }, [])
}

/** شريط تقدّم القراءة أعلى الصفحة (يُحدَّث عبر requestAnimationFrame بلا إعادة رسم React) */
function ScrollProgress() {
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      if (barRef.current) barRef.current.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', onScroll) }
  }, [])
  return (
    <div className="fixed top-0 inset-x-0 z-50 h-[3px] pointer-events-none" aria-hidden>
      <div ref={barRef} className="h-full origin-right bg-gradient-to-l from-[#F9D98E] via-[#F2B53A] to-[#E09F1F]" style={{ transform: 'scaleX(0)' }} />
    </div>
  )
}

/**
 * عند النزول: عناصر البطل تتلاشى وترتفع قليلاً، والصورة تتحرك أبطأ (Parallax)، وتعود عند الصعود.
 * القيمة --hp (0..1) تُكتب مباشرة على العنصر داخل requestAnimationFrame — بلا إعادة رسم React.
 */
function useHeroScrollFade() {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    const root = document.documentElement
    // الخلفية الثابتة (index.html) تتبع ارتفاع البطل الفعلي حتى لو زاد عن الشاشة
    const staticBg = document.getElementById(STATIC_HERO_ID)
    const syncHeight = () => { if (el && staticBg) staticBg.style.height = `${el.offsetHeight}px` }
    syncHeight()
    const ro = el && staticBg && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncHeight) : null
    if (ro && el) ro.observe(el)

    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => ro?.disconnect()
    let frame = 0
    const update = () => {
      frame = 0
      const h = el.offsetHeight || window.innerHeight
      const p = Math.min(1, Math.max(0, window.scrollY / (h * 0.75)))
      root.style.setProperty('--hp', p.toFixed(3))
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      ro?.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      root.style.removeProperty('--hp')
    }
  }, [])
  return ref
}

const delay = (ms: number) => ({ '--d': `${ms}ms` } as CSSProperties)

// ---------- ① البطل — يملأ الشاشة (100vh) خلف الشريط العلوي الشفاف ----------
function Hero({ consultUrl }: { consultUrl: string | null }) {
  const company = useCompany()
  // تمييز آخر كلمتين من العنوان بتدرّج ذهبي
  const words = company.heroTitle.trim().split(/\s+/)
  const split = words.length > 4 ? words.length - 2 : words.length
  const lead = words.slice(0, split).join(' ')
  const highlight = words.slice(split).join(' ')

  const sectionRef = useHeroScrollFade()
  // صورة البطل موجودة مسبقاً في HTML (index.html) عند فتح الموقع على الرئيسية مباشرة:
  // تُرسم قبل JavaScript فيصبح أكبر عنصر (LCP) مستقلاً عن تحميل الكود. عند الوصول للرئيسية
  // بالتنقل داخل الموقع لا توجد، فيرسم المكوّن صورته بنفسه.
  const [hasStaticBg] = useState(() => typeof document !== 'undefined' && !!document.getElementById(STATIC_HERO_ID))
  // أول فتح مباشر للرئيسية: نص البطل مرسوم مسبقاً من index.html (#home-shell) ⇒ يظهر فوراً بلا حركة دخول
  // (وإلا يختفي ثم يعود). عند التنقل داخل الموقع تبقى حركة الدخول كما هي.
  const [skipIntro] = useState(() => typeof document !== 'undefined' && !!document.getElementById('home-shell'))
  const a = (cls: string) => (skipIntro ? '' : cls)

  return (
    <section
      ref={sectionRef}
      className="relative isolate -mt-16 lg:-mt-[72px] min-h-screen flex items-center overflow-hidden text-white"
      style={{ backgroundColor: hasStaticBg ? undefined : NIGHT, minHeight: '100svh' }}
    >
      {/* الصورة + طبقات التعتيم (الصورة تتحرك أبطأ من الصفحة: Parallax) */}
      {!hasStaticBg && (
        <div className="absolute inset-0 -z-30 hero-parallax" aria-hidden>
          <img
            src={HERO_IMG.src}
            srcSet={HERO_IMG.srcSet}
            sizes="100vw"
            alt=""
            decoding="async"
            className="w-full h-full object-cover ken-burns"
          />
        </div>
      )}
      <div className="absolute inset-0 -z-20 bg-gradient-to-l from-[#06170f]/95 via-[#06170f]/70 to-[#06170f]/20" aria-hidden />
      <div className="absolute inset-0 -z-20 bg-[#06170f]/45 lg:hidden" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 h-48 -z-20 bg-gradient-to-t from-[#06170f] to-transparent" aria-hidden />
      <div className="absolute -top-40 left-[6%] -z-10 w-[760px] h-[760px] rounded-full glow-gold sun-glow pointer-events-none" aria-hidden />
      <div
        className="absolute inset-0 -z-10 opacity-[0.07] pointer-events-none"
        style={{ backgroundImage: 'linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)', backgroundSize: '64px 64px', maskImage: 'radial-gradient(ellipse at 70% 40%, black 10%, transparent 70%)', WebkitMaskImage: 'radial-gradient(ellipse at 70% 40%, black 10%, transparent 70%)' }}
        aria-hidden
      />

      <div className="hero-fade site-container w-full pt-32 pb-28 lg:pt-36 grid gap-10 lg:gap-12 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-7">
          <p className={`${a('hero-in')} inline-flex items-center gap-2 rounded-full glass-dark px-4 py-1.5 text-sm font-medium text-white/90`} style={delay(100)}>
            <span className="relative flex w-2.5 h-2.5" aria-hidden>
              <span className="absolute inset-0 rounded-full bg-[#F2B53A] animate-ping opacity-70" />
              <span className="relative w-2.5 h-2.5 rounded-full bg-[#F2B53A]" />
            </span>
            {company.tagline}
          </p>

          <h1 className={`${a('hero-rise')} mt-6 text-[2.35rem] leading-[1.45] sm:text-6xl sm:leading-[1.4] xl:text-7xl xl:leading-[1.35] font-extrabold text-white`} style={delay(250)}>
            {lead}{highlight && <> <span className="text-sun-gradient">{highlight}</span></>}
          </h1>

          <p className={`${a('hero-in')} mt-6 text-lg sm:text-xl text-white/75 leading-relaxed max-w-2xl`} style={delay(400)}>
            {company.heroSubtitle}
          </p>

          <div className={`${a('hero-in')} mt-9 flex flex-col sm:flex-row gap-3`} style={delay(550)}>
            <Link
              to="/calculator"
              className="btn-shine relative overflow-hidden inline-flex items-center justify-center gap-2 h-14 px-8 rounded-lg border border-[#F2B53A] bg-gradient-to-l from-[#F2B53A] to-[#D9951A] text-lg font-bold text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.3)] shadow-[0_10px_40px_-10px_rgb(242_181_58/0.7)] hover:-translate-y-0.5 hover:brightness-105 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#06170f]"
            >
              <CalculatorIcon className="w-5 h-5 text-white drop-shadow" aria-hidden />
              احسب منظومتك
            </Link>
            {consultUrl ? (
              <a href={consultUrl} target="_blank" rel="noopener noreferrer" className="glass-dark inline-flex items-center justify-center gap-2 h-14 px-8 rounded-lg font-bold text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B53A]">
                <WhatsAppIcon className="w-5 h-5 text-[#25D366]" />
                تواصل عبر واتساب
              </a>
            ) : (
              <Link to="/shop" className="glass-dark inline-flex items-center justify-center gap-2 h-14 px-8 rounded-lg font-bold text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B53A]">
                تصفّح المنتجات
                <ArrowLeft className="w-5 h-5" aria-hidden />
              </Link>
            )}
          </div>

          <ul className={`${a('hero-in')} mt-10 flex flex-wrap gap-x-6 gap-y-3`} style={delay(700)}>
            {HERO_POINTS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2 text-sm text-white/80">
                <Icon className="w-5 h-5 text-[#F2B53A]" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
        </div>

        {/* بطاقة زجاجية: مكوّنات المنظومة (توضيحية) — على الجوال تحت النص، وعلى الحاسوب على اليسار */}
        <div className="w-full max-w-md mx-auto lg:max-w-none lg:mx-0 lg:col-span-5">
          <div className="hero-in" style={delay(800)}>
            <EnergyFlowCard />
          </div>
        </div>
      </div>

      {/* مؤشر التمرير */}
      <a href="#solutions" className="hero-fade-fast absolute bottom-7 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-white/60 hover:text-white transition-colors" aria-label="انتقل إلى الحلول">
        <span className="w-6 h-10 rounded-full border-2 border-current flex justify-center pt-2" aria-hidden>
          <span className="w-1 h-2 rounded-full bg-current scroll-dot" />
        </span>
      </a>
    </section>
  )
}

// ---------- شريط متحرك ----------
function Marquee() {
  const items = [...MARQUEE, ...MARQUEE]
  return (
    <div className="marquee relative overflow-hidden border-b border-white/10 py-5" style={{ backgroundColor: NIGHT }} aria-hidden>
      <div className="marquee-track flex w-max">
        {items.map((t, i) => (
          <span key={i} className="flex items-center gap-10 pe-10 text-white/70 text-base sm:text-lg font-bold whitespace-nowrap">
            {t}
            <Sun className="w-4 h-4 text-[#F2B53A]" />
          </span>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#06170f] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#06170f] to-transparent" />
    </div>
  )
}

// ---------- ② الحلول ----------
function Solutions() {
  const { solutions } = useCompany()
  if (solutions.length === 0) return null
  return (
    <section id="solutions" className="site-section sm:py-28 scroll-mt-20">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="الحلول" title="منظومات لكل استخدام" description="نصمّم المنظومة حسب طبيعة الاستهلاك، لا حسب قالب جاهز." />
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {solutions.map((s, i) => {
            const Icon = SOLUTION_ICONS[s.key] ?? HomeIcon
            const img = SOLUTION_IMAGES[s.key] ?? fieldImg
            return (
              <Reveal key={s.key} as="article" delay={i * 110} className="group relative isolate aspect-[4/3] sm:aspect-[4/5] rounded-3xl overflow-hidden shadow-lift">
                <img src={img} alt="" loading="lazy" className="absolute inset-0 -z-20 w-full h-full object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-110" />
                <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#06170f] via-[#06170f]/55 to-transparent transition-opacity duration-500" aria-hidden />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <span className="w-12 h-12 rounded-2xl bg-[#F2B53A] text-[#06170f] flex items-center justify-center mb-4 transition-transform duration-500 group-hover:-translate-y-1 group-hover:rotate-6" aria-hidden>
                    <Icon className="w-6 h-6" />
                  </span>
                  <h3 className="text-xl font-extrabold text-white">{s.title}</h3>
                  <p className="mt-2 text-sm text-white/75 leading-relaxed">{s.description}</p>
                </div>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ---------- ③ منتجات مميزة ----------
function FeaturedProducts() {
  const { products, isLoading, error } = useFeaturedProducts()
  return (
    <section className="site-section sm:py-28 bg-surface border-y border-line">
      <div className="site-container">
        <Reveal>
          <SectionHeading
            eyebrow="المنتجات"
            title="منتجات مميزة"
            description="معدات مختارة بمواصفات واضحة وأسعار محدّثة."
            action={
              <Link to="/shop" className="group inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:text-primary-700">
                كل المنتجات <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" aria-hidden />
              </Link>
            }
          />
        </Reveal>
        {isLoading ? (
          <ProductGridSkeleton count={3} />
        ) : error ? (
          <ErrorState title="تعذّر تحميل المنتجات" />
        ) : products.length === 0 ? (
          <EmptyState
            title="لا توجد منتجات مميزة حالياً"
            description="تصفّح الكتالوج الكامل لمعرفة المنتجات المتوفرة."
            action={<Link to="/shop" className={buttonClasses('secondary')}>تصفّح المنتجات</Link>}
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((p, i) => (
              <Reveal key={p.id} delay={(i % 3) * 110}>
                <div className="h-full transition-transform duration-300 hover:-translate-y-1.5">
                  <ProductCard product={p} />
                </div>
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

// ---------- ④ معاينة الحاسبة ----------
// أجهزة شائعة يختار الزائر عددها، ثم تُفتح الحاسبة بهذه القيم
const QUICK_APPLIANCES = ['ثلاجة', 'تلفزيون LED', 'إضاءة LED (لمبة)', 'مروحة سقف', 'غسالة ملابس', 'مكيف هواء (1.5 حصان)']

function CalculatorPreview() {
  const navigate = useNavigate()
  const [counts, setCounts] = useState<Record<string, number>>({ 'ثلاجة': 1, 'تلفزيون LED': 1, 'إضاءة LED (لمبة)': 6 })
  const items = COMMON_APPLIANCES.filter(a => QUICK_APPLIANCES.includes(a.name))
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const watts = items.reduce((sum, a) => sum + a.watts * (counts[a.name] ?? 0), 0)

  const change = (name: string, delta: number) =>
    setCounts(prev => ({ ...prev, [name]: Math.max(0, Math.min(50, (prev[name] ?? 0) + delta)) }))

  const open = () => {
    const prefill: CalculatorPrefill = {
      appliances: items.filter(a => (counts[a.name] ?? 0) > 0).map(a => ({ ...a, quantity: counts[a.name] })),
    }
    navigate('/calculator', { state: prefill })
  }

  return (
    <section className="relative isolate overflow-hidden py-20 sm:py-28 text-white" style={{ backgroundColor: NIGHT }}>
      <img src={fieldImg} alt="" aria-hidden loading="lazy" className="absolute inset-0 -z-20 w-full h-full object-cover opacity-20" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-l from-[#06170f] via-[#06170f]/85 to-[#06170f]/60" aria-hidden />
      <div className="absolute -bottom-40 -left-20 -z-10 w-[700px] h-[700px] rounded-full glow-gold opacity-70 sun-glow" aria-hidden />

      <div className="site-container grid gap-10 lg:grid-cols-5 lg:items-center">
        <Reveal variant="start" className="lg:col-span-2">
          <p className="text-sm font-bold text-[#F2B53A] mb-3">الحاسبة الشمسية</p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white leading-tight">كم منظومة تحتاج؟</h2>
          <p className="mt-4 text-white/70 leading-relaxed">
            اختر أجهزتك الأساسية وعددها، ثم أكمل التفاصيل في الحاسبة لتحصل على عدد الألواح وسعة البطاريات وحجم الإنفرتر.
          </p>
          <div className="mt-8 inline-flex items-center gap-4 rounded-2xl glass-dark px-5 py-4">
            <Zap className="w-8 h-8 text-[#F2B53A]" aria-hidden />
            <div>
              <p className="text-xs text-white/60">الحمل التقريبي لاختيارك</p>
              <p className="text-2xl font-extrabold text-white nums" dir="ltr" aria-live="polite">{formatUnit(watts, 'W', 0)}</p>
            </div>
          </div>
        </Reveal>
        <Reveal variant="end" delay={150} className="lg:col-span-3 bg-surface text-fg border border-line rounded-3xl p-4 sm:p-7 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)]">
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {items.map(a => {
              const n = counts[a.name] ?? 0
              return (
                <li key={a.name} className={cn('flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors', n > 0 ? 'border-primary-300 bg-primary-50' : 'border-line')}>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-fg truncate">{a.name}</span>
                    <span className="block text-xs text-fg-muted nums" dir="ltr">{formatUnit(a.watts, 'W', 0)}</span>
                  </span>
                  <span className="flex items-center gap-1 flex-shrink-0">
                    <button type="button" onClick={() => change(a.name, -1)} disabled={n === 0} className="icon-btn w-9 h-9 p-0" aria-label={`إنقاص ${a.name}`}>
                      <Minus className="w-4 h-4" aria-hidden />
                    </button>
                    <span className="w-6 text-center font-bold text-fg nums" aria-live="polite">{formatNumber(n, 0)}</span>
                    <button type="button" onClick={() => change(a.name, 1)} className="icon-btn w-9 h-9 p-0" aria-label={`زيادة ${a.name}`}>
                      <Plus className="w-4 h-4" aria-hidden />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
          <Button size="lg" className="w-full mt-5" onClick={open} disabled={total === 0} icon={<CalculatorIcon className="w-5 h-5" aria-hidden />}>
            أكمل في الحاسبة
          </Button>
        </Reveal>
      </div>
    </section>
  )
}

// ---------- ⑤ الخدمات ----------
function Services() {
  const { services } = useCompany()
  if (services.length === 0) return null
  return (
    <section className="site-section sm:py-28">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="الخدمات" title="من الدراسة حتى الصيانة" description="فريق واحد يرافقك في كل مرحلة، فلا تضيع المسؤولية بين أكثر من جهة." />
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((s, i) => {
            const Icon = SERVICE_ICONS[s.key] ?? Wrench
            const img = SERVICE_IMAGES[s.key] ?? panelsImg
            return (
              <Reveal key={s.key} delay={i * 110}>
              <article className="group h-full bg-surface rounded-3xl border border-line overflow-hidden transition-all duration-500 hover:-translate-y-1.5 hover:shadow-lift hover:border-primary-200">
                <div className="relative aspect-[16/11] overflow-hidden">
                  <img src={img} alt="" loading="lazy" className="w-full h-full object-cover transition-transform duration-[1200ms] group-hover:scale-110" />
                  <span className="absolute top-3 start-3 rounded-full bg-[#06170f]/80 px-2.5 py-1 text-xs font-bold text-white nums" aria-hidden>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </div>
                <div className="p-5 relative">
                  <span className="absolute -top-6 end-5 w-12 h-12 rounded-2xl bg-primary-500 text-[#F2B53A] flex items-center justify-center shadow-lift ring-4 ring-surface" aria-hidden>
                    <Icon className="w-6 h-6" />
                  </span>
                  <h3 className="font-extrabold text-lg text-fg">{s.title}</h3>
                  <p className="mt-2 text-sm text-fg-muted leading-relaxed">{s.description}</p>
                </div>
              </article>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ---------- ⑥ عن الشركة + أرقام (فقط إن أدخلها المدير) ----------
function About() {
  const company = useCompany()
  return (
    <section className="site-section sm:py-28 bg-surface border-y border-line overflow-hidden">
      <div className="site-container grid gap-12 lg:grid-cols-2 lg:items-center">
        <Reveal variant="end" className="relative order-last lg:order-first">
          <div className="aspect-[4/3] rounded-3xl overflow-hidden shadow-lift">
            <img src={installImg} alt="فني يركّب ألواحاً شمسية على سطح" loading="lazy" className="w-full h-full object-cover" />
          </div>
          <div className="absolute -bottom-6 start-6 sm:start-10 max-w-[260px] rounded-2xl bg-primary-500 text-white p-5 shadow-lift float-y" style={{ animationDuration: '7s' }}>
            <ShieldCheck className="w-8 h-8 text-[#F2B53A] mb-2" aria-hidden />
            <p className="font-bold leading-snug">نصمّم المنظومة على استهلاكك الحقيقي</p>
          </div>
          <div className="absolute -top-5 -end-5 w-28 h-28 rounded-3xl bg-[#F2B53A]/90 -z-10 hidden sm:block" aria-hidden />
        </Reveal>
        <Reveal variant="start" delay={120}>
          <SectionHeading className="mb-0 sm:mb-0" eyebrow="من نحن" title={company.name} description={company.about} />
          <ul className="mt-6 space-y-3">
            {['دراسة فنية قبل أي عرض سعر', 'مكوّنات بمواصفات مكتوبة وواضحة', 'تسليم بعد اختبار كامل للمنظومة'].map(t => (
              <li key={t} className="flex items-center gap-3 text-fg">
                <CheckCircle2 className="w-5 h-5 text-primary-500 flex-shrink-0" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          {company.stats.length > 0 && (
            <dl className="mt-8 grid grid-cols-2 gap-4">
              {company.stats.map(s => (
                <div key={s.label} className="rounded-2xl bg-bg border border-line p-4">
                  <dt className="text-sm text-fg-muted">{s.label}</dt>
                  <dd className="mt-1 text-3xl font-extrabold text-primary-600 nums">{s.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <Link to="/contact" className="group mt-8 inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:text-primary-700">
            المزيد عنّا وطرق التواصل <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" aria-hidden />
          </Link>
        </Reveal>
      </div>
    </section>
  )
}

// ---------- ⑦ كيف نعمل ----------
function HowWeWork() {
  const { ref, inView } = useInView<HTMLOListElement>()
  return (
    <section className="site-section sm:py-28">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="كيف نعمل" title="أربع خطوات واضحة" align="center" />
        </Reveal>
        <ol ref={ref} className={cn('relative grid gap-8 sm:grid-cols-2 lg:grid-cols-4', inView && 'is-visible')}>
          {/* خط يربط الخطوات (حاسوب) */}
          <span className="draw-line hidden lg:block absolute top-7 right-[12.5%] left-[12.5%] h-0.5 bg-gradient-to-l from-[#F2B53A] via-primary-400 to-primary-600" aria-hidden />
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className={cn('reveal reveal-up relative text-center', inView && 'is-visible')}
              style={{ '--reveal-delay': `${200 + i * 180}ms` } as CSSProperties}
            >
              <span className="relative mx-auto w-14 h-14 rounded-2xl bg-[#F2B53A] text-[#06170f] text-xl font-extrabold flex items-center justify-center nums shadow-[0_10px_30px_-8px_rgb(242_181_58/0.7)] ring-8 ring-bg" aria-hidden>
                {formatNumber(i + 1, 0)}
              </span>
              <h3 className="mt-5 font-extrabold text-lg text-fg">{s.title}</h3>
              <p className="mt-2 text-sm text-fg-muted leading-relaxed max-w-[240px] mx-auto">{s.desc}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// ---------- ⑧ دعوة للتواصل ----------
function ContactCta({ consultUrl }: { consultUrl: string | null }) {
  return (
    <section className="pb-20 sm:pb-28">
      <div className="site-container">
        <Reveal variant="zoom" className="relative isolate overflow-hidden rounded-[2rem] px-6 py-14 sm:px-14 sm:py-20 text-white" >
          <div className="absolute inset-0 -z-30" style={{ backgroundColor: NIGHT }} aria-hidden />
          <img src={ctaImg} alt="" aria-hidden loading="lazy" className="absolute inset-0 -z-20 w-full h-full object-cover opacity-50" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-l from-[#06170f] via-[#06170f]/80 to-[#06170f]/30" aria-hidden />
          <div className="absolute -top-24 left-10 -z-10 w-[480px] h-[480px] rounded-full glow-gold sun-glow" aria-hidden />
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white leading-[1.6]">
                جاهز لتبدأ؟ <span className="text-sun-gradient">الشمس جاهزة.</span>
              </h2>
              <p className="mt-4 text-white/75 leading-relaxed text-lg">احسب احتياجك بالحاسبة، أو تواصل معنا مباشرة لدراسة منظومتك.</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              {consultUrl && (
                <a href={consultUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('accent', 'lg', 'h-14 px-8')}>
                  <WhatsAppIcon className="w-5 h-5" />
                  اطلب استشارة
                </a>
              )}
              <Link to={consultUrl ? '/calculator' : '/contact'} className="glass-dark inline-flex items-center justify-center gap-2 h-14 px-8 rounded-lg font-bold text-white hover:bg-white/15 transition-colors">
                {consultUrl ? 'جرّب الحاسبة' : 'تواصل معنا'}
                <ArrowLeft className="w-5 h-5" aria-hidden />
              </Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
