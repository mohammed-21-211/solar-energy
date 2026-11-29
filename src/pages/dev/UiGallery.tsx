import { Suspense, lazy, useState } from 'react'
import { Package, Plus, ShoppingCart, Trash2, Banknote, Clock } from 'lucide-react'
import toast from 'react-hot-toast'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import DataTable, { type Column } from '../../components/ui/DataTable'
import DateRangeFilter from '../../components/ui/DateRangeFilter'
import { BarChart, HBarChart } from '../../components/ui/Chart'
import { Badge, OrderStatusBadge } from '../../components/ui/Badge'
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/Field'
import { ConfirmDialog, Dialog, Drawer } from '../../components/ui/Dialog'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { formatCurrency, formatNumber } from '../../lib/format'
import type { DatePreset } from '../../lib/dateRange'
import type { OrderStatus } from '../../types'

const SalesTrendChart = lazy(() => import('../../components/reports/ReportCharts').then(m => ({ default: m.SalesTrendChart })))
const FinanceChart = lazy(() => import('../../components/reports/ReportCharts').then(m => ({ default: m.FinanceChart })))

// ======================================================
// معرض مكوّنات نظام التصميم — يعمل في وضع التطوير فقط (لا يدخل نسخة الإنتاج).
// البيانات هنا أمثلة توضيحية للمكوّنات وليست بيانات أعمال.
// ======================================================

const SWATCHES = [
  ['bg', 'bg-bg'], ['surface', 'bg-surface'], ['fg', 'bg-fg'], ['line', 'bg-line'],
  ['primary-500', 'bg-primary-500'], ['primary-50', 'bg-primary-50'], ['accent-400', 'bg-accent-400'], ['accent-100', 'bg-accent-100'],
  ['success-600', 'bg-success-600'], ['warning-400', 'bg-warning-400'], ['danger-600', 'bg-danger-600'], ['info-600', 'bg-info-600'],
] as const

