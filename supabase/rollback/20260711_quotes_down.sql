-- ============================================================
-- تراجع الترحيل 8 (المرحلة 5): عروض الأسعار
-- يحذف جداول ودوال العروض فقط. لا أثر على أي schema أخرى ولا على جداول المراحل السابقة.
-- ⚠️ كل العروض وبنودها وإعداداتها وعدّادات الترقيم تُفقد.
-- ============================================================

DROP FUNCTION IF EXISTS solar_energy_syria.set_quote_status(uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.save_quote(uuid, uuid, jsonb);

DROP TABLE IF EXISTS solar_energy_syria.quote_items CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.quotes CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.quote_counters CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.quote_settings CASCADE;

DROP FUNCTION IF EXISTS solar_energy_syria.quotes_freeze_number();
DROP FUNCTION IF EXISTS solar_energy_syria.quotes_assign_number();
