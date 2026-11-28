import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Calculator as CalculatorIcon, Info, Save } from 'lucide-react'
import toast from 'react-hot-toast'
import { useSolarCalculator } from '../hooks/useSolarCalculator'
import { useCalculatorCatalog } from '../hooks/useCalculatorCatalog'
import { useAuth } from '../context/AuthContext'
import { useCompany } from '../context/CompanyContext'
import {
  APPLIANCE_PRESETS,
  DEFAULT_REGION_ID,
  SYSTEM_TYPES,
  clamp,
  closestPanel,
  dailyEnergyWh,
  findRegion,
  hasErrors,
  panelOptions,
  parseNumber,
  validateInput,
} from '../lib/solar'
import type { AppliancePreset, LoadInput, SolarSystemInput } from '../lib/solar'
import { whatsappUrl } from '../lib/whatsapp'
import { resultMessage } from '../lib/calculatorMessage'
import { SitePageHeader } from '../components/site/SectionHeading'
import WhatsAppIcon from '../components/site/WhatsAppIcon'
import { Input } from '../components/ui/Field'
import Button from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'
import LoadsCard from '../components/calculator/LoadsCard'
import SystemCard, { type SystemOptions } from '../components/calculator/SystemCard'
import ResultCard from '../components/calculator/ResultCard'
import MethodologyCard from '../components/calculator/MethodologyCard'
import KitCard from '../components/calculator/KitCard'

// ======================================================
// الحاسبة الشمسية — المرحلة 2
// كل المعادلات في src/lib/solar (محرك مختبر)؛ هذه الصفحة إدخال وعرض فقط.
// ======================================================

/** قيم أولية تُمرَّر من معاينة الحاسبة في الصفحة الرئيسية عبر state التنقل */
export interface CalculatorPrefill {
  appliances: Array<Omit<LoadInput, 'id'>>
}

let loadCounter = 0
const newId = () => `load-${++loadCounter}`

const DEFAULT_LOAD_NAMES = ['ثلاجة', 'تلفزيون LED', 'إضاءة LED (لمبة)']

function defaultLoads(): Array<Omit<LoadInput, 'id'>> {
  return DEFAULT_LOAD_NAMES.map(name => {
    const preset = APPLIANCE_PRESETS.find(p => p.name === name)!
    return {
      name: preset.name,
      watts: preset.watts,
      hoursPerDay: preset.hoursPerDay,
      quantity: name === 'إضاءة LED (لمبة)' ? 6 : 1,
      surgeFactor: preset.surgeFactor,
    }
  })
}

function initialLoads(state: unknown): LoadInput[] {
  const prefill = (state as CalculatorPrefill | null)?.appliances
  const list = Array.isArray(prefill) && prefill.length > 0 ? prefill : defaultLoads()
  return list.map(a => ({ ...a, id: newId() }))
}

const DEFAULT_PANEL_WATTS = 550

