-- ============================================================
-- Migration 6: سحب صلاحيات الكتابة عن سجل حركات المخزون
--
-- السبب: الترحيل 5 منح authenticated صلاحية SELECT فقط، لكن الصلاحيات
--        الافتراضية (default privileges) لـ schema المشروع منحت authenticated
--        كل الصلاحيات عند إنشاء الجدول، فبقيت UPDATE/DELETE/INSERT/TRUNCATE
--        فعّالة. كان الجدول محمياً فقط بغياب سياسات RLS (رفض افتراضي)؛
--        هذا الترحيل يضيف طبقة ثانية: لا صلاحية أصلاً.
--
-- الأثر: جدول inventory_movements وحده داخل solar_energy_syria.
--        لا يلمس public ولا auth ولا أي جدول آخر.
--        الكتابة تبقى ممكنة حصراً عبر adjust_stock()/set_stock()
--        (SECURITY DEFINER، تعمل بصلاحيات مالك الدالة لا المستدعي).
--        service_role لا يتغيّر (للصيانة الإدارية).
--
-- قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_inventory_movements_revoke_writes_down.sql
-- ============================================================

REVOKE ALL ON solar_energy_syria.inventory_movements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON solar_energy_syria.inventory_movements TO authenticated;
