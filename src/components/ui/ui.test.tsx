import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import Button from './Button'
import { Field, Input } from './Field'
import { ConfirmDialog, Drawer } from './Dialog'
import { Tabs } from './Tabs'
import DataTable, { type Column } from './DataTable'
import { OrderStatusBadge } from './Badge'
import { normalizeArabic } from '../../lib/text'

describe('Button', () => {
  it('حالة التحميل تعطّل الزر وتمنع النقر', () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>حفظ</Button>)
    const btn = screen.getByRole('button', { name: 'حفظ' })
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('نوعه الافتراضي button وليس submit', () => {
    render(<Button>إرسال</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
  })
})

describe('Field', () => {
  it('يربط التسمية بالحقل', () => {
    render(<Field label="اسم المنتج"><Input /></Field>)
    expect(screen.getByLabelText('اسم المنتج')).toBeInTheDocument()
  })

  it('رسالة الخطأ مرتبطة بالحقل ومعلنة', () => {
    render(<Field label="السعر" error="السعر مطلوب"><Input /></Field>)
    const input = screen.getByLabelText('السعر')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('السعر مطلوب')
    expect(screen.getByRole('alert')).toHaveTextContent('السعر مطلوب')
  })

  it('التلميح وصف للحقل عند عدم وجود خطأ', () => {
    render(<Field label="الكمية" hint="بالقطعة" required><Input /></Field>)
    const input = screen.getByLabelText(/الكمية/)
    expect(input).toHaveAccessibleDescription('بالقطعة')
    expect(input).toHaveAttribute('aria-required', 'true')
  })
})

describe('ConfirmDialog', () => {
  function Harness({ onConfirm }: { onConfirm: () => void }) {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button onClick={() => setOpen(true)}>حذف</button>
        <ConfirmDialog
          open={open}
          onClose={() => setOpen(false)}
          onConfirm={onConfirm}
          title="حذف المنتج؟"
          description="لا يمكن التراجع."
          confirmLabel="حذف نهائياً"
        />
      </>
    )
  }

  it('يفتح، يركّز على "إلغاء"، ويُغلق بـ Escape ويعيد التركيز', () => {
    render(<Harness onConfirm={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'حذف' })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'حذف المنتج؟' })
    expect(dialog).toHaveAccessibleDescription('لا يمكن التراجع.')
    expect(within(dialog).getByRole('button', { name: 'إلغاء' })).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('زر التأكيد يستدعي الإجراء', () => {
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }))
    fireEvent.click(screen.getByRole('button', { name: 'حذف نهائياً' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('يحبس التركيز داخل النافذة (Tab من آخر عنصر يعود للأول)', () => {
    render(<Harness onConfirm={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }))
    const dialog = screen.getByRole('dialog')
    const buttons = within(dialog).getAllByRole('button')
    buttons[buttons.length - 1].focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(buttons[0]).toHaveFocus()
  })
})

describe('Drawer', () => {
  it('يُغلق بالنقر على زر الإغلاق', () => {
    const onClose = vi.fn()
    render(<Drawer open onClose={onClose} title="منتج جديد"><p>نموذج</p></Drawer>)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'منتج جديد' })).getByRole('button', { name: 'إغلاق' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Tabs', () => {
  function Harness() {
    const [v, setV] = useState<'a' | 'b' | 'c'>('a')
    return (
      <div dir="rtl">
        <Tabs label="أقسام" value={v} onChange={setV} items={[
          { key: 'a', label: 'الأول' }, { key: 'b', label: 'الثاني', count: 3 }, { key: 'c', label: 'الثالث' },
        ]} />
      </div>
    )
  }

  it('تبويب واحد محدد وقابل للتركيز', () => {
    render(<Harness />)
    expect(screen.getByRole('tab', { name: 'الأول' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /الثاني/ })).toHaveAttribute('tabindex', '-1')
  })

  it('السهم الأيسر في RTL ينتقل للتالي، وEnd للأخير', () => {
    render(<Harness />)
    const list = screen.getByRole('tablist', { name: 'أقسام' })
    fireEvent.keyDown(list, { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: /الثاني/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(list, { key: 'End' })
    expect(screen.getByRole('tab', { name: 'الثالث' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('DataTable', () => {
  type Row = { id: string; name: string; price: number }
  const rows: Row[] = Array.from({ length: 12 }, (_, i) => ({
    id: String(i), name: i === 3 ? 'إنفرتر هجين' : `لوح ${i}`, price: (i * 7) % 12,
  }))
  const columns: Column<Row>[] = [
    { key: 'name', header: 'الاسم', cell: r => r.name, sortValue: r => r.name },
    { key: 'price', header: 'السعر', cell: r => String(r.price), sortValue: r => r.price },
  ]
  const renderTable = (extra: Partial<Parameters<typeof DataTable<Row>>[0]> = {}) =>
    render(
      <DataTable<Row>
        rows={rows} columns={columns} getRowId={r => r.id} caption="منتجات"
        empty={{ title: 'لا منتجات' }} searchText={r => r.name} pageSize={5} {...extra}
      />,
    )
  const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1) as HTMLTableRowElement[]

  it('يعرض صفحة واحدة ويتنقل بين الصفحات', () => {
    renderTable()
    expect(bodyRows()).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'الصفحة التالية' }))
    expect(bodyRows()[0]).toHaveTextContent('لوح 5')
    expect(screen.getByRole('button', { name: 'الصفحة السابقة' })).not.toBeDisabled()
  })

  it('الترتيب تصاعدي ثم تنازلي مع aria-sort', () => {
    renderTable()
    const btn = screen.getByRole('button', { name: 'السعر' })
    fireEvent.click(btn)
    expect(screen.getByRole('columnheader', { name: 'السعر' })).toHaveAttribute('aria-sort', 'ascending')
    expect(bodyRows()[0].cells[1]).toHaveTextContent('0')
    fireEvent.click(btn)
    expect(screen.getByRole('columnheader', { name: 'السعر' })).toHaveAttribute('aria-sort', 'descending')
    expect(bodyRows()[0].cells[1]).toHaveTextContent('11')
  })

  it('البحث يتجاهل الهمزات والتشكيل', () => {
    renderTable()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'انفرتر' } })
    expect(bodyRows()).toHaveLength(1)
    expect(bodyRows()[0]).toHaveTextContent('إنفرتر هجين')
  })

  it('بحث بلا نتائج يعرض رسالة ومسح البحث', () => {
    renderTable()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'غير موجود' } })
    expect(screen.getByText('لا نتائج مطابقة')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'مسح البحث' }))
    expect(bodyRows()).toHaveLength(5)
  })

  it('حالات الفراغ والخطأ والتحميل', () => {
    const { rerender } = renderTable({ rows: [] })
    expect(screen.getByText('لا منتجات')).toBeInTheDocument()
    rerender(<DataTable<Row> rows={rows} columns={columns} getRowId={r => r.id} caption="x" empty={{ title: 'x' }} error="انقطع الاتصال" />)
    expect(screen.getByRole('alert')).toHaveTextContent('انقطع الاتصال')
    rerender(<DataTable<Row> rows={rows} columns={columns} getRowId={r => r.id} caption="x" empty={{ title: 'x' }} loading />)
    expect(screen.getByRole('status', { name: 'جاري التحميل' })).toBeInTheDocument()
  })
})

describe('OrderStatusBadge و normalizeArabic', () => {
  it('يعرض التسمية العربية للحالة', () => {
    render(<OrderStatusBadge status="pending" />)
    expect(screen.getByText('قيد المراجعة')).toBeInTheDocument()
  })

  it('توحيد الحروف', () => {
    expect(normalizeArabic('إنفرتر')).toBe(normalizeArabic('انفرتر'))
    expect(normalizeArabic('طاقةٌ شمسيّة')).toBe('طاقه شمسيه')
    expect(normalizeArabic('مبنى')).toBe('مبني')
  })
})
