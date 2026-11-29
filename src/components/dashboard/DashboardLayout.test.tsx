import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '../../context/ThemeContext'
import DashboardLayout from './DashboardLayout'

// AuthContext يعتمد على Supabase — نستبدله ببيانات مستخدم ثابتة للاختبار
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'u1', email: 'admin@example.test', full_name: 'مدير التجربة', role: 'admin', created_at: '' },
    isAdmin: true,
    isStaff: true,
    accessRole: 'admin',
    permissions: ['catalog', 'inventory', 'costs', 'crm', 'quotes', 'sales', 'payments', 'expenses', 'projects', 'maintenance', 'settings', 'users', 'audit'],
    signOut: vi.fn(),
  }),
}))

function renderAt(path: string) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/admin" element={<DashboardLayout />}>
            <Route index element={<p>محتوى النظرة العامة</p>} />
            <Route path="orders" element={<p>محتوى الطلبات</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  )
}

describe('DashboardLayout', () => {
  it('يعرض القائمة الجانبية والمحتوى', () => {
    renderAt('/admin')
    const sidebar = screen.getByRole('complementary', { name: 'القائمة الرئيسية' })
    expect(within(sidebar).getByRole('link', { name: 'نظرة عامة' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('link', { name: 'الطلبات' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('link', { name: 'المنتجات' })).toBeInTheDocument()
    expect(screen.getByText('محتوى النظرة العامة')).toBeInTheDocument()
  })

  it('يعرض مسار التنقل للصفحة الحالية', () => {
    renderAt('/admin/orders')
    const crumbs = screen.getByRole('navigation', { name: 'مسار التنقل' })
    expect(within(crumbs).getByRole('link', { name: 'لوحة التحكم' })).toHaveAttribute('href', '/admin')
    expect(within(crumbs).getByText('الطلبات')).toHaveAttribute('aria-current', 'page')
  })

  it('يطوي القائمة ويحفظ الحالة', () => {
    renderAt('/admin')
    fireEvent.click(screen.getByRole('button', { name: 'طي القائمة' }))
    expect(screen.getByRole('button', { name: 'توسيع القائمة' })).toBeInTheDocument()
    expect(localStorage.getItem('shams_pro_sidebar_collapsed')).toBe('1')
  })

  it('يفتح درج الجوال ويغلقه بـ Escape', () => {
    renderAt('/admin')
    fireEvent.click(screen.getByRole('button', { name: 'فتح القائمة' }))
    expect(screen.getByRole('dialog', { name: 'القائمة الرئيسية' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('زر الثيم يبدّل الوضع الداكن', () => {
    renderAt('/admin')
    fireEvent.click(screen.getByRole('button', { name: 'التبديل إلى الوضع الداكن' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('shams_pro_theme')).toBe('dark')
  })

  it('قائمة المستخدم تعرض الاسم والبريد', () => {
    renderAt('/admin')
    fireEvent.click(screen.getByRole('button', { expanded: false, name: /مدير/ }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('مدير التجربة')).toBeInTheDocument()
    expect(within(menu).getByText('admin@example.test')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'تسجيل الخروج' })).toBeInTheDocument()
  })
})
