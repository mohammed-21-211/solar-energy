import { useMemo, useState } from 'react'
import { AlertTriangle, Boxes, History, PackageX, Warehouse } from 'lucide-react'
import { useProducts } from '../../hooks/useProducts'
import { useInventoryMovements } from '../../hooks/useInventory'
import { MOVEMENT_TYPES } from '../../lib/catalog'
import { formatCurrency, formatDateTime, formatNumber } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import DataTable, { type Column } from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Select } from '../../components/ui/Field'
import StockDrawer, { MovementBadge, MovementChange } from '../../components/admin/StockDrawer'
import { MigrationNotice } from './Catalog'
import type { InventoryMovement, MovementType, Product } from '../../types'

// ======================================================
// المخزون: تنبيهات النقص + سجل الحركات (المرحلة 3)
// ======================================================

export default function AdminInventory() {
  const { products, isLoading, error, refetch } = useProducts()
  const movements = useInventoryMovements(undefined, 200)
  const [stockFor, setStockFor] = useState<Product | null>(null)
  const [typeFilter, setTypeFilter] = useState<MovementType | 'all'>('all')

  const productById = useMemo(() => {
    const map = new Map<string, Product>()
    for (const p of products) map.set(p.id, p)
    return map
  }, [products])

  const alerts = useMemo(
    () => products
      .filter(p => (p.status ?? 'active') === 'active' && p.stock_quantity <= (p.min_stock ?? 0))
      .sort((a, b) => a.stock_quantity - b.stock_quantity),
    [products],
  )

  const outOfStock = alerts.filter(p => p.stock_quantity === 0).length
  const stockValue = products.reduce((sum, p) => sum + p.price * p.stock_quantity, 0)
  const totalUnits = products.reduce((sum, p) => sum + p.stock_quantity, 0)

  const filteredMovements = useMemo(
    () => movements.movements.filter(m => typeFilter === 'all' || m.movement_type === typeFilter),
    [movements.movements, typeFilter],
  )

  const alertColumns: Column<Product>[] = [
    { key: 'name', header: 'المنتج', cell: p => (
      <div className="min-w-0">
        <p className="font-medium text-fg truncate">{p.name}</p>
        {p.sku && <p className="text-xs text-neutral-500 font-mono" dir="ltr">{p.sku}</p>}
      </div>
    ), sortValue: p => p.name },
    { key: 'stock', header: 'المتوفر', align: 'center',
      cell: p => p.stock_quantity === 0
        ? <Badge tone="danger">نفد</Badge>
        : <Badge tone="warning">{formatNumber(p.stock_quantity, 0)}</Badge>,
      sortValue: p => p.stock_quantity },
    { key: 'min', header: 'الحد الأدنى', align: 'center', hideOnMobile: true,
      cell: p => <span className="nums">{formatNumber(p.min_stock ?? 0, 0)}</span>, sortValue: p => p.min_stock ?? 0 },
    { key: 'actions', header: 'إجراء', align: 'center',
      cell: p => <Button variant="secondary" size="sm" onClick={() => setStockFor(p)}>توريد</Button> },
  ]

  const movementColumns: Column<InventoryMovement>[] = [
    { key: 'date', header: 'التاريخ', cell: m => <span className="text-sm text-fg-muted">{formatDateTime(m.created_at)}</span>,
      sortValue: m => m.created_at },
    { key: 'product', header: 'المنتج',
      cell: m => <span className="font-medium text-fg">{productById.get(m.product_id)?.name ?? 'منتج محذوف'}</span>,
      sortValue: m => productById.get(m.product_id)?.name ?? '' },
    { key: 'type', header: 'النوع', align: 'center', cell: m => <MovementBadge type={m.movement_type} />,
      sortValue: m => MOVEMENT_TYPES[m.movement_type].label },
    { key: 'change', header: 'التغيير', align: 'center', cell: m => <MovementChange value={m.quantity_change} />,
      sortValue: m => m.quantity_change },
    { key: 'result', header: 'الرصيد بعدها', align: 'center', hideOnMobile: true,
      cell: m => <span className="nums">{formatNumber(m.resulting_stock, 0)}</span>, sortValue: m => m.resulting_stock },
    { key: 'note', header: 'ملاحظة', hideOnMobile: true,
      cell: m => m.note ? <span className="text-sm text-fg-muted">{m.note}</span> : <span className="text-neutral-400">—</span>,
      sortValue: m => m.note },
  ]

  return (
    <div>
      <PageHeader title="المخزون" description="تنبيهات النقص وسجل كل حركة دخول وخروج." />

      {movements.missingTable && <div className="mb-6"><MigrationNotice what="جداول المخزون" /></div>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard label="أصناف المخزون" value={formatNumber(products.length, 0)} icon={Boxes} />
        <StatCard label="إجمالي القطع" value={formatNumber(totalUnits, 0)} icon={Warehouse} />
        <StatCard label="تحت الحد الأدنى" value={formatNumber(alerts.length, 0)} icon={AlertTriangle} hint={alerts.length > 0 ? 'تحتاج توريداً' : undefined} />
        <StatCard label="نفد من المخزون" value={formatNumber(outOfStock, 0)} icon={PackageX} hint={outOfStock > 0 ? 'غير متاح للبيع الآن' : undefined} />
      </div>

      <p className="mb-6 text-sm text-fg-muted">
        قيمة المخزون بسعر البيع: <span className="font-bold text-fg nums">{formatCurrency(stockValue)}</span>
      </p>

      <section className="mb-8" aria-labelledby="alerts-title">
        <h2 id="alerts-title" className="text-lg font-bold text-fg mb-3">تنبيهات النقص</h2>
        <DataTable<Product>
          rows={alerts}
          columns={alertColumns}
          getRowId={p => p.id}
          caption="منتجات بلغت الحد الأدنى أو نفدت"
          loading={isLoading}
          error={error}
          onRetry={refetch}
          pageSize={10}
          empty={{
            title: 'المخزون بحالة جيدة',
            description: 'لا يوجد منتج بلغ حدّه الأدنى. اضبط الحد الأدنى لكل منتج من صفحة المنتجات.',
            icon: Boxes,
          }}
        />
      </section>

      <section aria-labelledby="movements-title">
        <h2 id="movements-title" className="flex items-center gap-2 text-lg font-bold text-fg mb-3">
          <History className="w-5 h-5 text-fg-muted" aria-hidden />
          سجل الحركات
        </h2>
        <DataTable<InventoryMovement>
          rows={filteredMovements}
          columns={movementColumns}
          getRowId={m => m.id}
          caption="حركات المخزون"
          loading={movements.isLoading}
          error={movements.error}
          onRetry={movements.refetch}
          searchText={m => `${productById.get(m.product_id)?.name ?? ''} ${m.note}`}
          searchPlaceholder="بحث بالمنتج أو الملاحظة..."
          pageSize={15}
          empty={{
            title: 'لا توجد حركات بعد',
            description: 'كل توريد أو بيع أو تسوية جرد يُسجَّل هنا تلقائياً ولا يمكن تعديله.',
            icon: History,
          }}
          toolbar={
            <div className="w-44">
              <Select aria-label="نوع الحركة" value={typeFilter} onChange={e => setTypeFilter(e.target.value as MovementType | 'all')}>
                <option value="all">كل الأنواع</option>
                {(Object.keys(MOVEMENT_TYPES) as MovementType[]).map(t => (
                  <option key={t} value={t}>{MOVEMENT_TYPES[t].label}</option>
                ))}
              </Select>
            </div>
          }
        />
      </section>

      <StockDrawer
        product={stockFor}
        open={stockFor !== null}
        onClose={() => setStockFor(null)}
        onDone={() => { refetch(); movements.refetch() }}
      />
    </div>
  )
}
