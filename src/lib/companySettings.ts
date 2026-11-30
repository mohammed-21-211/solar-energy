// ======================================================
// إعدادات الشركة — التحويل بين صف القاعدة ونموذج الواجهة، والتحقق
// منطق خالص بلا React (مثل productValidation) ليبقى قابلاً للاختبار.
//
// قاعدة الاحتياطي: الحقول التعريفية (الاسم، النصوص، الحلول، الخدمات، الألوان)
// تعود إلى القيم المحايدة في config/company.ts إن تركها المدير فارغة،
// أما بيانات التواصل والشعار وأرقام الإنجازات فالفراغ فيها يعني "لا تظهر".
// ======================================================

import {
  DEFAULT_COMPANY,
  type CompanyService,
  type CompanySettings,
  type CompanySolution,
  type CompanyStat,
} from '../config/company'
import { isHexColor } from './colors'
import { normalizePhone } from './whatsapp'

type Json = unknown

export interface CompanySettingsRow {
  organization_id: string
  name: string
  short_name: string
  logo_url: string
  favicon_url: string
  tagline: string
  description: string
  hero_title: string
  hero_subtitle: string
  about: string
  primary_color: string
  accent_color: string
  phone: string
  phone_alt: string
  whatsapp: string
  email: string
  website: string
  address: string
  city: string
  governorate: string
  working_hours: string
  social: Json
  solutions: Json
  services: Json
  stats: Json
  created_at?: string
  updated_at?: string
  updated_by?: string | null
}

/** الحمولة المحفوظة في القاعدة (بدون الأعمدة التي تضبطها القاعدة نفسها) */
export type CompanySettingsPayload = Omit<CompanySettingsRow, 'created_at' | 'updated_at'>

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** نص الحقل أو الاحتياطي المحايد إن كان فارغاً */
const textOr = (value: unknown, fallback: string): string => text(value) || fallback

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** مفتاح ثابت لعنصر القائمة — يُشتق من العنوان ويُكمَّل بالترتيب لتفادي التكرار */
function itemKey(raw: unknown, title: string, index: number): string {
  const given = text(raw)
  if (given) return given
  const slug = title.replace(/\s+/g, '-').slice(0, 24)
  return slug ? `${slug}-${index + 1}` : `item-${index + 1}`
}

function parseSolutions(value: unknown): CompanySolution[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .map((item, i) => {
      const title = text(item.title)
      return { key: itemKey(item.key, title, i), title, description: text(item.description) }
    })
    .filter(s => s.title)
}

const parseServices = parseSolutions as (value: unknown) => CompanyService[]

function parseStats(value: unknown): CompanyStat[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .map(item => ({ value: text(item.value), label: text(item.label) }))
    .filter(s => s.value && s.label)
}

function parseSocial(value: unknown): CompanySettings['social'] {
  const src = isRecord(value) ? value : {}
  return {
    facebook: text(src.facebook),
    instagram: text(src.instagram),
    telegram: text(src.telegram),
  }
}

/** صف القاعدة ⇒ إعدادات الواجهة (مع الاحتياطي المحايد) */
export function rowToSettings(row: Partial<CompanySettingsRow> | null | undefined): CompanySettings {
  if (!row) return DEFAULT_COMPANY

  const solutions = parseSolutions(row.solutions)
  const services = parseServices(row.services)
  const primary = text(row.primary_color)
  const accent = text(row.accent_color)

  return {
    name: textOr(row.name, DEFAULT_COMPANY.name),
    shortName: textOr(row.short_name, DEFAULT_COMPANY.shortName),
    logoUrl: text(row.logo_url),
    faviconUrl: text(row.favicon_url),
    tagline: textOr(row.tagline, DEFAULT_COMPANY.tagline),
    description: textOr(row.description, DEFAULT_COMPANY.description),
    heroTitle: textOr(row.hero_title, DEFAULT_COMPANY.heroTitle),
    heroSubtitle: textOr(row.hero_subtitle, DEFAULT_COMPANY.heroSubtitle),
    about: textOr(row.about, DEFAULT_COMPANY.about),
    primaryColor: isHexColor(primary) ? primary.toUpperCase() : DEFAULT_COMPANY.primaryColor,
    accentColor: isHexColor(accent) ? accent.toUpperCase() : DEFAULT_COMPANY.accentColor,
    phone: text(row.phone),
    phoneAlt: text(row.phone_alt),
    whatsapp: text(row.whatsapp),
    email: text(row.email),
    website: text(row.website),
    address: text(row.address),
    city: text(row.city),
    governorate: text(row.governorate),
    workingHours: text(row.working_hours),
    social: parseSocial(row.social),
    solutions: solutions.length ? solutions : DEFAULT_COMPANY.solutions,
    services: services.length ? services : DEFAULT_COMPANY.services,
    stats: parseStats(row.stats),
  }
}

