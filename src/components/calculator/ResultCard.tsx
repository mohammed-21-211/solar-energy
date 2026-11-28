import type { ReactNode } from 'react'
import { AlertTriangle, Zap } from 'lucide-react'
import { BATTERY_CHEMISTRIES, SYSTEM_TYPES } from '../../lib/solar'
import type { SolarSystemResult } from '../../lib/solar'
import { formatNumber, formatPercent, formatUnit } from '../../lib/format'
import { cn } from '../../lib/cn'

// ======================================================
// بطاقة نتيجة الحاسبة
// ======================================================

export default function ResultCard({ result, actions }: { result: SolarSystemResult; actions?: ReactNode }) {
  const { panel, battery, inverter, controller } = result

  return (
    <section className="bg-surface border border-line rounded-xl p-5 animate-slide-up" aria-labelledby="result-title">
      <div className="flex items-center gap-2 mb-1">
        <Zap className="w-5 h-5 text-accent-700" aria-hidden />
        <h2 id="result-title" className="text-lg font-bold text-fg">المنظومة المقترحة</h2>
      </div>
      <p className="text-xs text-fg-muted mb-5">
        {SYSTEM_TYPES[result.systemType].label} — تقدير هندسي مبدئي يُراجعه مختص قبل الشراء
      </p>

      <dl className="grid grid-cols-2 gap-3">
        <Stat label={`عدد الألواح (${formatNumber(panel.unitWatts, 0)}W)`} value={formatNumber(panel.count, 0)} highlight />
        <Stat
          label="سعة البطاريات"
          value={battery ? formatUnit(battery.nominalKwh, 'kWh', 1) : 'بلا بطاريات'}
          highlight
        />
        <Stat label="قدرة الألواح المركّبة" value={formatUnit(panel.installedWatts, 'W', 0)} />
        <Stat label="حجم الإنفرتر" value={formatUnit(inverter.kva, 'kVA', 1)} />
        <Stat label="الاستهلاك اليومي" value={formatUnit(result.totalDailyWh, 'Wh', 0)} />
        <Stat label="إنتاج شهري تقديري" value={formatUnit(result.monthlyProductionKwh, 'kWh', 0)} />
      </dl>

      <dl className="mt-4 divide-y divide-line text-sm">
        <Row label="القدرة المستمرة للإنفرتر" value={formatUnit(inverter.continuousW, 'W', 0)} />
        <Row label="قدرة الإقلاع المطلوبة" value={formatUnit(inverter.surgeW, 'W', 0)} />
        {battery && (
          <>
            <Row
              label="بنك البطاريات"
              value={`${formatUnit(battery.ampHours, 'Ah', 0)} على ${formatUnit(battery.systemVoltage, 'V', 0)}`}
            />
            <Row
              label="عدد البطاريات"
              value={`${formatNumber(battery.totalUnits, 0)} × ${formatNumber(battery.unitVoltage, 0)}V/${formatNumber(battery.unitAmpHours, 0)}Ah (${formatNumber(battery.seriesCount, 0)} تسلسل × ${formatNumber(battery.parallelCount, 0)} تفرّع)`}
            />
            <Row label="نوع البطاريات" value={BATTERY_CHEMISTRIES[battery.chemistry].label} />
          </>
        )}
        {controller && <Row label="منظّم الشحن" value={`${formatUnit(controller.recommendedA, 'A', 0)} ${controller.type.toUpperCase()}`} />}
        <Row label="مساحة التركيب التقديرية" value={formatUnit(panel.areaM2, 'm²', 1)} />
        <Row label="نسبة أداء المنظومة" value={formatPercent(result.performanceRatio)} />
      </dl>

      {result.warnings.length > 0 && (
        <ul className="mt-5 space-y-2" aria-label="تحذيرات">
          {result.warnings.map(w => (
            <li key={w} className="flex gap-2 rounded-lg bg-warning-50 border border-warning-200 p-3 text-sm text-warning-800 leading-relaxed">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}

      {actions && <div className="mt-5 space-y-2">{actions}</div>}
    </section>
  )
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={cn('rounded-lg p-3', highlight ? 'bg-primary-50' : 'bg-neutral-100')}>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className={cn('mt-1 font-extrabold nums', highlight ? 'text-xl text-primary-700' : 'text-lg text-fg')}>{value}</dd>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="font-bold text-fg nums text-end">{value}</dd>
    </div>
  )
}
