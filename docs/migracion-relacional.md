# Migrar Zorval sin descartar los datos existentes

La nueva web detecta las funciones v2. Antes de aplicar esta migración continúa usando
el guardado anterior. Después de aplicarla cambia al modelo relacional al iniciar sesión.
No hay cambios de usuarios, contraseñas, nombres de perfil ni variables públicas de Vercel.

## Orden de activación

1. En la versión actual, Configuración → Mis datos → Descargar respaldo para cada cuenta
   que administres. Para un respaldo completo de todos los usuarios utiliza también las
   herramientas de respaldo de tu proyecto Supabase; no dependas solo de una copia en la
   misma base. Guarda los archivos fuera del repositorio.
   Ejecutar también supabase/preflight-relational-migration.sql y revisar el espacio libre
   del proyecto. Durante el cambio convivirán el original, el respaldo y las tablas nuevas;
   las imágenes incrustadas se conservan hasta convertirlas. No ejecutar si falta capacidad
   para esas copias temporales.
2. Publicar la nueva versión de Zorval y comprobar que Vercel terminó el despliegue.
   Si las funciones v2 aún no existen, sigue utilizando la versión anterior del almacenamiento.
3. Cerrar las pestañas de Zorval mientras se ejecuta el cambio. Elegir un momento de poco uso.
4. Supabase → SQL Editor → New query: ejecutar **supabase/upgrade-zorval.sql** completo,
   una sola vez. Es la unión transaccional de las migraciones 002 y 003. No ejecutar después
   esos dos archivos otra vez. La migración 001 ya existe y no se vuelve a ejecutar.
5. Si aparece un error, no borrar tablas ni intentar continuar con fragmentos del script.
   La transacción revierte todo el cambio. Guardar el error y corregir su causa antes de reintentar.
6. Ejecutar **supabase/verify-relational-migration.sql**. Comprobar las cuentas, cantidades,
   balance_cents y backup_checksum_ok. El balance está expresado en céntimos.
   active pasa a true cuando un usuario entra con la web nueva. Un usuario creado después
   del cambio no tiene respaldo previo y su backup_checksum_ok aparecerá nulo.
7. Volver a abrir Zorval, registrar una transacción de prueba, verificar que persiste al
   recargar y comprobar el balance y los reportes. En el historial solo se solicitan 15 filas.
8. Convertir las imágenes antiguas siguiendo el siguiente apartado. Las nuevas imágenes
   ya se guardan en Storage privado. Las antiguas continúan visibles mientras no se conviertan.

## Qué hace la migración SQL

- Bloquea temporalmente las escrituras del almacenamiento anterior para copiar una versión
  coherente. El bloqueo dura solo durante la transacción.
- Crea un respaldo por usuario con el JSON original, su revisión y un checksum.
- Crea accounts, transactions, debts, debt_payments, fixed_movements,
  fixed_movement_parts, goals y simulation_movements. Los IDs se conservan como texto:
  por ejemplo, la cuenta inicial cash no se sustituye por un UUID nuevo.
- Cada fila conserva únicamente el JSON de **ese registro** en data, para no perder campos
  opcionales o referencias antiguas. Las columnas tipadas generadas sirven para relaciones,
  índices, consultas y reportes. No existe otro JSON con todo el historial por usuario.
  Los pagos y las partes de movimientos fijos tienen sus propias filas.
- Compara la cantidad y el contenido completo de los registros reconstruidos con el original.
  Si algo no coincide, falla toda la transacción. No descarta silenciosamente registros inválidos.
- Conserva cuentas, importes enteros, asociaciones, fechas, categorías, descripción,
  referencias de movimientos fijos, pagos y secuencias. El orden personalizado del historial
  se convierte a sort_key y se sigue limitando a movimientos de la misma fecha.
- Conserva finance_workspaces y el respaldo inicial. En v2 solo se usa su contador de revisión:
  el JSON antiguo deja de crecer y no se reenvía en cada guardado.
- Añade permisos de lectura por propietario con RLS. Las escrituras pasan exclusivamente
  por funciones que validan auth.uid(), revisión y relaciones. Ninguna acepta otro usuario
  como parámetro. Los respaldos y las funciones internas no están disponibles al navegador.
