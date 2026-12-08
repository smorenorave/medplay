# Vencimientos por fecha y eliminación por registro

Se integró `origin/main` hasta `56450154`, incluidos el lector transaccional de
vencimientos y el libro financiero permanente. Los cambios locales anteriores
se conservaron en el stash `codex-before-origin-sync-2026-11-10` y se integraron
con las actualizaciones remotas.

## Comportamiento

- No existe un estado operativo editable o persistido en el modelo de cuentas
  completas y pantallas. Las fechas hasta hoy, inclusive, aparecen en Vencidas.
  Hoy se determina en America/Bogota. Los importes, las contraseñas gestionadas
  y los antiguos valores de estado no excluyen registros.
- Los tres listados utilizan RecordDeletionDialog y DELETE /api/record-deletions.
  La eliminación es física, transaccional y por tipo e ID. No elimina otros
  registros que compartan correo. El traslado a inventario sigue siendo explícito.
- Una respuesta exitosa debe confirmar `deleted: true`. Se propagan los IDs
  eliminados y la revisión; las vistas retiran esos IDs y recargan los datos.
  Una recarga fallida se reintenta cada cinco segundos y al recuperar foco,
  aunque la revisión ya se haya recibido. El diálogo informa de esta situación.
- Las cuentas completas conservan sus IDs como cadenas, incluidos cursores y
  selección. Los listados consumen todas las páginas sin el límite anterior.
- Editar campos ajenos a la vigencia conserva la fecha de vencimiento; cambiar
  compra o meses usa la suma civil limitada al último día del mes.
- La restauración ignora `estado` en respaldos antiguos. Se preserva el historial
  financiero permanente y la auditoría; no son listados de registros operativos.

## Base de datos y despliegue

La migración `20261110000000_remove_assignment_status` elimina la columna estado
de ambas tablas y reemplaza sus índices por índices de fecha. El código, el
cliente Prisma generado y la migración deben desplegarse juntos. Los comandos
npm dev/start del repositorio ejecutan las migraciones pendientes antes de iniciar.
No se debe iniciar la nueva versión omitiendo esa preparación contra un esquema
viejo: pantallas.estado era obligatorio al crear registros.

Las pruebas utilizan transacciones simuladas y una API de navegador controlada.
No se borran registros reales para verificar los botones.
