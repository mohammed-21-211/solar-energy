import { BatteryCharging, Settings2, Sun } from 'lucide-react'
import {
  BATTERY_CHEMISTRIES,
  SYRIAN_REGIONS,
  SYSTEM_TYPES,
  findRegion,
} from '../../lib/solar'
import type { BatteryChemistry, ControllerType, SystemType } from '../../lib/solar'
import type { Product } from '../../types'
import { formatNumber } from '../../lib/format'
import { Field, Input, Select } from '../ui/Field'
import { cn } from '../../lib/cn'

// ======================================================
// إعدادات المنظومة في الحاسبة
// ======================================================

export interface SystemOptions {
  systemType: SystemType
  regionId: string
  sunHoursPerDay: number
  panelWatts: number
  chemistry: BatteryChemistry
  autonomyDays: number
  controllerType: ControllerType
}

interface Props {
  value: SystemOptions
  onChange: (patch: Partial<SystemOptions>) => void
  panelChoices: Product[]
  errors: { sunHoursPerDay?: string; panelWatts?: string; autonomyDays?: string }
  showErrors: boolean
}

export default function SystemCard({ value, onChange, panelChoices, errors, showErrors }: Props) {
  const hasBattery = SYSTEM_TYPES[value.systemType].hasBattery
  const region = findRegion(value.regionId)
  const err = (key: keyof Props['errors']) => (showErrors ? errors[key] : undefined)

  const panelWattOptions = [...new Set([
    ...panelChoices.map(p => p.power_watts ?? 0).filter(w => w > 0),
    value.panelWatts,
  ])].sort((a, b) => a - b)

  return (
    <section className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-6" aria-labelledby="system-title">
      <h2 id="system-title" className="text-lg font-bold text-fg">إعدادات المنظومة</h2>

      {/* نوع المنظومة */}
      <fieldset>
        <legend className="text-sm font-medium text-neutral-700 mb-2">نوع المنظومة</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(SYSTEM_TYPES) as SystemType[]).map(key => {
            const t = SYSTEM_TYPES[key]
            const active = value.systemType === key
            return (
              <label
                key={key}
                className={cn(
                  'cursor-pointer rounded-xl border p-3 transition-colors',
                  active ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500' : 'border-line hover:border-primary-300',
                )}
              >
                <input
                  type="radio"
                  name="system-type"
                  value={key}
                  checked={active}
                  onChange={() => onChange({ systemType: key })}
                  className="sr-only"
                />
                <span className="block text-sm font-bold text-fg">{t.label}</span>
                <span className="block text-xs text-fg-muted mt-1 leading-relaxed">{t.description}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {/* الشمس والألواح */}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="المحافظة"
          hint={region ? `شهر التصميم ${formatNumber(region.design, 1)} · المتوسط السنوي ${formatNumber(region.annual, 1)} ساعة` : undefined}
        >
          <Select
            value={value.regionId}
            onChange={e => {
              const r = findRegion(e.target.value)
              onChange({ regionId: e.target.value, ...(r ? { sunHoursPerDay: r.design } : {}) })
            }}
          >
            {SYRIAN_REGIONS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </Select>
        </Field>

        <Field
          label="ساعات الشمس القياسية (ساعة/يوم)"
          hint="تُضبط تلقائياً من المحافظة على أسوأ شهر (كانون الأول). زِدها للتصميم على المتوسط السنوي."
          error={err('sunHoursPerDay')}
        >
          <Input
            type="number"
            inputMode="decimal"
            min={2}
            max={9}
            step={0.1}
            dir="ltr"
            className="nums"
            value={value.sunHoursPerDay}
            onChange={e => onChange({ sunHoursPerDay: Number(e.target.value) })}
          />
        </Field>

        <Field label="قدرة اللوح الواحد (واط)" hint={panelChoices.length > 0 ? 'الخيارات من ألواح المتجر' : 'لا توجد ألواح في المتجر بعد — أدخل القدرة يدوياً'} error={err('panelWatts')}>
          {panelChoices.length > 0 ? (
            <Select value={String(value.panelWatts)} onChange={e => onChange({ panelWatts: Number(e.target.value) })}>
              {panelWattOptions.map(w => <option key={w} value={w}>{formatNumber(w, 0)} W</option>)}
            </Select>
          ) : (
            <Input
              type="number"
              inputMode="numeric"
              min={50}
              max={1000}
              step={10}
              dir="ltr"
              className="nums"
              value={value.panelWatts}
              onChange={e => onChange({ panelWatts: Number(e.target.value) })}
            />
          )}
        </Field>

        {hasBattery && (
          <Field label="أيام الاستقلالية" hint="المدة التي تعمل فيها المنظومة من البطاريات وحدها" error={err('autonomyDays')}>
            <Input
              type="number"
              inputMode="decimal"
              min={0.5}
              max={7}
              step={0.5}
              dir="ltr"
              className="nums"
              value={value.autonomyDays}
              onChange={e => onChange({ autonomyDays: Number(e.target.value) })}
            />
          </Field>
        )}
      </div>

      {/* البطاريات */}
      {hasBattery && (
        <fieldset>
          <legend className="flex items-center gap-2 text-sm font-medium text-neutral-700 mb-2">
            <BatteryCharging className="w-4 h-4 text-primary-600" aria-hidden />
            نوع البطاريات
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(BATTERY_CHEMISTRIES) as BatteryChemistry[]).map(key => {
              const c = BATTERY_CHEMISTRIES[key]
              const active = value.chemistry === key
              return (
                <label
                  key={key}
                  className={cn(
                    'cursor-pointer rounded-xl border p-3 transition-colors',
                    active ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500' : 'border-line hover:border-primary-300',
                  )}
                >
                  <input type="radio" name="chemistry" value={key} checked={active} onChange={() => onChange({ chemistry: key })} className="sr-only" />
                  <span className="block text-sm font-bold text-fg">{c.label}</span>
                  <span className="block text-xs text-fg-muted mt-1 nums">
                    عمق تفريغ {formatNumber(c.depthOfDischarge * 100, 0)}٪ · كفاءة {formatNumber(c.roundTripEfficiency * 100, 0)}٪ · نحو {formatNumber(c.cycleLife, 0)} دورة
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      {/* إعدادات متقدمة */}
      {hasBattery && (
        <details className="rounded-xl border border-line bg-bg px-4 py-3">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-fg">
            <Settings2 className="w-4 h-4 text-fg-muted" aria-hidden />
            إعدادات متقدمة
          </summary>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Field label="منظّم الشحن" hint="MPPT كفاءته نحو ٩٧٪ مقابل ٨٠٪ لـ PWM">
              <Select value={value.controllerType} onChange={e => onChange({ controllerType: e.target.value as ControllerType })}>
                <option value="mppt">MPPT</option>
                <option value="pwm">PWM</option>
              </Select>
            </Field>
            <p className="text-xs text-fg-muted leading-relaxed sm:self-end">
              <Sun className="inline w-3.5 h-3.5 text-accent-700 me-1" aria-hidden />
              جهد المنظومة (12/24/48 فولت) يُختار تلقائياً من قدرة الألواح، وعمق التفريغ من نوع البطارية.
            </p>
          </div>
        </details>
      )}
    </section>
  )
}
