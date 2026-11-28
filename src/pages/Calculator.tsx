import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Calculator as CalculatorIcon, Info, ListPlus, Plus, Save, Trash2, Zap } from 'lucide-react'
import toast from 'react-hot-toast'
import { useSolarCalculator, COMMON_APPLIANCES } from '../hooks/useSolarCalculator'
import { useAuth } from '../context/AuthContext'
import { useCompany } from '../context/CompanyContext'
import type { ApplianceInput, SolarCalculationInput } from '../types'
import { formatNumber, formatUnit } from '../lib/format'
import { whatsappUrl } from '../lib/whatsapp'
import { resultMessage } from '../lib/calculatorMessage'
import { cn } from '../lib/cn'
import { SitePageHeader } from '../components/site/SectionHeading'
import WhatsAppIcon from '../components/site/WhatsAppIcon'
import { Input } from '../components/ui/Field'
import Button from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'

// ======================================================
// الحاسبة الشمسية — تصميم جديد بنفس المعادلات (تُصحَّح في المرحلة 2)
// ======================================================

/** قيم أولية تُمرَّر من معاينة الحاسبة في الصفحة الرئيسية عبر state التنقل */
export interface CalculatorPrefill {
  appliances: Array<Omit<ApplianceInput, 'id'>>
}

let applianceCounter = 0
const newId = () => `app-${++applianceCounter}`

const DEFAULT_APPLIANCES: Array<Omit<ApplianceInput, 'id'>> = [
  { name: 'تلفزيون LED', watts: 80, hoursPerDay: 6, quantity: 1 },
  { name: 'ثلاجة', watts: 150, hoursPerDay: 8, quantity: 1 },
  { name: 'إضاءة LED', watts: 12, hoursPerDay: 6, quantity: 6 },
]

function initialAppliances(state: unknown): ApplianceInput[] {
  const prefill = (state as CalculatorPrefill | null)?.appliances
  const list = Array.isArray(prefill) && prefill.length > 0 ? prefill : DEFAULT_APPLIANCES
  return list.map(a => ({ ...a, id: newId() }))
}

