import { Link } from 'react-router-dom'
import { Clock, Mail, MapPin, Phone } from 'lucide-react'
import { useCompany } from '../context/CompanyContext'
import { fullAddress, hasContactInfo } from '../config/company'
import { SITE_LINKS } from '../config/siteLinks'
import { telUrl, whatsappUrl } from '../lib/whatsapp'
import Logo from './Logo'
import WhatsAppIcon from './site/WhatsAppIcon'

// ======================================================
// التذييل — كل البيانات من إعدادات الشركة؛ الحقول الفارغة لا تظهر
// ======================================================

export default function Footer() {
  const company = useCompany()
  const year = new Date().getFullYear()
  const address = fullAddress(company)
  const tel = telUrl(company.phone)
  const telAlt = telUrl(company.phoneAlt)
  const wa = whatsappUrl(company.whatsapp)
  const socials = [
    { key: 'facebook', label: 'فيسبوك', url: company.social.facebook },
    { key: 'instagram', label: 'إنستغرام', url: company.social.instagram },
    { key: 'telegram', label: 'تيليغرام', url: company.social.telegram },
  ].filter(s => s.url)

  return (
    <footer className="on-night bg-neutral-900 text-white/80 mt-auto">
      <div className="site-container pt-14 pb-8">
        <div className="grid gap-10 md:grid-cols-12 pb-10 border-b border-white/10">
          <div className="md:col-span-5">
            <Logo variant="light" />
            <p className="mt-5 text-sm leading-relaxed text-white/70 max-w-md">{company.description}</p>
            {socials.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-2">
                {socials.map(s => (
                  <li key={s.key}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[40px] px-3 rounded-lg border border-white/15 text-sm hover:bg-white/10">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <nav aria-label="روابط الموقع" className="md:col-span-3">
            <h2 className="text-sm font-bold text-white mb-4">روابط</h2>
            <ul className="space-y-1">
              {[...SITE_LINKS.filter(l => l.to !== '/'), { to: '/cart', label: 'سلة التسوق' }, { to: '/dashboard', label: 'حسابي' }].map(link => (
                <li key={link.to}>
                  <Link to={link.to} className="inline-flex items-center min-h-[36px] text-sm text-white/70 hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="md:col-span-4">
            <h2 className="text-sm font-bold text-white mb-4">تواصل معنا</h2>
            {hasContactInfo(company) ? (
              <ul className="space-y-3 text-sm">
                {tel && (
                  <li>
                    <a href={tel} className="inline-flex items-center gap-2.5 hover:text-white">
                      <Phone className="w-4 h-4 text-accent-400" aria-hidden />
                      <span dir="ltr" className="nums">{company.phone}</span>
                    </a>
                  </li>
                )}
                {telAlt && (
                  <li>
                    <a href={telAlt} className="inline-flex items-center gap-2.5 hover:text-white">
                      <Phone className="w-4 h-4 text-accent-400" aria-hidden />
                      <span dir="ltr" className="nums">{company.phoneAlt}</span>
                    </a>
                  </li>
                )}
                {wa && (
                  <li>
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2.5 hover:text-white">
                      <WhatsAppIcon className="w-4 h-4 text-accent-400" />
                      <span>واتساب: <span dir="ltr" className="nums">{company.whatsapp}</span></span>
                    </a>
                  </li>
                )}
                {company.email && (
                  <li>
                    <a href={`mailto:${company.email}`} className="inline-flex items-center gap-2.5 hover:text-white">
                      <Mail className="w-4 h-4 text-accent-400" aria-hidden />
                      <span dir="ltr">{company.email}</span>
                    </a>
                  </li>
                )}
                {address && (
                  <li className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-accent-400 mt-0.5 flex-shrink-0" aria-hidden />
                    <span>{address}</span>
                  </li>
                )}
                {company.workingHours && (
                  <li className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-accent-400 mt-0.5 flex-shrink-0" aria-hidden />
                    <span>{company.workingHours}</span>
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-sm text-white/60">
                <Link to="/contact" className="underline underline-offset-4 hover:text-white">صفحة التواصل</Link>
              </p>
            )}
          </div>
        </div>

        <div className="pt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-white/60">
          <p>© <span className="nums">{year}</span> {company.name} · جميع الحقوق محفوظة</p>
          <Link to="/privacy" className="hover:text-white underline-offset-4 hover:underline">سياسة الخصوصية</Link>
        </div>
      </div>
    </footer>
  )
}
