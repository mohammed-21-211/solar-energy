// روابط الموقع العام — مصدر واحد للشريط العلوي وقائمة الجوال والتذييل
export interface SiteLink {
  to: string
  label: string
  end?: boolean
}

export const SITE_LINKS: SiteLink[] = [
  { to: '/', label: 'الرئيسية', end: true },
  { to: '/#solutions', label: 'الحلول' },
  { to: '/shop', label: 'المنتجات' },
  { to: '/calculator', label: 'الحاسبة' },
  { to: '/contact', label: 'من نحن والتواصل' },
]
