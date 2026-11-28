import { useState } from 'react'
import { DATE_PRESET_LABELS, customRange, presetRange, toInputValue, type DatePreset, type DateRange } from '../../lib/dateRange'
import { Input, Select } from './Field'

// فلتر الفترة الزمنية للتقارير ولوحة التحكم
interface DateRangeFilterProps {
  value: DatePreset
  onChange: (preset: DatePreset, range: DateRange) => void
}

const PRESETS: DatePreset[] = ['today', 'last7', 'last30', 'thisMonth', 'prevMonth', 'custom']

export default function DateRangeFilter({ value, onChange }: DateRangeFilterProps) {
  const initial = presetRange('last30')
  const [from, setFrom] = useState(toInputValue(initial.from))
  const [to, setTo] = useState(toInputValue(new Date(initial.to.getTime() - 1)))
  const [error, setError] = useState<string | null>(null)

  const applyCustom = (f: string, t: string) => {
    const r = customRange(f, t)
    if (!r) { setError('تاريخ النهاية يجب أن يكون بعد تاريخ البداية'); return }
    setError(null)
    onChange('custom', r)
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-44">
        <Select
          aria-label="الفترة"
          value={value}
          onChange={e => {
            const p = e.target.value as DatePreset
            if (p === 'custom') applyCustom(from, to)
            else { setError(null); onChange(p, presetRange(p)) }
          }}
        >
          {PRESETS.map(p => <option key={p} value={p}>{DATE_PRESET_LABELS[p]}</option>)}
        </Select>
      </div>
      {value === 'custom' && (
        <>
          <div className="w-40">
            <Input type="date" aria-label="من تاريخ" value={from} invalid={!!error}
              onChange={e => { setFrom(e.target.value); applyCustom(e.target.value, to) }} />
          </div>
          <div className="w-40">
            <Input type="date" aria-label="إلى تاريخ" value={to} invalid={!!error}
              onChange={e => { setTo(e.target.value); applyCustom(from, e.target.value) }} />
          </div>
          {error && <p role="alert" className="w-full text-sm text-danger-600">{error}</p>}
        </>
      )}
    </div>
  )
}
