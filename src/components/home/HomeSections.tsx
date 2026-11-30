import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, BatteryCharging, Check, ChevronDown, Cloud, CloudSun, Droplets, Gauge, Leaf, MonitorSmartphone,
  PlugZap, ScanSearch, ShieldCheck, Sun, TrendingDown, Fuel, Volume2, Wrench, X, Zap, type LucideIcon,
} from 'lucide-react'
import Reveal from '../site/Reveal'
import SectionHeading from '../site/SectionHeading'
import { cn } from '../../lib/cn'

import whyImg from '../../assets/home/why.webp'
import compPanelsImg from '../../assets/home/comp-panels.webp'
import compStorageImg from '../../assets/home/comp-storage.webp'
import compMountImg from '../../assets/home/comp-mount.webp'
import compMonitorImg from '../../assets/home/comp-monitor.webp'
import generatorImg from '../../assets/home/generator.webp'
import solarCleanImg from '../../assets/home/solar-clean.webp'
import engineerImg from '../../assets/home/engineer.webp'
import tipCleanImg from '../../assets/home/tip-clean.webp'
import tipCheckImg from '../../assets/home/tip-check.webp'
import tipShadeImg from '../../assets/home/tip-shade.webp'
import faqImg from '../../assets/home/faq.webp'

// ======================================================
// أقسام محتوى إضافية للرئيسية — نصوص تعريفية عامة (بلا أرقام إنجاز أو ادعاءات)
// الصور: Unsplash، محفوظة محلياً في assets/home.
// ======================================================

const NIGHT = '#06170f'

// ---------- لماذا الطاقة الشمسية ----------
const WHY = [
  { icon: Zap, title: 'كهرباء حين تحتاجها', desc: 'تشغيل الإنارة والثلاجة والأجهزة الأساسية بعيداً عن جدول التقنين وساعات الانقطاع.' },
  { icon: TrendingDown, title: 'وداعاً لفاتورة الأمبيرات', desc: 'تدفع ثمن المنظومة مرة واحدة، بدل اشتراك شهري ومازوت يرتفع سعره باستمرار.' },
  { icon: Sun, title: 'شمس وفيرة معظم السنة', desc: 'ساعات الإشعاع الطويلة في سوريا تجعل الألواح تنتج بكفاءة عالية في أغلب الأشهر.' },
  { icon: Leaf, title: 'هدوء وهواء نظيف', desc: 'لا ضجيج مولدات ولا دخان أمام البيت، ولا حاجة لتخزين وقود.' },
]

export function WhySolar() {
  return (
    <section className="site-section sm:py-28 overflow-hidden">
      <div className="site-container grid gap-12 lg:grid-cols-2 lg:items-center">
        <Reveal variant="start">
          <SectionHeading
            className="mb-8 sm:mb-8"
            eyebrow="لماذا الطاقة الشمسية؟"
            title="استقلال كهربائي لمنزلك وعملك"
            description="الطاقة الشمسية لم تعد رفاهية؛ أصبحت الحل الأكثر استقراراً لمواجهة الانقطاع وارتفاع تكاليف البدائل."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {WHY.map(({ icon: Icon, title, desc }, i) => (
              <Reveal key={title} delay={i * 100} className="group rounded-2xl border border-line bg-surface p-5 transition-all duration-500 hover:border-primary-200 hover:shadow-lift">
                <span className="w-11 h-11 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center mb-3 transition-colors group-hover:bg-primary-500 group-hover:text-white" aria-hidden>
                  <Icon className="w-5 h-5" />
                </span>
                <h3 className="font-extrabold text-fg">{title}</h3>
                <p className="mt-1.5 text-sm text-fg-muted leading-relaxed">{desc}</p>
              </Reveal>
            ))}
          </div>
        </Reveal>

        <Reveal variant="end" delay={120} className="relative">
          <div className="aspect-[4/3] lg:aspect-[4/5] rounded-[2rem] overflow-hidden shadow-lift">
            <img src={whyImg} alt="ألواح شمسية على أسطح منازل سكنية" loading="lazy" className="w-full h-full object-cover" />
          </div>
          <div className="absolute -bottom-6 end-4 sm:-end-6 rounded-2xl bg-surface border border-line shadow-lift p-4 flex items-center gap-3 float-y" style={{ animationDuration: '7s' }}>
            <span className="w-12 h-12 rounded-xl bg-[#F2B53A] text-[#06170f] flex items-center justify-center" aria-hidden>
              <CloudSun className="w-6 h-6" />
            </span>
            <div>
              <p className="text-xs text-fg-muted">إنتاج نهاري</p>
              <p className="font-extrabold text-fg">وتخزين لساعات الليل</p>
            </div>
          </div>
          <div className="absolute -top-6 -start-6 w-32 h-32 rounded-full border-[10px] border-[#F2B53A]/30 -z-10 hidden sm:block" aria-hidden />
        </Reveal>
      </div>
    </section>
  )
}

