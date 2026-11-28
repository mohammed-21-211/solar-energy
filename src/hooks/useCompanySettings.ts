import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { useAuth } from '../context/AuthContext'
import {
  rowToSettings, settingsToPayload,
  type CompanySettingsRow,
} from '../lib/companySettings'
import type { CompanySettings } from '../config/company'

// ======================================================
// إعدادات الشركة من القاعدة — جدول solar_energy_syria.company_settings
// (صف واحد لكل مؤسسة، القراءة عامة والكتابة لمدير المؤسسة بـ RLS)
//
// قبل تطبيق الترحيل: الجدول غير موجود ⇒ تُرجع الدوال missingTable = true
// ويبقى الموقع يعمل بالقيم الافتراضية المحايدة بدل رسالة خطأ تقنية.
// ======================================================

export const BRANDING_BUCKET = 'shams-pro-branding'
export const MAX_BRANDING_BYTES = 1024 * 1024

/** رموز أخطاء PostgREST/Postgres التي تعني "الجدول غير موجود بعد" */
const MISSING_TABLE_CODES = ['42P01', 'PGRST205', 'PGRST202']

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code && MISSING_TABLE_CODES.includes(error.code)) return true
  return /does not exist|could not find the table/i.test(error.message ?? '')
}

interface LoadState {
  settings: CompanySettings | null
  isLoading: boolean
  error: string | null
  /** الترحيل لم يُطبّق على القاعدة بعد */
  missingTable: boolean
}

/** يحمّل إعدادات الشركة (أو null إن لم يُنشئ المدير الصف بعد) */
export function useCompanySettings() {
  const [state, setState] = useState<LoadState>({
    settings: null, isLoading: true, error: null, missingTable: false,
  })

  const load = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true, error: null }))
    const { data, error } = await supabase
      .from('company_settings')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .maybeSingle()

    if (error) {
      setState({
        settings: null,
        isLoading: false,
        error: isMissingTable(error) ? null : error.message,
        missingTable: isMissingTable(error),
      })
      return
    }

    setState({
      settings: data ? rowToSettings(data as CompanySettingsRow) : null,
      isLoading: false,
      error: null,
      missingTable: false,
    })
  }, [])

  useEffect(() => { load() }, [load])

  return { ...state, reload: load }
}

/** حفظ الإعدادات ورفع ملفات الهوية — للمدير فقط (RLS تفرض ذلك في القاعدة) */
export function useSaveCompanySettings() {
  const { user } = useAuth()
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)

  /** يحفظ الصف (إنشاء أو تحديث) — upsert على المفتاح organization_id */
  const save = async (settings: CompanySettings): Promise<{ error: string | null }> => {
    setIsSaving(true)
    const payload = { ...settingsToPayload(settings, ORGANIZATION_ID), updated_by: user?.id ?? null }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.from('company_settings') as any)
      .upsert(payload, { onConflict: 'organization_id' })
    setIsSaving(false)
    if (!error) return { error: null }
    return {
      error: isMissingTable(error)
        ? 'جدول الإعدادات غير مطبّق على القاعدة بعد — يجب تشغيل الترحيل أولاً'
        : error.message,
    }
  }

  /**
   * يرفع ملف الشعار أو الأيقونة إلى bucket المشروع.
   * المسار <organization_id>/<نوع>-<وقت>.<امتداد> — سياسة التخزين تتحقق منه.
   */
  const uploadBrandingFile = async (
    file: File,
    kind: 'logo' | 'favicon',
  ): Promise<{ url: string | null; error: string | null }> => {
    if (!file.type.startsWith('image/')) {
      return { url: null, error: 'يُرجى اختيار ملف صورة' }
    }
    if (file.size > MAX_BRANDING_BYTES) {
      return { url: null, error: 'حجم الملف يجب ألا يتجاوز ١ ميغابايت' }
    }

    setIsUploading(true)
    const ext = (file.name.split('.').pop() ?? 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
    const path = `${ORGANIZATION_ID}/${kind}-${Date.now()}.${ext || 'png'}`

    const { error } = await supabase.storage
      .from(BRANDING_BUCKET)
      .upload(path, file, { cacheControl: '3600', upsert: true, contentType: file.type })

    if (error) {
      setIsUploading(false)
      return {
        url: null,
        error: /bucket not found/i.test(error.message)
          ? 'مجلد التخزين غير منشأ على القاعدة بعد — يجب تشغيل ترحيل التخزين أولاً'
          : error.message,
      }
    }

    const { data } = supabase.storage.from(BRANDING_BUCKET).getPublicUrl(path)
    setIsUploading(false)
    return { url: data.publicUrl, error: null }
  }

  return { save, uploadBrandingFile, isSaving, isUploading }
}
