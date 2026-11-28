import { forwardRef, useState, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '../ui/Field'

// حقل كلمة مرور مع زر إظهار/إخفاء — يمرّر خصائص Field (id, aria-*) إلى الحقل
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { invalid?: boolean }

const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ className, ...rest }, ref) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Input ref={ref} type={visible ? 'text' : 'password'} dir="ltr" className={`pe-11 ${className ?? ''}`} {...rest} />
      <button
        type="button"
        onClick={() => setVisible(v => !v)}
        className="absolute inset-y-0 end-0 w-11 flex items-center justify-center text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:text-primary-600"
        aria-label={visible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
        aria-pressed={visible}
      >
        {visible ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
      </button>
    </div>
  )
})

export default PasswordInput
