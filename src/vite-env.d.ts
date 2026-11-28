/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_ORGANIZATION_ID: string
  // بيانات الشركة (اختيارية) — تُستبدل بإعدادات القاعدة في R4
  readonly VITE_COMPANY_NAME?: string
  readonly VITE_COMPANY_SHORT_NAME?: string
  readonly VITE_COMPANY_PHONE?: string
  readonly VITE_COMPANY_WHATSAPP?: string
  readonly VITE_COMPANY_EMAIL?: string
  readonly VITE_COMPANY_ADDRESS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
