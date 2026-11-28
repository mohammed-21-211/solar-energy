import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Building2, Calculator as CalculatorIcon, ClipboardList, Factory, Home as HomeIcon,
  Minus, PackageCheck, Plus, Sprout, Wrench, HardHat, type LucideIcon,
} from 'lucide-react'
import { useFeaturedProducts } from '../hooks/useProducts'
import { COMMON_APPLIANCES } from '../hooks/useSolarCalculator'
import { useCompany } from '../context/CompanyContext'
import { whatsappUrl } from '../lib/whatsapp'
import { formatNumber, formatUnit } from '../lib/format'
import ProductCard, { ProductGridSkeleton } from '../components/ProductCard'
import SectionHeading from '../components/site/SectionHeading'
import WhatsAppIcon from '../components/site/WhatsAppIcon'
import { buttonClasses } from '../components/ui/buttonStyles'
import { EmptyState, ErrorState } from '../components/ui/States'
import Button from '../components/ui/Button'
import { cn } from '../lib/cn'
import type { CalculatorPrefill } from './Calculator'
import installPhoto from '../assets/sun-2.jpeg'

// ======================================================
// الصفحة الرئيسية — المحتوى من إعدادات الشركة (CompanyContext)
// لا أرقام إنجاز ولا شهادات ثابتة: قسم الأرقام يظهر فقط إن أدخلها المدير.
// ======================================================

const SOLUTION_ICONS: Record<string, LucideIcon> = {
  residential: HomeIcon, agricultural: Sprout, commercial: Building2, industrial: Factory,
}
const SERVICE_ICONS: Record<string, LucideIcon> = {
  study: ClipboardList, supply: PackageCheck, install: HardHat, maintenance: Wrench,
}

const STEPS = [
  { title: 'تواصل وحصر الأحمال', desc: 'نتعرّف على أجهزتك وساعات تشغيلها، أو تستخدم الحاسبة.' },
  { title: 'عرض منظومة مناسبة', desc: 'نقترح المكوّنات والسعة بناءً على الاستهلاك الفعلي.' },
  { title: 'التوريد والتركيب', desc: 'نورّد المعدات ونركّبها ونختبر المنظومة قبل التسليم.' },
  { title: 'المتابعة', desc: 'صيانة دورية ودعم عند الحاجة.' },
]

export default function Home() {
  const company = useCompany()
  const consultUrl = whatsappUrl(company.whatsapp, `مرحباً ${company.name}، أرغب بطلب استشارة لمنظومة طاقة شمسية.`)

  return (
    <>
      <Hero consultUrl={consultUrl} />
      <Solutions />
      <FeaturedProducts />
      <CalculatorPreview />
      <Services />
      <About />
      <HowWeWork />
      <ContactCta consultUrl={consultUrl} />
    </>
  )
}

