# تفعيل تسجيل الدخول بحساب Google

الكود جاهز: زر «المتابعة بحساب Google» يظهر في صفحتَي الدخول وإنشاء الحساب **تلقائياً** بمجرد تفعيل مزوّد Google في Supabase، ويبقى مخفياً قبل ذلك. لا يحتاج أي متغيّر بيئة جديد.

## 1) Google Cloud Console — إنشاء OAuth Client
1. افتح https://console.cloud.google.com/ وأنشئ مشروعاً (أو اختر مشروعاً موجوداً).
2. **APIs & Services → OAuth consent screen**: نوع المستخدم External، اسم التطبيق (اسم الشركة)، بريد الدعم، والنطاق المعتمد (Authorized domain) = نطاق الموقع. انشره (Publish app) حتى يعمل لكل الحسابات.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: عنوان الموقع، مثل `https://example.com` و`http://localhost:5173` للتطوير.
   - Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback`
     (يظهر هذا الرابط جاهزاً في صفحة مزوّد Google داخل Supabase).
4. انسخ **Client ID** و**Client secret**.

## 2) Supabase Dashboard
1. **Authentication → Sign In / Providers → Google**: فعّله، والصق Client ID وClient secret، ثم Save.
2. **Authentication → URL Configuration → Redirect URLs**: أضف
   - `https://example.com/**`
   - `http://localhost:5173/**` (للتطوير)

   بعد الموافقة في Google يعود المستخدم إلى `/login?next=<الصفحة>` ثم يُحوَّل إلى الصفحة التي كان فيها.

> ⚠️ على القاعدة المشتركة الحالية: هذا الإعداد على مستوى مشروع Supabase كله. لا تستخدم `supabase config push` (يستبدل إعدادات Auth للمشروع كاملاً)؛ فعّل المزوّد من لوحة Supabase يدوياً.

## 3) التحقق
- افتح `/login`: يظهر الزر. اضغطه، اختر حساباً، فتعود إلى الموقع مسجَّلاً.
- الحساب الجديد عبر Google يُنشأ له ملف شخصي تلقائياً (الاسم والبريد من Google). رقم الهاتف يُطلب عند إتمام الطلب كالمعتاد.
- إن أُلغي الدخول أو فشل تظهر رسالة عربية في صفحة الدخول.
- مستخدم سجّل سابقاً بالبريد وكلمة المرور ثم دخل بـ Google بنفس البريد (المؤكَّد): يربط Supabase الهويتين بالحساب نفسه، فتبقى طلباته وصلاحياته كما هي.
