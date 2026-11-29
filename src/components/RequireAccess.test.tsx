import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import RequireAccess from './RequireAccess'

const auth = { permissions: [] as string[] }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))

const renderIt = (ui: React.ReactElement) => render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>)

describe('RequireAccess', () => {
  it('يعرض الصفحة لمن يملك الصلاحية', () => {
    auth.permissions = ['crm']
    renderIt(<RequireAccess access={{ read: ['crm'] }} writeArea="crm"><p>صفحة العملاء</p></RequireAccess>)
    expect(screen.getByText('صفحة العملاء')).toBeInTheDocument()
    expect(screen.queryByText(/قراءة فقط/)).not.toBeInTheDocument()
  })

  it('يمنع من لا يملكها برسالة وروابط عودة', () => {
    auth.permissions = ['sales']
    renderIt(<RequireAccess access={{ read: ['crm'] }}><p>صفحة العملاء</p></RequireAccess>)
    expect(screen.queryByText('صفحة العملاء')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('لا تملك صلاحية لهذه الصفحة')
    expect(screen.getByRole('link', { name: 'العودة إلى لوحة التحكم' })).toHaveAttribute('href', '/admin')
  })

  it('صلاحية القراءة فقط تفتح الصفحة مع تنبيه', () => {
    auth.permissions = ['crm_read']
    renderIt(<RequireAccess access={{ read: ['crm'] }} writeArea="crm"><p>صفحة العملاء</p></RequireAccess>)
    expect(screen.getByText('صفحة العملاء')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('قراءة فقط')
  })

  it('صلاحية إدارية دقيقة (settings) لا يملكها الموظف', () => {
    auth.permissions = ['crm', 'quotes', 'sales']
    renderIt(<RequireAccess access={{ perm: 'settings' }}><p>الإعدادات</p></RequireAccess>)
    expect(screen.queryByText('الإعدادات')).not.toBeInTheDocument()
  })

  it('بلا شرط: أي موظف يفتح الصفحة', () => {
    auth.permissions = []
    renderIt(<RequireAccess><p>نظرة عامة</p></RequireAccess>)
    expect(screen.getByText('نظرة عامة')).toBeInTheDocument()
  })
})