type DemoRow = { id: string; name: string; category: string; price: number; stock: number; status: OrderStatus }
const DEMO_ROWS: DemoRow[] = Array.from({ length: 23 }, (_, i) => ({
  id: String(i + 1),
  name: ['لوح أحادي البلورة', 'بطارية ليثيوم', 'إنفرتر هجين', 'منظم شحن', 'كابل شمسي'][i % 5] + ` (مثال ${i + 1})`,
  category: ['ألواح', 'بطاريات', 'إنفرترات', 'ملحقات', 'ملحقات'][i % 5],
  price: 150_000 + ((i * 37_000) % 900_000),
  stock: (i * 7) % 25,
  status: (['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as OrderStatus[])[i % 5],
}))

// سلسلة توضيحية: ٣٠ يوماً بقيم متفاوتة وأيام فارغة
const DEMO_SERIES = Array.from({ length: 30 }, (_, i) => ({
  key: `d${i}`,
  label: `${i + 1} أيلول`,
  value: i % 7 === 3 ? 0 : 200_000 + ((i * 317_000) % 1_400_000),
}))

const DEMO_CATEGORIES = [
  { key: 'panel', label: 'ألواح شمسية', value: 8_400_000 },
  { key: 'battery', label: 'بطاريات', value: 3_100_000 },
  { key: 'inverter', label: 'إنفرترات', value: 1_950_000 },
  { key: 'accessory', label: 'ملحقات', value: 420_000 },
]

const COLUMNS: Column<DemoRow>[] = [
  { key: 'name', header: 'المنتج', cell: r => <span className="font-medium">{r.name}</span>, sortValue: r => r.name },
  { key: 'category', header: 'الفئة', cell: r => r.category, sortValue: r => r.category, hideOnMobile: true },
  { key: 'price', header: 'السعر', cell: r => <span className="nums">{formatCurrency(r.price)}</span>, sortValue: r => r.price, align: 'end' },
  { key: 'stock', header: 'المخزون', cell: r => <span className={r.stock < 5 ? 'text-danger-600 font-bold nums' : 'nums'}>{formatNumber(r.stock, 0)}</span>, sortValue: r => r.stock, align: 'center' },
  { key: 'status', header: 'الحالة', cell: r => <OrderStatusBadge status={r.status} /> },
]

export default function UiGallery() {
  const [tab, setTab] = useState<'forms' | 'feedback' | 'states'>('forms')
  const [dialog, setDialog] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [preset, setPreset] = useState<DatePreset>('last30')
  const [tableState, setTableState] = useState<'data' | 'loading' | 'empty' | 'error'>('data')

  return (
    <div className="space-y-8">
      <PageHeader
        title="نظام التصميم"
        description="معرض المكوّنات الموحّدة — وضع التطوير فقط. الأمثلة توضيحية."
        actions={<Button icon={<Plus className="w-4 h-4" aria-hidden />} onClick={() => setDrawer(true)}>إضافة منتج</Button>}
      />

      <Card title="الألوان" description="أسماء دلالية — تتبدل تلقائياً في الوضع الداكن">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {SWATCHES.map(([name, cls]) => (
            <div key={name}>
              <div className={`h-12 rounded-lg border border-line ${cls}`} />
              <p className="text-xs text-neutral-600 mt-1.5 font-mono" dir="ltr">{name}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="المبيعات" value={formatCurrency(12_450_000)} icon={Banknote} deltaRatio={0.182} hint="مثال توضيحي" />
        <StatCard label="الطلبات" value={formatNumber(48, 0)} icon={ShoppingCart} deltaRatio={-0.065} />
        <StatCard label="طلبات معلّقة" value={formatNumber(6, 0)} icon={Clock} deltaRatio={null} />
        <StatCard label="المنتجات" value={formatNumber(132, 0)} icon={Package} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="المبيعات" description="أعمدة زمنية — بلا مكتبة رسوم" className="lg:col-span-2">
          <BarChart
            points={DEMO_SERIES}
            formatValue={v => formatCurrency(v)}
            valueHeader="المبيعات"
            caption="مثال: المبيعات اليومية"
          />
        </Card>
        <Card title="المبيعات حسب الفئة">
          <HBarChart
            caption="مثال: المبيعات حسب الفئة"
            items={DEMO_CATEGORIES}
            formatValue={v => formatCurrency(v)}
          />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="التحليلات: اتجاه الإيراد" description="Recharts (lazy) — RTL: أول نقطة على اليمين">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <SalesTrendChart points={DEMO_SERIES} caption="مثال: الإيراد اليومي" />
          </Suspense>
        </Card>
        <Card title="التحليلات: المقبوض والمصاريف" description="مثال بالدولار">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <FinanceChart
              currency="USD"
              caption="مثال: المقبوض والمصاريف"
              points={DEMO_SERIES.slice(0, 12).map((p, i) => ({ key: p.key, label: p.label, collected: p.value / 1000, expenses: (p.value / 1000) * (0.3 + (i % 4) * 0.15) }))}
            />
          </Suspense>
        </Card>
      </div>

      <Card title="الأزرار">
        <div className="flex flex-wrap gap-3 items-center">
          <Button>أساسي</Button>
          <Button variant="accent">ذهبي مميز</Button>
          <Button variant="secondary">ثانوي</Button>
          <Button variant="ghost">شبح</Button>
          <Button variant="danger" icon={<Trash2 className="w-4 h-4" aria-hidden />}>حذف</Button>
          <Button loading>جاري الحفظ</Button>
          <Button size="sm" variant="secondary">صغير</Button>
          <Button size="lg">كبير</Button>
        </div>
      </Card>

      <Card>
        <Tabs label="أقسام المعرض" value={tab} onChange={setTab} items={[
          { key: 'forms', label: 'النماذج' }, { key: 'feedback', label: 'النوافذ والإشعارات' }, { key: 'states', label: 'الحالات', count: 4 },
        ]} />
        <TabPanel>
          {tab === 'forms' && (
            <div className="grid sm:grid-cols-2 gap-5">
              <Field label="اسم المنتج" required hint="كما يظهر في الكتالوج وعروض الأسعار"><Input placeholder="لوح شمسي 550 واط" /></Field>
              <Field label="السعر" error="السعر يجب أن يكون أكبر من صفر"><Input type="number" defaultValue={0} /></Field>
              <Field label="الفئة"><Select defaultValue="panel"><option value="panel">ألواح شمسية</option><option value="battery">بطاريات</option></Select></Field>
              <Field label="الفترة"><div><DateRangeFilter value={preset} onChange={p => setPreset(p)} /></div></Field>
              <Field label="الوصف" className="sm:col-span-2"><Textarea placeholder="المواصفات الأساسية للمنتج" /></Field>
              <Checkbox label="منتج مميز" description="يظهر في الصفحة الرئيسية" defaultChecked />
              <Field label="حقل معطّل"><Input disabled value="غير قابل للتعديل" readOnly /></Field>
            </div>
          )}
          {tab === 'feedback' && (
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setDialog(true)}>نافذة حوار</Button>
              <Button variant="danger" onClick={() => setConfirm(true)}>تأكيد حذف</Button>
              <Button variant="secondary" onClick={() => setDrawer(true)}>درج جانبي</Button>
              <Button variant="secondary" onClick={() => toast.success('تم الحفظ')}>إشعار نجاح</Button>
              <Button variant="secondary" onClick={() => toast.error('تعذّر الحفظ. حاول مرة أخرى.')}>إشعار خطأ</Button>
              <div className="flex flex-wrap gap-2 w-full pt-2">
                <Badge>محايد</Badge><Badge tone="primary">أساسي</Badge><Badge tone="accent">مميز</Badge>
                <Badge tone="success" dot>متوفر</Badge><Badge tone="warning" dot>مخزون منخفض</Badge><Badge tone="danger" dot>نفد</Badge><Badge tone="info">معلومة</Badge>
              </div>
            </div>
          )}
          {tab === 'states' && (
            <div className="grid md:grid-cols-2 gap-4">
              <EmptyState title="أضف أول منتج" description="المنتجات التي تضيفها تظهر في المتجر وعروض الأسعار." icon={Package}
                action={<Button size="sm" icon={<Plus className="w-4 h-4" aria-hidden />}>إضافة منتج</Button>} />
              <ErrorState message="تعذّر الاتصال بالخادم. تحقق من الإنترنت." onRetry={() => toast('إعادة المحاولة')} />
              <div className="space-y-3 p-5 border border-line rounded-xl bg-surface">
                <Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" />
              </div>
            </div>
          )}
        </TabPanel>
      </Card>

      <div>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-sm text-neutral-600">حالة الجدول:</span>
          {(['data', 'loading', 'empty', 'error'] as const).map(s => (
            <Button key={s} size="sm" variant={tableState === s ? 'primary' : 'secondary'} onClick={() => setTableState(s)}>
              {{ data: 'بيانات', loading: 'تحميل', empty: 'فارغ', error: 'خطأ' }[s]}
            </Button>
          ))}
        </div>
        <DataTable<DemoRow>
          rows={tableState === 'empty' ? [] : DEMO_ROWS}
          loading={tableState === 'loading'}
          error={tableState === 'error' ? 'تعذّر تحميل المنتجات.' : null}
          onRetry={() => setTableState('data')}
          columns={COLUMNS}
          getRowId={r => r.id}
          caption="منتجات (مثال)"
          searchText={r => `${r.name} ${r.category}`}
          searchPlaceholder="ابحث باسم المنتج أو الفئة"
          empty={{ title: 'لا توجد منتجات', description: 'أضف منتجاً ليظهر هنا.', icon: Package }}
          toolbar={<Select aria-label="الفئة" className="w-40"><option>كل الفئات</option></Select>}
          onRowClick={() => setDrawer(true)}
        />
      </div>

      <Dialog open={dialog} onClose={() => setDialog(false)} title="تفاصيل الطلب" description="نافذة حوار عامة"
        footer={<><Button variant="secondary" onClick={() => setDialog(false)}>إغلاق</Button><Button onClick={() => setDialog(false)}>حفظ</Button></>}>
        <p className="text-sm text-neutral-700">محتوى النافذة. تُغلق بـ Escape أو بالنقر خارجها، والتركيز محبوس داخلها.</p>
      </Dialog>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => { setConfirm(false); toast.success('حُذف') }}
        title="حذف «لوح 550 واط»؟" description="سيُحذف المنتج من الكتالوج. لا يمكن التراجع عن هذا الإجراء." confirmLabel="حذف المنتج" />
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="منتج جديد" description="نموذج داخل درج جانبي"
        footer={<><Button variant="secondary" onClick={() => setDrawer(false)}>إلغاء</Button><Button onClick={() => setDrawer(false)}>حفظ المنتج</Button></>}>
        <div className="space-y-4">
          <Field label="اسم المنتج" required><Input /></Field>
          <Field label="السعر" required><Input type="number" /></Field>
          <Field label="الوصف"><Textarea /></Field>
        </div>
      </Drawer>
    </div>
  )
}
