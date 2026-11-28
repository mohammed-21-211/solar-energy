import { createContext, useContext, type ReactNode } from 'react'
import { DEFAULT_COMPANY, type CompanySettings } from '../config/company'

// ======================================================
// سياق إعدادات الشركة — كل مكوّنات الموقع تقرأ الهوية والتواصل من هنا.
// حالياً القيم الافتراضية (config/company.ts)؛ في R4 يُحمّل المزوّد
// الإعدادات من القاعدة دون أي تغيير في المكوّنات.
// ======================================================

const CompanyContext = createContext<CompanySettings>(DEFAULT_COMPANY)

export function CompanyProvider({ children, value = DEFAULT_COMPANY }: { children: ReactNode; value?: CompanySettings }) {
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCompany(): CompanySettings {
  return useContext(CompanyContext)
}
