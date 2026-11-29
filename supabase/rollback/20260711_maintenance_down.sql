-- ============================================================
-- تراجع الترحيل 11 (المرحلة 8): الصيانة — التذاكر والضمانات
-- يحذف كائنات المرحلة 8 فقط. فريق العمل والمشاريع والعملاء تبقى كما هي.
-- ⚠️ تُفقد: التذاكر وسجلاتها والضمانات.
-- ============================================================

DROP FUNCTION IF EXISTS solar_energy_syria.void_warranty(uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.set_ticket_status(uuid, text, text);
DROP FUNCTION IF EXISTS solar_energy_syria.create_ticket(uuid, jsonb);

DROP TABLE IF EXISTS solar_energy_syria.ticket_events CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.maintenance_tickets CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.warranties CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.ticket_counters CASCADE;

DROP FUNCTION IF EXISTS solar_energy_syria.tickets_log_assignment();
DROP FUNCTION IF EXISTS solar_energy_syria.tickets_before_write();
DROP FUNCTION IF EXISTS solar_energy_syria.tickets_assign_number();
DROP FUNCTION IF EXISTS solar_energy_syria.warranties_before_write();