// ---------- مكوّنات المنظومة (تبويبات) ----------
const COMPONENTS: { key: string; label: string; icon: LucideIcon; img: string; title: string; desc: string; points: string[] }[] = [
  {
    key: 'panels', label: 'الألواح', icon: Sun, img: compPanelsImg,
    title: 'ألواح أحادية البلورة عالية الكفاءة',
    desc: 'قلب المنظومة. نختار ألواحاً بقدرة ومواصفات تناسب مساحة سطحك واتجاهه، مع ضمان أداء طويل الأمد من الشركة المصنّعة.',
    points: ['تقنيات Half-Cut و Bifacial حسب الحاجة', 'تحمّل للحرارة المرتفعة والغبار', 'ضمان أداء من المصنّع'],
  },
  {
    key: 'storage', label: 'الإنفرتر والبطاريات', icon: BatteryCharging, img: compStorageImg,
    title: 'إنفرتر هجين وبطاريات ليثيوم',
    desc: 'الإنفرتر يدير الطاقة بين الألواح والبطاريات والشبكة، والبطاريات تخزّن الفائض لساعات المساء والانقطاع.',
    points: ['بطاريات LiFePO4 بعمر دورات طويل', 'تبديل تلقائي سلس عند الانقطاع', 'سعة قابلة للتوسعة لاحقاً'],
  },
  {
    key: 'mount', label: 'الهياكل والحماية', icon: ShieldCheck, img: compMountImg,
    title: 'تثبيت متين وحماية كهربائية كاملة',
    desc: 'هياكل مجلفنة مصمّمة لتحمّل الرياح، مع لوحة حماية تشمل القواطع ومانعات الصواعق والتأريض لسلامة المنزل والمعدات.',
    points: ['هياكل مجلفنة مقاومة للصدأ', 'قواطع DC/AC ومانعات صواعق', 'تأريض وتمديدات بمقاطع صحيحة'],
  },
  {
    key: 'monitor', label: 'المراقبة والصيانة', icon: MonitorSmartphone, img: compMonitorImg,
    title: 'متابعة الأداء وصيانة دورية',
    desc: 'تتابع إنتاج منظومتك وحالة البطاريات من هاتفك، ونزورك دورياً لتنظيف الألواح وفحص التوصيلات قبل أن تتحول المشكلة الصغيرة إلى عطل.',
    points: ['مراقبة عبر تطبيق الهاتف (حسب الإنفرتر)', 'تنظيف وفحص دوري', 'استجابة سريعة للأعطال'],
  },
]

