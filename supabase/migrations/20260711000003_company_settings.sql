-- ============================================================
-- Migration 3 (R4): إعدادات الشركة القابلة للتخصيص
--
-- الأثر: ينشئ جدولاً واحداً داخل schema المشروع solar_energy_syria
--        + Trigger تحديث updated_at (يستخدم الدالة الموجودة من الترحيل 1)
--        + سياسات RLS. لا يلمس public أو auth أو storage.
--
-- صف واحد لكل مؤسسة (organization_id هو المفتاح الأساسي).
-- القراءة عامة بقصد: الموقع العام يعرض الهوية وبيانات التواصل للزوار
-- (نفس مستوى العلانية الموجود في سياسة products_public_read).
-- الكتابة لمدير المؤسسة فقط عبر solar_energy_syria.is_org_admin.
--
-- الترحيل قابل لإعادة التشغيل (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- قسم التراجع: supabase/rollback/20260711_company_settings_down.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS solar_energy_syria.company_settings (
  organization_id uuid PRIMARY KEY
    REFERENCES public.organizations(id) ON DELETE CASCADE,

  -- الهوية
  name          text NOT NULL DEFAULT '',
  short_name    text NOT NULL DEFAULT '',
  logo_url      text NOT NULL DEFAULT '',
  favicon_url   text NOT NULL DEFAULT '',
  tagline       text NOT NULL DEFAULT '',
  description   text NOT NULL DEFAULT '',
  hero_title    text NOT NULL DEFAULT '',
  hero_subtitle text NOT NULL DEFAULT '',
  about         text NOT NULL DEFAULT '',

  -- الألوان (تُشتق الدرجات في الواجهة مع فحص التباين)
  primary_color text NOT NULL DEFAULT '#1E5B45',
  accent_color  text NOT NULL DEFAULT '#F2B53A',

  -- التواصل
  phone         text NOT NULL DEFAULT '',
  phone_alt     text NOT NULL DEFAULT '',
  whatsapp      text NOT NULL DEFAULT '',
  email         text NOT NULL DEFAULT '',
  website       text NOT NULL DEFAULT '',
  address       text NOT NULL DEFAULT '',
  city          text NOT NULL DEFAULT '',
  governorate   text NOT NULL DEFAULT '',
  working_hours text NOT NULL DEFAULT '',
  social        jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- محتوى الموقع
  solutions jsonb NOT NULL DEFAULT '[]'::jsonb,
  services  jsonb NOT NULL DEFAULT '[]'::jsonb,
  stats     jsonb NOT NULL DEFAULT '[]'::jsonb,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,

  CONSTRAINT company_settings_primary_color_hex CHECK (primary_color ~* '^#[0-9a-f]{6}$'),
  CONSTRAINT company_settings_accent_color_hex  CHECK (accent_color  ~* '^#[0-9a-f]{6}$'),
  CONSTRAINT company_settings_social_object     CHECK (jsonb_typeof(social)    = 'object'),
  CONSTRAINT company_settings_solutions_array   CHECK (jsonb_typeof(solutions) = 'array'),
  CONSTRAINT company_settings_services_array    CHECK (jsonb_typeof(services)  = 'array'),
  CONSTRAINT company_settings_stats_array       CHECK (jsonb_typeof(stats)     = 'array')
);

COMMENT ON TABLE solar_energy_syria.company_settings IS
  'إعدادات هوية الشركة ومحتوى الموقع — صف واحد لكل مؤسسة. القراءة عامة (الموقع العام)، الكتابة لمدير المؤسسة.';

-- تحديث updated_at تلقائياً (الدالة من الترحيل 1)
DROP TRIGGER IF EXISTS company_settings_updated_at ON solar_energy_syria.company_settings;
CREATE TRIGGER company_settings_updated_at
  BEFORE UPDATE ON solar_energy_syria.company_settings
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.company_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_settings_public_read"     ON solar_energy_syria.company_settings;
DROP POLICY IF EXISTS "company_settings_org_admin_write" ON solar_energy_syria.company_settings;

-- بيانات عامة مقصودة وموثقة (الموقع يعرضها للزوار) — قاعدة العزل R4
CREATE POLICY "company_settings_public_read" ON solar_energy_syria.company_settings
  FOR SELECT USING (TRUE);

CREATE POLICY "company_settings_org_admin_write" ON solar_energy_syria.company_settings
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

-- ------------------------------------------------------------
-- الصلاحيات (ALTER DEFAULT PRIVILEGES من الترحيل 2 تغطي الجداول الجديدة،
-- ويُعاد المنح صراحةً ليكون الترحيل مكتفياً بنفسه)
-- ------------------------------------------------------------
GRANT SELECT ON solar_energy_syria.company_settings TO anon;
GRANT ALL    ON solar_energy_syria.company_settings TO authenticated, service_role;

-- ============================================================
-- DOWN (تراجع)
--   DROP TABLE IF EXISTS solar_energy_syria.company_settings;
--   (السياسات والـ Trigger تُحذف معه. لا أثر خارج schema المشروع.)
-- ============================================================
