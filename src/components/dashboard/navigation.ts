import {
  BarChart3, CalendarClock, FileText, FolderKanban, HardHat, Landmark, Layers, LayoutDashboard, Package, Receipt, Settings, ShieldCheck, ShoppingCart, Target, Users, Warehouse, Wrench, type LucideIcon,
} from 'lucide-react'

// ======================================================
// قائمة لوحة التحكم ومسارات Breadcrumbs — مصدر واحد
// تُضاف الوحدات الجديدة هنا فقط عند اكتمالها فعلياً (لا روابط لصفحات غير موجودة)
// ======================================================

export const DASHBOARD_ROOT = '/admin'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const DASHBOARD_NAV: NavGroup[] = [
  {
    label: 'عام',
    items: [
      { to: DASHBOARD_ROOT, label: 'نظرة عامة', icon: LayoutDashboard, end: true },
    ],
  },
  {
    label: 'العملاء',
    items: [
      { to: `${DASHBOARD_ROOT}/customers`, label: 'العملاء', icon: Users },
      { to: `${DASHBOARD_ROOT}/leads`, label: 'العملاء المحتملون', icon: Target },
      { to: `${DASHBOARD_ROOT}/follow-ups`, label: 'المتابعات', icon: CalendarClock },
    ],
  },
  {
    label: 'المبيعات والمخزون',
    items: [
      { to: `${DASHBOARD_ROOT}/quotes`, label: 'عروض الأسعار', icon: FileText },
      { to: `${DASHBOARD_ROOT}/orders`, label: 'الطلبات', icon: ShoppingCart },
      { to: `${DASHBOARD_ROOT}/products`, label: 'المنتجات', icon: Package },
      { to: `${DASHBOARD_ROOT}/catalog`, label: 'الكتالوج', icon: Layers },
      { to: `${DASHBOARD_ROOT}/inventory`, label: 'المخزون', icon: Warehouse },
    ],
  },
  {
    label: 'التنفيذ',
    items: [
      { to: `${DASHBOARD_ROOT}/projects`, label: 'مشاريع التركيب', icon: FolderKanban },
      { to: `${DASHBOARD_ROOT}/team`, label: 'فريق العمل', icon: HardHat },
    ],
  },
  {
    label: 'الصيانة',
    items: [
      { to: `${DASHBOARD_ROOT}/maintenance`, label: 'تذاكر الصيانة', icon: Wrench },
      { to: `${DASHBOARD_ROOT}/warranties`, label: 'الضمانات', icon: ShieldCheck },
    ],
  },
  {
    label: 'المالية',
    items: [
      { to: `${DASHBOARD_ROOT}/finance`, label: 'الملخص المالي', icon: Landmark },
      { to: `${DASHBOARD_ROOT}/expenses`, label: 'المصاريف', icon: Receipt },
    ],
  },
  {
    label: 'التقارير',
    items: [
      { to: `${DASHBOARD_ROOT}/analytics`, label: 'التحليلات', icon: BarChart3 },
    ],
  },
  {
    label: 'النظام',
    items: [
      { to: `${DASHBOARD_ROOT}/settings`, label: 'الإعدادات', icon: Settings },
    ],
  },
]

export interface Crumb {
  label: string
  to?: string
}

const flatItems = DASHBOARD_NAV.flatMap(g => g.items)

/** يبني مسار التنقل (Breadcrumbs) من رابط الصفحة الحالي. */
export function buildBreadcrumbs(pathname: string): Crumb[] {
  const path = pathname.replace(/\/+$/, '') || '/'
  const crumbs: Crumb[] = [{ label: 'لوحة التحكم', to: DASHBOARD_ROOT }]
  if (path === DASHBOARD_ROOT) return [{ label: 'لوحة التحكم' }]

  // أطول مسار مطابق (يدعم صفحات فرعية مستقبلاً مثل /admin/products/123)
  const match = flatItems
    .filter(i => i.to !== DASHBOARD_ROOT && (path === i.to || path.startsWith(`${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]

  if (match) crumbs.push({ label: match.label })
  return crumbs
}
