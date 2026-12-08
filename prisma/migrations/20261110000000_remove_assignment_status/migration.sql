-- Operational expiration is determined exclusively by fecha_vencimiento.
ALTER TABLE `cuentascompletas` DROP INDEX `cuentascompletas_estado_vencimiento_idx`, DROP COLUMN `estado`, ADD INDEX `cuentascompletas_vencimiento_idx` (`fecha_vencimiento`);
ALTER TABLE `pantallas` DROP INDEX `pantallas_estado_vencimiento_idx`, DROP COLUMN `estado`, ADD INDEX `pantallas_vencimiento_idx` (`fecha_vencimiento`);
