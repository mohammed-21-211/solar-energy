import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { DEFAULT_COMPANY, type CompanySettings } from '../config/company'
import { applyBrandColors, applyDocumentTitle, applyFavicon } from '../lib/brand'
import { useCompanySettings } from '../hooks/useCompanySettings'

// ======================================================
// سياق إعدادات الشركة — كل مكوّنات الموقع تقرأ الهوية والتواصل من هنا.
//
// المزوّد يحمّل صف company_settings من القاعدة مرة واحدة عند بدء التطبيق،
// ويطبّق لوني الشركة كمتغيرات CSS (lib/brand.ts) مع أيقونة المتصفح وعنوان التبويب.
// قبل تحميل الصف — أو إن لم يعبّئه المدير بعد — تُستخدم القيم المحايدة
// في config/company.ts، فلا تظهر الصفحة فارغة ولا ببيانات وهمية.
//
// تمرير value يتجاوز التحميل (يُستخدم في الاختبارات ومعرض المكوّنات).
// ======================================================

interface CompanyContextValue {
  settings: CompanySettings
  isLoading: boolean
  /** الترحيل لم يُطبّق على القاعدة بعد */
  missingTable: boolean
  error: string | null
  /** إعادة التحميل بعد الحفظ من لوحة الإعدادات */
  reload: () => Promise<void>
}

const CompanyContext = createContext<CompanyContextValue>({
  settings: DEFAULT_COMPANY,
  isLoading: false,
  missingTable: false,
  error: null,
  reload: async () => {},
})

/** يطبّق الهوية على الصفحة (ألوان، أيقونة، عنوان التبويب) */
function useBranding(settings: CompanySettings) {
  const { primaryColor, accentColor, faviconUrl, name, tagline } = settings

  useEffect(() => { applyBrandColors(primaryColor, accentColor) }, [primaryColor, accentColor])
  useEffect(() => { applyFavicon(faviconUrl) }, [faviconUrl])
  useEffect(() => { applyDocumentTitle(name, tagline) }, [name, tagline])
}

function StaticCompanyProvider({ value, children }: { value: CompanySettings; children: ReactNode }) {
  useBranding(value)
  const ctx = useMemo<CompanyContextValue>(
    () => ({ settings: value, isLoading: false, missingTable: false, error: null, reload: async () => {} }),
    [value],
  )
  return <CompanyContext.Provider value={ctx}>{children}</CompanyContext.Provider>
}

function LiveCompanyProvider({ children }: { children: ReactNode }) {
  const { settings, isLoading, error, missingTable, reload } = useCompanySettings()
  const effective = settings ?? DEFAULT_COMPANY
  useBranding(effective)

  const ctx = useMemo<CompanyContextValue>(
    () => ({ settings: effective, isLoading, error, missingTable, reload: async () => { await reload() } }),
    [effective, isLoading, error, missingTable, reload],
  )
  return <CompanyContext.Provider value={ctx}>{children}</CompanyContext.Provider>
}

export function CompanyProvider({ children, value }: { children: ReactNode; value?: CompanySettings }) {
  return value
    ? <StaticCompanyProvider value={value}>{children}</StaticCompanyProvider>
    : <LiveCompanyProvider>{children}</LiveCompanyProvider>
}

/** إعدادات الشركة — الاستخدام الأكثر شيوعاً في مكوّنات الموقع */
// eslint-disable-next-line react-refresh/only-export-components
export function useCompany(): CompanySettings {
  return useContext(CompanyContext).settings
}

/** حالة التحميل وإعادة التحميل — للوحة الإعدادات */
// eslint-disable-next-line react-refresh/only-export-components
export function useCompanyContext(): CompanyContextValue {
  return useContext(CompanyContext)
}
