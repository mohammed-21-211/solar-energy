import { useCompany } from '../../context/CompanyContext'
import { whatsappUrl } from '../../lib/whatsapp'
import WhatsAppIcon from './WhatsAppIcon'

// زر واتساب عائم في كل صفحات الموقع العام — لا يظهر إن لم يُضبط رقم الشركة
export default function FloatingWhatsApp() {
  const company = useCompany()
  const url = whatsappUrl(company.whatsapp, `مرحباً ${company.name}، لدي استفسار.`)
  if (!url) return null

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تواصل معنا عبر واتساب"
      // في RTL يكون "start" على اليمين؛ نضعه على اليسار (end) بعيداً عن أزرار التمرير
      className="fixed bottom-5 end-5 z-30 w-14 h-14 rounded-full bg-success-600 text-white shadow-lift flex items-center justify-center hover:bg-success-700 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-success-300"
    >
      <WhatsAppIcon className="w-7 h-7" />
    </a>
  )
}
