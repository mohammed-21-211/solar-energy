import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

// قراءة متغيرات البيئة من ملف .env
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

// معرّف المؤسسة في قاعدة البيانات Multi-Tenant (public.organizations.id)
export const ORGANIZATION_ID = import.meta.env.VITE_ORGANIZATION_ID as string

// التحقق من متغيرات البيئة — نُصدّر الخطأ بدل رميه هنا
// رمي استثناء وقت تحميل الوحدة يُوقف تحميل شجرة الاستيراد كاملة
// فتظهر صفحة بيضاء تماماً دون أي رسالة تشرح السبب
const missingEnvVars = [
  !supabaseUrl && 'VITE_SUPABASE_URL',
  !supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY',
  !ORGANIZATION_ID && 'VITE_ORGANIZATION_ID',
].filter(Boolean) as string[]

export const missingEnv = missingEnvVars

// إنشاء عميل Supabase الموحد لاستخدامه في كل المشروع
// جميع جداول المشروع تعيش في schema خاصة بالمشروع (solar_energy_syria)
// بينما تبقى الجداول المشتركة (profiles, organizations, ...) في public
// ويتم الوصول إليها عبر Views داخل نفس الـ schema
// قيم بديلة تمنع createClient من الرمي عند نقص الإعدادات؛
// لا يُستخدم العميل فعلياً في تلك الحالة لأن main.tsx يعرض شاشة الخطأ بدل التطبيق
export const supabase = createClient<Database, 'solar_energy_syria'>(
  supabaseUrl || 'http://localhost:54321',
  supabaseAnonKey || 'missing-anon-key',
  {
    db: {
      schema: 'solar_energy_syria',
    },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  },
)
