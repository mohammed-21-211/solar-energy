import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Loader from './Loader'

interface ProtectedRouteProps {
  children: React.ReactNode
  requireAdmin?: boolean
  /** مالك/مدير أو موظف بدور (لوحة التحكم) */
  requireStaff?: boolean
}

// مكوّن حماية المسارات — يمنع الوصول غير المصرح به
export default function ProtectedRoute({ children, requireAdmin = false, requireStaff = false }: ProtectedRouteProps) {
  const { user, isAdmin, isStaff, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) return <Loader fullPage text="جاري التحقق..." />

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if ((requireAdmin && !isAdmin) || (requireStaff && !isStaff)) {
    return <Navigate to="/dashboard" replace />
  }

  return <>{children}</>
}
