# Recepción de comprobantes por Resend

Endpoint: `https://zorval.vercel.app/api/resend-inbound`. No requiere modificar la APK: los movimientos se guardan en Supabase. Esta primera integración reconoce constancias Plin completas de Interbank; no interpreta todavía correos BCP ni consumos de tarjeta Interbank enviados por email. Sus notificaciones Android continúan funcionando.

## Preparación

1. Supabase → SQL Editor: ejecutar `supabase/migrations/202611280008_bank_email_receiver.sql`. Requiere las migraciones relacionales y los RPC de gastos/traslados de los scripts 005 y 006 del proyecto APK.
2. Revisar y ejecutar `supabase/configure-bank-email.sql`. Vincula la dirección Resend al propietario de las cuentas Interbank y BCP existentes, al Hotmail autorizado y al nombre completo indicado. No modifica los movimientos previos.
3. Vercel → Zorval → Settings → Environment Variables → Production:
   - `RESEND_API_KEY`: clave de Resend con acceso a Receiving API.
   - `SUPABASE_SECRET_KEY`: clave **secret** de Supabase, o su antigua `service_role`. Solo se usa en el servidor; nunca en variables `PUBLIC_`, archivos versionados, navegador o APK.
   - La URL de Supabase ya está disponible como `PUBLIC_SUPABASE_URL`.
4. Resend → Webhooks → Add Webhook: URL del endpoint, evento `email.received`. Copiar el Signing Secret a Vercel como `RESEND_WEBHOOK_SECRET` (Production).
5. Hacer Redeploy en Vercel para aplicar las variables. Abrir el endpoint por GET: debe devolver `configured: true`; no es una comprobación de permisos de las claves, solo de su presencia.

## Prueba controlada antes de activar reglas

Desde el Hotmail autorizado, reenviar manualmente un solo comprobante completo de Interbank. Usar **Reenviar**, no redirigir ni reenviar como archivo adjunto. El cuerpo debe conservar el remitente bancario original `servicioalcliente@netinterbank.com.pe`, el código de operación, fecha/hora, destinatario, destino y monto. Si ya se registró ese gasto por otra vía, puede quedar marcado como posible duplicado sin modificar el saldo.

En Resend revisar el evento del webhook y su respuesta. Estados: `created`, `duplicate`, `review_required`, `unsupported_format`, `rejected_sender`, `ignored`. Un HTTP 503 indica configuración incompleta o problema temporal; Resend puede reintentar. El correo «Prueba Zorval» se ignora porque no es un comprobante. No se crean movimientos artificiales para probar en la cuenta real.

Consulta administrativa de los resultados, sin cuerpo del correo:

```sql
select operation,amount,status,created_at
from public.bank_email_deliveries
order by created_at desc limit 20;
```

Los estados `review_required` necesitan comparar con el historial y, si falta el movimiento, registrarlo manualmente. Esta primera versión no tiene bandeja de revisión de correos en la interfaz. Nunca fuerces un segundo ingreso/gasto porque el otro aviso llegó por otra vía.

## Regla de Outlook

Una vez comprobada la conexión, Outlook web → Configuración → Correo → Reglas → Agregar regla. Condiciones: remitente exacto Interbank y asunto «Constancia de Pago Plin». Acción **Reenviar a** `zorval-62f174ae1cab854aa4e66555@estutalo.resend.app`. Mantener el original. No activar sobre todos los mensajes ni ejecutar masivamente sobre correos históricos sin revisar qué movimientos ya existen. El reenvío debe producir un mensaje cuyo From sea el Hotmail autorizado y con DMARC válido según el servidor receptor; si Outlook genera otra modalidad, se rechazará y deberá revisarse antes de flexibilizar controles.

## Controles y límites

- Webhook firmado, cuerpo original, comprobación de timestamp por el SDK. Un POST sin firma no puede registrar nada.
- El contenido se obtiene de Resend mediante el ID firmado; no se siguen enlaces proporcionados en el correo ni se cargan imágenes/adjuntos.
- El remitente del reenvío debe coincidir con el dueño configurado y pasar DMARC según Resend. El remitente bancario dentro del cuerpo NO prueba por sí solo que el banco lo envió: el usuario autorizado está aportando el comprobante. No equivale a una consulta bancaria autenticada.
- Los códigos de operación y fechas determinan una clave de idempotencia para ese usuario. Cuenta, monto y tiempo ayudan a detectar duplicados con los registros Android. Las coincidencias ambiguas no se registran automáticamente.
- Los RPC solo se ejecutan desde el servidor con su clave secreta. El propietario se toma de la ruta configurada, no de un user_id recibido por HTTP.
- Supabase conserva código de operación, monto, estado y IDs técnicos; no conserva el HTML ni el cuerpo del mensaje. Resend sí recibe y almacena la copia reenviada según su política. No se registran correos, claves o tokens en logs del receptor.
- El nombre del destinatario puede determinar un traslado propio con la regla de abreviaciones ya autorizada. Un gasto de Plin a otra persona se clasifica como Otros gastos; no se infiere qué compró el usuario.
- Las constancias de fechas anteriores a la activación que se reenvíen manualmente pueden afectar periodos anteriores si todavía no están registradas. Revisar antes de enviarlas.


## Recarga Metropolitano (migración 010)

El asunto continúa siendo Constancia de Pago Plin, por lo que sirve la regla existente de Outlook. Se admite el cuerpo Constancia de recarga Plin a tarjeta de transporte con Código de operación, fecha, y Moneda y monto. Se clasifica Transporte y se describe Recarga Metropolitano. Ejecutar `202611300010_notification_variants.sql` antes de procesar este nuevo tipo; no reenvíes los comprobantes antiguos ya registrados manualmente. La hora se extrae de la constancia, no de la cabecera del reenvío.
