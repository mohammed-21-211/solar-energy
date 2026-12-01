-- تراجع الترحيل 14 (إشعارات لوحة التحكم). يحذف الإشعارات وحالة قراءتها نهائياً.
DROP TRIGGER IF EXISTS orders_notify_new ON solar_energy_syria.orders;
DROP FUNCTION IF EXISTS solar_energy_syria.orders_notify_after_insert();
DROP FUNCTION IF EXISTS solar_energy_syria.mark_all_notifications_read(uuid);
DROP FUNCTION IF EXISTS solar_energy_syria.mark_notifications_read(uuid[]);
DROP FUNCTION IF EXISTS solar_energy_syria.notifications_unread_count(uuid);
DROP TABLE IF EXISTS solar_energy_syria.notification_reads;
DROP TABLE IF EXISTS solar_energy_syria.notifications;
