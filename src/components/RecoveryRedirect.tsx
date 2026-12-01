import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

// رابط استعادة كلمة المرور ينشئ جلسة مؤقتة (حدث PASSWORD_RECOVERY).
// مهما كانت الصفحة التي وصل إليها الرابط، نحوّل مرة واحدة إلى /reset-password
// ليُعيَّن كلمة المرور الجديدة بدل أن يبقى المستخدم داخل الحساب.
export default function RecoveryRedirect() {
  const { isPasswordRecovery } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (isPasswordRecovery && pathname !== '/reset-password') {
      navigate('/reset-password', { replace: true })
    }
    // مرة واحدة عند بدء الاستعادة فقط؛ لا نحبس المستخدم إن غادر الصفحة لاحقاً
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPasswordRecovery])

  return null
}
