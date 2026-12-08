# Auditoría y corrección de Vencidas

## Resultado

La vista abre en «Vencidas (hasta hoy)»: fecha_vencimiento <= fecha civil actual de America/Bogota. ACTIVA/VENCIDA almacenados no sustituyen la fecha. PAGADA/PAGADO, ANULADA/ANULADO y CANCELADA/CANCELADO se tratan como estados terminales. Tener un importe pagado o una contraseña gestionada no equivale a cerrar el registro.

No se ejecutaron migraciones, actualizaciones de datos ni eliminaciones contra una base real. Los cambios preexistentes del cliente Prisma generado y los scripts ajenos a esta tarea se conservaron.

## Causas demostradas en el código

1. `CuentasVencidasViewer.tsx` iniciaba `view` en `hoy`, ocultando por defecto los vencimientos anteriores. El filtro «anteriores» excluía hoy; no existía una vista que representara exactamente <= hoy.
2. `fetchVencidasHoyMananaFromServer` sobrescribía los registros de las consultas principales con `/api/password-managed-records`. Después, `allRows.filter(row => !row.passwordManagedAt)` los ocultaba. `passwordExpiryTransaction`, en `lib/passwordExpiryCleanup.ts`, marca todas las asignaciones del correo/plataforma al cambiar una contraseña, incluso futuras. La marca persiste y no demuestra renovación, pago ni anulación. Además, ese endpoint devolvía fechas ISO mientras la vista esperaba exclusivamente YYYY-MM-DD.
3. La carga terminaba después de 50 páginas de 500 registros: podía truncar silenciosamente el listado a 25.000 registros por tipo.
4. `CuentasCompletasViewer` filtraba vencidas con `< hoy` y consideraba hoy activo; `assignmentStatusLabel` devolvía VENCE HOY. Pantallas, protección de eliminación y dashboard ya incluían hoy como vencido.
5. Los filtros memorizados no se invalidaban al cambiar el día. Las suscripciones de la vista escuchaban `deleted`, pero ignoraban `updated`, que el propio editor emitía.
6. Las APIs confiaban en `hoy/manana` enviados por el cliente, y `vencidas=1` incluía mañana implícitamente.

## Implementación y archivos

| Archivo | Funciones y cambio |
| --- | --- |
| `lib/expiredAccountSafety.ts` | `expirationYMD`, `isExpiredAssignment`, `isClosedAssignment`, `assignmentStatusLabel` y `expiryQueryWhere`: fecha calendario validada, comparación inclusiva y estados terminales compartidos. Se mantiene la protección conservadora de eliminación para fechas desconocidas. |
| `src/app/api/cuentascompletas/route.ts` | `handleGET`: fecha del servidor en Colombia; consulta Prisma `fecha_vencimiento.lte`, estados terminales y estado NULL permitido. |
| `src/app/api/pantallas/route.ts` | `handleGET`: misma política; respeta que `pantallas.estado` no admite NULL. |
| `lib/fetchAllExpiryPages.ts` | Consume todos los cursores, deduplica por ID y falla explícitamente si el cursor se repite o no avanza. |
| `src/components/viewers/CuentasVencidasViewer.tsx` | Vista inicial inclusiva, normalización de fechas, eliminación del filtro por contraseña y de la dependencia del endpoint de gestionadas; KPI hasta hoy; escucha actualizaciones y recarga al cambiar de día. |
| `src/components/viewers/CuentasCompletasViewer.tsx` | Filtro, contador y etiqueta coherentes para hoy; próximos vencimientos empiezan mañana. |
| `src/components/viewers/PantallasViewer.tsx` | Usa la clasificación compartida y excluye estados terminales de activos/próximos/vencidos. |
| `src/hooks/useBusinessDate.ts` | Comprueba el cambio de fecha cada segundo y al recuperar foco/visibilidad, invalidando los filtros sin depender de una acción del usuario. |
| `lib/dashboardData.ts` | Contadores de vencidos con la misma consulta y exclusiones por estado. |
| `scripts/benchmark-performance.cjs` | Adaptación del harness a las dependencias nuevas del filtro real. |

`vencidas=1` significa hasta hoy. `incluir_manana=1` permite cargar también los datos necesarios para el filtro explícito «mañana» y «todos» de la vista; no clasifica mañana como vencido. Se mantienen búsqueda, plataforma y tipo como filtros secundarios seleccionables por el usuario.

