# اختبار الترحيلات وRLS محلياً (PGlite)

يشغّل ترحيلات المشروع على PostgreSQL محلي داخل الذاكرة (PGlite)، **بلا أي اتصال بالقاعدة المشتركة**،
ويفحص: تطبيق الترحيلات وإعادة تطبيقها، عدم إنشاء أي كائن في `public`/`auth`، سلوك RLS لكل دور
(زائر · عميل · مدير المؤسسة · مدير مؤسسة أخرى)، سياسات bucket الهوية، والتراجع.

## التشغيل

```bash
npm install --no-save @electric-sql/pglite && node supabase/checks/local-rls/run.mjs
```

> `bootstrap.sql` يحاكي الجداول المشتركة فقط (`organizations`, `profiles`, `organization_members`,
> `storage.buckets/objects`) ودالة `auth.uid()`؛ وهو **للاختبار المحلي فقط ولا يُشغَّل على أي قاعدة حقيقية**.

آخر تشغيل (2026-11-29): **551 فحصاً ناجحاً · 0 فاشل** — يغطي الترحيلات 1–11 وتراجعاتها (المرحلة 8: الصيانة).
