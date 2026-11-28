-- ============================================================
-- تراجع الترحيل 4 (R4): حذف bucket الشعارات وسياساته
-- ⚠️ احذف ملفات الـ bucket قبل تشغيل هذا السكربت
--    (DELETE FROM storage.objects WHERE bucket_id = 'shams-pro-branding')
--    وإلا فشل حذف صف الـ bucket.
-- لا يلمس buckets التطبيقات الأخرى.
-- ============================================================

DROP POLICY IF EXISTS "shams_pro_branding_read"   ON storage.objects;
DROP POLICY IF EXISTS "shams_pro_branding_insert" ON storage.objects;
DROP POLICY IF EXISTS "shams_pro_branding_update" ON storage.objects;
DROP POLICY IF EXISTS "shams_pro_branding_delete" ON storage.objects;

DELETE FROM storage.buckets WHERE id = 'shams-pro-branding';

DROP FUNCTION IF EXISTS solar_energy_syria.can_manage_branding(text);
