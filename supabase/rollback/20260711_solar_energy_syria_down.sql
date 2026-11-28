-- ============================================================
-- تراجع كامل عن ترحيلَي 20260711000001 و 20260711000002
--
-- يحذف schema المشروع solar_energy_syria وكل ما بداخلها فقط:
--   الجداول، الـ Views، الدوال، الـ Triggers، السياسات، والصلاحيات عليها.
-- لا يلمس أي شيء في public أو auth أو schemas التطبيقات الأخرى.
-- (المفاتيح الخارجية من جداولنا إلى public.profiles/organizations تُحذف معها تلقائياً.)
--
-- ⚠️ يحذف كل بيانات المشروع (المنتجات، الطلبات، الحسابات المحفوظة) نهائياً.
--    خذ نسخة احتياطية أولاً:  supabase db dump --linked --schema solar_energy_syria --data-only
-- ============================================================

DROP SCHEMA IF EXISTS solar_energy_syria CASCADE;

-- بعد التنفيذ: أزل "solar_energy_syria" من Exposed schemas في
-- Supabase Dashboard → Project Settings → Data API