- Crea el bucket privado goal-images. Cada archivo vive en la carpeta UUID de su propietario.
  No permite lecturas anónimas ni reemplazar archivos existentes.

Las pestañas de la versión anterior no pueden sobrescribir datos después de activar v2
para su usuario: reciben un conflicto y deben recargar. Antes de esa activación, las
escrituras antiguas se reflejan en las tablas nuevas para evitar una ventana de desincronización.

## Convertir imágenes antiguas a Storage

Este paso es administrativo y se ejecuta **solo en tu terminal**, desde la carpeta del proyecto.
No pegues claves secretas en el chat, en el código de la web ni en variables PUBLIC de Vercel.

Crear un archivo local **.env.admin.local** con:

```dotenv
SUPABASE_URL=https://dilydtmrabprtnsxibcg.supabase.co
SUPABASE_SECRET_KEY=TU_CLAVE_SECRET_O_SERVICE_ROLE
```

El archivo está excluido de Git por las reglas .env.*. Usar una clave administrativa del
proyecto de Supabase, nunca la publishable. La herramienta no imprime la clave ni imágenes.

Primero consultar sin modificar nada:

```sh
node --env-file=.env.admin.local scripts/migrate-goal-images.mjs
```

Después ejecutar la conversión:

```sh
node --env-file=.env.admin.local scripts/migrate-goal-images.mjs --apply
```

La herramienta descarga una copia inicial por usuario en backups/ (también excluido de Git),
sube archivos sin sobrescribir, los vuelve a descargar y compara SHA-256. Solo después cambia
la referencia de la meta y retira la imagen incrustada de esa fila. Si alguien editó la meta
mientras tanto, el checksum ya no coincide y se detiene sin reemplazar la versión nueva.
La imagen original continúa en el respaldo SQL y en la copia local inicial.
Se puede volver a ejecutar: procesa solo imágenes que aún siguen incrustadas.

Repetir verify-relational-migration.sql: images_pending debe llegar a 0. Luego comprobar las
imágenes con dos usuarios diferentes. Los enlaces firmados caducan y se renuevan en la web;
el respaldo JSON completo descarga las imágenes y vuelve a incluirlas para ser portable.

Los archivos huérfanos de una subida fallida o una imagen reemplazada se conservan por seguridad.
Su limpieza administrativa debe usar referencias de goals.image_path y un período de retención;
no borrar archivos por antigüedad sin comprobar si una meta todavía los utiliza.

## Comprobaciones de datos y acceso

- Mismo balance antes/después, saldos por cuenta, totales mensuales y categorías.
- Deudas parcialmente pagadas y saldadas: el pago debe seguir asociado a la transacción.
- Eliminar un pago reabre el importe correspondiente; no permite eliminar una deuda con pagos.
- Reordenar cuentas y simulaciones conserva sus posiciones. Reordenar transacciones no cambia fecha.
- Crear/editar/eliminar metas y una imagen nueva, recargar y verificar persistencia.
- Dos identidades: A no puede leer registros ni imágenes de B, ni referenciar sus cuentas/deudas.
- Dos pestañas con la misma revisión: el segundo guardado es rechazado, no pisa al primero.

## Si algo falla después de activar v2

No eliminar las tablas nuevas ni restaurar encima el JSON inicial: podría haber datos nuevos
posteriores a la migración. Conservar una exportación actual completa y los respaldos iniciales.
El respaldo inicial representa el momento del cambio, no una copia actualizada continuamente.
Una reversión posterior exige reconciliar los cambios nuevos; no basta con volver a un commit.

Ante errores de red se mantienen los cambios en memoria y se puede descargar un archivo de
cambios pendientes. Esa copia es un delta, no todo el historial, y solo se reimporta sobre la
misma revisión para evitar pisar datos recientes. No se promete funcionamiento offline.

## Validación realizada antes de entregar

Las pruebas locales aplican los SQL reales en PostgreSQL temporal, incluyen más de 1000
transacciones, conversión exacta de registros, respaldo, permisos, aislamiento, paginación,
reportes, conflictos y rollback. Las políticas de Storage se prueban con su esquema simulado;
el servicio de archivos alojado y su configuración deben verificarse en tu proyecto al activarlo.
La herramienta administrativa de imágenes está preparada, pero no se ha ejecutado contra
tu Supabase real ni se ha solicitado una clave secreta al asistente.
