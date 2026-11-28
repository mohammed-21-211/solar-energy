// ======================================================
// إعدادات الشركة — القيم الافتراضية المحايدة
//
// مصدر واحد لكل بيانات الهوية والتواصل والمحتوى في الموقع العام.
// في R4 تُحمَّل هذه القيم من جدول company_settings ويعدّلها مدير الشركة
// من لوحة التحكم؛ حتى ذلك الحين:
//   • الاسم والنصوص: قيم محايدة هنا.
//   • التواصل: من متغيرات البيئة الاختيارية (VITE_COMPANY_*) — انظر .env.example.
//
// القاعدة: أي حقل فارغ لا يظهر في الواجهة (لا روابط "#" ولا أرقام وهمية).
// ======================================================

export interface CompanySolution {
  key: string
  title: string
  description: string
}

export interface CompanyService {
  key: string
  title: string
  description: string
}

/** رقم إنجاز يدخله المدير بنفسه (مثل: عدد المنظومات المركّبة). فارغ = لا يظهر القسم. */
export interface CompanyStat {
  value: string
  label: string
}

export interface CompanySocial {
  facebook: string
  instagram: string
  telegram: string
}

export interface CompanySettings {
  name: string
  shortName: string
  /** رابط صورة الشعار — فارغ = شعار نصي بأيقونة شمس */
  logoUrl: string
  tagline: string
  description: string
  heroTitle: string
  heroSubtitle: string
  about: string
  phone: string
  whatsapp: string
  email: string
  address: string
  city: string
  governorate: string
  workingHours: string
  social: CompanySocial
  solutions: CompanySolution[]
  services: CompanyService[]
  stats: CompanyStat[]
}

const env = import.meta.env

/** قراءة متغير بيئة نصي اختياري مع إزالة المسافات */
function envText(key: keyof ImportMetaEnv): string {
  const value = env[key]
  return typeof value === 'string' ? value.trim() : ''
}

export const DEFAULT_COMPANY: CompanySettings = {
  name: envText('VITE_COMPANY_NAME') || 'شمس سوريا',
  shortName: envText('VITE_COMPANY_SHORT_NAME') || 'شمس',
  logoUrl: '',
  tagline: 'حلول الطاقة الشمسية',
  description:
    'دراسة وتوريد وتركيب منظومات الطاقة الشمسية للمنازل والمزارع والمنشآت التجارية والصناعية.',
  heroTitle: 'كهرباء مستقرة لمنزلك ومنشأتك من طاقة الشمس',
  heroSubtitle:
    'نحسب احتياجك الفعلي، ونورّد الألواح والبطاريات والإنفرترات المناسبة، ونركّب المنظومة ونتابع صيانتها.',
  about:
    'نعمل في تصميم وتركيب منظومات الطاقة الشمسية. نبدأ من استهلاكك الحقيقي ونقترح منظومة بحجم مناسب، بلا مبالغة في المكوّنات ولا نقص يسبب انقطاعاً.',
  phone: envText('VITE_COMPANY_PHONE'),
  whatsapp: envText('VITE_COMPANY_WHATSAPP'),
  email: envText('VITE_COMPANY_EMAIL'),
  address: envText('VITE_COMPANY_ADDRESS'),
  city: '',
  governorate: '',
  workingHours: '',
  social: { facebook: '', instagram: '', telegram: '' },
  solutions: [
    { key: 'residential', title: 'سكني', description: 'منظومات للمنازل والشقق تغطي الإنارة والأجهزة والتبريد حسب الاستهلاك.' },
    { key: 'agricultural', title: 'زراعي', description: 'ضخ مياه الآبار والري بالطاقة الشمسية مباشرة أو مع تخزين.' },
    { key: 'commercial', title: 'تجاري', description: 'محلات ومكاتب وعيادات بحاجة لتشغيل مستقر خلال ساعات العمل.' },
    { key: 'industrial', title: 'صناعي', description: 'منشآت وورش بأحمال كبيرة، بدراسة تفصيلية للحمل والتشغيل.' },
  ],
  services: [
    { key: 'study', title: 'دراسة الاحتياج', description: 'حصر الأجهزة وساعات التشغيل وتحديد حجم المنظومة المناسب.' },
    { key: 'supply', title: 'توريد المعدات', description: 'ألواح وبطاريات وإنفرترات وملحقات بمواصفات واضحة.' },
    { key: 'install', title: 'التركيب', description: 'تركيب وتمديد وتشغيل المنظومة واختبارها قبل التسليم.' },
    { key: 'maintenance', title: 'الصيانة والمتابعة', description: 'فحص دوري وتنظيف الألواح ومعالجة الأعطال.' },
  ],
  stats: [],
}

/** هل لدى الشركة أي وسيلة تواصل معبّأة؟ */
export function hasContactInfo(c: CompanySettings): boolean {
  return Boolean(c.phone || c.whatsapp || c.email || c.address)
}

/** العنوان الكامل من الأجزاء المعبّأة فقط */
export function fullAddress(c: CompanySettings): string {
  return [c.address, c.city, c.governorate].filter(Boolean).join('، ')
}