export function SystemComponents() {
  const [active, setActive] = useState(COMPONENTS[0].key)
  const current = COMPONENTS.find(c => c.key === active) ?? COMPONENTS[0]
  return (
    <section className="site-section sm:py-28">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="مكوّنات المنظومة" title="كل قطعة لها دور" description="منظومة الطاقة الشمسية سلسلة متكاملة؛ قوتها من قوة أضعف حلقاتها. لذلك نهتم بكل مكوّن." align="center" />
        </Reveal>

        <Reveal className="flex flex-wrap justify-center gap-2 mb-8" >
          <div role="tablist" aria-label="مكوّنات المنظومة" className="inline-flex flex-wrap justify-center gap-2 rounded-2xl bg-surface border border-line p-1.5">
            {COMPONENTS.map(({ key, label, icon: Icon }) => {
              const on = key === active
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setActive(key)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    on ? 'bg-primary-500 text-white shadow-lift' : 'text-fg-muted hover:text-fg hover:bg-neutral-100',
                  )}
                >
                  <Icon className="w-4 h-4" aria-hidden />
                  {label}
                </button>
              )
            })}
          </div>
        </Reveal>

        <div key={current.key} role="tabpanel" className="grid gap-8 lg:grid-cols-2 lg:items-center rounded-[2rem] bg-surface border border-line p-4 sm:p-6 animate-slide-up">
          <div className="relative aspect-[4/3] rounded-3xl overflow-hidden">
            <img src={current.img} alt={current.title} loading="lazy" className="w-full h-full object-cover ken-burns" />
            <span className="absolute top-4 start-4 inline-flex items-center gap-2 rounded-full glass-dark px-3 py-1.5 text-xs font-bold text-white">
              <current.icon className="w-4 h-4 text-[#F2B53A]" aria-hidden />
              {current.label}
            </span>
          </div>
          <div className="p-2 sm:p-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-fg leading-[1.4]">{current.title}</h3>
            <p className="mt-4 text-fg-muted leading-relaxed text-lg">{current.desc}</p>
            <ul className="mt-6 space-y-3">
              {current.points.map(pt => (
                <li key={pt} className="flex items-center gap-3 text-fg">
                  <span className="w-7 h-7 rounded-lg bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0" aria-hidden>
                    <Check className="w-4 h-4" />
                  </span>
                  {pt}
                </li>
              ))}
            </ul>
            <Link to="/shop" className="group mt-8 inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:text-primary-700">
              تصفّح {current.label} في المتجر <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------- أنواع المنظومات ----------
const TYPES = [
  {
    icon: PlugZap, name: 'منظومة مرتبطة بالشبكة', tag: 'On-Grid',
    desc: 'تعمل مع كهرباء الشبكة وتخفّض الاستهلاك نهاراً. مناسبة حيث الشبكة مستقرة نسبياً.',
    good: ['أقل تكلفة', 'بلا بطاريات', 'صيانة بسيطة'], bad: 'تتوقف عند انقطاع الشبكة',
  },
  {
    icon: Gauge, name: 'منظومة هجينة', tag: 'Hybrid', featured: true,
    desc: 'تجمع الألواح والبطاريات والشبكة معاً، وتبدّل بينها تلقائياً. الخيار الأكثر طلباً في سوريا.',
    good: ['كهرباء دائمة عند الانقطاع', 'تستفيد من الشبكة عند توفرها', 'مرونة في التوسعة'], bad: 'تكلفة أعلى من المرتبطة بالشبكة',
  },
  {
    icon: BatteryCharging, name: 'منظومة مستقلة', tag: 'Off-Grid',
    desc: 'لا تعتمد على الشبكة إطلاقاً. مثالية للمزارع والآبار والمواقع البعيدة.',
    good: ['استقلال تام', 'تناسب المواقع النائية', 'مثالية لضخ المياه'], bad: 'تحتاج تصميماً دقيقاً لسعة البطاريات',
  },
]

