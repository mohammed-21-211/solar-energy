// شاشة تُعرض بدل التطبيق عند نقص متغيرات البيئة
// وجودها يمنع "الصفحة البيضاء" التي كانت تظهر بلا أي تفسير
interface ConfigErrorProps {
  missing: string[]
}

export default function ConfigError({ missing }: ConfigErrorProps) {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-surface border border-line rounded-2xl p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-fg mb-3">إعدادات ناقصة</h1>

        <p className="text-muted leading-relaxed mb-5">
          لا يمكن تشغيل التطبيق لأن المتغيرات التالية غير معرّفة في ملف{' '}
          <code className="bg-neutral-100 text-fg px-1.5 py-0.5 rounded text-sm" dir="ltr">.env</code>:
        </p>

        <ul className="mb-6 space-y-2">
          {missing.map((name) => (
            <li
              key={name}
              className="bg-primary-50 border border-primary-200 text-primary-700 rounded-lg px-3 py-2 font-mono text-sm"
              dir="ltr"
            >
              {name}
            </li>
          ))}
        </ul>

        <p className="text-muted leading-relaxed mb-2">
          أضف القيم الصحيحة إلى ملف <code className="bg-neutral-100 text-fg px-1.5 py-0.5 rounded text-sm" dir="ltr">.env</code>{' '}
          ثم أعد تشغيل خادم التطوير — Vite يقرأ هذا الملف عند الإقلاع فقط.
        </p>

        <p className="text-muted text-sm">
          تجد <span className="font-mono" dir="ltr">VITE_ORGANIZATION_ID</span> في جدول{' '}
          <span className="font-mono" dir="ltr">public.organizations</span> داخل مشروعك على Supabase.
        </p>
      </div>
    </div>
  )
}
