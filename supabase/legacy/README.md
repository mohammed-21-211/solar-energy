# ⛔ ملفات قديمة — ممنوع تشغيلها

هذه الملفات من النسخة الأولى (Single-Tenant) للمشروع، وتبقى هنا للمرجعية فقط.

**لا تشغّل أياً منها على قاعدة Supabase المشتركة.** فهي تعدّل كائنات مشتركة بين كل التطبيقات:

| الملف | الخطر |
|---|---|
| `schema.sql` | ينشئ جداول وسياسات ودوال في `public` ويفترض عمود `role` في `public.profiles` |
| `fix_missing_profiles.sql` | يعيد تعريف `public.handle_new_user()` — الـ trigger المشترك لإنشاء الملفات الشخصية لكل التطبيقات |
| `fix_rls_recursion.sql` | يحذف ويعيد إنشاء سياسات على `public.profiles` وينشئ `public.is_admin()` |

الترحيلات الفعّالة في `supabase/migrations/` فقط.