/** إعدادات الواجهة ⇒ حمولة القاعدة */
export function settingsToPayload(s: CompanySettings, organizationId: string): CompanySettingsPayload {
  return {
    organization_id: organizationId,
    name: s.name.trim(),
    short_name: s.shortName.trim(),
    logo_url: s.logoUrl.trim(),
    favicon_url: s.faviconUrl.trim(),
    tagline: s.tagline.trim(),
    description: s.description.trim(),
    hero_title: s.heroTitle.trim(),
    hero_subtitle: s.heroSubtitle.trim(),
    about: s.about.trim(),
    primary_color: s.primaryColor.trim().toUpperCase(),
    accent_color: s.accentColor.trim().toUpperCase(),
    phone: s.phone.trim(),
    phone_alt: s.phoneAlt.trim(),
    whatsapp: s.whatsapp.trim(),
    email: s.email.trim(),
    website: s.website.trim(),
    address: s.address.trim(),
    city: s.city.trim(),
    governorate: s.governorate.trim(),
    working_hours: s.workingHours.trim(),
    social: {
      facebook: s.social.facebook.trim(),
      instagram: s.social.instagram.trim(),
      telegram: s.social.telegram.trim(),
    },
    solutions: s.solutions
      .map(x => ({ key: x.key, title: x.title.trim(), description: x.description.trim() }))
      .filter(x => x.title),
    services: s.services
      .map(x => ({ key: x.key, title: x.title.trim(), description: x.description.trim() }))
      .filter(x => x.title),
    stats: s.stats
      .map(x => ({ value: x.value.trim(), label: x.label.trim() }))
      .filter(x => x.value && x.label),
    updated_by: null,
  }
}

// ---------------- التحقق ----------------

export type CompanyErrors = Partial<Record<
  | 'name' | 'shortName' | 'logoUrl' | 'faviconUrl' | 'tagline' | 'description'
  | 'heroTitle' | 'heroSubtitle' | 'about' | 'primaryColor' | 'accentColor'
  | 'phone' | 'phoneAlt' | 'whatsapp' | 'email' | 'website'
  | 'facebook' | 'instagram' | 'telegram' | 'solutions' | 'services' | 'stats',
  string
>>

const URL_RE = /^https?:\/\/.+/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function urlError(value: string, label: string): string | undefined {
  const v = value.trim()
  if (!v) return undefined
  if (v.startsWith('data:')) return undefined
  if (!URL_RE.test(v)) return `${label} يجب أن يبدأ بـ http أو https`
  return undefined
}

function phoneError(value: string, label: string): string | undefined {
  if (!value.trim()) return undefined
  return normalizePhone(value) ? undefined : `${label} غير صالح — أمثلة: 0944123456 أو +963944123456`
}

/** التحقق من إعدادات الشركة قبل الحفظ — رسالة كل حقل تظهر تحته */
export function validateCompanySettings(s: CompanySettings): CompanyErrors {
  const e: CompanyErrors = {}

  if (s.name.trim().length < 2) e.name = 'أدخل اسم الشركة'
  if (s.shortName.trim().length > 20) e.shortName = 'الاسم المختصر طويل (20 حرفاً كحد أقصى)'
  if (s.tagline.trim().length > 60) e.tagline = 'الوصف المختصر طويل (60 حرفاً كحد أقصى)'

  if (!isHexColor(s.primaryColor)) e.primaryColor = 'أدخل لوناً بصيغة #RRGGBB'
  if (!isHexColor(s.accentColor)) e.accentColor = 'أدخل لوناً بصيغة #RRGGBB'

  const logo = urlError(s.logoUrl, 'رابط الشعار')
  if (logo) e.logoUrl = logo
  const favicon = urlError(s.faviconUrl, 'رابط أيقونة المتصفح')
  if (favicon) e.faviconUrl = favicon
  const website = urlError(s.website, 'رابط الموقع')
  if (website) e.website = website

  const facebook = urlError(s.social.facebook, 'رابط فيسبوك')
  if (facebook) e.facebook = facebook
  const instagram = urlError(s.social.instagram, 'رابط إنستغرام')
  if (instagram) e.instagram = instagram
  const telegram = urlError(s.social.telegram, 'رابط تيليغرام')
  if (telegram) e.telegram = telegram

  const phone = phoneError(s.phone, 'رقم الهاتف')
  if (phone) e.phone = phone
  const phoneAlt = phoneError(s.phoneAlt, 'الرقم الثاني')
  if (phoneAlt) e.phoneAlt = phoneAlt
  const whatsapp = phoneError(s.whatsapp, 'رقم واتساب')
  if (whatsapp) e.whatsapp = whatsapp

  if (s.email.trim() && !EMAIL_RE.test(s.email.trim())) e.email = 'أدخل بريداً إلكترونياً صالحاً'

  if (s.solutions.some(x => !x.title.trim())) e.solutions = 'كل حل يحتاج عنواناً (أو احذف السطر الفارغ)'
  if (s.services.some(x => !x.title.trim())) e.services = 'كل خدمة تحتاج عنواناً (أو احذف السطر الفارغ)'
  if (s.stats.some(x => !x.value.trim() || !x.label.trim())) {
    e.stats = 'كل رقم إنجاز يحتاج القيمة والتسمية (أو احذف السطر الفارغ)'
  }

  return e
}

export function hasErrors(errors: CompanyErrors): boolean {
  return Object.values(errors).some(Boolean)
}

/** مفتاح جديد لعنصر يُضاف من الواجهة */
export function newItemKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}`
}