export default function Calculator() {
  const location = useLocation()
  const { user } = useAuth()
  const company = useCompany()
  const { result, calculate, saveCalculation, isSaving } = useSolarCalculator()

  const [appliances, setAppliances] = useState<ApplianceInput[]>(() => initialAppliances(location.state))
  const [sunHours, setSunHours] = useState(6)
  const [batteryDays, setBatteryDays] = useState(1)
  const [presetsOpen, setPresetsOpen] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [calculatedFor, setCalculatedFor] = useState<ApplianceInput[]>([])

  const validAppliances = useMemo(() => appliances.filter(a => a.watts > 0 && a.quantity > 0), [appliances])
  const liveDailyWh = validAppliances.reduce((s, a) => s + a.watts * a.hoursPerDay * a.quantity, 0)

  const addAppliance = (preset?: (typeof COMMON_APPLIANCES)[number]) => {
    setAppliances(prev => [
      ...prev,
      preset
        ? { id: newId(), name: preset.name, watts: preset.watts, hoursPerDay: preset.hoursPerDay, quantity: 1 }
        : { id: newId(), name: '', watts: 0, hoursPerDay: 1, quantity: 1 },
    ])
    if (preset) toast.success(`أُضيف: ${preset.name}`)
  }

  const removeAppliance = (id: string) => setAppliances(prev => prev.filter(a => a.id !== id))

  const updateAppliance = (id: string, field: keyof ApplianceInput, raw: string) => {
    setAppliances(prev => prev.map(a => {
      if (a.id !== id) return a
      if (field === 'name') return { ...a, name: raw }
      const n = Math.max(0, Number(raw) || 0)
      return { ...a, [field]: field === 'hoursPerDay' ? Math.min(24, n) : n }
    }))
  }

  const buildInput = (): SolarCalculationInput => ({ appliances: validAppliances, sunHoursPerDay: sunHours, batteryDays })

  const handleCalculate = () => {
    if (validAppliances.length === 0) {
      toast.error('أدخل جهازاً واحداً على الأقل بقدرة وعدد أكبر من صفر')
      return
    }
    calculate(buildInput())
    setCalculatedFor(validAppliances)
    // على الجوال: النتيجة أسفل النموذج
    window.setTimeout(() => document.getElementById('result-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const handleSave = async () => {
    if (!saveName.trim()) { toast.error('أدخل اسماً للحساب'); return }
    const { error } = await saveCalculation(saveName.trim(), buildInput())
    if (error) toast.error(error)
    else { toast.success('حُفظ الحساب في حسابك'); setSaveName('') }
  }

  const shareUrl = result ? whatsappUrl(company.whatsapp, resultMessage(company.name, calculatedFor, result, sunHours, batteryDays)) : null

  return (
    <>
      <SitePageHeader
        title="الحاسبة الشمسية"
        description="أدخل أجهزتك وساعات تشغيلها لتحصل على تقدير لعدد الألواح وسعة البطاريات وحجم الإنفرتر."
      />

      <div className="site-container py-8 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-5">
          {/* ===== الإدخال ===== */}
          <div className="lg:col-span-3 space-y-6">
            <section className="bg-surface border border-line rounded-xl" aria-labelledby="appliances-title">
              <header className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 pt-5">
                <h2 id="appliances-title" className="text-lg font-bold text-fg">الأجهزة الكهربائية</h2>
                <p className="text-sm text-fg-muted">
                  الاستهلاك اليومي: <span className="font-bold text-fg nums" dir="ltr">{formatUnit(liveDailyWh, 'Wh', 0)}</span>
                </p>
              </header>

              {/* رؤوس الأعمدة — من sm فما فوق */}
              <div className="hidden sm:grid grid-cols-[1fr_88px_88px_72px_84px_40px] gap-2 px-5 pt-4 pb-2 text-xs font-bold text-fg-muted" aria-hidden>
                <span>الجهاز</span><span>القدرة (W)</span><span>ساعات/يوم</span><span>العدد</span><span className="text-center">Wh/يوم</span><span />
              </div>

              <ul className="divide-y divide-line sm:divide-y-0 px-4 sm:px-5 pb-2">
                {appliances.map((a, i) => {
                  const wh = a.watts * a.hoursPerDay * a.quantity
                  const label = a.name || `الجهاز ${i + 1}`
                  return (
                    <li key={a.id} className="py-3 sm:py-1.5 grid grid-cols-3 sm:grid-cols-[1fr_88px_88px_72px_84px_40px] gap-2 items-end sm:items-center">
                      <div className="col-span-3 sm:col-span-1 flex items-center gap-2">
                        <Input aria-label={`اسم ${label}`} value={a.name} onChange={e => updateAppliance(a.id, 'name', e.target.value)} placeholder="اسم الجهاز" className="flex-1" />
                        <button type="button" onClick={() => removeAppliance(a.id)} className="icon-btn sm:hidden text-danger-600" aria-label={`حذف ${label}`}>
                          <Trash2 className="w-4 h-4" aria-hidden />
                        </button>
                      </div>
                      <NumberCell label="القدرة (W)" aria={`قدرة ${label} بالواط`} value={a.watts} onChange={v => updateAppliance(a.id, 'watts', v)} />
                      <NumberCell label="ساعات/يوم" aria={`ساعات تشغيل ${label} يومياً`} value={a.hoursPerDay} step={0.5} max={24} onChange={v => updateAppliance(a.id, 'hoursPerDay', v)} />
                      <NumberCell label="العدد" aria={`عدد ${label}`} value={a.quantity} min={1} onChange={v => updateAppliance(a.id, 'quantity', v)} />
                      <p className="col-span-3 sm:col-span-1 text-sm sm:text-center text-fg-muted sm:text-fg sm:font-bold nums">
                        <span className="sm:hidden">الاستهلاك اليومي: </span>
                        <span dir="ltr" className="inline-block">{formatNumber(wh, 0)}<span className="sm:hidden"> Wh</span></span>
                      </p>
                      <button type="button" onClick={() => removeAppliance(a.id)} className="icon-btn hidden sm:inline-flex hover:text-danger-600" aria-label={`حذف ${label}`}>
                        <Trash2 className="w-4 h-4" aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {appliances.length === 0 && <p className="px-5 pb-4 text-sm text-fg-muted">لا توجد أجهزة. أضف جهازاً من القائمة أو جهازاً مخصصاً.</p>}

              <div className="border-t border-line px-4 sm:px-5 py-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setPresetsOpen(o => !o)} aria-expanded={presetsOpen} aria-controls="presets" icon={<ListPlus className="w-4 h-4" aria-hidden />}>
                    إضافة من القائمة
                  </Button>
                  <Button variant="ghost" onClick={() => addAppliance()} icon={<Plus className="w-4 h-4" aria-hidden />}>جهاز مخصص</Button>
                </div>
                {presetsOpen && (
                  <ul id="presets" className="mt-3 flex flex-wrap gap-2" aria-label="أجهزة شائعة">
                    {COMMON_APPLIANCES.map(p => (
                      <li key={p.name}>
                        <button
                          type="button"
                          onClick={() => addAppliance(p)}
                          className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-full border border-line bg-bg text-sm text-fg hover:border-primary-400 hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                        >
                          <Plus className="w-3.5 h-3.5 text-primary-600" aria-hidden />
                          {p.name}
                          <span className="text-xs text-fg-muted nums" dir="ltr">{formatUnit(p.watts, 'W', 0)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="bg-surface border border-line rounded-xl p-4 sm:p-5" aria-labelledby="settings-title">
              <h2 id="settings-title" className="text-lg font-bold text-fg mb-5">إعدادات المنظومة</h2>
              <div className="grid gap-6 sm:grid-cols-2">
                <RangeField
                  id="sun-hours" label="ساعات الشمس اليومية" min={4} max={8} step={0.5} value={sunHours} onChange={setSunHours}
                  display={`${formatNumber(sunHours, 1)} ساعة`} hint="شمال سوريا: 5–6 · جنوبها: 6–7"
                />
                <RangeField
                  id="battery-days" label="أيام الاستقلالية" min={1} max={5} step={1} value={batteryDays} onChange={setBatteryDays}
                  display={`${formatNumber(batteryDays, 0)} ${batteryDays === 1 ? 'يوم' : 'أيام'}`} hint="يُنصح بيوم إلى يومين للمنازل"
                />
              </div>
            </section>

            <Button size="lg" className="w-full" onClick={handleCalculate} icon={<CalculatorIcon className="w-5 h-5" aria-hidden />}>
              احسب المنظومة المناسبة
            </Button>
          </div>

          {/* ===== النتيجة ===== */}
          <div className="lg:col-span-2 scroll-mt-20" id="result-section">
            <div className="lg:sticky lg:top-24" aria-live="polite">
              {result ? (
                <section className="bg-surface border border-line rounded-xl p-5 animate-slide-up" aria-labelledby="result-title">
                  <div className="flex items-center gap-2 mb-1">
                    <Zap className="w-5 h-5 text-accent-700" aria-hidden />
                    <h2 id="result-title" className="text-lg font-bold text-fg">المنظومة المقترحة</h2>
                  </div>
                  <p className="text-xs text-fg-muted mb-5">تقدير مبدئي — يُراجعه مختص قبل الشراء</p>

                  <dl className="grid grid-cols-2 gap-3">
                    <ResultStat label="عدد الألواح (400W)" value={formatNumber(result.panelCount, 0)} highlight />
                    <ResultStat label="سعة البطاريات" value={formatUnit(result.batteryCapacityKwh, 'kWh', 1)} highlight />
                    <ResultStat label="قدرة الألواح" value={formatUnit(result.recommendedPanelWatts, 'W', 0)} />
                    <ResultStat label="حجم الإنفرتر" value={formatUnit(result.inverterKva, 'kVA', 1)} />
                    <ResultStat label="الاستهلاك اليومي" value={formatUnit(result.totalDailyWh, 'Wh', 0)} wide />
                  </dl>

                  <div className="mt-5 space-y-2">
                    {shareUrl && (
                      <a href={shareUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('primary', 'lg', 'w-full')}>
                        <WhatsAppIcon className="w-5 h-5" />
                        أرسل النتيجة للشركة عبر واتساب
                      </a>
                    )}
                    <Link to="/shop" className={buttonClasses('secondary', 'md', 'w-full')}>تصفّح المنتجات</Link>
                  </div>

                  <div className="mt-5 pt-5 border-t border-line">
                    {user ? (
                      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); handleSave() }}>
                        <label htmlFor="save-name" className="sr-only">اسم الحساب</label>
                        <Input id="save-name" value={saveName} onChange={e => setSaveName(e.target.value)} placeholder="اسم للحساب، مثل: منزل الريف" className="flex-1" />
                        <Button type="submit" variant="secondary" loading={isSaving} icon={<Save className="w-4 h-4" aria-hidden />}>حفظ</Button>
                      </form>
                    ) : (
                      <p className="text-sm text-fg-muted">
                        <Link to="/login" state={{ from: { pathname: '/calculator' } }} className="font-bold text-primary-600 hover:underline">سجّل دخولك</Link> لحفظ هذا الحساب في حسابك.
                      </p>
                    )}
                  </div>
                </section>
              ) : (
                <div className="bg-surface border border-dashed border-neutral-300 rounded-xl p-8 text-center">
                  <CalculatorIcon className="w-10 h-10 mx-auto text-neutral-400 mb-3" strokeWidth={1.5} aria-hidden />
                  <p className="font-bold text-fg">النتيجة ستظهر هنا</p>
                  <p className="text-sm text-fg-muted mt-1.5">أدخل أجهزتك ثم اضغط «احسب المنظومة المناسبة».</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <p className="mt-10 flex gap-3 rounded-xl bg-info-50 border border-info-200 p-4 text-sm text-info-800 leading-relaxed">
          <Info className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
          <span>الأرقام تقديرية بناءً على ألواح 400W وكفاءة منظومة 80٪. التصميم النهائي يحتاج دراسة للموقع وزاوية الألواح ونوع البطاريات.</span>
        </p>
      </div>
    </>
  )
}

function NumberCell({ label, aria, value, onChange, step = 1, min = 0, max }: {
  label: string; aria: string; value: number; onChange: (v: string) => void; step?: number; min?: number; max?: number
}) {
  return (
    <label className="block">
      <span className="block text-xs text-fg-muted mb-1 sm:hidden">{label}</span>
      <Input
        type="number"
        inputMode="decimal"
        aria-label={aria}
        value={value || ''}
        min={min}
        max={max}
        step={step}
        onChange={e => onChange(e.target.value)}
        className="text-center nums px-1.5"
        dir="ltr"
      />
    </label>
  )
}

function RangeField({ id, label, min, max, step, value, onChange, display, hint }: {
  id: string; label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; display: string; hint: string
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <label htmlFor={id} className="text-sm font-medium text-neutral-700">{label}</label>
        <span className="text-sm font-bold text-fg nums">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        aria-valuetext={display}
        className="w-full h-6 accent-primary-500 cursor-pointer"
      />
      <div className="flex justify-between text-xs text-fg-muted nums" aria-hidden>
        <span>{formatNumber(min, 0)}</span>
        <span>{formatNumber(max, 0)}</span>
      </div>
      <p className="mt-2 text-xs text-fg-muted">{hint}</p>
    </div>
  )
}

function ResultStat({ label, value, highlight, wide }: { label: string; value: string; highlight?: boolean; wide?: boolean }) {
  return (
    <div className={cn('rounded-lg p-3', highlight ? 'bg-primary-50' : 'bg-neutral-100', wide && 'col-span-2')}>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className={cn('mt-1 font-extrabold nums', highlight ? 'text-xl text-primary-700' : 'text-lg text-fg')}>{value}</dd>
    </div>
  )
}
