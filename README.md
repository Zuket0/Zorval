# Zorval · Finanzas personales

Aplicación de finanzas personales construida con Astro. Interfaz en español, moneda PEN y diseño adaptable a móvil.

## Desarrollo

```sh
npm install
npm run dev
```

## Compilación y Vercel

```sh
npm run build
```

En Vercel seleccionar Astro, comando `npm run build` y salida `dist`. Esta versión es estática y no necesita variables de entorno.

## Alcance

- Transacciones: cuentas con saldo inicial editable (nombre y tipo permanecen bloqueados al editar), ingresos y gastos, categorías, fechas, descripción, búsqueda, filtros, paginación de 15 movimientos, eliminación con confirmación y exportación CSV.
- Balance: saldo inicial de todas las cuentas más ingresos menos gastos. Los resúmenes mensuales usan el mes calendario actual.
- Los importes se almacenan como céntimos enteros para evitar errores habituales de decimales.
- Comienza con Efectivo en cero y sin movimientos ficticios. Los saldos negativos están permitidos.
- Las demás secciones muestran un estado pendiente para desarrollarlas por separado.

Los datos se guardan en `localStorage`, por navegador y origen. No existe conexión real a bancos, autenticación, base de datos ni sincronización entre dispositivos. Borrar los datos del navegador elimina los registros. El CSV exporta movimientos, no es un respaldo completo de cuentas y saldos iniciales. La futura APK y la conexión a una API son etapas posteriores.



La creación de cuentas se realiza en Configuración. Las cuentas y su identidad bancaria se comparten con Transacciones. El balance es un componente común visible en todas las pantallas financieras y se oculta en Configuración. Los demás módulos permanecen pendientes. Las imágenes bancarias y la marca provienen de los recursos proporcionados por el usuario; BCP usa YapeIcon.png. Se mantiene la clave local anterior para conservar los datos existentes.

Movimientos fijos permite crear, editar y eliminar plantillas mensuales de ingresos y gastos. Cada plantilla puede tener un pago o dos partes con montos ajustables. No ejecuta cobros ni crea transacciones automáticamente. En Transacciones, el selector de accesos rápidos abre una confirmación con cuenta obligatoria y fecha editable. Editar o eliminar una plantilla conserva el historial ya registrado. Todos los datos siguen guardándose localmente.


Gestión de deudas: deudas existentes por persona y tipo (debo / me deben), resumen y ranking por importe pendiente, detalle de múltiples préstamos, búsqueda y filtros de estado. Crear una deuda no modifica cuentas. Los pagos completos o parciales requieren cuenta y fecha; generan transacciones y se distribuyen entre las deudas más antiguas que existían en esa fecha. Las deudas saldadas quedan en el filtro Saldadas. Eliminar una transacción de pago revierte también el importe aplicado a la deuda. Datos locales, sin transferencias bancarias reales. Tipografía base de 15 px para formularios y contenido.

Simulador futuro: parte del balance real total de cuentas y permite añadir, editar y eliminar ingresos y gastos estimados sin fechas. Calcula saldo final, ingresos/gastos totales y saldo acumulado por paso. Se guarda la secuencia en el orden elegido y se muestra invertida (el primer paso abajo; nuevos movimientos arriba). Seleccionar un movimiento abre un popup con el saldo hasta ese paso; editar conserva su posición. Reiniciar solo elimina la simulación. No crea transacciones ni modifica cuentas. Si cambia el saldo real, se recalculan las proyecciones sobre la base actual.


Los movimientos simulados pueden reordenarse arrastrando su asa de puntos con ratón o pantalla táctil. El destino se marca con una línea y el orden se guarda al soltar; los saldos intermedios y el popup se recalculan. También se pueden mover con las flechas del teclado, Inicio y Fin al enfocar el asa. Escape cancela el arrastre.

La interfaz omite subtítulos de ayuda, mensajes motivacionales e instrucciones permanentes. Durante el arrastre se muestra una copia completa de la fila que sigue al puntero; la fila original queda atenuada y la línea marca el destino. La copia se retira al soltar o cancelar.


Mis metas: tarjetas con nombre, costo editable, imagen JPG/PNG/WebP opcional y enlace de tienda HTTP/HTTPS opcional. El progreso compara cada costo de forma independiente con el balance total real, sin reservar ni descontar fondos. Incluye edición y eliminación con confirmación. Las imágenes se reducen en el navegador y se guardan junto con los datos locales; si el almacenamiento se llena, se cancela el guardado de la meta y se informa del error. Se verificaron creación, edición, eliminación, progreso, enlaces y persistencia; la prueba automatizada de selección de archivos no se pudo completar por una interrupción de la herramienta del navegador.


Dashboard: pantalla inicial con filtros de año y mes (incluye Todo el año), ingresos/gastos y resultado neto del período. Barras SVG comparan los doce meses del año seleccionado o los años con datos; seleccionar una barra actualiza el período del resumen y del gráfico circular. El gráfico circular agrupa los gastos del período por categoría y muestra montos y porcentajes. Los reportes usan exclusivamente transacciones registradas; no incluyen saldos iniciales, simulaciones, metas ni plantillas de movimientos fijos sin registrar.


Configuración permite ordenar las cuentas arrastrando su asa de puntos, con una copia completa de la cuenta siguiendo al cursor. También admite flechas del teclado al enfocar el asa. El orden se guarda en la lista de cuentas y se comparte con las tarjetas de Transacciones y todos los selectores de cuenta. Reordenar no modifica los saldos ni las asociaciones de movimientos existentes.

