import { BookOpen } from 'lucide-react'
import type { SolarSystemResult } from '../../lib/solar'

// ======================================================
// عرض المنهجية والافتراضات والمراجع
// ======================================================

const REFERENCES = [
  'NREL PVWatts v8 — الخسائر الافتراضية للمنظومات الكهروضوئية.',
  'IEC 61724-1 — تعريف نسبة أداء المنظومة (Performance Ratio).',
  'IEEE Std 1013 — تحديد سعة بنك البطاريات في المنظومات المستقلة.',
  'أدلة الشركات المصنّعة (Victron Energy) — عمق التفريغ وكفاءة الشحن حسب نوع البطارية.',
  'NEC 690.8 — هامش ٢٥٪ على تيار منظّم الشحن.',
  'Global Solar Atlas — ساعات الشمس القياسية للمحافظات السورية.',
]

export default function MethodologyCard({ result }: { result: SolarSystemResult }) {
  return (
    <section className="bg-surface border border-line rounded-xl" aria-labelledby="method-title">
      <details>
        <summary className="flex cursor-pointer items-center gap-2 px-4 sm:px-5 py-4 text-sm font-bold text-fg">
          <BookOpen className="w-4 h-4 text-primary-600" aria-hidden />
          <span id="method-title">كيف حُسبت هذه الأرقام؟ (المعادلات والافتراضات)</span>
        </summary>

        <div className="border-t border-line px-4 sm:px-5 py-5 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-fg mb-3">خطوات الحساب</h3>
            <ol className="space-y-3">
              {result.steps.map((step, i) => (
                <li key={step.key} className="rounded-lg bg-neutral-100 p-3">
                  <p className="text-sm font-bold text-fg">
                    <span className="nums text-fg-muted me-1">{i + 1}.</span>
                    {step.label}
                  </p>
                  <p className="mt-1 text-xs text-fg-muted leading-relaxed">{step.formula}</p>
                  <p className="mt-1.5 text-sm font-bold text-primary-700 nums">{step.value}</p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h3 className="text-sm font-bold text-fg mb-3">الافتراضات</h3>
            <dl className="divide-y divide-line text-sm">
              {result.assumptions.map(a => (
                <div key={a.label} className="py-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-fg-muted">{a.label}</dt>
                    <dd className="font-bold text-fg nums text-end">{a.value}</dd>
                  </div>
                  {a.source && <p className="mt-0.5 text-xs text-neutral-600">{a.source}</p>}
                </div>
              ))}
            </dl>
          </div>

          <div>
            <h3 className="text-sm font-bold text-fg mb-2">المراجع</h3>
            <ul className="space-y-1 text-xs text-fg-muted leading-relaxed list-disc list-inside">
              {REFERENCES.map(r => <li key={r}>{r}</li>)}
            </ul>
          </div>
        </div>
      </details>
    </section>
  )
}
