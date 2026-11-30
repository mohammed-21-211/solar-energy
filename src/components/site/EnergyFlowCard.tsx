import type { CSSProperties } from 'react'
import { BatteryCharging, Cpu, Home as HomeIcon, Sun, type LucideIcon } from 'lucide-react'

// ======================================================
// بطاقة "تدفق الطاقة" في بطل الرئيسية — رسم توضيحي متحرك لمنظومة هجينة
// (ألواح ← إنفرتر ← منزل/بطارية). القيم مثال توضيحي ثابت، وليست بيانات حقيقية.
// الألوان ثابتة لأن البطاقة فوق صورة داكنة في الوضعين.
// ======================================================

const GOLD = '#F2B53A'
const GREEN = '#4ADE80'

// إحداثيات العُقد ضمن مساحة 400×270
const NODES: { key: string; x: number; y: number; icon: LucideIcon; label: string; value: string; color: string }[] = [
  { key: 'pv',   x: 200, y: 36,  icon: Sun,             label: 'الألواح',  value: '5.4 kW', color: GOLD },
  { key: 'inv',  x: 200, y: 140, icon: Cpu,             label: 'الإنفرتر', value: '98%',    color: '#FFFFFF' },
  { key: 'home', x: 330, y: 226, icon: HomeIcon,        label: 'المنزل',   value: '3.1 kW', color: '#FFFFFF' },
  { key: 'bat',  x: 70,  y: 226, icon: BatteryCharging, label: 'البطارية', value: '2.3 kW', color: GREEN },
]

const PATHS = [
  { d: 'M200 64 L200 112', color: GOLD, dur: '1.1s' },
  { d: 'M226 150 C 290 156, 330 172, 330 198', color: GOLD, dur: '1.4s' },
  { d: 'M174 150 C 110 156, 70 172, 70 198', color: GREEN, dur: '1.4s' },
]

// إنتاج تقريبي لساعات النهار (منحنى جرس)
const BARS = [18, 30, 46, 62, 78, 90, 100, 94, 80, 62, 42, 24]

const BATTERY = 82
const RING = 2 * Math.PI * 22

export default function EnergyFlowCard() {
  return (
    <div className="relative">
      {/* هالة خلف البطاقة */}
      <div className="absolute -inset-16 glow-card" aria-hidden />

      <div className="relative glass-dark rounded-[2rem] p-6 shadow-[0_40px_100px_-30px_rgb(0_0_0/0.75)]" role="img" aria-label="رسم توضيحي لتدفق الطاقة من الألواح إلى المنزل والبطارية">
        {/* الرأس */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-lg font-bold text-white">تدفق الطاقة</p>
            <p className="text-xs text-white/55 mt-0.5">مثال توضيحي لمنظومة هجينة</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-[#4ADE80]/10 border border-[#4ADE80]/30 px-3 py-1 text-xs font-bold text-[#86EFAC]">
            <span className="relative flex w-2 h-2" aria-hidden>
              <span className="absolute inset-0 rounded-full bg-[#4ADE80] animate-ping opacity-75" />
              <span className="relative w-2 h-2 rounded-full bg-[#4ADE80]" />
            </span>
            يعمل الآن
          </span>
        </div>

        {/* مخطط التدفق */}
        <div className="relative mt-4 aspect-[400/270]" aria-hidden>
          <svg viewBox="0 0 400 270" className="absolute inset-0 w-full h-full overflow-visible">
            {PATHS.map((p, i) => (
              <g key={i}>
                <path d={p.d} fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="3" strokeLinecap="round" />
                {/* التوهّج بخط عريض شفاف بدل فلتر SVG (الفلتر يُعاد رسمه كل إطار ويثقل الصفحة) */}
                <path d={p.d} fill="none" stroke={p.color} strokeOpacity="0.18" strokeWidth="9" strokeLinecap="round" />
                <path d={p.d} fill="none" stroke={p.color} strokeWidth="3" strokeLinecap="round" strokeDasharray="2 12" className="flow-dash" />
                <circle r="9" fill={p.color} fillOpacity="0.2">
                  <animateMotion dur={p.dur} repeatCount="indefinite" path={p.d} />
                </circle>
                <circle r="4.5" fill={p.color}>
                  <animateMotion dur={p.dur} repeatCount="indefinite" path={p.d} />
                </circle>
              </g>
            ))}
          </svg>

          {NODES.map(({ key, x, y, icon: Icon, label, value, color }) => (
            <div
              key={key}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{ left: `${(x / 400) * 100}%`, top: `${(y / 270) * 100}%` }}
            >
              <span
                className="w-14 h-14 rounded-2xl flex items-center justify-center bg-[#06170f]/80 border border-white/15 shadow-lg"
                style={{ boxShadow: `0 0 0 4px rgb(255 255 255 / 0.04), 0 0 28px -4px ${color}66` }}
              >
                <Icon className="w-6 h-6" style={{ color }} />
              </span>
              {key === 'pv' && (
                <span className="absolute top-1/2 -translate-y-1/2 right-[calc(100%+12px)] text-right leading-tight whitespace-nowrap">
                  <span className="block text-[11px] text-white/55">{label}</span>
                  <span className="block text-sm font-extrabold text-white nums" dir="ltr">{value}</span>
                </span>
              )}
              {(key === 'home' || key === 'bat') && (
                <span className="mt-1.5 text-center leading-tight">
                  <span className="block text-[11px] text-white/55">{label}</span>
                  <span className="block text-sm font-extrabold text-white nums" dir="ltr">{value}</span>
                </span>
              )}
            </div>
          ))}
        </div>

        {/* المؤشرات */}
        <div className="mt-5 grid grid-cols-5 gap-3">
          {/* البطارية */}
          <div className="col-span-2 rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex items-center gap-3">
            <svg viewBox="0 0 52 52" className="w-14 h-14 -rotate-90 flex-shrink-0" aria-hidden>
              <circle cx="26" cy="26" r="22" fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="5" />
              <circle
                cx="26" cy="26" r="22" fill="none" stroke={GREEN} strokeWidth="5" strokeLinecap="round"
                strokeDasharray={RING}
                className="ring-fill"
                style={{ '--ring-from': RING, '--ring-to': RING * (1 - BATTERY / 100) } as CSSProperties}
              />
            </svg>
            <div>
              <p className="text-[11px] text-white/55">شحن البطارية</p>
              <p className="text-xl font-extrabold text-white nums" dir="ltr">{BATTERY}%</p>
            </div>
          </div>

          {/* إنتاج اليوم */}
          <div className="col-span-3 rounded-2xl bg-white/[0.05] border border-white/10 p-3">
            <div className="flex items-baseline justify-between">
              <p className="text-[11px] text-white/55">إنتاج اليوم</p>
              <p className="text-sm font-extrabold text-white nums" dir="ltr">27.6 kWh</p>
            </div>
            <div className="mt-2 h-10 flex items-end gap-1" dir="ltr" aria-hidden>
              {BARS.map((h, i) => (
                <span
                  key={i}
                  className="bar-grow flex-1 rounded-sm bg-gradient-to-t from-[#E09F1F] to-[#F9D98E]"
                  style={{ height: `${h}%`, '--d': `${1200 + i * 70}ms` } as CSSProperties}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