## Fechas, relaciones y caché

- Prisma declara ambos vencimientos como `@db.Date`: la fecha UTC transporta el valor civil de la BD, no una hora local que deba convertirse. Para ISO se conserva su componente YYYY-MM-DD. «Hoy» sí se calcula a partir del instante actual en America/Bogota.
- Las relaciones de usuario/plataforma de las consultas principales aportan información; no existía un filtro obligatorio por estado ACTIVA, correo o plataforma al entrar en Vencidas.
- La vista inicial lee del servidor con `no-store`; escribe caché diaria, pero no la usa como fuente inicial. Se preserva la invalidación por revisión de datos y las notificaciones existentes.
- Las fechas nulas o inválidas no se inventan ni se clasifican como vencidas: la etiqueta común informa FECHA NO VERIFICABLE.
- Los snapshots mensuales consultan activos desde mañana para el mes actual y desde el límite histórico para meses cerrados. Es una consulta histórica legítima, no la fuente de Vencidas.

## Verificación

1. **73 pruebas aprobadas, 0 fallidas**: `node --test tests/expiryVisibility.test.cjs tests/expiryStatus.test.cjs tests/performance.test.cjs tests/expiredDeletion.regression.test.cjs tests/passwordExpiryCleanup.test.cjs tests/accountDataChanges.test.cjs tests/expiryAmounts.test.cjs`. Resumen local en `.logs/expiry-regression-results.txt`.
2. **Navegador aprobado**: `node tests/expiryVisibility.ui.cjs`, cuentas completas y pantallas, con navegador en America/Los_Angeles. Verifica ayer, hoy, hace 30 días, hoy con hora, mañana, pagada/anulada y contraseña gestionada. Comprueba el paso de mañana a vencida al cruzar las 05:00 UTC sin recargar.
3. **Regresión de edición aprobada**: `node tests/passwordExpiryCleanup.ui.cjs`, ambos tipos. Cambiar contraseña conserva filas; recargar mantiene vencidas; eliminar una fila no elimina las demás. Se actualizó la expectativa antigua: el test esperaba una sección «Correos con cambio de clave» cuyo componente ya no estaba montado en el proyecto.
4. **Zonas horarias**: suite nueva aprobada también con `TZ=Asia/Tokyo`. Prueba explícita de 04:59:59 UTC a 05:00 UTC.
5. **Paginación**: 55 páginas recuperadas sin truncamiento ni duplicados; cursores repetidos y errores HTTP no se presentan como una carga completa exitosa.
6. **Consultas**: pruebas de ambos handlers comprueban fechas cliente obsoletas ignoradas, límite correcto, inclusión opcional de mañana, estados terminales y diferencias de nulabilidad. Son pruebas con Prisma simulado, no una ejecución contra MySQL de producción.
7. **TypeScript**: `npm run typecheck` aprobado. **ESLint de los archivos de implementación modificados**: 0 errores; advertencias de código existente (variables sin uso, dependencias de hooks y expresiones). `git diff --check` aprobado.
8. **Benchmark sintético**: 10.000 filas, filtros y consultas ejecutados correctamente; respuestas de ambas APIs con estado 200.

El primer intento de navegador falló por EACCES al acceder al servidor local desde el aislamiento. La ejecución con acceso local autorizado pasó; se cerraron los procesos de prueba creados.

## Hallazgos adicionales y límites

- `PasswordManagedRecords.tsx` existe pero no tiene consumidores actuales. Ocultar gestionadas en la vista principal dejaba registros sin una sección alternativa visible.
- El script independiente de recordatorios `scripts/enviar_vencidos.js` usa UTC para el día del historial de envíos y `CURDATE()` de MySQL para su ventana hasta mañana; solo excluye CANCELADA. No alimenta esta sección. No se ejecutó ni modificó su flujo de mensajería: debe revisarse por separado antes de homologar sus ventanas de envío y exclusiones.
- No se inspeccionaron registros de producción, por lo que no se atribuye un número concreto de cuentas afectadas ni se afirma validación en producción. La causa y la corrección están verificadas con el código real, los handlers simulados y la interfaz real con datos controlados.
