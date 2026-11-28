import { useMemo, useState } from 'react'
import { ListPlus, Plus, Trash2, Zap } from 'lucide-react'
import { APPLIANCE_GROUPS, APPLIANCE_PRESETS, loadDailyWh, surgeFactorFor } from '../../lib/solar'
import type { AppliancePreset, LoadErrors, LoadInput } from '../../lib/solar'
import { formatNumber, formatUnit } from '../../lib/format'
import { Input } from '../ui/Field'
import Button from '../ui/Button'

// ======================================================
// جدول الأحمال الكهربائية في الحاسبة
// ======================================================

interface Props {
  loads: LoadInput[]
  errors: Record<string, LoadErrors>
  showErrors: boolean
  dailyWh: number
  onAdd: (preset?: AppliancePreset) => void
  onRemove: (id: string) => void
  onChange: (id: string, field: 'name' | 'watts' | 'hoursPerDay' | 'quantity', raw: string) => void
}

const COLS = 'sm:grid-cols-[1fr_92px_92px_72px_96px_40px]'

export default function LoadsCard({ loads, errors, showErrors, dailyWh, onAdd, onRemove, onChange }: Props) {
  const [presetsOpen, setPresetsOpen] = useState(false)
  const grouped = useMemo(() => {
    const map = new Map<AppliancePreset['group'], AppliancePreset[]>()
    for (const p of APPLIANCE_PRESETS) {
      const list = map.get(p.group) ?? []
      list.push(p)
      map.set(p.group, list)
    }
    return [...map.entries()]
  }, [])

  return (
    <section className="bg-surface border border-line rounded-xl" aria-labelledby="loads-title">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 pt-5">
        <h2 id="loads-title" className="text-lg font-bold text-fg">الأجهزة الكهربائية</h2>
        <p className="text-sm text-fg-muted">
          الاستهلاك اليومي: <span className="font-bold text-fg nums" dir="ltr">{formatUnit(dailyWh, 'Wh', 0)}</span>
        </p>
      </header>

      <div className={`hidden sm:grid ${COLS} gap-2 px-5 pt-4 pb-2 text-xs font-bold text-fg-muted`} aria-hidden>
        <span>الجهاز</span><span>القدرة (W)</span><span>ساعات/يوم</span><span>العدد</span><span className="text-center">Wh/يوم</span><span />
      </div>

      <ul className="divide-y divide-line sm:divide-y-0 px-4 sm:px-5 pb-2">
        {loads.map((load, i) => {
          const label = load.name || `الجهاز ${i + 1}`
          const e = showErrors ? errors[load.id] : undefined
          const surge = surgeFactorFor(load.name, load.surgeFactor)
          return (
            <li key={load.id} className={`py-3 sm:py-2 grid grid-cols-3 ${COLS} gap-2 items-start`}>
              <div className="col-span-3 sm:col-span-1">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={`اسم ${label}`}
                    value={load.name}
                    onChange={ev => onChange(load.id, 'name', ev.target.value)}
                    placeholder="اسم الجهاز"
                    className="flex-1"
                    invalid={Boolean(e?.name)}
                  />
                  <button type="button" onClick={() => onRemove(load.id)} className="icon-btn sm:hidden text-danger-600" aria-label={`حذف ${label}`}>
                    <Trash2 className="w-4 h-4" aria-hidden />
                  </button>
                </div>
                {e?.name && <p role="alert" className="mt-1 text-xs text-danger-600">{e.name}</p>}
                {surge > 1 && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-fg-muted">
                    <Zap className="w-3 h-3 text-accent-700" aria-hidden />
                    حمل محرّك — قدرة الإقلاع × {formatNumber(surge, 1)}
                  </p>
                )}
              </div>
              <NumberCell label="القدرة (W)" aria={`قدرة ${label} بالواط`} value={load.watts} error={e?.watts} onChange={v => onChange(load.id, 'watts', v)} />
              <NumberCell label="ساعات/يوم" aria={`ساعات تشغيل ${label} يومياً`} value={load.hoursPerDay} step={0.5} max={24} error={e?.hoursPerDay} onChange={v => onChange(load.id, 'hoursPerDay', v)} />
              <NumberCell label="العدد" aria={`عدد ${label}`} value={load.quantity} min={1} error={e?.quantity} onChange={v => onChange(load.id, 'quantity', v)} />
              <p className="col-span-3 sm:col-span-1 text-sm sm:text-center text-fg-muted sm:text-fg sm:font-bold sm:pt-2.5 nums">
                <span className="sm:hidden">الاستهلاك اليومي: </span>
                <span dir="ltr" className="inline-block">{formatNumber(loadDailyWh(load), 0)}<span className="sm:hidden"> Wh</span></span>
              </p>
              <button type="button" onClick={() => onRemove(load.id)} className="icon-btn hidden sm:inline-flex sm:mt-1 hover:text-danger-600" aria-label={`حذف ${label}`}>
                <Trash2 className="w-4 h-4" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
      {loads.length === 0 && <p className="px-5 pb-4 text-sm text-fg-muted">لا توجد أجهزة. أضف جهازاً من القائمة أو جهازاً مخصصاً.</p>}

      <div className="border-t border-line px-4 sm:px-5 py-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPresetsOpen(o => !o)} aria-expanded={presetsOpen} aria-controls="presets" icon={<ListPlus className="w-4 h-4" aria-hidden />}>
            إضافة من القائمة
          </Button>
          <Button variant="ghost" onClick={() => onAdd()} icon={<Plus className="w-4 h-4" aria-hidden />}>جهاز مخصص</Button>
        </div>
        {presetsOpen && (
          <div id="presets" className="mt-3 space-y-3">
            {grouped.map(([group, items]) => (
              <div key={group}>
                <p className="text-xs font-bold text-fg-muted mb-1.5">{APPLIANCE_GROUPS[group]}</p>
                <ul className="flex flex-wrap gap-2" aria-label={APPLIANCE_GROUPS[group]}>
                  {items.map(p => (
                    <li key={p.name}>
                      <button
                        type="button"
                        onClick={() => onAdd(p)}
                        className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-full border border-line bg-bg text-sm text-fg hover:border-primary-400 hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        <Plus className="w-3.5 h-3.5 text-primary-600" aria-hidden />
                        {p.name}
                        <span className="text-xs text-fg-muted nums" dir="ltr">{formatUnit(p.watts, 'W', 0)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function NumberCell({ label, aria, value, onChange, error, step = 1, min = 0, max }: {
  label: string; aria: string; value: number; onChange: (v: string) => void; error?: string
  step?: number; min?: number; max?: number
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
        invalid={Boolean(error)}
        onChange={e => onChange(e.target.value)}
        className="text-center nums px-1.5"
        dir="ltr"
      />
      {error && <span role="alert" className="block mt-1 text-xs text-danger-600">{error}</span>}
    </label>
  )
}