export function SystemTypes() {
  return (
    <section className="site-section sm:py-28 bg-surface border-y border-line">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="أنواع المنظومات" title="أي منظومة تناسبك؟" description="يختلف النوع حسب استقرار الشبكة في منطقتك وطبيعة استخدامك. هذه مقارنة سريعة، والقرار النهائي بعد الدراسة." align="center" />
        </Reveal>
        <div className="grid gap-5 lg:grid-cols-3 lg:items-stretch">
          {TYPES.map((t, i) => (
            <Reveal key={t.tag} delay={i * 120}>
              <article className={cn(
                'relative h-full rounded-3xl p-6 sm:p-7 border transition-all duration-500 hover:-translate-y-1.5',
                t.featured ? 'text-white border-transparent shadow-[0_30px_60px_-25px_rgb(6_23_15/0.7)]' : 'bg-bg border-line hover:shadow-lift',
              )} style={t.featured ? { backgroundColor: NIGHT } : undefined}>
                {t.featured && (
                  <span className="absolute -top-3 start-6 rounded-full bg-[#F2B53A] text-[#06170f] px-3 py-1 text-xs font-extrabold">الأكثر طلباً</span>
                )}
                <div className="flex items-center justify-between">
                  <span className={cn('w-12 h-12 rounded-2xl flex items-center justify-center', t.featured ? 'bg-[#F2B53A] text-[#06170f]' : 'bg-primary-50 text-primary-600')} aria-hidden>
                    <t.icon className="w-6 h-6" />
                  </span>
                  <span className={cn('text-xs font-bold rounded-full px-2.5 py-1', t.featured ? 'bg-white/10 text-white/80' : 'bg-neutral-100 text-fg-muted')} dir="ltr">{t.tag}</span>
                </div>
                <h3 className={cn('mt-5 text-xl font-extrabold', t.featured ? 'text-white' : 'text-fg')}>{t.name}</h3>
                <p className={cn('mt-2 text-sm leading-relaxed', t.featured ? 'text-white/70' : 'text-fg-muted')}>{t.desc}</p>
                <ul className="mt-5 space-y-2.5">
                  {t.good.map(g => (
                    <li key={g} className="flex items-center gap-2.5 text-sm">
                      <Check className={cn('w-4 h-4 flex-shrink-0', t.featured ? 'text-[#4ADE80]' : 'text-success-600')} aria-hidden />
                      <span className={t.featured ? 'text-white/90' : 'text-fg'}>{g}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-2.5 text-sm">
                    <X className={cn('w-4 h-4 flex-shrink-0', t.featured ? 'text-white/40' : 'text-fg-muted')} aria-hidden />
                    <span className={t.featured ? 'text-white/55' : 'text-fg-muted'}>{t.bad}</span>
                  </li>
                </ul>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------- مقارنة: مولّد / أمبيرات مقابل طاقة شمسية ----------
const COMPARE: { label: string; icon: LucideIcon; gen: string; solar: string }[] = [
  { label: 'تكلفة التشغيل', icon: TrendingDown, gen: 'وقود واشتراك شهري متصاعد', solar: 'شبه معدومة بعد التركيب' },
  { label: 'الضجيج', icon: Volume2, gen: 'ضجيج مستمر أثناء التشغيل', solar: 'تشغيل صامت تماماً' },
  { label: 'الصيانة', icon: Wrench, gen: 'زيت وفلاتر وأعطال متكررة', solar: 'تنظيف وفحص دوري بسيط' },
  { label: 'البيئة', icon: Cloud, gen: 'دخان وانبعاثات أمام المنزل', solar: 'طاقة نظيفة بلا انبعاثات' },
  { label: 'التوفر', icon: Zap, gen: 'حسب ساعات الاشتراك وتوفر الوقود', solar: 'طوال النهار + المخزّن ليلاً' },
]

export function GeneratorVsSolar() {
  return (
    <section className="site-section sm:py-28">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="مقارنة" title="المولّدة أم الطاقة الشمسية؟" description="مقارنة عملية بين الاعتماد على المولدات والأمبيرات، وبين امتلاك منظومة شمسية." align="center" />
        </Reveal>

        <div className="grid gap-5 md:grid-cols-2 mb-6">
          <Reveal variant="start" className="relative aspect-[16/9] rounded-3xl overflow-hidden">
            <img src={generatorImg} alt="مولّدة كهرباء تعمل بالوقود" loading="lazy" className="w-full h-full object-cover grayscale" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" aria-hidden />
            <p className="absolute bottom-4 start-5 flex items-center gap-2 text-white font-extrabold text-xl">
              <Fuel className="w-6 h-6 text-white/70" aria-hidden /> المولّدة والأمبيرات
            </p>
          </Reveal>
          <Reveal variant="end" delay={120} className="relative aspect-[16/9] rounded-3xl overflow-hidden">
            <img src={solarCleanImg} alt="ألواح طاقة شمسية تحت سماء صافية" loading="lazy" className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#06170f]/85 to-transparent" aria-hidden />
            <p className="absolute bottom-4 start-5 flex items-center gap-2 text-white font-extrabold text-xl">
              <Sun className="w-6 h-6 text-[#F2B53A]" aria-hidden /> الطاقة الشمسية
            </p>
          </Reveal>
        </div>

        <Reveal className="rounded-3xl border border-line bg-surface overflow-hidden">
          <dl>
            {COMPARE.map(({ label, icon: Icon, gen, solar }, i) => (
              <div key={label} className={cn('grid grid-cols-1 sm:grid-cols-[200px_1fr_1fr] gap-2 sm:gap-6 px-5 py-4 items-center', i > 0 && 'border-t border-line')}>
                <dt className="flex items-center gap-2.5 font-extrabold text-fg">
                  <Icon className="w-5 h-5 text-primary-500" aria-hidden />
                  {label}
                </dt>
                <dd className="flex items-center gap-2 text-sm text-fg-muted">
                  <X className="w-4 h-4 text-danger-500 flex-shrink-0" aria-hidden />
                  {gen}
                </dd>
                <dd className="flex items-center gap-2 text-sm font-medium text-fg">
                  <Check className="w-4 h-4 text-success-600 flex-shrink-0" aria-hidden />
                  {solar}
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  )
}

// ---------- شريط صورة بتأثير ثابت (Parallax) ----------
export function QualityBand() {
  return (
    <section className="relative isolate overflow-hidden py-28 sm:py-36 text-white" style={{ backgroundColor: NIGHT }}>
      <div
        className="absolute inset-0 -z-20 bg-cover bg-center lg:bg-fixed"
        style={{ backgroundImage: `url(${engineerImg})` }}
        aria-hidden
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-l from-[#06170f]/95 via-[#06170f]/75 to-[#06170f]/40" aria-hidden />
      <div className="site-container">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-bold text-[#F2B53A] mb-4 inline-flex items-center gap-2">
            <span className="w-6 h-[3px] rounded-full bg-[#F2B53A]" aria-hidden /> التزامنا
          </p>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white leading-[1.45]">
            الجودة تبدأ من الدراسة،<br />
            <span className="text-sun-gradient">وتستمر بعد التسليم.</span>
          </h2>
          <p className="mt-6 text-lg text-white/75 leading-relaxed">
            لا نبيع ألواحاً فقط؛ نصمّم منظومة متكاملة، ونركّبها وفق أصول السلامة الكهربائية، ونبقى معك بالصيانة والدعم طوال عمرها.
          </p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { icon: ScanSearch, t: 'كشف ميداني' },
              { icon: ShieldCheck, t: 'تركيب آمن' },
              { icon: Wrench, t: 'صيانة مستمرة' },
            ].map(({ icon: Icon, t }) => (
              <div key={t} className="glass-dark rounded-2xl px-4 py-3 flex items-center gap-3">
                <Icon className="w-5 h-5 text-[#F2B53A]" aria-hidden />
                <span className="font-bold">{t}</span>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}

// ---------- نصائح للحفاظ على المنظومة ----------
const TIPS = [
  { img: tipCleanImg, icon: Droplets, title: 'نظّف الألواح بانتظام', desc: 'الغبار يخفض الإنتاج بشكل ملحوظ. نظّفها بالماء وقطعة ناعمة صباحاً أو مساءً، لا في وقت الظهيرة الحار.' },
  { img: tipCheckImg, icon: ScanSearch, title: 'افحص التوصيلات دورياً', desc: 'تأكد من عدم وجود كابلات مكشوفة أو أطراف مرتخية، واطلب فحصاً فنياً مرة أو مرتين في السنة.' },
  { img: tipShadeImg, icon: Sun, title: 'احذر من الظلال', desc: 'ظل شجرة أو خزان على لوح واحد قد يؤثر على السلسلة كلها. راجع المحيط عند أي إضافة على السطح.' },
]

export function CareTips() {
  return (
    <section className="site-section sm:py-28 bg-surface border-y border-line">
      <div className="site-container">
        <Reveal>
          <SectionHeading eyebrow="نصائح" title="حافظ على أداء منظومتك" description="عادات بسيطة تُطيل عمر المنظومة وتحافظ على إنتاجها." />
        </Reveal>
        <div className="grid gap-5 md:grid-cols-3">
          {TIPS.map(({ img, icon: Icon, title, desc }, i) => (
            <Reveal key={title} delay={i * 120}>
              <article className="group relative h-full rounded-3xl overflow-hidden bg-bg border border-line">
                <div className="aspect-[16/10] overflow-hidden">
                  <img src={img} alt="" loading="lazy" className="w-full h-full object-cover transition-transform duration-[1200ms] group-hover:scale-110" />
                </div>
                <div className="p-6">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#F2B53A] text-[#06170f] flex items-center justify-center" aria-hidden>
                      <Icon className="w-5 h-5" />
                    </span>
                    <h3 className="font-extrabold text-lg text-fg">{title}</h3>
                  </div>
                  <p className="mt-3 text-sm text-fg-muted leading-relaxed">{desc}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------- الأسئلة الشائعة ----------
const FAQ = [
  { q: 'كم لوحاً وبطارية أحتاج لمنزلي؟', a: 'يعتمد ذلك على الأجهزة التي تريد تشغيلها وساعات استخدامها. استخدم الحاسبة في الموقع لتقدير أولي، ثم نؤكد الحجم بعد كشف ميداني.' },
  { q: 'هل تعمل المنظومة في الأيام الغائمة وفي الشتاء؟', a: 'نعم، لكن بإنتاج أقل. لهذا نصمّم المنظومة بهامش يغطي أشهر الشتاء، ونحسب سعة البطاريات لتغطية فترات الغيوم القصيرة.' },
  { q: 'ما الفرق بين بطاريات الليثيوم والجل؟', a: 'بطاريات الليثيوم (LiFePO4) أطول عمراً وتتحمل تفريغاً أعمق وأخف وزناً، بينما بطاريات الجل أرخص مبدئياً لكن عمرها أقصر.' },
  { q: 'هل يمكن توسعة المنظومة لاحقاً؟', a: 'نعم، خاصة مع الإنفرترات الهجينة الحديثة. نخطط للتوسعة منذ البداية إن كنت تتوقع زيادة الاستهلاك.' },
  { q: 'كم يستغرق التركيب؟', a: 'المنظومات المنزلية تُركّب عادة خلال يوم إلى يومين بعد توفر المعدات، والمشاريع الأكبر حسب حجمها.' },
  { q: 'هل يوجد ضمان على المعدات والتركيب؟', a: 'المعدات مشمولة بضمان الشركة المصنّعة حسب كل منتج، ونوثّق ضمان كل منظومة باسمك مع متابعة الصيانة.' },
]

export function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section className="site-section sm:py-28">
      <div className="site-container grid gap-10 lg:grid-cols-5 lg:items-start">
        <Reveal variant="start" className="lg:col-span-2 lg:sticky lg:top-28">
          <SectionHeading className="mb-6 sm:mb-6" eyebrow="الأسئلة الشائعة" title="لديك سؤال؟" description="جمعنا أكثر الأسئلة التي تصلنا. إن لم تجد إجابتك، تواصل معنا مباشرة." />
          <div className="hidden lg:block aspect-[4/5] max-h-[420px] w-full rounded-3xl overflow-hidden">
            <img src={faqImg} alt="" loading="lazy" className="w-full h-full object-cover" />
          </div>
          <Link to="/contact" className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:text-primary-700">
            اسألنا مباشرة <ArrowLeft className="w-4 h-4" aria-hidden />
          </Link>
        </Reveal>
        <div className="lg:col-span-3 space-y-3">
          {FAQ.map(({ q, a }, i) => {
            const isOpen = open === i
            return (
              <Reveal key={q} delay={i * 70}>
                <div className={cn('rounded-2xl border bg-surface transition-colors', isOpen ? 'border-primary-300 shadow-lift' : 'border-line')}>
                  <h3>
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : i)}
                      aria-expanded={isOpen}
                      aria-controls={`faq-${i}`}
                      className="w-full flex items-center justify-between gap-4 px-5 py-4 text-start font-bold text-fg rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    >
                      {q}
                      <span className={cn('w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-300', isOpen ? 'bg-primary-500 text-white rotate-180' : 'bg-neutral-100 text-fg-muted')} aria-hidden>
                        <ChevronDown className="w-4 h-4" />
                      </span>
                    </button>
                  </h3>
                  <div id={`faq-${i}`} className={cn('grid transition-[grid-template-rows] duration-500 ease-out', isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                    <div className="overflow-hidden">
                      <p className="px-5 pb-5 text-fg-muted leading-relaxed">{a}</p>
                    </div>
                  </div>
                </div>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}
