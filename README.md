# Zorval · Finanzas personales

Aplicación Astro en español, moneda PEN y diseño adaptable a móvil.

## Desarrollo

Instalar con npm install. Copiar .env.example a .env.local y configurar la URL y la
clave pública de Supabase. Ejecutar la migración SQL de supabase/migrations/ antes
de iniciar sesión y arrancar con npm run dev.

Sin variables de Supabase, solo el servidor de desarrollo ofrece abrir la versión
local anterior. La compilación de producción requiere Supabase para acceder a los datos.

## Publicación y usuarios

Vercel: Astro, comando npm run build, carpeta dist.
Configurar PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_PUBLISHABLE_KEY y volver a desplegar.
No se utilizan claves secretas de administración en el navegador.

Guía completa: [docs/supabase-setup.md](docs/supabase-setup.md).

El login usa Supabase Auth. Los usuarios se crean o invitan desde su panel.
No hay registro público en Zorval; también debe deshabilitarse en Supabase.
Cada usuario guarda su espacio financiero en una fila privada de PostgreSQL
protegida por RLS. El guardado es atómico y usa una revisión para detectar cambios
de otra sesión. El límite inicial es 8 MB por espacio, incluidas las imágenes de metas.

## Funcionalidad

- Dashboard con resúmenes por mes/año, barras verticales y gastos por categoría.
- Transacciones con cuentas, categorías, fechas, filtros, paginación de 15 registros,
  confirmación de eliminación, CSV y orden dentro de la misma fecha.
- Movimientos fijos de uno o dos pagos: plantillas manuales, sin cobros automáticos.
- Deudas Debo/Me deben, ranking por persona y pagos vinculados al historial.
  Eliminar un pago revierte el importe aplicado a la deuda.
- Simulador con secuencia reordenable, saldo final y proyección por movimiento.
- Metas con costo editable, imagen y enlace opcionales. Comparan el costo con el
  balance sin reservar fondos ni crear movimientos.
- Configuración de cuentas, saldo inicial editable y orden mediante arrastre.
- Calendarios personalizados, sidebar móvil y tablas sin desplazamiento lateral.
- Configuración → Mis datos: respaldo JSON e importación con confirmación.

Los importes se representan como céntimos enteros. El balance suma saldos iniciales
y transacciones; los reportes usan solo transacciones registradas. No hay conexión
real a bancos ni transferencias de dinero. Los recursos bancarios y de marca fueron
proporcionados por el usuario; BCP usa YapeIcon.png.

Los datos locales anteriores permanecen en claro-finanzas-v1: no se importan de
forma automática a ninguna identidad. Para transferir entre localhost y Vercel
se utiliza un respaldo JSON.

## Validación

npm test ejecuta las pruebas de estado y la cola de guardado y aplica la migración
en PostgreSQL temporal en memoria con dos identidades simuladas para comprobar
permisos, RLS, revisiones y rollback. No accede a la base real.
npm run build comprueba la compilación para Vercel.

La prueba del login, el correo y las invitaciones en el proyecto alojado requiere
completar la configuración y crear usuarios de prueba.
