-- ============================================================
-- Migration 4 (R4): bucket شعار الشركة وأيقونة المتصفح
--
-- الأثر على كائنات مشتركة — مقصود وضيق (قاعدة العزل R7):
--   • صف واحد في storage.buckets باسم 'shams-pro-branding'.
--   • 4 سياسات على storage.objects أسماؤها تبدأ بـ shams_pro_branding_
--     وكلها مقيّدة بـ bucket_id = 'shams-pro-branding' حصراً،
--     فلا تمسّ buckets التطبيقات الأخرى (case-media, media, x-rays).
--   • دالة مساعدة واحدة داخل schema المشروع.
--
-- مسار الملفات: <organization_id>/<اسم الملف> — الكتابة لمدير تلك المؤسسة فقط.
-- القراءة عامة لأن الشعار يظهر لزوار الموقع (bucket عام).
--
-- قسم التراجع: supabase/rollback/20260711_branding_storage_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) دالة مساعدة: هل المستخدم الحالي مدير المؤسسة المالكة لمسار الملف؟
--    اسم الكائن يبدأ بمعرّف المؤسسة؛ أي مسار بصيغة أخرى يُرفض.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.can_manage_branding(object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  org uuid;
BEGIN
  IF object_name IS NULL OR position('/' in object_name) = 0 THEN
    RETURN FALSE;
  END IF;
  BEGIN
    org := split_part(object_name, '/', 1)::uuid;
  EXCEPTION WHEN others THEN
    RETURN FALSE;
  END;
  RETURN solar_energy_syria.is_org_admin(org);
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.can_manage_branding(text) IS
  'تتحقق أن المستخدم الحالي مدير المؤسسة التي يبدأ بها مسار ملف الشعار (<org_id>/...).';

GRANT EXECUTE ON FUNCTION solar_energy_syria.can_manage_branding(text)
  TO anon, authenticated, service_role;

-- ------------------------------------------------------------
-- 2) الـ bucket (عام، حتى 1 ميغابايت، صور فقط)
-- ------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'shams-pro-branding',
  'shams-pro-branding',
  TRUE,
  1048576,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/x-icon']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ------------------------------------------------------------
-- 3) سياسات الوصول — bucket المشروع فقط
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "shams_pro_branding_read"   ON storage.objects;
DROP POLICY IF EXISTS "shams_pro_branding_insert" ON storage.objects;
DROP POLICY IF EXISTS "shams_pro_branding_update" ON storage.objects;
DROP POLICY IF EXISTS "shams_pro_branding_delete" ON storage.objects;

CREATE POLICY "shams_pro_branding_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'shams-pro-branding');

CREATE POLICY "shams_pro_branding_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'shams-pro-branding'
    AND solar_energy_syria.can_manage_branding(name)
  );

CREATE POLICY "shams_pro_branding_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'shams-pro-branding'
    AND solar_energy_syria.can_manage_branding(name)
  )
  WITH CHECK (
    bucket_id = 'shams-pro-branding'
    AND solar_energy_syria.can_manage_branding(name)
  );

CREATE POLICY "shams_pro_branding_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'shams-pro-branding'
    AND solar_energy_syria.can_manage_branding(name)
  );

-- ============================================================
-- DOWN (تراجع) — انظر ملف التراجع:
--   DROP POLICY … (الأربع) · DELETE FROM storage.buckets WHERE id = 'shams-pro-branding'
--   · DROP FUNCTION solar_energy_syria.can_manage_branding(text)
-- ============================================================
