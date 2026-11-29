import {
  BarChart3, Coins, History, UserCog, CalendarClock, FileText, FolderKanban, HardHat, Landmark, Layers, LayoutDashboard, Package, Receipt, Settings, ShieldCheck, ShoppingCart, Target, Users, Warehouse, Wrench, type LucideIcon,
} from 'lucide-react'
import { SECTION_ACCESS, type AdminSection } from '../../lib/adminAccess'
import { canAccess } from '../../lib/permissions'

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
  /** القسم لفحص الصلاحية (lib/adminAccess) */
  section: AdminSection
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const DASHBOARD_NAV: NavGroup[] = [
  {
    label: 'عام',
    items: [
      { to: DASHBOARD_ROOT, label: 'نظرة عامة', icon: LayoutDashboard, end: true, section: 'overview' },
    ],
  },
  {
    label: 'العملاء',
    items: [
      { to: `${DASHBOARD_ROOT}/customers`, label: 'العملاء', icon: Users, section: 'customers' },
      { to: `${DASHBOARD_ROOT}/leads`, label: 'العملاء المحتملون', icon: Target, section: 'leads' },
      { to: `${DASHBOARD_ROOT}/follow-ups`, label: 'المتابعات', icon: CalendarClock, section: 'followUps' },
    ],
  },
  {
    label: 'المبيعات والمخزون',
    items: [
      { to: `${DASHBOARD_ROOT}/quotes`, label: 'عروض الأسعار', icon: FileText, section: 'quotes' },
      { to: `${DASHBOARD_ROOT}/orders`, label: 'الطلبات', icon: ShoppingCart, section: 'orders' },
      { to: `${DASHBOARD_ROOT}/products`, label: 'المنتجات', icon: Package, section: 'products' },
      { to: `${DASHBOARD_ROOT}/catalog`, label: 'الكتالوج', icon: Layers, section: 'catalog' },
      { to: `${DASHBOARD_ROOT}/inventory`, label: 'المخزون', icon: Warehouse, section: 'inventory' },
    ],
  },
  {
    label: 'التنفيذ',
    items: [
      { to: `${DASHBOARD_ROOT}/projects`, label: 'مشاريع التركيب', icon: FolderKanban, section: 'projects' },
      { to: `${DASHBOARD_ROOT}/team`, label: 'فريق العمل', icon: HardHat, section: 'team' },
    ],
  },
  {
    label: 'الصيانة',
    items: [
      { to: `${DASHBOARD_ROOT}/maintenance`, label: 'تذاكر الصيانة', icon: Wrench, section: 'maintenance' },
      { to: `${DASHBOARD_ROOT}/warranties`, label: 'الضمانات', icon: ShieldCheck, section: 'warranties' },
    ],
  },
  {
    label: 'المالية',
    items: [
      { to: `${DASHBOARD_ROOT}/finance`, label: 'الملخص المالي', icon: Landmark, section: 'finance' },
      { to: `${DASHBOARD_ROOT}/expenses`, label: 'المصاريف', icon: Receipt, section: 'expenses' },
    ],
  },
  {
    label: 'التقارير',
    items: [
      { to: `${DASHBOARD_ROOT}/analytics`, label: 'التحليلات', icon: BarChart3, section: 'analytics' },
    ],
  },
  {
    label: 'النظام',
    items: [
      { to: `${DASHBOARD_ROOT}/settings`, label: 'الإعدادات', icon: Settings, section: 'settings' },
      { to: `${DASHBOARD_ROOT}/exchange-rates`, label: 'أسعار الصرف', icon: Coins, section: 'exchangeRates' },
      { to: `${DASHBOARD_ROOT}/staff`, label: 'الموظفون والأدوار', icon: UserCog, section: 'staff' },
      { to: `${DASHBOARD_ROOT}/audit`, label: 'سجل التدقيق', icon: History, section: 'audit' },
    ],
  },
]

/** القائمة بعد إخفاء ما لا تسمح به صلاحيات المستخدم (والمجموعات الفارغة) */
export function visibleNav(permissions: readonly string[]): NavGroup[] {
  return DASHBOARD_NAV
    .map(g => ({ ...g, items: g.items.filter(i => canAccess(permissions, SECTION_ACCESS[i.section].access)) }))
    .filter(g => g.items.length > 0)
}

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