export default function Calculator() {
  const location = useLocation()
  const { user } = useAuth()
  const company = useCompany()
  const { result, calculate, saveCalculation, isSaving } = useSolarCalculator()
  const { products, isLoading: catalogLoading } = useCalculatorCatalog()

  const [loads, setLoads] = useState<LoadInput[]>(() => initialLoads(location.state))
  const [options, setOptions] = useState<SystemOptions>(() => ({
    systemType: 'off_grid',
    regionId: DEFAULT_REGION_ID,
    sunHoursPerDay: findRegion(DEFAULT_REGION_ID)?.design ?? 4.3,
    panelWatts: DEFAULT_PANEL_WATTS,
    chemistry: 'lithium',
    autonomyDays: 1,
    controllerType: 'mppt',
  }))
  const [showErrors, setShowErrors] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [calculatedInput, setCalculatedInput] = useState<SolarSystemInput | null>(null)

  const panels = useMemo(() => panelOptions(products), [products])

  // قدرة اللوح تتبع الكتالوج عند توفره (أقرب قدرة للافتراضية) إن لم يغيّرها المستخدم
  const [panelTouched, setPanelTouched] = useState(false)
  const effectivePanelWatts = useMemo(() => {
    if (panelTouched || panels.length === 0) return options.panelWatts
    return closestPanel(products, DEFAULT_PANEL_WATTS)?.power_watts ?? options.panelWatts
  }, [panelTouched, panels.length, products, options.panelWatts])

  const buildInput = (): SolarSystemInput => ({
    systemType: options.systemType,
    loads,
    sunHoursPerDay: options.sunHoursPerDay,
    panelWatts: effectivePanelWatts,
    battery: { chemistry: options.chemistry, autonomyDays: options.autonomyDays },
    controllerType: options.controllerType,
  })

  const currentInput = buildInput()
  const errors = useMemo(() => validateInput(currentInput), [currentInput])
  const liveDailyWh = dailyEnergyWh(loads)

  const addLoad = (preset?: AppliancePreset) => {
    setLoads(prev => [
      ...prev,
      preset
        ? { id: newId(), name: preset.name, watts: preset.watts, hoursPerDay: preset.hoursPerDay, quantity: 1, surgeFactor: preset.surgeFactor }
        : { id: newId(), name: '', watts: 0, hoursPerDay: 1, quantity: 1 },
    ])
    if (preset) toast.success(`أُضيف: ${preset.name}`)
  }

  const removeLoad = (id: string) => setLoads(prev => prev.filter(l => l.id !== id))

  const changeLoad = (id: string, field: 'name' | 'watts' | 'hoursPerDay' | 'quantity', raw: string) => {
    setLoads(prev => prev.map(l => {
      if (l.id !== id) return l
      if (field === 'name') {
        const preset = APPLIANCE_PRESETS.find(p => p.name === raw)
        return { ...l, name: raw, surgeFactor: preset?.surgeFactor ?? l.surgeFactor }
      }
      const n = parseNumber(raw) ?? 0
      if (field === 'hoursPerDay') return { ...l, hoursPerDay: clamp(n, 0, 24) }
      if (field === 'quantity') return { ...l, quantity: Math.max(0, Math.round(n)) }
      return { ...l, watts: Math.max(0, n) }
    }))
  }

  const changeOptions = (patch: Partial<SystemOptions>) => {
    if (patch.panelWatts !== undefined) setPanelTouched(true)
    setOptions(prev => ({ ...prev, ...patch }))
  }

  const handleCalculate = () => {
    const input = buildInput()
    const inputErrors = validateInput(input)
    if (hasErrors(inputErrors)) {
      setShowErrors(true)
      toast.error(inputErrors.loads ?? 'صحّح الحقول المعلَّمة بالأحمر ثم أعد المحاولة')
      return
    }
    setShowErrors(false)
    calculate(input)
    setCalculatedInput(input)
    window.setTimeout(() => document.getElementById('result-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const handleSave = async () => {
    if (!saveName.trim()) { toast.error('أدخل اسماً للحساب'); return }
    if (!calculatedInput) return
    const { error } = await saveCalculation(saveName.trim(), calculatedInput)
    if (error) toast.error(error)
    else { toast.success('حُفظ الحساب في حسابك'); setSaveName('') }
  }

  const shareUrl = result && calculatedInput
    ? whatsappUrl(company.whatsapp, resultMessage(company.name, calculatedInput, result))
    : null

  return (
    <>
      <SitePageHeader
        title="الحاسبة الشمسية"
        description="أدخل أجهزتك وساعات تشغيلها واختر نوع المنظومة والبطاريات، لتحصل على عدد الألواح وسعة البنك وحجم الإنفرتر مع المعادلات التي استُخدمت."
      />

      <div className="site-container py-8 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-5">
          {/* ===== الإدخال ===== */}
          <div className="lg:col-span-3 space-y-6">
            <LoadsCard
              loads={loads}
              errors={errors.loadErrors}
              showErrors={showErrors}
              dailyWh={liveDailyWh}
              onAdd={addLoad}
              onRemove={removeLoad}
              onChange={changeLoad}
            />

            {showErrors && errors.loads && (
              <p role="alert" className="rounded-lg bg-danger-50 border border-danger-200 p-3 text-sm text-danger-700">{errors.loads}</p>
            )}

            <SystemCard
              value={{ ...options, panelWatts: effectivePanelWatts }}
              onChange={changeOptions}
              panelChoices={panels}
              errors={errors}
              showErrors={showErrors}
            />

            <Button size="lg" className="w-full" onClick={handleCalculate} icon={<CalculatorIcon className="w-5 h-5" aria-hidden />}>
              احسب المنظومة المناسبة
            </Button>
          </div>

          {/* ===== النتيجة ===== */}
          <div className="lg:col-span-2 scroll-mt-20 space-y-6" id="result-section">
            <div className="lg:sticky lg:top-24 space-y-6" aria-live="polite">
              {result && calculatedInput ? (
                <>
                  <ResultCard
                    result={result}
                    actions={
                      <>
                        {shareUrl && (
                          <a href={shareUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses('primary', 'lg', 'w-full')}>
                            <WhatsAppIcon className="w-5 h-5" />
                            أرسل النتيجة للشركة عبر واتساب
                          </a>
                        )}
                        <Link to="/shop" className={buttonClasses('secondary', 'md', 'w-full')}>تصفّح المنتجات</Link>
                        <div className="pt-4 border-t border-line">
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
                      </>
                    }
                  />
                  <KitCard result={result} products={products} isLoading={catalogLoading} />
                  <MethodologyCard result={result} />
                </>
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
          <span>
            النتيجة تقدير هندسي مبدئي لمنظومة {SYSTEM_TYPES[options.systemType].label} وفق الافتراضات المعروضة مع كل حساب.
            التصميم النهائي يحتاج دراسة للموقع وزاوية الألواح والتظليل ومقاطع الأسلاك.
          </span>
        </p>
      </div>
    </>
  )
}
