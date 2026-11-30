-- ============================================================
-- تثبيت نظيف — إنشاء الشركة وتعيين المالك (بعد تطبيق كل الترحيلات)
--
-- قبل التشغيل:
--   1) سجّل حساب المالك عبر صفحة التسجيل في الموقع (أو Authentication → Users في Supabase).
--   2) بدّل القيمتين أدناه: اسم الشركة وبريد المالك.
-- ثم شغّله من Supabase → SQL Editor. يطبع معرّف المؤسسة: ضعه في VITE_ORGANIZATION_ID.
-- آمن لإعادة التشغيل: لا ينشئ مؤسسة ثانية بالاسم نفسه ولا يكرّر العضوية.
-- ============================================================
DO $$
DECLARE
  company_name  text := 'اسم شركتك هنا';          -- ← بدّلها
  owner_email   text := 'owner@example.com';       -- ← بدّلها (بريد حساب مسجَّل فعلاً)
  org_id        uuid;
  owner_id      uuid;
BEGIN
  SELECT id INTO owner_id FROM public.profiles WHERE lower(email) = lower(owner_email);
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'لا حساب بالبريد % — سجّل الحساب أولاً ثم أعد التشغيل', owner_email;
  END IF;

  SELECT id INTO org_id FROM public.organizations WHERE name = company_name ORDER BY created_at LIMIT 1;
  IF org_id IS NULL THEN
    INSERT INTO public.organizations (name) VALUES (company_name) RETURNING id INTO org_id;
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (org_id, owner_id, 'owner')
  ON CONFLICT (organization_id, user_id) WHERE user_id IS NOT NULL DO UPDATE SET role = 'owner';

  RAISE NOTICE 'VITE_ORGANIZATION_ID=%', org_id;
END;
$$;
