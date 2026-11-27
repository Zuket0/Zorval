# Activar Supabase en Zorval\n\nEsta guía describe la instalación inicial. Para mejorar una instalación existente a tablas\nseparadas, continuar con [migracion-relacional.md](migracion-relacional.md).\nPrimero se instala la migración 001 y luego el SQL de actualización. No repetir la 001.

Proyecto: `https://dilydtmrabprtnsxibcg.supabase.co`.
Web: `https://zorval.vercel.app`.

## 1. Crear la tabla y los permisos

En Supabase → SQL Editor → New query, ejecutar una sola vez el archivo
`supabase/migrations/202611260001_finance_workspaces.sql` completo.
Si ya se ejecutó correctamente, no volver a ejecutarlo: usa CREATE TABLE sin IF NOT EXISTS
para no ocultar una instalación parcialmente distinta. Toda la migración es transaccional.

Esta primera versión guarda el espacio financiero completo de cada usuario en una fila
JSONB de PostgreSQL. Cuentas, movimientos, deudas y sus pagos se guardan juntos de forma
atómica; no hay una tabla compartida con datos visibles para todos. Cada fila pertenece a
un usuario de Supabase Auth. Las contraseñas son gestionadas por Auth, nunca por esta tabla.
La revisión evita sobrescribir otra sesión. El máximo por espacio es 8 MB (incluidas imágenes).
Para grandes volúmenes se deberán separar las entidades y trasladar imágenes a Storage privado.

Permisos: ningún acceso anónimo; los usuarios autenticados solo pueden seleccionar, crear
y actualizar su propia fila. No se otorga DELETE. La función de guardado usa SECURITY INVOKER,
auth.uid() y revisión esperada; nunca acepta el identificador de otro usuario como parámetro.

## 2. Configurar autenticación por invitación

- Authentication → configuración de proveedores/sign-in: habilitar Email y deshabilitar
  **Allow new users to sign up**. No activar usuarios anónimos.
- En la política de contraseñas, establecer al menos 12 caracteres. Habilitar las protecciones
  adicionales de contraseñas que ofrezca tu plan.
- Authentication → URL Configuration → Site URL: `https://zorval.vercel.app`.
- Redirect URLs exactas:
  - `https://zorval.vercel.app/`
  - `https://zorval.vercel.app/?mode=set-password`
  - Solo durante desarrollo: `http://localhost:4321/`,
    `http://localhost:4321/?mode=set-password`, `http://127.0.0.1:4321/`,
    `http://127.0.0.1:4321/?mode=set-password`.
- No añadir comodines para todos los dominios de Vercel.
- Para enviar invitaciones y recuperaciones a usuarios ajenos a la organización, configurar
  un proveedor SMTP propio en Authentication → Email/SMTP. El correo integrado de pruebas
  tiene restricciones de destinatarios y límites; no sirve como envío de producción.

## 3. Variables de Vercel

En Project → Settings → Environment Variables, añadir para Production:

```
PUBLIC_SUPABASE_URL=https://dilydtmrabprtnsxibcg.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=<la clave publishable de tu proyecto>
```

Redeploy después de configurar ambas variables; Astro las incorpora al compilar.
El cliente únicamente utiliza la clave pública y el token del usuario autenticado.
No añadir una contraseña de PostgreSQL ni una clave secret/service_role al frontend.
Para previews usa un proyecto Supabase de pruebas, no los datos de producción. Si cambias
de proyecto, ajusta también los dominios connect-src en vercel.json.

## 4. Crear usuarios

Supabase → Authentication → Users → Add user:

- **Invite user**: el destinatario abre el enlace y establece su contraseña en Zorval.
  Requiere correo SMTP configurado para los destinatarios de producción.
- **Create user**: para la primera prueba también puedes crear un usuario confirmado con
  correo y contraseña desde ese panel e iniciar sesión con él.

No existe registro público ni una pantalla de administración de otros usuarios en Zorval.
La administración de identidades se hace desde el panel de Supabase.

## 5. Pruebas antes de usar datos reales

En un proyecto de pruebas separado:

1. Ejecutar la migración y crear dos identidades de prueba A/B.
2. Abrir sesiones independientes, registrar datos diferentes y comprobar persistencia al recargar.
3. Con sus tokens, comprobar que A no puede leer ni actualizar el user_id de B en la Data API.
   Comprobar que la clave pública sin sesión no puede leer ni modificar filas ni llamar al RPC.
4. Intentar guardar dos veces con la misma revisión: el segundo guardado debe devolver 40001.
5. Interrumpir la conexión: la interfaz debe mostrar cambios pendientes, ofrecer respaldo y
   bloquear el cierre de sesión hasta guardar. No debe informar que esos cambios están en la nube.
6. Probar invitación, recuperación de contraseña, salida y cambio de cuenta; B debe abrir su
   propio espacio, sin importar automáticamente los datos del navegador de A.

npm test ejecuta también la migración en PostgreSQL temporal (PGlite), simulando las
identidades de Auth para comprobar permisos, RLS, revisiones y rollback. No prueba el
servicio Auth alojado ni el correo; esas comprobaciones requieren usuarios de prueba.

## 6. Importar datos locales

En Configuración → Mis datos se puede descargar/importar un respaldo JSON o importar los
datos locales de la misma dirección y navegador. La importación requiere confirmación y
reemplaza únicamente los datos del usuario autenticado. Para transferir entre localhost y
Vercel, usa un respaldo JSON; cada origen tiene su propio localStorage.
El modo local solo se ofrece en desarrollo sin variables de Supabase. La compilación de
producción sin variables muestra configuración pendiente y no abre un modo local alternativo.

## Límites del guardado

Los cambios se envían en una cola a Supabase; el indicador distingue guardando, guardado y
error. Si otra sesión ya modificó los datos, no se fusionan ni se sobrescriben automáticamente:
se ofrece descargar un respaldo antes de recargar. Durante un error los cambios siguen en
memoria y no se promete funcionamiento offline. Antes de abandonar la pestaña se muestra
la advertencia de cambios pendientes del navegador.