// ---------- ① البطل ----------
function Hero({ consultUrl }: { consultUrl: string | null }) {
  const company = useCompany()
  return (
    <section className="bg-surface border-b border-line">
      <div className="site-container py-10 sm:py-16 lg:py-20 grid gap-10 lg:grid-cols-2 lg:items-center">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-primary-50 text-primary-700 px-3 py-1 text-sm font-medium mb-5">
            <span className="w-2 h-2 rounded-full bg-accent-400" aria-hidden />
            {company.tagline}
          </p>
          <h1 className="text-[2rem] leading-tight sm:text-5xl sm:leading-tight font-extrabold text-fg">{company.heroTitle}</h1>
          <p className="mt-5 text-lg text-fg-muted leading-relaxed max-w-xl">{company.heroSubtitle}</p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link to="/calculator" className={buttonClasses('primary', 'lg')}>
              <CalculatorIcon className="w-5 h-5" aria-hidden />
              احسب منظومتك
            </Link>
            {consultUrl ? (
              <a href={consultUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'lg')}>
                <WhatsAppIcon className="w-5 h-5 text-success-600" />
                تواصل عبر واتساب
              </a>
            ) : (
              <Link to="/shop" className={buttonClasses('secondary', 'lg')}>تصفّح المنتجات</Link>
            )}
          </div>
        </div>
        <div className="relative">
          <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-line bg-neutral-100">
            <img
              src="https://images.unsplash.com/photo-1509391366360-2e959784a276?w=1000&q=75&auto=format&fit=crop"
              alt="ألواح طاقة شمسية مركّبة على سطح"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------- ② الحلول ----------
function Solutions() {
  const { solutions } = useCompany()
  if (solutions.length === 0) return null
  return (
    <section id="solutions" className="site-section scroll-mt-20">
      <div className="site-container">
        <SectionHeading eyebrow="الحلول" title="منظومات لكل استخدام" description="نصمّم المنظومة حسب طبيعة الاستهلاك، لا حسب قالب جاهز." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {solutions.map(s => {
            const Icon = SOLUTION_ICONS[s.key] ?? HomeIcon
            return (
              <article key={s.key} className="bg-surface border border-line rounded-xl p-5">
                <span className="w-11 h-11 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center mb-4" aria-hidden>
                  <Icon className="w-6 h-6" />
                </span>
                <h3 className="text-lg font-bold text-fg">{s.title}</h3>
                <p className="mt-2 text-sm text-fg-muted leading-relaxed">{s.description}</p>
              </article>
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
    <section className="site-section bg-surface border-y border-line">
      <div className="site-container">
        <SectionHeading
          eyebrow="المنتجات"
          title="منتجات مميزة"
          action={
            <Link to="/shop" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:text-primary-700">
              كل المنتجات <ArrowLeft className="w-4 h-4" aria-hidden />
            </Link>
          }
        />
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
            {products.map(p => <ProductCard key={p.id} product={p} />)}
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

  const change = (name: string, delta: number) =>
    setCounts(prev => ({ ...prev, [name]: Math.max(0, Math.min(50, (prev[name] ?? 0) + delta)) }))

  const open = () => {
    const prefill: CalculatorPrefill = {
      appliances: items.filter(a => (counts[a.name] ?? 0) > 0).map(a => ({ ...a, quantity: counts[a.name] })),
    }
    navigate('/calculator', { state: prefill })
  }

  return (
    <section className="site-section">
      <div className="site-container grid gap-8 lg:grid-cols-5 lg:items-center">
        <div className="lg:col-span-2">
          <SectionHeading
            className="mb-0 sm:mb-0"
            eyebrow="الحاسبة الشمسية"
            title="كم منظومة تحتاج؟"
            description="اختر أجهزتك الأساسية وعددها، ثم أكمل التفاصيل في الحاسبة لتحصل على عدد الألواح وسعة البطاريات وحجم الإنفرتر."
          />
        </div>
        <div className="lg:col-span-3 bg-surface border border-line rounded-2xl p-4 sm:p-6">
          <ul className="grid gap-2 sm:grid-cols-2">
            {items.map(a => {
              const n = counts[a.name] ?? 0
              return (
                <li key={a.name} className={cn('flex items-center justify-between gap-3 rounded-xl border px-3 py-2', n > 0 ? 'border-primary-300 bg-primary-50' : 'border-line')}>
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
          <Button size="lg" className="w-full mt-4" onClick={open} disabled={total === 0} icon={<CalculatorIcon className="w-5 h-5" aria-hidden />}>
            أكمل في الحاسبة
          </Button>
        </div>
      </div>
    </section>
  )
}

// ---------- ⑤ الخدمات ----------
function Services() {
  const { services } = useCompany()
  if (services.length === 0) return null
  return (
    <section className="site-section bg-surface border-y border-line">
      <div className="site-container">
        <SectionHeading eyebrow="الخدمات" title="من الدراسة حتى الصيانة" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {services.map(s => {
            const Icon = SERVICE_ICONS[s.key] ?? Wrench
            return (
              <article key={s.key} className="rounded-xl border border-line p-5">
                <Icon className="w-6 h-6 text-accent-700 mb-3" aria-hidden />
                <h3 className="font-bold text-fg">{s.title}</h3>
                <p className="mt-2 text-sm text-fg-muted leading-relaxed">{s.description}</p>
              </article>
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
    <section className="site-section">
      <div className="site-container grid gap-8 lg:grid-cols-2 lg:items-center">
        <div className="aspect-[16/10] rounded-2xl overflow-hidden border border-line bg-neutral-100 order-last lg:order-first">
          <img src={installPhoto} alt="" loading="lazy" className="w-full h-full object-cover" />
        </div>
        <div>
          <SectionHeading className="mb-0 sm:mb-0" eyebrow="من نحن" title={company.name} description={company.about} />
          {company.stats.length > 0 && (
            <dl className="mt-8 grid grid-cols-2 gap-4">
              {company.stats.map(s => (
                <div key={s.label} className="rounded-xl bg-surface border border-line p-4">
                  <dt className="text-sm text-fg-muted">{s.label}</dt>
                  <dd className="mt-1 text-2xl font-extrabold text-fg nums">{s.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <Link to="/contact" className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:text-primary-700">
            المزيد عنّا وطرق التواصل <ArrowLeft className="w-4 h-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  )
}

// ---------- ⑦ كيف نعمل ----------
function HowWeWork() {
  return (
    <section className="site-section bg-surface border-y border-line">
      <div className="site-container">
        <SectionHeading eyebrow="كيف نعمل" title="أربع خطوات واضحة" align="center" />
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-line p-5">
              <span className="w-9 h-9 rounded-full bg-accent-400 text-neutral-900 font-extrabold flex items-center justify-center nums mb-4" aria-hidden>{formatNumber(i + 1, 0)}</span>
              <h3 className="font-bold text-fg">{s.title}</h3>
              <p className="mt-2 text-sm text-fg-muted leading-relaxed">{s.desc}</p>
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
    <section className="site-section">
      <div className="site-container">
        {/* on-night: يثبّت قيم الوضع الفاتح ⇒ أخضر داكن في الوضعين (نص أبيض 7.96:1) */}
        <div className="on-night rounded-2xl bg-primary-500 px-6 py-10 sm:px-12 sm:py-14 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">جاهز لتبدأ؟</h2>
            <p className="mt-3 text-white/80 leading-relaxed">احسب احتياجك بالحاسبة، أو تواصل معنا مباشرة لدراسة منظومتك.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            {consultUrl && (
              <a href={consultUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('accent', 'lg')}>
                <WhatsAppIcon className="w-5 h-5" />
                اطلب استشارة
              </a>
            )}
            <Link to={consultUrl ? '/calculator' : '/contact'} className={buttonClasses('secondary', 'lg', 'bg-transparent text-white border-white/40 hover:bg-white/10 hover:border-white/60')}>
              {consultUrl ? 'جرّب الحاسبة' : 'تواصل معنا'}
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
