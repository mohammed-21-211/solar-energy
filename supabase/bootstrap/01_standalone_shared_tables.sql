-- ============================================================
-- تثبيت نظيف (Shams Pro) — الجداول المشتركة الدنيا
--
-- ⚠️ يُشغَّل **فقط على مشروع Supabase جديد خاص بالمشتري**.
--    لا يُشغَّل أبداً على قاعدة مشتركة تحتوي هذه الجداول أصلاً (تطبيقات أخرى تعتمد عليها).
--
-- ما يُنشئه (كلها في public، وهي ما تفترضه الترحيلات 1–13):
--   • public.organizations           المؤسسة (شركة المشتري)
--   • public.profiles                ملف المستخدم، يُنشأ تلقائياً عند التسجيل
--   • public.organization_members    العضوية والدور: owner | admin | member
--   • مشغّل على auth.users ينشئ الملف الشخصي عند التسجيل
--
-- الترتيب: هذا الملف ← كل ملفات supabase/migrations بالترتيب ← 02_first_company.sql
-- آمن لإعادة التشغيل (IF NOT EXISTS / OR REPLACE).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.organizations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id         uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email      text,
  full_name  text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  role            text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS organization_members_org_user_uidx
  ON public.organization_members (organization_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS organization_members_user_idx ON public.organization_members (user_id);

-- ------------------------------------------------------------
-- إنشاء الملف الشخصي تلقائياً عند التسجيل (لا مؤسسة شخصية: المنصة لشركة واحدة)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------
-- RLS: كل مستخدم يرى نفسه وعضويته ومؤسساته؛ ومدير المؤسسة يرى ملفات أعضاء مؤسسته.
-- الكتابة على هذه الجداول من لوحة Supabase / SQL فقط (لا صلاحية كتابة للمصادَقين).
-- دالة المساعدة SECURITY DEFINER لتجنّب تكرار لانهائي في سياسات organization_members.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_org_member_admin_of(target_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members me
    JOIN public.organization_members them ON them.organization_id = me.organization_id
    WHERE me.user_id = auth.uid()
      AND me.role IN ('owner', 'admin')
      AND them.user_id = target_user
  )
$$;
REVOKE ALL ON FUNCTION public.is_org_member_admin_of(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_member_admin_of(uuid) TO authenticated;

ALTER TABLE public.organizations        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_self_or_admin_read ON public.profiles;
CREATE POLICY profiles_self_or_admin_read ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_org_member_admin_of(id));

DROP POLICY IF EXISTS members_own_read ON public.organization_members;
CREATE POLICY members_own_read ON public.organization_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS organizations_member_read ON public.organizations;
CREATE POLICY organizations_member_read ON public.organizations
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.organization_id = organizations.id AND m.user_id = auth.uid()
  ));

REVOKE ALL ON public.organizations, public.profiles, public.organization_members FROM PUBLIC, anon;
GRANT SELECT ON public.organizations, public.profiles, public.organization_members TO authenticated;
